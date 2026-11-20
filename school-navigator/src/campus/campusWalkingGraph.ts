import { coveredBy } from '../builder/geometry'
import { shortestPath } from '../builder/shortestPath'
import { geographicFootprints, geographicPlaces, type LngLat } from './campusGeography'
import type { Point2 } from '../types/school'
import walkways from './campusWalkways.json'
import { activePaths } from './campusPaths'
import catwalks from './campusCatwalks.json'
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
  // A hidden path can leave nothing to join (nearestWalkway then finds none).
  if (!nodes.has(a) || !nodes.has(b)) return
  const cost = metresBetween(nodes.get(a)!, nodes.get(b)!) * weight
  adjacency.set(a, [...adjacency.get(a) ?? [], { id: b, cost, kind }])
  adjacency.set(b, [...adjacency.get(b) ?? [], { id: a, cost, kind }])
}

const pathDegree = new Map<string, number>()
const roadNodes = new Set<string>()
// Every mapped stretch of path, so an entrance can join the path at its nearest point, not just a node.
interface Segment { a: string; b: string; way: number; kind: keyof typeof surfaceCost }
const segments: Segment[] = []
for (const [id, position] of Object.entries(walkways.nodes)) nodes.set(`osm:${id}`, position as LngLat)
const hiddenWays = new Set(activePaths.hide)
;(walkways.ways as [keyof typeof surfaceCost, number[]][]).forEach(([kind, ids], way) => {
  if (hiddenWays.has(way)) return
  for (let i = 1; i < ids.length; i++) {
    connect(`osm:${ids[i - 1]}`, `osm:${ids[i]}`, surfaceCost[kind], kind === 'steps' ? 'steps' : undefined)
    segments.push({ a: `osm:${ids[i - 1]}`, b: `osm:${ids[i]}`, way, kind })
  }
  ids.forEach((id, i) => {
    const key = `osm:${id}`
    pathDegree.set(key, (pathDegree.get(key) ?? 0) + (i > 0 ? 1 : 0) + (i < ids.length - 1 ? 1 : 0))
    if (kind === 'road') roadNodes.add(key)
  })
})
function nearestWalkway(position: LngLat): string {
  let best = ''
  let bestDistance = Infinity
  for (const id of Object.keys(walkways.nodes)) {
    if (!adjacency.has(`osm:${id}`)) continue
    const distance = metresBetween(position, nodes.get(`osm:${id}`)!)
    if (distance < bestDistance) { best = `osm:${id}`; bestDistance = distance }
  }
  return best
}
// Up to `count` points on different nearby paths, nearest first.
function snapToWalkways(position: LngLat, reach: number, count: number) {
  const cosine = Math.cos(position[1] * Math.PI / 180)
  const local = ([x, y]: LngLat): [number, number] => [(x - position[0]) * metresPerDegree * cosine, (y - position[1]) * metresPerDegree]
  const best = new Map<number, { gap: number; segment: Segment; t: number }>()
  for (const segment of segments) {
    const [ax, ay] = local(nodes.get(segment.a)!), [bx, by] = local(nodes.get(segment.b)!)
    const dx = bx - ax, dy = by - ay, lengthSquared = dx * dx + dy * dy
    const t = lengthSquared ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lengthSquared)) : 0
    const gap = Math.hypot(ax + dx * t, ay + dy * t)
    const known = best.get(segment.way)
    if (gap <= reach && (!known || gap < known.gap)) best.set(segment.way, { gap, segment, t })
  }
  return [...best.values()].sort((p, q) => p.gap - q.gap).slice(0, count)
}

