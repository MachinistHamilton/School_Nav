import type { Door, Entrance, Point2, Room, Staircase, WalkableSpace, Wall } from '../types/school'
import {
  DEFAULT_DOOR_WIDTH,
  DEFAULT_WALL_HEIGHT,
  DEFAULT_WALL_THICKNESS,
  MIN_FEATURE_SIZE,
  rectangleGeometry,
  type FloorPlanSheet,
} from './planDraft'

export type AnnotationKind = 'wall' | 'room' | 'door' | 'entrance' | 'staircase' | 'walkable'

export interface AnnotationRef {
  kind: AnnotationKind
  id: string
}

export interface AnnotationIds {
  wall?: string
  room?: string
  boundary?: string
  door?: string
  entrance?: string
  entranceDoor?: string
  staircase?: string
  walkable?: string
}

const SNAP_TOLERANCE = 0.25
const WALL_ATTACH_DISTANCE = 0.5

export function planVertices(floor: FloorPlanSheet): Point2[] {
  return [
    ...floor.walls.flatMap((wall) => [wall.start, wall.end]),
    ...floor.rooms.flatMap((room) => room.boundary.points),
    ...floor.doors.map((door) => door.position),
    ...floor.entrances.map((entrance) => entrance.position),
    ...floor.staircases.flatMap((staircase) => rectangleCorners(staircase.position, staircase.width, staircase.depth)),
    ...floor.walkableSpaces.flatMap((space) => space.boundary),
  ]
}

export function snapPlanPoint(point: Point2, vertices: readonly Point2[], tolerance = SNAP_TOLERANCE): Point2 {
  let best = point
  let bestDistance = tolerance
  for (const vertex of vertices) {
    const distance = Math.hypot(vertex[0] - point[0], vertex[1] - point[1])
    if (distance <= bestDistance) {
      best = vertex
      bestDistance = distance
    }
  }
  return best
}

export function constrainToAxis(origin: Point2, point: Point2): Point2 {
  return Math.abs(point[0] - origin[0]) >= Math.abs(point[1] - origin[1])
    ? [point[0], origin[1]]
    : [origin[0], point[1]]
}

export function addWall(floor: FloorPlanSheet, start: Point2, end: Point2, id: string): FloorPlanSheet | { error: string } {
  if (Math.hypot(end[0] - start[0], end[1] - start[1]) < MIN_FEATURE_SIZE) {
    return { error: 'That wall is shorter than 0.2 m. Draw a longer segment.' }
  }
  const wall: Wall = {
    id,
    start,
    end,
    height: DEFAULT_WALL_HEIGHT,
    thickness: DEFAULT_WALL_THICKNESS,
    kind: 'partition',
  }
  return { ...floor, walls: [...floor.walls, wall] }
}

export function addRoom(floor: FloorPlanSheet, cornerA: Point2, cornerB: Point2, ids: AnnotationIds): FloorPlanSheet | { error: string } {
  const geometry = rectangleGeometry(cornerA, cornerB)
  if (!geometry || !ids.room || !ids.boundary) return { error: 'A room must be at least 0.2 m on each side.' }
  const room: Room = {
    id: ids.room,
    number: String(floor.rooms.length + 1),
    name: `Room ${floor.rooms.length + 1}`,
    category: 'Unassigned',
    position: geometry.position,
    width: geometry.width,
    depth: geometry.depth,
    boundary: { id: ids.boundary, points: geometry.points },
  }
  return { ...floor, rooms: [...floor.rooms, room] }
}

export function addDoor(floor: FloorPlanSheet, point: Point2, id: string): FloorPlanSheet | { error: string } {
  const nearest = nearestWall(floor.walls, point, WALL_ATTACH_DISTANCE)
  if (!nearest) return { error: 'Doors snap to a wall. Draw the wall first, then click within 0.5 m of it.' }
  const room = floor.rooms.find((item) => contains(item, nearest.point))
  const door: Door = room
    ? { id, kind: 'room', wallId: nearest.wall.id, roomId: room.id, position: nearest.point, width: DEFAULT_DOOR_WIDTH }
    : { id, kind: 'entrance', wallId: nearest.wall.id, position: nearest.point, width: DEFAULT_DOOR_WIDTH }
  return { ...floor, doors: [...floor.doors, door] }
}

