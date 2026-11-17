import { createStableId, DEFAULT_DOOR_WIDTH, DEFAULT_WALL_HEIGHT, DEFAULT_WALL_THICKNESS, rectangleGeometry } from '../editor/planDraft'
import { validateSchoolMap } from '../map/validateSchoolMap'
import type { Floor, NavigationNode, Point2, School, Wall } from '../types/school'
import { bounds, contains, distance, EPSILON, project, rectanglesOverlap, sides } from './geometry'
import { connectionProblem } from './routing'

export type Feature = { kind: 'room' | 'corridor' | 'door' | 'entrance' | 'node' | 'edge'; id: string }
export type EditResult = { ok: true; school: School } | { ok: false; message: string }
const fail = (message: string): EditResult => ({ ok: false, message })
const success = (school: School): EditResult => ({ ok: true, school })

export function createBlankMap(id = createStableId('school')): School {
  return {
    id, name: 'My school', description: 'Manually authored schematic. Check dimensions and routes on site before relying on it.',
    formatVersion: 1,
    coordinateSystem: { units: 'metres', scale: 1, xAxis: 'east', zAxis: 'north', elevationDatum: 'building-ground' },
    buildings: [{
      id: `${id}-building`, name: 'Main building', width: 40, depth: 28,
      floors: [{
        id: `${id}-floor`, name: 'Ground floor', level: 1, elevation: 0, width: 40, depth: 28,
        rooms: [], walls: [], doors: [], entrances: [], staircases: [], walkableSpaces: [],
      }],
    }],
    navigation: { nodes: [], edges: [] },
  }
}

export function builderProblem(school: School): string | null {
  if (school.buildings.length !== 1 || school.buildings[0].floors.length !== 1) {
    return 'The manual builder supports one building and one floor. Create a new blank map; use Legacy tools for existing multi-floor maps.'
  }
  const floor = school.buildings[0].floors[0]
  const rectangular = (points: Point2[]) => {
    const box = bounds(points)
    return points.length === 4 && points.every(([x, z]) =>
      (Math.abs(x - box.minX) < EPSILON || Math.abs(x - box.maxX) < EPSILON) &&
      (Math.abs(z - box.minZ) < EPSILON || Math.abs(z - box.maxZ) < EPSILON))
  }
  if (school.coordinateSystem.scale !== 1 || floor.staircases.length ||
    floor.rooms.some((room) => !rectangular(room.boundary.points)) ||
    floor.walkableSpaces.some((space) => !rectangular(space.boundary))) {
    return 'This editor requires metre-scale rectangular rooms and corridors without stairs. Open this map in Legacy tools.'
  }
  return null
}

function withFloor(school: School, floor: Floor): School {
  return { ...school, buildings: [{ ...school.buildings[0], floors: [floor] }] }
}

function node(floor: Floor, kind: NavigationNode['kind'], refId: string, position: Point2): NavigationNode {
  return { id: createStableId('node'), kind, refId, position, floorId: floor.id }
}

export function addArea(school: School, kind: 'room' | 'corridor', a: Point2, b: Point2): EditResult {
  const problem = builderProblem(school)
  if (problem) return fail(problem)
  const floor = school.buildings[0].floors[0]
  if (![...a, ...b].every(Number.isFinite)) return fail('Coordinates must be finite numbers.')
  const geometry = rectangleGeometry(a, b)
  if (!geometry || geometry.width < 1 || geometry.depth < 1) return fail('Draw an area at least 1 metre on each side.')
  if (geometry.points.some(([x, z]) => Math.abs(x) > floor.width / 2 || Math.abs(z) > floor.depth / 2)) {
    return fail('Keep the area inside the floor boundary.')
  }
  const occupied = [
    ...floor.rooms.map((room) => room.boundary.points),
    ...(kind === 'room' ? floor.walkableSpaces.map((space) => space.boundary) : []),
  ]
  if (occupied.some((polygon) => rectanglesOverlap(geometry.points, polygon))) {
    return fail('Rooms cannot overlap rooms or corridors. Shared edges are allowed.')
  }
  const id = createStableId(kind)
  if (kind === 'corridor') {
    return success(withFloor(school, { ...floor, walkableSpaces: [...floor.walkableSpaces, {
      id, name: `Corridor ${floor.walkableSpaces.length + 1}`, kind: 'corridor', boundary: geometry.points,
    }] }))
  }
  const room = {
    id, name: `Room ${floor.rooms.length + 1}`, number: String(floor.rooms.length + 1), category: 'Room',
    position: geometry.position, width: geometry.width, depth: geometry.depth,
    boundary: { id: createStableId('boundary'), points: geometry.points },
  }
  const walls: Wall[] = sides(geometry.points).map(([start, end], index) => ({
    id: `${id}-wall-${index}`, start, end, height: DEFAULT_WALL_HEIGHT, thickness: DEFAULT_WALL_THICKNESS, kind: 'partition',
  }))
  return success({
    ...withFloor(school, { ...floor, rooms: [...floor.rooms, room], walls: [...floor.walls, ...walls] }),
    navigation: { ...school.navigation, nodes: [...school.navigation.nodes, node(floor, 'room', id, room.position)] },
  })
}