// Paths the admin drew join the mapped ones where they touch: both ends within a few metres of a path,
// and any vertex that sits on one. They then count as mapped paths for entrances to join too.
const adminJoinEnd = 8, adminJoinMid = 1.5
activePaths.add.forEach((path, k) => {
  const way = walkways.ways.length + k, ids = path.pts.map((point, i) => {
    const id = `adm:${k}:${i}`
    nodes.set(id, point)
    return id
  })
  const joins = ids.flatMap((id, i) => snapToWalkways(nodes.get(id)!, i === 0 || i === ids.length - 1 ? adminJoinEnd : adminJoinMid, 1).map((snap) => ({ id, snap, i })))
  for (const { id, snap, i } of joins) {
    const a = nodes.get(snap.segment.a)!, b = nodes.get(snap.segment.b)!, joinId = `admsnap:${k}:${i}`
    nodes.set(joinId, [a[0] + (b[0] - a[0]) * snap.t, a[1] + (b[1] - a[1]) * snap.t])
    const steps = snap.segment.kind === 'steps' ? 'steps' as const : undefined
    connect(joinId, snap.segment.a, surfaceCost[snap.segment.kind], steps)
    connect(joinId, snap.segment.b, surfaceCost[snap.segment.kind], steps)
    connect(joinId, id, surfaceCost[path.kind], path.kind === 'steps' ? 'steps' : undefined)
  }
  for (let i = 1; i < ids.length; i++) {
    connect(ids[i - 1], ids[i], surfaceCost[path.kind], path.kind === 'steps' ? 'steps' : undefined)
    segments.push({ a: ids[i - 1], b: ids[i], way, kind: path.kind })
  }
})

const nodeLevel = new Map<string, number>()
// Where an indoor node sits on its own floor plan (PDF points), for drawing a route on that plan.
const nodePlan = new Map<string, PlanPlace>()
const floorNode = (id: string, point: Point2) => { nodes.set(id, fGeographicPoint(point)); nodeLevel.set(id, 1); nodePlan.set(id, { buildingId: 'F', level: 1, p: point }) }
const doors = fThresholds.map((door) => ({ ...door, x: (door.left + door.right) / 2 }))
const right = fEntrances[1].point
const lower = fEntrances[0].point
// Match the mapped south sidewalk spur to the entrance marked on the F plan.
// The registration is approximate; the resulting route is a plan-based preview.
floorNode('feature:F', [1118, 811])
nodeLevel.delete('feature:F'); nodePlan.delete('feature:F')
connect('feature:parking-F', 'south-spur')
connect('south-spur', 'feature:F')

const spine = [lower[0], ...doors.map(({ x }) => x), right[0], 1118].sort((a, b) => a - b)
const corridorId = (x: number) => x === 1118 ? 'feature:F' : x === right[0] ? 'start:right' : `corridor:${x}`
for (const x of spine) floorNode(corridorId(x), [x, 811])
nodeLevel.delete('feature:F'); nodePlan.delete('feature:F')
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