export function addEntrance(floor: FloorPlanSheet, point: Point2, ids: AnnotationIds): FloorPlanSheet | { error: string } {
  if (!ids.entrance || !ids.entranceDoor) return { error: 'Entrance id is missing.' }
  const nearest = nearestWall(floor.walls, point, WALL_ATTACH_DISTANCE)
  const position = nearest?.point ?? point
  const door: Door = {
    id: ids.entranceDoor,
    kind: 'entrance',
    wallId: nearest?.wall.id ?? '',
    position,
    width: 2,
  }
  if (!nearest) {
    return { error: 'Entrances need a nearby wall so the opening has a real position.' }
  }
  const entrance: Entrance = {
    id: ids.entrance,
    name: `Entrance ${floor.entrances.length + 1}`,
    position,
    width: 2,
    depth: 1,
    facing: facingForWall(nearest.wall),
    doorId: door.id,
  }
  return { ...floor, doors: [...floor.doors, door], entrances: [...floor.entrances, entrance] }
}

export function addStaircase(floor: FloorPlanSheet, cornerA: Point2, cornerB: Point2, id: string): FloorPlanSheet | { error: string } {
  const geometry = rectangleGeometry(cornerA, cornerB)
  if (!geometry) return { error: 'A staircase must be at least 0.2 m on each side.' }
  const staircase: Staircase = {
    id,
    name: `Stairs ${floor.staircases.length + 1}`,
    position: geometry.position,
    width: geometry.width,
    depth: geometry.depth,
    steps: 16,
    connectsToFloorId: '',
    connectsToStaircaseId: '',
  }
  return { ...floor, staircases: [...floor.staircases, staircase] }
}

export function addWalkable(floor: FloorPlanSheet, cornerA: Point2, cornerB: Point2, id: string): FloorPlanSheet | { error: string } {
  const geometry = rectangleGeometry(cornerA, cornerB)
  if (!geometry) return { error: 'A corridor must be at least 0.2 m on each side.' }
  const space: WalkableSpace = {
    id,
    name: `Corridor ${floor.walkableSpaces.length + 1}`,
    kind: 'corridor',
    boundary: geometry.points,
  }
  return { ...floor, walkableSpaces: [...floor.walkableSpaces, space] }
}

export function deleteAnnotation(floor: FloorPlanSheet, selection: AnnotationRef): FloorPlanSheet {
  if (selection.kind === 'wall') {
    const doors = floor.doors.filter((door) => door.wallId !== selection.id)
    const removedDoorIds = new Set(floor.doors.filter((door) => door.wallId === selection.id).map((door) => door.id))
    return {
      ...floor,
      walls: floor.walls.filter((wall) => wall.id !== selection.id),
      doors,
      entrances: floor.entrances.filter((entrance) => !removedDoorIds.has(entrance.doorId)),
    }
  }
  if (selection.kind === 'room') {
    return {
      ...floor,
      rooms: floor.rooms.filter((room) => room.id !== selection.id),
      doors: floor.doors.map((door) => door.kind === 'room' && door.roomId === selection.id
        ? { id: door.id, kind: 'entrance', wallId: door.wallId, position: door.position, width: door.width }
        : door),
    }
  }
  if (selection.kind === 'door') return { ...floor, doors: floor.doors.filter((door) => door.id !== selection.id) }
  if (selection.kind === 'entrance') {
    const entrance = floor.entrances.find((item) => item.id === selection.id)
    return {
      ...floor,
      entrances: floor.entrances.filter((item) => item.id !== selection.id),
      doors: floor.doors.filter((door) => door.id !== entrance?.doorId),
    }
  }
  if (selection.kind === 'staircase') {
    return { ...floor, staircases: floor.staircases.filter((item) => item.id !== selection.id) }
  }
  return { ...floor, walkableSpaces: floor.walkableSpaces.filter((item) => item.id !== selection.id) }
}

