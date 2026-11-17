import type { Floor, NavigationNode, School } from '../types/school'
import { along, contains, coveredBy, distance, EPSILON, intersections, project } from './geometry'

export type RouteResult =
  | { status: 'found'; nodes: NavigationNode[]; distance: number }
  | { status: 'arrived' | 'unreachable' | 'invalid'; message: string }

export function connectionProblem(floor: Floor, from: NavigationNode, to: NavigationNode): string | null {
  if (from.id === to.id || distance(from.position, to.position) < EPSILON) return 'Choose two different route points.'
  if (from.floorId !== floor.id || to.floorId !== floor.id) return 'This proof of concept supports one floor only.'
  const validPoint = (node: NavigationNode) => {
    if (node.kind === 'room') return floor.rooms.some((room) => room.id === node.refId && contains(node.position, room.boundary.points))
    if (node.kind === 'corridor') return floor.walkableSpaces.some((space) => space.id === node.refId && contains(node.position, space.boundary))
    if (node.kind === 'door') return floor.doors.some((door) => door.id === node.refId && distance(node.position, door.position) < EPSILON)
    if (node.kind === 'entrance') return floor.entrances.some((entrance) => entrance.id === node.refId && distance(node.position, entrance.position) < EPSILON)
    return false
  }
  if (!validPoint(from) || !validPoint(to)) return 'A route point is outside its map feature.'
  const roomNode = from.kind === 'room' ? from : to.kind === 'room' ? to : null
  let polygons = floor.walkableSpaces.map((space) => space.boundary)
  if (roomNode) {
    const doorNode = roomNode === from ? to : from
    const door = floor.doors.find((item) => item.id === doorNode.refId)
    const room = floor.rooms.find((item) => item.id === roomNode.refId)
    if (doorNode.kind !== 'door' || door?.kind !== 'room' || door.roomId !== roomNode.refId || !room) {
      return 'Connect a room through its own door, not directly through a wall.'
    }
    polygons = [room.boundary.points]
  }
  if (!coveredBy(from.position, to.position, polygons)) {
    return 'This connection leaves the corridor or room. Add route points around the bend.'
  }
  for (const wall of floor.walls) {
    const hits = intersections(from.position, to.position, wall.start, wall.end)
    const probes = hits.length > 1 ? [...hits, (hits[0] + hits[1]) / 2] : hits
    for (const t of probes) {
      const point = along(from.position, to.position, t)
      const opening = floor.doors.some((door) => door.wallId === wall.id &&
        distance(door.position, project(wall.start, wall.end, door.position)) < EPSILON &&
        distance(point, door.position) < door.width / 2 - EPSILON)
      if (!opening) return 'This connection crosses a wall without a door.'
    }
  }
  return null
}

export function findRoute(school: School, startId: string, endId: string): RouteResult {
  const nodes = new Map(school.navigation.nodes.map((node) => [node.id, node]))
  const start = nodes.get(startId)
  const end = nodes.get(endId)
  if (!start || !end) return { status: 'invalid', message: 'Choose a starting point and a destination.' }
  if (school.buildings.length !== 1 || school.buildings[0].floors.length !== 1 || start.floorId !== end.floorId) {
    return { status: 'invalid', message: 'Navigation in this proof of concept supports one building and one floor.' }
  }
  if (startId === endId) return { status: 'arrived', message: 'You are already at your destination.' }
  const floor = school.buildings[0].floors[0]
  const adjacency = new Map<string, Array<{ id: string; cost: number }>>()
  for (const edge of school.navigation.edges) {
    const from = nodes.get(edge.fromNodeId)
    const to = nodes.get(edge.toNodeId)
    if (!from || !to || edge.kind === 'stair' || connectionProblem(floor, from, to)) continue
    const cost = distance(from.position, to.position) * school.coordinateSystem.scale
    adjacency.set(from.id, [...(adjacency.get(from.id) ?? []), { id: to.id, cost }])
    adjacency.set(to.id, [...(adjacency.get(to.id) ?? []), { id: from.id, cost }])
  }
  const costs = new Map<string, number>([[startId, 0]])
  const previous = new Map<string, string>()
  const remaining = new Set(nodes.keys())
  while (remaining.size) {
    let current: string | undefined
    let best = Infinity
    for (const id of remaining) {
      const cost = costs.get(id) ?? Infinity
      if (cost < best) { best = cost; current = id }
    }
    if (!current) break
    remaining.delete(current)
    if (current === endId) {
      const path = [end]
      let cursor = endId
      while (cursor !== startId) {
        cursor = previous.get(cursor)!
        path.unshift(nodes.get(cursor)!)
      }
      return { status: 'found', nodes: path, distance: best }
    }
    for (const neighbor of adjacency.get(current) ?? []) {
      if (best + neighbor.cost < (costs.get(neighbor.id) ?? Infinity)) {
        costs.set(neighbor.id, best + neighbor.cost)
        previous.set(neighbor.id, current)
      }
    }
  }
  return { status: 'unreachable', message: 'No route available. The admin must connect this destination through doors and corridors.' }
}

export function nodeLabel(school: School, node: NavigationNode): string {
  const floor = school.buildings.flatMap((building) => building.floors).find((item) => item.id === node.floorId)
  if (!floor) return 'Unknown route point'
  const room = floor.rooms.find((item) => item.id === node.refId)
  if (room) return `${room.number} - ${room.name}`
  const entrance = floor.entrances.find((item) => item.id === node.refId)
  if (entrance) return entrance.name
  const door = floor.doors.find((item) => item.id === node.refId)
  if (door?.kind === 'room') {
    const destination = floor.rooms.find((item) => item.id === door.roomId)
    return `Door to ${destination?.name ?? 'room'}`
  }
  return floor.walkableSpaces.find((item) => item.id === node.refId)?.name ?? 'Door'
}

export function instructionSegments(nodes: NavigationNode[]): Array<{ from: NavigationNode; to: NavigationNode }> {
  const stops = nodes.filter((node, index) => {
    const previous = nodes[index - 1]
    const next = nodes[index + 1]
    if (!previous || !next || node.kind !== 'corridor' || next.kind !== 'corridor' || node.refId !== next.refId) return true
    const a = [node.position[0] - previous.position[0], node.position[1] - previous.position[1]]
    const b = [next.position[0] - node.position[0], next.position[1] - node.position[1]]
    const straight = Math.abs(a[0] * b[1] - a[1] * b[0]) < EPSILON && a[0] * b[0] + a[1] * b[1] > 0
    return !straight
  })
  return stops.slice(1).map((to, index) => ({ from: stops[index], to }))
}