export interface PlanPlace { buildingId: string; level: number; p: Point2 }
export interface CampusWalk { points: LngLat[]; metres: number; levels: (number | null)[]; ways: ('stair' | 'lift' | null)[]; plan: (PlanPlace | null)[] }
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
// Walking through a door costs this much extra (opening it, slowing down), so a route goes through a
// building only when that saves a real walk. Students do cut through buildings; this lets the graph.
const doorCost = 30
// A route stops this far inside a room's door.
const roomDepth = 2
export const maxEntranceGap = 90
// Entrances of different buildings this close on the same floor are one passage between them.
const passageGap = 30
// Walking over open ground to a path (rather than along a mapped one) is slightly slower.
const groundWeight = .25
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
const entryList: { id: string; buildingId: string; level: number; passage?: boolean }[] = []
for (const [buildingId, levels] of Object.entries(indoor)) {
  for (const [levelKey, floor] of Object.entries(levels)) {
    const level = Number(levelKey)
    const place = (point: Point2) => planToLngLat(buildingId as BuildingCode, level, point)
    const indoorNode = (id: string, plan: Point2) => { nodes.set(id, place(plan)); nodeLevel.set(id, level); nodePlan.set(id, { buildingId, level, p: plan }) }
    const corridor = (i: number) => `ix:${buildingId}:${level}:${i}`
    const walkable: string[] = []
    floor.nodes.forEach((point, i) => { indoorNode(corridor(i), point); walkable.push(corridor(i)) })
    floor.edges.forEach(([from, to, line], e) => {
      const chain = [corridor(from)]
      for (let i = 2; i < line.length - 2; i += 2) {
        const id = `iv:${buildingId}:${level}:${e}:${i}`
        indoorNode(id, [line[i], line[i + 1]])
        chain.push(id)
        walkable.push(id)
      }
      chain.push(corridor(to))
      for (let i = 1; i < chain.length; i++) connect(chain[i - 1], chain[i])
    })
    // Hand-placed items have no generated corridor node; they join the nearest point of the corridors.
    const attach = (n: number, position: LngLat, within = Infinity): string | undefined => {
      if (n >= 0) return corridor(n)
      let best: string | undefined, bestGap = within
      for (const id of walkable) {
        const gap = metresBetween(position, nodes.get(id)!)
        if (gap < bestGap) { best = id; bestGap = gap }
      }
      return best
    }
    // Hallways an admin drew: their ends (and any vertex that sits on a corridor) join the corridors.
    ;(floor.paths ?? []).forEach((line, p) => {
      const chain: string[] = []
      for (let i = 0; i + 1 < line.length; i += 2) {
        const id = `ih:${buildingId}:${level}:${p}:${i / 2}`
        indoorNode(id, [line[i], line[i + 1]])
        chain.push(id)
      }
      for (let i = 1; i < chain.length; i++) connect(chain[i - 1], chain[i])
      chain.forEach((id, i) => {
        const joined = attach(-1, nodes.get(id)!, i === 0 || i === chain.length - 1 ? 10 : 1.5)
        if (joined) connect(joined, id)
      })
      walkable.push(...chain)
    })
    // A route ends (or starts) a short way inside the room's door, not at the middle of the room.
    const [o, u] = [planToMetres(buildingId as BuildingCode, level, [0, 0]), planToMetres(buildingId as BuildingCode, level, [10, 0])]
    const metresPerPoint = Math.hypot(u[0] - o[0], u[1] - o[1]) / 10 || .1
    floor.rooms.forEach((room) => {
      if (!room.ok) return
      const doorway = `doorway:${room.code}:${level}`, id = `room:${room.code}:${level}`
      indoorNode(doorway, room.d)
      const joined = attach(room.n, nodes.get(doorway)!)
      if (!joined) return
      const toCentre: Point2 = [room.c[0] - room.d[0], room.c[1] - room.d[1]], reach = Math.hypot(toCentre[0], toCentre[1])
      const inside = Math.min(reach, roomDepth / metresPerPoint) / (reach || 1)
      indoorNode(id, [room.d[0] + toCentre[0] * inside, room.d[1] + toCentre[1] * inside])
      connect(joined, doorway)
      connect(doorway, id)
    })
    for (const kind of ['stair', 'lift'] as const) {
      (kind === 'stair' ? floor.stairs : floor.lifts).forEach((item, i) => {
        const id = `${kind}:${buildingId}:${level}:${i}`
        indoorNode(id, item.c)
        const joined = attach(item.n, nodes.get(id)!)
        if (joined) connect(joined, id)
        verticals.push({ kind, id, buildingId, level, at: planToMetres(buildingId as BuildingCode, level, item.c) })
      })
    }
    floor.entrances.forEach((entrance, k) => {
      const id = `entry:${buildingId}:${level}:${k}`
      indoorNode(id, entrance.p)
      const joined = attach(entrance.n, nodes.get(id)!)
      if (joined) connect(joined, id)
      // An arrow to a neighbouring building (k) is a passage between the two, not a door to the street.
      if (entrance.k) { entryList.push({ id, buildingId, level, passage: true }); return }
      // Join up to three nearby paths at the closest point of each, so the entrance is reachable from
      // whichever side is quickest, and not only from one node that may lie around a corner.
      const snaps = snapToWalkways(nodes.get(id)!, maxEntranceGap, 3)
      if (!snaps.length) return
      snaps.forEach((snap, n) => {
        const a = nodes.get(snap.segment.a)!, b = nodes.get(snap.segment.b)!
        const snapId = `snap:${id}:${n}`
        nodes.set(snapId, [a[0] + (b[0] - a[0]) * snap.t, a[1] + (b[1] - a[1]) * snap.t])
        const steps = snap.segment.kind === 'steps' ? 'steps' as const : undefined
        connect(snapId, snap.segment.a, surfaceCost[snap.segment.kind], steps)
        connect(snapId, snap.segment.b, surfaceCost[snap.segment.kind], steps)
        const crossing = doorCost + Math.max(0, snap.gap - 6) * groundWeight
        link(snapId, id, crossing)
        link(id, snapId, crossing)
      })
      entrances.set(buildingId, [...entrances.get(buildingId) ?? [], id])
      entryList.push({ id, buildingId, level })
    })
  }
}