export function moveAnnotation(floor: FloorPlanSheet, selection: AnnotationRef, dx: number, dz: number): FloorPlanSheet {
  if (dx === 0 && dz === 0) return floor
  if (selection.kind === 'wall') {
    return {
      ...floor,
      walls: floor.walls.map((wall) => wall.id === selection.id
        ? { ...wall, start: translate(wall.start, dx, dz), end: translate(wall.end, dx, dz) }
        : wall),
      doors: floor.doors.map((door) => door.wallId === selection.id
        ? { ...door, position: translate(door.position, dx, dz) }
        : door),
      entrances: floor.entrances.map((entrance) => {
        const door = floor.doors.find((item) => item.id === entrance.doorId)
        return door?.wallId === selection.id ? { ...entrance, position: translate(entrance.position, dx, dz) } : entrance
      }),
    }
  }
  if (selection.kind === 'room') {
    return {
      ...floor,
      rooms: floor.rooms.map((room) => room.id === selection.id ? translateRoom(room, dx, dz) : room),
    }
  }
  if (selection.kind === 'door') {
    return {
      ...floor,
      doors: floor.doors.map((door) => {
        if (door.id !== selection.id) return door
        const wall = floor.walls.find((item) => item.id === door.wallId)
        const moved = translate(door.position, dx, dz)
        return { ...door, position: wall ? projectOntoWall(wall, moved).point : moved }
      }),
    }
  }
  if (selection.kind === 'entrance') {
    return {
      ...floor,
      entrances: floor.entrances.map((entrance) => entrance.id === selection.id
        ? { ...entrance, position: translate(entrance.position, dx, dz) }
        : entrance),
      doors: floor.doors.map((door) => {
        const entrance = floor.entrances.find((item) => item.id === selection.id)
        return entrance && door.id === entrance.doorId ? { ...door, position: translate(door.position, dx, dz) } : door
      }),
    }
  }
  if (selection.kind === 'staircase') {
    return {
      ...floor,
      staircases: floor.staircases.map((staircase) => staircase.id === selection.id
        ? { ...staircase, position: translate(staircase.position, dx, dz) }
        : staircase),
    }
  }
  return {
    ...floor,
    walkableSpaces: floor.walkableSpaces.map((space) => space.id === selection.id
      ? { ...space, boundary: space.boundary.map((point) => translate(point, dx, dz)) }
      : space),
  }
}

export function resizeWall(floor: FloorPlanSheet, id: string, endpoint: 'start' | 'end', point: Point2): FloorPlanSheet {
  return {
    ...floor,
    walls: floor.walls.map((wall) => wall.id === id ? { ...wall, [endpoint]: point } : wall),
  }
}

export function resizeRoom(floor: FloorPlanSheet, id: string, cornerIndex: number, point: Point2): FloorPlanSheet {
  return {
    ...floor,
    rooms: floor.rooms.map((room) => {
      if (room.id !== id) return room
      const opposite = room.boundary.points[(cornerIndex + 2) % 4]
      const geometry = rectangleGeometry(opposite, point)
      if (!geometry) return room
      return {
        ...room,
        position: geometry.position,
        width: geometry.width,
        depth: geometry.depth,
        boundary: { ...room.boundary, points: geometry.points },
      }
    }),
  }
}

export function hitTest(floor: FloorPlanSheet, point: Point2, tolerance = SNAP_TOLERANCE): AnnotationRef | null {
  const door = floor.doors.find((item) => Math.hypot(item.position[0] - point[0], item.position[1] - point[1]) <= tolerance)
  if (door) return { kind: 'door', id: door.id }
  const entrance = floor.entrances.find((item) => Math.hypot(item.position[0] - point[0], item.position[1] - point[1]) <= Math.max(tolerance, item.width / 2))
  if (entrance) return { kind: 'entrance', id: entrance.id }
  const staircase = floor.staircases.find((item) => containsBox(item.position, item.width, item.depth, point))
  if (staircase) return { kind: 'staircase', id: staircase.id }
  const wall = nearestWall(floor.walls, point, tolerance)
  if (wall) return { kind: 'wall', id: wall.wall.id }
  const room = floor.rooms.find((item) => contains(item, point))
  if (room) return { kind: 'room', id: room.id }
  const walkable = floor.walkableSpaces.find((item) => pointInPolygon(point, item.boundary))
  if (walkable) return { kind: 'walkable', id: walkable.id }
  return null
}

export function updateWall(floor: FloorPlanSheet, id: string, patch: Partial<Pick<Wall, 'kind' | 'height' | 'thickness'>>): FloorPlanSheet {
  return { ...floor, walls: floor.walls.map((wall) => wall.id === id ? { ...wall, ...patch } : wall) }
}