export function addMapDoor(school: School, point: Point2, kind: 'door' | 'entrance'): EditResult {
  const floor = school.buildings[0].floors[0]
  const candidates = kind === 'door'
    ? floor.rooms.flatMap((room) => sides(room.boundary.points).map(([a, b]) => ({ a, b, roomId: room.id })))
    : floor.walkableSpaces.flatMap((space) => sides(space.boundary).map(([a, b]) => ({ a, b, roomId: '' })))
  const closest = candidates.map((candidate) => ({ ...candidate, point: project(candidate.a, candidate.b, point) }))
    .filter((candidate) => distance(candidate.point, point) <= 0.6)
    .sort((a, b) => distance(a.point, point) - distance(b.point, point))[0]
  if (!closest) return fail(kind === 'door' ? 'Click a room edge next to a corridor.' : 'Click an outside edge of a corridor.')
  const position = closest.point
  const width = DEFAULT_DOOR_WIDTH
  if (distance(position, closest.a) < width / 2 + 0.1 || distance(position, closest.b) < width / 2 + 0.1) {
    return fail('Place the door away from corners so the entire opening fits.')
  }
  if (floor.doors.some((door) => distance(position, door.position) < (door.width + width) / 2)) {
    return fail('There is already a door at this position.')
  }
  if (kind === 'door' && !floor.walkableSpaces.some((space) => contains(position, space.boundary))) {
    return fail('A room door must touch a corridor. Draw the corridor up to the room edge first.')
  }
  if (kind === 'entrance') {
    const dx = closest.b[0] - closest.a[0]
    const dz = closest.b[1] - closest.a[1]
    const length = Math.hypot(dx, dz)
    const probes: Point2[] = [[position[0] - dz / length * 0.05, position[1] + dx / length * 0.05],
      [position[0] + dz / length * 0.05, position[1] - dx / length * 0.05]]
    if (probes.every((probe) => floor.walkableSpaces.some((space) => contains(probe, space.boundary))) ||
      floor.rooms.some((room) => contains(position, room.boundary.points))) {
      return fail('An entrance must be on an outside corridor edge, not inside a room or corridor junction.')
    }
  }
  let wall = floor.walls.find((item) =>
    distance(position, project(item.start, item.end, position)) < EPSILON &&
    distance(closest.a, project(item.start, item.end, closest.a)) < EPSILON &&
    distance(closest.b, project(item.start, item.end, closest.b)) < EPSILON)
  if (!wall && kind === 'door') return fail('This room edge has no wall. Use a map drawn in the manual builder.')
  let nextFloor = floor
  if (!wall) {
    wall = { id: createStableId('wall'), start: closest.a, end: closest.b, height: DEFAULT_WALL_HEIGHT, thickness: DEFAULT_WALL_THICKNESS, kind: 'exterior' }
    nextFloor = { ...floor, walls: [...floor.walls, wall] }
  }
  const doorId = createStableId('door')
  if (kind === 'entrance') {
    const entranceId = createStableId('entrance')
    const entrance = {
      id: entranceId, name: `Entrance ${floor.entrances.length + 1}`, position, width, depth: 1,
      facing: 'south' as const, doorId,
    }
    return success({
      ...withFloor(school, { ...nextFloor,
        doors: [...floor.doors, { id: doorId, kind: 'entrance', wallId: wall.id, position, width }],
        entrances: [...floor.entrances, entrance],
      }),
      navigation: { ...school.navigation, nodes: [...school.navigation.nodes, node(floor, 'entrance', entranceId, position)] },
    })
  }
  const next = withFloor(school, { ...nextFloor,
    doors: [...floor.doors, { id: doorId, kind: 'room', roomId: closest.roomId, wallId: wall.id, position, width }],
  })
  const doorNode = node(floor, 'door', doorId, position)
  const roomNode = next.navigation.nodes.find((item) => item.kind === 'room' && item.refId === closest.roomId)
  if (!roomNode) return fail('The room is missing its route point. Use a room drawn in this builder.')
  next.navigation = { ...next.navigation, nodes: [...next.navigation.nodes, doorNode] }
  return connectNodes(next, roomNode.id, doorNode.id)
}

export function addWaypoint(school: School, point: Point2): EditResult {
  const floor = school.buildings[0].floors[0]
  const space = floor.walkableSpaces.find((item) => contains(point, item.boundary))
  if (!space || floor.rooms.some((room) => contains(point, room.boundary.points))) return fail('Place route points inside a corridor, away from room boundaries.')
  if (school.navigation.nodes.some((item) => distance(item.position, point) < 0.3)) return fail('A route point already exists here.')
  return success({ ...school, navigation: { ...school.navigation, nodes: [...school.navigation.nodes, node(floor, 'corridor', space.id, point)] } })
}