// Passages between buildings: doors of two buildings that meet (A and J, H and N) are one way through, and
// so is an arrow one plan draws to the next building ("K University Centre"): that joins the nearest
// entrance or arrow of another building on the same floor within linkGap.
export const passages: { from: string; to: string; metres: number }[] = []
const linkGap = 50
const linked = new Set<string>()
// Covered walkways between buildings (campusCatwalks.json, found by scripts/findCatwalks.mjs from thin strips
// of the footprints). Where a plan's link or door lies near one end and the other building's near the other,
// the way between them runs along the walkway, not straight across open ground.
const walkwayJoined = new Set<string>()
catwalks.forEach((walk, w) => {
  const reach = (list: typeof entryList, level: number, at: LngLat, within: number) => list.filter((e) => e.level === level)
    .map((e) => ({ e, m: metresBetween(nodes.get(e.id)!, at) })).filter(({ m }) => m <= within).sort((p, q) => p.m - q.m)[0]?.e
  const levels = new Set(entryList.filter((e) => e.buildingId === walk.building).map((e) => e.level))
  for (const level of levels) {
    const a = reach(entryList.filter((e) => e.buildingId === walk.building), level, walk.from as LngLat, 20)
    const b = reach(entryList.filter((e) => e.buildingId === walk.reaches), level, walk.to as LngLat, 35)
    if (!a || !b) continue
    const [w0, w1] = [`walkway:${w}:${level}:0`, `walkway:${w}:${level}:1`]
    nodes.set(w0, walk.from as LngLat); nodes.set(w1, walk.to as LngLat)
    for (const [id, source] of [[w0, a.id], [w1, b.id]] as const) { nodeLevel.set(id, level); nodePlan.set(id, nodePlan.get(source)!) }
    connect(a.id, w0); connect(w0, w1); connect(w1, b.id)
    walkwayJoined.add(`${a.buildingId}|${b.buildingId}|${level}`); walkwayJoined.add(`${b.buildingId}|${a.buildingId}|${level}`)
    passages.push({ from: a.id, to: b.id, metres: metresBetween(nodes.get(a.id)!, walk.from as LngLat) + walk.length + metresBetween(walk.to as LngLat, nodes.get(b.id)!) })
  }
})
const straight = (a: typeof entryList[number], b: typeof entryList[number]) => !walkwayJoined.has(`${a.buildingId}|${b.buildingId}|${a.level}`)
for (let i = 0; i < entryList.length; i++) {
  for (let j = i + 1; j < entryList.length; j++) {
    const [a, b] = [entryList[i], entryList[j]]
    if (a.buildingId === b.buildingId || a.level !== b.level || !straight(a, b)) continue
    const metres = metresBetween(nodes.get(a.id)!, nodes.get(b.id)!)
    if (metres > passageGap) continue
    connect(a.id, b.id)
    linked.add(`${a.id}|${b.id}`)
    passages.push({ from: a.id, to: b.id, metres })
  }
}
for (const a of entryList.filter((entry) => entry.passage)) {
  const near = entryList.filter((b) => b.buildingId !== a.buildingId && b.level === a.level && straight(a, b))
    .map((b) => ({ b, metres: metresBetween(nodes.get(a.id)!, nodes.get(b.id)!) })).filter(({ metres }) => metres <= linkGap).sort((p, q) => p.metres - q.metres)[0]
  if (!near || linked.has(`${a.id}|${near.b.id}`) || linked.has(`${near.b.id}|${a.id}`)) continue
  connect(a.id, near.b.id)
  linked.add(`${a.id}|${near.b.id}`)
  passages.push({ from: a.id, to: near.b.id, metres: near.metres })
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
  const steps = found.ids.flatMap((id) => nodes.has(id) ? [{ id, point: nodes.get(id)!, level: nodeLevel.get(id) ?? null, way: wayOf(id), plan: nodePlan.get(id) ?? null }] : [])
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
  return { points, metres, levels: steps.map(({ level }) => level), ways: steps.map(({ way }) => way), plan: steps.map(({ plan }) => plan) }
}
