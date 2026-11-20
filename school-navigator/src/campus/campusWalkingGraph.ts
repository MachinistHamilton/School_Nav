import { coveredBy } from '../builder/geometry'
import { shortestPath } from '../builder/shortestPath'
import { geographicFootprints, geographicPlaces, type LngLat } from './campusGeography'
import type { Point2 } from '../types/school'
import walkways from './campusWalkways.json'
import { fGeographicPoint } from './interiors/fGeographicPilot'
import { fSimpleFloor, fThresholds } from './interiors/fSimpleFloor'
import { fEntrances, planRooms } from './interiors/interiorPlans'
import { indoor } from './interiors/indoorData'
import { planToLngLat, planToMetres } from './interiors/geographicRegistration'
import type { BuildingCode } from './barrieCampus'

const nodes = new Map<string, LngLat>([
  ['feature:parking-F', [-79.6664143, 44.4104588]],
  ['south-spur', [-79.6668971, 44.4105087]],
])
// `kind` marks edges a step-free route must avoid: outdoor steps and indoor staircases.
const adjacency = new Map<string, { id: string; cost: number; kind?: 'steps' | 'stair' }[]>()
const metresPerDegree = Math.PI / 180 * 6371008.8
export function metresBetween(a: LngLat, b: LngLat): number {
  return Math.hypot((a[0] - b[0]) * Math.cos((a[1] + b[1]) / 2 * Math.PI / 180), a[1] - b[1]) * metresPerDegree
}
// Sidewalks and paths are preferred; parking aisles and steps cost more but let
// people cross lots and level changes where no better path is mapped.
const surfaceCost = { path: 1, steps: 1.3, road: 1.5 }
function connect(a: string, b: string, weight = 1, kind?: 'steps' | 'stair') {
  const cost = metresBetween(nodes.get(a)!, nodes.get(b)!) * weight
  adjacency.set(a, [...adjacency.get(a) ?? [], { id: b, cost, kind }])
  adjacency.set(b, [...adjacency.get(b) ?? [], { id: a, cost, kind }])
}