export function updateRoom(floor: FloorPlanSheet, id: string, patch: Partial<Pick<Room, 'name' | 'number' | 'category'>>): FloorPlanSheet {
  return { ...floor, rooms: floor.rooms.map((room) => room.id === id ? { ...room, ...patch } : room) }
}

export function updateDoor(floor: FloorPlanSheet, id: string, width: number): FloorPlanSheet {
  if (!Number.isFinite(width) || width <= 0) return floor
  return { ...floor, doors: floor.doors.map((door) => door.id === id ? { ...door, width } : door) }
}

export function updateEntrance(floor: FloorPlanSheet, id: string, patch: Partial<Pick<Entrance, 'name' | 'facing' | 'width'>>): FloorPlanSheet {
  return { ...floor, entrances: floor.entrances.map((entrance) => entrance.id === id ? { ...entrance, ...patch } : entrance) }
}

export function updateStaircase(
  floor: FloorPlanSheet,
  id: string,
  patch: Partial<Pick<Staircase, 'name' | 'connectsToFloorId' | 'connectsToStaircaseId' | 'steps'>>,
): FloorPlanSheet {
  return { ...floor, staircases: floor.staircases.map((staircase) => staircase.id === id ? { ...staircase, ...patch } : staircase) }
}

export function updateWalkable(floor: FloorPlanSheet, id: string, name: string): FloorPlanSheet {
  return { ...floor, walkableSpaces: floor.walkableSpaces.map((space) => space.id === id ? { ...space, name } : space) }
}

function nearestWall(walls: readonly Wall[], point: Point2, maxDistance: number) {
  let best: { wall: Wall; point: Point2; distance: number } | null = null
  for (const wall of walls) {
    const projected = projectOntoWall(wall, point)
    if (projected.distance <= maxDistance && (!best || projected.distance < best.distance)) {
      best = { wall, point: projected.point, distance: projected.distance }
    }
  }
  return best
}

function projectOntoWall(wall: Wall, point: Point2): { point: Point2; distance: number } {
  const dx = wall.end[0] - wall.start[0]
  const dz = wall.end[1] - wall.start[1]
  const lengthSq = dx * dx + dz * dz
  if (lengthSq === 0) {
    return { point: wall.start, distance: Math.hypot(point[0] - wall.start[0], point[1] - wall.start[1]) }
  }
  const t = Math.min(1, Math.max(0, ((point[0] - wall.start[0]) * dx + (point[1] - wall.start[1]) * dz) / lengthSq))
  const projected: Point2 = [wall.start[0] + dx * t, wall.start[1] + dz * t]
  return { point: projected, distance: Math.hypot(point[0] - projected[0], point[1] - projected[1]) }
}

function facingForWall(wall: Wall): Entrance['facing'] {
  return Math.abs(wall.end[0] - wall.start[0]) >= Math.abs(wall.end[1] - wall.start[1]) ? 'south' : 'east'
}

function contains(room: Room, point: Point2): boolean {
  return containsBox(room.position, room.width, room.depth, point)
}

function containsBox(position: Point2, width: number, depth: number, point: Point2): boolean {
  return Math.abs(point[0] - position[0]) <= width / 2 && Math.abs(point[1] - position[1]) <= depth / 2
}

function rectangleCorners(position: Point2, width: number, depth: number): Point2[] {
  return rectangleGeometry(
    [position[0] - width / 2, position[1] - depth / 2],
    [position[0] + width / 2, position[1] + depth / 2],
  )?.points ?? []
}

function translate(point: Point2, dx: number, dz: number): Point2 {
  return [point[0] + dx, point[1] + dz]
}

function translateRoom(room: Room, dx: number, dz: number): Room {
  return {
    ...room,
    position: translate(room.position, dx, dz),
    boundary: { ...room.boundary, points: room.boundary.points.map((point) => translate(point, dx, dz)) },
  }
}

function pointInPolygon(point: Point2, polygon: readonly Point2[]): boolean {
  let inside = false
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const current = polygon[index]
    const prior = polygon[previous]
    const crosses = (current[1] > point[1]) !== (prior[1] > point[1])
      && point[0] < ((prior[0] - current[0]) * (point[1] - current[1])) / (prior[1] - current[1]) + current[0]
    if (crosses) inside = !inside
  }
  return inside
}
