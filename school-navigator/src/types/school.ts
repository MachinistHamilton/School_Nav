/**
 * School Navigator map format, version 1.
 *
 * Horizontal coordinates are plan units in `[x, z]`. `+X` is east and `+Z` is
 * north. The origin is the center of a building footprint, and that building's
 * width and depth are centered on the origin. Multiply plan units by
 * `coordinateSystem.scale` to get metres. See `src/map/coordinates.ts` for the
 * scene mapping used by the viewer.
 */
export const SCHOOL_MAP_FORMAT = 'school-navigator-map'
export const SCHOOL_MAP_FORMAT_VERSION = 1
export const SCHOOL_MAP_SCHEMA_ID = 'urn:school-navigator:map:v1'

/** Horizontal plan coordinate: `[x, z]`. */
export type Point2 = readonly [x: number, z: number]

export interface CoordinateSystem {
  /** Stored plan values are converted to metres by multiplying by `scale`. */
  units: 'metres'
  /** Metres represented by one plan unit. Must be greater than zero. */
  scale: number
  xAxis: 'east'
  zAxis: 'north'
  /** Floor elevations are plan units above the ground floor of the building. */
  elevationDatum: 'building-ground'
}

export interface SchoolMapDocument {
  format: typeof SCHOOL_MAP_FORMAT
  formatVersion: typeof SCHOOL_MAP_FORMAT_VERSION
  schema: typeof SCHOOL_MAP_SCHEMA_ID
  school: School
}

export interface School {
  id: string
  name: string
  description: string
  formatVersion: number
  coordinateSystem: CoordinateSystem
  buildings: Building[]
  navigation: NavigationGraph
}

export interface Building {
  id: string
  name: string
  width: number
  depth: number
  floors: Floor[]
}

export interface Floor {
  id: string
  name: string
  /** Storey number shown in the directory. Ground floor is 1. */
  level: number
  /** Plan units above the building ground datum. The displayed floor is shifted to scene Y = 0. */
  elevation: number
  width: number
  depth: number
  rooms: Room[]
  walls: Wall[]
  doors: Door[]
  staircases: Staircase[]
  entrances: Entrance[]
  walkableSpaces: WalkableSpace[]
}

export interface RoomBoundary {
  id: string
  /**
   * Closed footprint ring. The first point is not repeated. `position`,
   * `width`, and `depth` are the axis-aligned bounds of these points.
   */
  points: Point2[]
}

export interface Room {
  id: string
  number: string
  name: string
  category: string
  position: Point2
  width: number
  depth: number
  boundary: RoomBoundary
}

export interface Wall {
  id: string
  start: Point2
  end: Point2
  height: number
  thickness: number
  kind: 'exterior' | 'partition'
}

export type Door = RoomDoor | EntranceDoor

interface DoorBase {
  id: string
  wallId: string
  position: Point2
  width: number
}

export interface RoomDoor extends DoorBase {
  kind: 'room'
  roomId: string
}

export interface EntranceDoor extends DoorBase {
  kind: 'entrance'
}

export interface Staircase {
  id: string
  name: string
  position: Point2
  width: number
  depth: number
  steps: number
  connectsToFloorId: string
  connectsToStaircaseId: string
}

export interface Entrance {
  id: string
  name: string
  position: Point2
  width: number
  depth: number
  facing: 'north' | 'south' | 'east' | 'west'
  doorId: string
}

export interface WalkableSpace {
  id: string
  name: string
  kind: 'corridor' | 'open'
  boundary: Point2[]
}

export type NavigationNodeKind = 'room' | 'corridor' | 'door' | 'stair' | 'entrance'

export interface NavigationNode {
  id: string
  floorId: string
  position: Point2
  kind: NavigationNodeKind
  /** Room, walkable space, door, staircase, or entrance represented by this node. */
  refId: string
}

export type NavigationEdgeKind = 'walk' | 'door' | 'stair'

/** Undirected connection. A stair edge is the only kind that may cross floors. */
export interface NavigationEdge {
  id: string
  fromNodeId: string
  toNodeId: string
  kind: NavigationEdgeKind
}

export interface NavigationGraph {
  nodes: NavigationNode[]
  edges: NavigationEdge[]
}