const pathDegree = new Map<string, number>()
const roadNodes = new Set<string>()
for (const [id, position] of Object.entries(walkways.nodes)) nodes.set(`osm:${id}`, position as LngLat)
for (const [kind, ids] of walkways.ways as [keyof typeof surfaceCost, number[]][]) {
  for (let i = 1; i < ids.length; i++) connect(`osm:${ids[i - 1]}`, `osm:${ids[i]}`, surfaceCost[kind], kind === 'steps' ? 'steps' : undefined)
  ids.forEach((id, i) => {
    const key = `osm:${id}`
    pathDegree.set(key, (pathDegree.get(key) ?? 0) + (i > 0 ? 1 : 0) + (i < ids.length - 1 ? 1 : 0))
    if (kind === 'road') roadNodes.add(key)
  })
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

const nodeLevel = new Map<string, number>()
const floorNode = (id: string, point: Point2) => { nodes.set(id, fGeographicPoint(point)); nodeLevel.set(id, 1) }
const doors = fThresholds.map((door) => ({ ...door, x: (door.left + door.right) / 2 }))
const right = fEntrances[1].point
const lower = fEntrances[0].point
// Match the mapped south sidewalk spur to the entrance marked on the F plan.
// The registration is approximate; the resulting route is a plan-based preview.
floorNode('feature:F', [1118, 811])
nodeLevel.delete('feature:F')
connect('feature:parking-F', 'south-spur')
connect('south-spur', 'feature:F')

const spine = [lower[0], ...doors.map(({ x }) => x), right[0], 1118].sort((a, b) => a - b)
const corridorId = (x: number) => x === 1118 ? 'feature:F' : x === right[0] ? 'start:right' : `corridor:${x}`
for (const x of spine) floorNode(corridorId(x), [x, 811])
nodeLevel.delete('feature:F')
for (const [i, x] of spine.entries()) {
  if (i && coveredBy([spine[i - 1], 811], [x, 811], fSimpleFloor.corridors)) connect(corridorId(spine[i - 1]), corridorId(x))
}
floorNode('start:lower', lower)
if (coveredBy(lower, [lower[0], 811], fSimpleFloor.corridors)) connect('start:lower', corridorId(lower[0]))

for (const { code, x, edge } of doors) {
  const room = planRooms.find((entry) => entry.code === code)
  const shape = fSimpleFloor.rooms.find((entry) => entry.code === code)
  const threshold: Point2 = [x, edge]
  // The corridor runs between y 796 and 831; north rooms open onto its upper edge, south rooms onto its lower one.
  if (!room || !shape || !coveredBy(threshold, room.point, [shape.outline])
    || !coveredBy([x, 811], [x, edge === 835 ? 831 : 796], fSimpleFloor.corridors)) continue
  floorNode(`door:${code}`, threshold)
  floorNode(`room:${code}:1`, room.point)
  connect(corridorId(x), `door:${code}`)
  connect(`door:${code}`, `room:${code}:1`)
}

export interface CampusWalk { points: LngLat[]; metres: number; levels: (number | null)[]; ways: ('stair' | 'lift' | null)[] }
export const hasWalkingNode = (id: string) => nodes.has(id)

for (const place of geographicPlaces) {
  if (place.kind !== 'parking') continue
  const id = `feature:${place.id}`
  // Lot F already starts at its mapped sidewalk access; other lots start at their centre.
  if (!nodes.has(id)) nodes.set(id, place.position)
  connect(id, nearestWalkway(nodes.get(id)!))
}
connect('south-spur', nearestWalkway(nodes.get('south-spur')!))

// Corridors, room doors and entrances outside F are derived from the supplied plan drawings
// (scripts/buildCampusIndoor.mjs), corrected by hand where campusOverrides.json (or an admin's draft)
// says so, and placed with the fitted registration. They are approximate unless marked verified.
// Entering or leaving a building costs this much extra, so a route never cuts through a
// building between two outdoor points. It is added to every such route equally.
const buildingPenalty = 400
export const maxEntranceGap = 90
// Going up or down one floor adds this much walking-equivalent effort (stairs are quicker than
// waiting for a lift, but a route prefers whichever is nearer).
const floorCost = { stair: 14, lift: 22 }
// Stairs on neighbouring floors are the same stair when they line up within this distance.
const stairMatchGap = 12
const entrances = new Map<string, string[]>()
export const walkingLevel = (id: string): number | undefined => nodeLevel.get(id)
function link(a: string, b: string, extra: number) {
  const cost = metresBetween(nodes.get(a)!, nodes.get(b)!) + extra
  adjacency.set(a, [...adjacency.get(a) ?? [], { id: b, cost }])
}
interface Vertical { kind: 'stair' | 'lift'; id: string; buildingId: string; level: number; at: Point2 }
const verticals: Vertical[] = []
for (const [buildingId, levels] of Object.entries(indoor)) {
  for (const [levelKey, floor] of Object.entries(levels)) {
    const level = Number(levelKey)
    const place = (point: Point2) => planToLngLat(buildingId as BuildingCode, level, point)
    const indoorNode = (id: string, position: LngLat) => { nodes.set(id, position); nodeLevel.set(id, level) }
    const corridor = (i: number) => `ix:${buildingId}:${level}:${i}`
    const walkable: string[] = []
    floor.nodes.forEach((point, i) => { indoorNode(corridor(i), place(point)); walkable.push(corridor(i)) })
    floor.edges.forEach(([from, to, line], e) => {
      const chain = [corridor(from)]
      for (let i = 2; i < line.length - 2; i += 2) {
        const id = `iv:${buildingId}:${level}:${e}:${i}`
        indoorNode(id, place([line[i], line[i + 1]]))
        chain.push(id)
        walkable.push(id)
      }
      chain.push(corridor(to))
      for (let i = 1; i < chain.length; i++) connect(chain[i - 1], chain[i])
    })
    // Hand-placed items have no generated corridor node; they join the nearest point of the corridors.
    const attach = (n: number, position: LngLat): string | undefined => {
      if (n >= 0) return corridor(n)
      let best: string | undefined, bestGap = Infinity
      for (const id of walkable) {
        const gap = metresBetween(position, nodes.get(id)!)
        if (gap < bestGap) { best = id; bestGap = gap }
      }
      return best
    }
    floor.rooms.forEach((room) => {
      if (!room.ok) return
      const doorway = `doorway:${room.code}:${level}`, id = `room:${room.code}:${level}`
      indoorNode(doorway, place(room.d))
      const joined = attach(room.n, nodes.get(doorway)!)
      if (!joined) return
      indoorNode(id, place(room.c))
      connect(joined, doorway)
      connect(doorway, id)
    })
    for (const kind of ['stair', 'lift'] as const) {
      (kind === 'stair' ? floor.stairs : floor.lifts).forEach((item, i) => {
        const id = `${kind}:${buildingId}:${level}:${i}`
        indoorNode(id, place(item.c))
        const joined = attach(item.n, nodes.get(id)!)
        if (joined) connect(joined, id)
        verticals.push({ kind, id, buildingId, level, at: planToMetres(buildingId as BuildingCode, level, item.c) })
      })
    }
    floor.entrances.forEach((entrance, k) => {
      const id = `entry:${buildingId}:${level}:${k}`
      indoorNode(id, place(entrance.p))
      const joined = attach(entrance.n, nodes.get(id)!)
      if (joined) connect(joined, id)
      const outside = nearestWalkway(nodes.get(id)!)
      if (metresBetween(nodes.get(id)!, nodes.get(outside)!) > maxEntranceGap) return
      link(outside, id, buildingPenalty)
      link(id, outside, buildingPenalty)
      entrances.set(buildingId, [...entrances.get(buildingId) ?? [], id])
    })
  }
}

// Join each stair (and lift) to the one directly above or below it, matching the nearest
// pair of neighbouring floors that line up.
export interface VerticalLink { buildingId: string; kind: 'stair' | 'lift'; from: number; to: number; gap: number }
export const verticalLinks: VerticalLink[] = []
for (const buildingId of Object.keys(indoor)) {
  const levels = Object.keys(indoor[buildingId]).map(Number).sort((a, b) => a - b)
  for (const kind of ['stair', 'lift'] as const) {
    for (let k = 1; k < levels.length; k++) {
      const lower = verticals.filter((v) => v.buildingId === buildingId && v.kind === kind && v.level === levels[k - 1])
      const upper = verticals.filter((v) => v.buildingId === buildingId && v.kind === kind && v.level === levels[k])
      const nearest = (from: Vertical, among: Vertical[]) => among.map((other) => ({ other, gap: Math.hypot(from.at[0] - other.at[0], from.at[1] - other.at[1]) }))
        .sort((a, b) => a.gap - b.gap)[0]
      for (const a of lower) {
        const match = nearest(a, upper)
        if (!match || match.gap > stairMatchGap || nearest(match.other, lower)?.other !== a) continue
        const cost = floorCost[kind], way = kind === 'stair' ? 'stair' as const : undefined
        const flat = metresBetween(nodes.get(a.id)!, nodes.get(match.other.id)!) + cost
        adjacency.set(a.id, [...adjacency.get(a.id) ?? [], { id: match.other.id, cost: flat, kind: way }])
        adjacency.set(match.other.id, [...adjacency.get(match.other.id) ?? [], { id: a.id, cost: flat, kind: way }])
        verticalLinks.push({ buildingId, kind, from: levels[k - 1], to: levels[k], gap: match.gap })
      }
    }
  }
}

// Buildings with no derived entrance are reached at the end of a footpath that meets their
// wall or, failing that, the closest mapped path. Either way the route is labelled approximate.
export interface BuildingApproach { kind: 'entrance' | 'footpath-end' | 'closest-path'; nodes: string[] }
const approaches = new Map<string, BuildingApproach>()
const hubs = new Set<string>()
function distanceToRing(position: LngLat, ring: LngLat[]): number {
  const cosine = Math.cos(position[1] * Math.PI / 180)
  const local = ([x, y]: LngLat): [number, number] => [(x - position[0]) * metresPerDegree * cosine, (y - position[1]) * metresPerDegree]
  let best = Infinity
  for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = local(ring[i - 1]), [bx, by] = local(ring[i])
    const dx = bx - ax, dy = by - ay, lengthSquared = dx * dx + dy * dy
    const t = lengthSquared ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lengthSquared)) : 0
    best = Math.min(best, Math.hypot(ax + dx * t, ay + dy * t))
  }
  return best
}
const footprintRings = new Map<string, LngLat[][]>()
for (const feature of geographicFootprints.features) {
  const { campusId, kind } = feature.properties
  if (kind !== 'building' || campusId === 'F') continue
  footprintRings.set(campusId, [...footprintRings.get(campusId) ?? [], feature.geometry.coordinates[0] as LngLat[]])
}
for (const [buildingId, rings] of footprintRings) {
  if (entrances.has(buildingId)) { approaches.set(buildingId, { kind: 'entrance', nodes: entrances.get(buildingId)! }); continue }
  const scored = Object.keys(walkways.nodes).map((key) => {
    const node = `osm:${key}`
    return { node, distance: Math.min(...rings.map((ring) => distanceToRing(nodes.get(node)!, ring))) }
  }).sort((a, b) => a.distance - b.distance)
  const ends = scored.filter(({ node, distance }) => distance <= 15 && pathDegree.get(node) === 1 && !roadNodes.has(node))
  approaches.set(buildingId, ends.length
    ? { kind: 'footpath-end', nodes: ends.map(({ node }) => node) }
    : { kind: 'closest-path', nodes: [scored[0].node] })
}
// Separate start and finish hubs, so a route can never cut through a building between doors.
for (const [buildingId, { nodes: entrances }] of approaches) {
  const start = `from:feature:${buildingId}`, finish = `to:feature:${buildingId}`
  hubs.add(start); hubs.add(finish)
  adjacency.set(start, entrances.map((id) => ({ id, cost: 0 })))
  for (const id of entrances) adjacency.set(id, [...adjacency.get(id) ?? [], { id: finish, cost: 0 }])
}

