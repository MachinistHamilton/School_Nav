import { coveredBy } from '../builder/geometry'
import { shortestPath } from '../builder/shortestPath'
import { geographicPlaces, type LngLat } from './campusGeography'
import type { Point2 } from '../types/school'
import walkways from './campusWalkways.json'
import { fGeographicPoint } from './interiors/fGeographicPilot'
import { fSimpleFloor, fThresholds } from './interiors/fSimpleFloor'
import { fEntrances, planRooms } from './interiors/interiorPlans'

const nodes = new Map<string, LngLat>([
  ['feature:parking-F', [-79.6664143, 44.4104588]],
  ['south-spur', [-79.6668971, 44.4105087]],
])
const adjacency = new Map<string, { id: string; cost: number }[]>()
const metresPerDegree = Math.PI / 180 * 6371008.8
export function metresBetween(a: LngLat, b: LngLat): number {
  return Math.hypot((a[0] - b[0]) * Math.cos((a[1] + b[1]) / 2 * Math.PI / 180), a[1] - b[1]) * metresPerDegree
}
// Sidewalks and paths are preferred; parking aisles and steps cost more but let
// people cross lots and level changes where no better path is mapped.
const surfaceCost = { path: 1, steps: 1.3, road: 1.5 }
function connect(a: string, b: string, weight = 1) {
  const cost = metresBetween(nodes.get(a)!, nodes.get(b)!) * weight
  adjacency.set(a, [...adjacency.get(a) ?? [], { id: b, cost }])
  adjacency.set(b, [...adjacency.get(b) ?? [], { id: a, cost }])
}

for (const [id, position] of Object.entries(walkways.nodes)) nodes.set(`osm:${id}`, position as LngLat)
for (const [kind, ids] of walkways.ways as [keyof typeof surfaceCost, number[]][]) {
  for (let i = 1; i < ids.length; i++) connect(`osm:${ids[i - 1]}`, `osm:${ids[i]}`, surfaceCost[kind])
}
function nearestWalkway(position: LngLat): string {
  let best = ''
  let bestDistance = Infinity
  for (const id of Object.keys(walkways.nodes)) {
    const distance = metresBetween(position, nodes.get(`osm:${id}`)!)
    if (distance < bestDistance) { best = `osm:${id}`; bestDistance = distance }
  }
  return best
}

const floorNode = (id: string, point: Point2) => nodes.set(id, fGeographicPoint(point))
const doors = fThresholds.map((door) => ({ ...door, x: (door.left + door.right) / 2 }))
const right = fEntrances[1].point
const lower = fEntrances[0].point
// Match the mapped south sidewalk spur to the entrance marked on the F plan.
// The registration is approximate; the resulting route is a plan-based preview.
floorNode('feature:F', [1118, 811])
connect('feature:parking-F', 'south-spur')
connect('south-spur', 'feature:F')

const spine = [lower[0], ...doors.map(({ x }) => x), right[0], 1118].sort((a, b) => a - b)
const corridorId = (x: number) => x === 1118 ? 'feature:F' : x === right[0] ? 'start:right' : `corridor:${x}`
for (const x of spine) floorNode(corridorId(x), [x, 811])
for (const [i, x] of spine.entries()) {
  if (i && coveredBy([spine[i - 1], 811], [x, 811], fSimpleFloor.corridors)) connect(corridorId(spine[i - 1]), corridorId(x))
}
floorNode('start:lower', lower)
if (coveredBy(lower, [lower[0], 811], fSimpleFloor.corridors)) connect('start:lower', corridorId(lower[0]))

for (const { code, x } of doors) {
  const room = planRooms.find((entry) => entry.code === code)
  const shape = fSimpleFloor.rooms.find((entry) => entry.code === code)
  const threshold: Point2 = [x, 835]
  if (!room || !shape || !coveredBy(threshold, room.point, [shape.outline])
    || !coveredBy([x, 811], [x, 831], fSimpleFloor.corridors)) continue
  floorNode(`door:${code}`, threshold)
  floorNode(`room:${code}:1`, room.point)
  connect(corridorId(x), `door:${code}`)
  connect(`door:${code}`, `room:${code}:1`)
}

export interface CampusWalk { points: LngLat[]; metres: number }
export const hasWalkingNode = (id: string) => nodes.has(id)

for (const place of geographicPlaces) {
  if (place.kind !== 'parking') continue
  const id = `feature:${place.id}`
  // Lot F already starts at its mapped sidewalk access; other lots start at their centre.
  if (!nodes.has(id)) nodes.set(id, place.position)
  connect(id, nearestWalkway(nodes.get(id)!))
}
connect('south-spur', nearestWalkway(nodes.get('south-spur')!))

export function campusWalk(from: string, to: string): CampusWalk | undefined {
  if (!nodes.has(from) || !nodes.has(to)) return
  const found = shortestPath(adjacency, from, to)
  if (!found) return
  const points = found.ids.map((id) => nodes.get(id)!)
    .filter((point, i, all) => !i || point[0] !== all[i - 1][0] || point[1] !== all[i - 1][1])
  let metres = 0
  for (let i = 1; i < points.length; i++) metres += metresBetween(points[i - 1], points[i])
  return { points, metres }
}