export function connectNodes(school: School, fromId: string, toId: string): EditResult {
  const from = school.navigation.nodes.find((item) => item.id === fromId)
  const to = school.navigation.nodes.find((item) => item.id === toId)
  if (!from || !to) return fail('Select two existing route points.')
  if (school.navigation.edges.some((edge) =>
    (edge.fromNodeId === fromId && edge.toNodeId === toId) || (edge.fromNodeId === toId && edge.toNodeId === fromId))) {
    return fail('These points are already connected.')
  }
  const problem = connectionProblem(school.buildings[0].floors[0], from, to)
  if (problem) return fail(problem)
  const kind = (from.kind === 'door') !== (to.kind === 'door') ? 'door' : 'walk'
  return success({ ...school, navigation: { ...school.navigation, edges: [...school.navigation.edges, {
    id: createStableId('edge'), fromNodeId: from.id, toNodeId: to.id, kind,
  }] } })
}

export function renameFeature(school: School, feature: Feature, name: string, number?: string): EditResult {
  if (!name.trim() || (feature.kind === 'room' && !number?.trim())) return fail('Enter a name and, for a room, a room number.')
  const floor = school.buildings[0].floors[0]
  return success(withFloor(school, {
    ...floor,
    rooms: floor.rooms.map((room) => room.id === feature.id ? { ...room, name: name.trim(), number: number!.trim() } : room),
    entrances: floor.entrances.map((entrance) => entrance.id === feature.id ? { ...entrance, name: name.trim() } : entrance),
    walkableSpaces: floor.walkableSpaces.map((space) => space.id === feature.id ? { ...space, name: name.trim() } : space),
  }))
}

export function deleteFeature(school: School, feature: Feature): EditResult {
  const floor = school.buildings[0].floors[0]
  if (feature.kind === 'edge') return success({ ...school, navigation: {
    ...school.navigation, edges: school.navigation.edges.filter((edge) => edge.id !== feature.id),
  } })
  if (feature.kind === 'node') {
    const target = school.navigation.nodes.find((item) => item.id === feature.id)
    if (target?.kind !== 'corridor') return fail('Delete the room, door or entrance instead of its route point.')
  }
  const removed = new Set([feature.id])
  if (feature.kind === 'room') {
    const room = floor.rooms.find((item) => item.id === feature.id)
    if (!room) return fail('That room no longer exists.')
    floor.walls.filter((wall) => sides(room.boundary.points).some(([a, b]) =>
      (distance(wall.start, a) < EPSILON && distance(wall.end, b) < EPSILON) ||
      (distance(wall.start, b) < EPSILON && distance(wall.end, a) < EPSILON)))
      .filter((wall) => wall.id.startsWith(`${room.id}-wall-`) ||
        !floor.rooms.some((other) => other.id !== room.id && sides(other.boundary.points).some(([a, b]) =>
          distance(wall.start, project(a, b, wall.start)) < EPSILON && distance(wall.end, project(a, b, wall.end)) < EPSILON)))
      .filter((wall) => !floor.doors.some((door) => door.wallId === wall.id && (door.kind !== 'room' || door.roomId !== room.id)))
      .forEach((wall) => removed.add(wall.id))
    floor.doors.filter((door) => door.kind === 'room' && door.roomId === room.id).forEach((door) => removed.add(door.id))
  }
  if (feature.kind === 'entrance') {
    const entrance = floor.entrances.find((item) => item.id === feature.id)
    if (entrance) removed.add(entrance.doorId)
  }
  if (feature.kind === 'corridor') {
    const remaining = floor.walkableSpaces.filter((space) => space.id !== feature.id)
    for (const entrance of floor.entrances) {
      if (!remaining.some((space) => contains(entrance.position, space.boundary))) {
        removed.add(entrance.id)
        removed.add(entrance.doorId)
      }
    }
  }
  for (const door of floor.doors) {
    if (door.kind === 'entrance' && removed.has(door.id) &&
      !floor.doors.some((other) => other.wallId === door.wallId && !removed.has(other.id))) {
      const wall = floor.walls.find((item) => item.id === door.wallId)
      if (wall?.kind === 'exterior') removed.add(wall.id)
    }
  }
  floor.doors.filter((door) => removed.has(door.wallId)).forEach((door) => removed.add(door.id))
  floor.entrances.filter((entrance) => removed.has(entrance.doorId)).forEach((entrance) => removed.add(entrance.id))
  const nodes = school.navigation.nodes.filter((item) => !removed.has(item.id) && !removed.has(item.refId))
  const nodeIds = new Set(nodes.map((item) => item.id))
  const nextFloor = {
    ...floor, rooms: floor.rooms.filter((room) => !removed.has(room.id)),
    walls: floor.walls.filter((wall) => !removed.has(wall.id)),
    doors: floor.doors.filter((door) => !removed.has(door.id)),
    entrances: floor.entrances.filter((entrance) => !removed.has(entrance.id)),
    walkableSpaces: floor.walkableSpaces.filter((space) => !removed.has(space.id)),
  }
  const next = { ...withFloor(school, nextFloor), navigation: {
    nodes, edges: school.navigation.edges.filter((edge) => nodeIds.has(edge.fromNodeId) && nodeIds.has(edge.toNodeId)),
  } }
  const issues = validateSchoolMap(next)
  return issues.length ? fail(issues[0].message) : success(next)
}