export const buildingApproach = (featureId: string) => approaches.get(featureId)
export const approachHub = (featureId: string, role: 'from' | 'to') => approaches.has(featureId) ? `${role}:feature:${featureId}` : undefined

// A room on a floor with no way in (no entrance, and no stair or lift to a floor that has one)
// cannot be routed to; dropping its node lets the app say so instead of drawing a broken route.
{
  const reached = new Set<string>(['feature:parking-F'])
  const queue = ['feature:parking-F']
  while (queue.length) for (const { id } of adjacency.get(queue.pop()!) ?? []) if (!reached.has(id)) { reached.add(id); queue.push(id) }
  for (const id of [...nodes.keys()]) if (id.startsWith('room:') && !reached.has(id)) nodes.delete(id)
}

const stepFreeAvoid: ReadonlySet<string> = new Set(['steps', 'stair'])

export function campusWalk(from: string, to: string, stepFree = false): CampusWalk | undefined {
  if (!(nodes.has(from) || hubs.has(from)) || !(nodes.has(to) || hubs.has(to))) return
  const found = shortestPath(adjacency, from, to, stepFree ? stepFreeAvoid : undefined)
  if (!found) return
  const wayOf = (id: string) => id.startsWith('stair:') ? 'stair' as const : id.startsWith('lift:') ? 'lift' as const : null
  const steps = found.ids.flatMap((id) => nodes.has(id) ? [{ id, point: nodes.get(id)!, level: nodeLevel.get(id) ?? null, way: wayOf(id) }] : [])
    .filter(({ point, level }, i, all) => !i || point[0] !== all[i - 1].point[0] || point[1] !== all[i - 1].point[1] || level !== all[i - 1].level)
    // Building F's corridor has a node at every doorway; the ones the route merely passes along a straight line are dropped.
    .filter(({ id, point }, i, all) => {
      if (!id.startsWith('corridor:') || !i || i === all.length - 1) return true
      const [a, b] = [all[i - 1].point, all[i + 1].point]
      return Math.abs((point[0] - a[0]) * (b[1] - a[1]) - (point[1] - a[1]) * (b[0] - a[0])) > 1e-12
    })
  const points = steps.map(({ point }) => point)
  let metres = 0
  for (let i = 1; i < points.length; i++) {
    metres += metresBetween(points[i - 1], points[i])
    // Climbing a flight takes about as long as walking this far.
    const [a, b] = [steps[i - 1].level, steps[i].level]
    if (a !== null && b !== null && a !== b) metres += Math.abs(a - b) * 12
  }
  return { points, metres, levels: steps.map(({ level }) => level), ways: steps.map(({ way }) => way) }
}
