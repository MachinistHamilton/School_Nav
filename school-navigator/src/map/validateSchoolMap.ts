import {
  SCHOOL_MAP_FORMAT,
  SCHOOL_MAP_FORMAT_VERSION,
  SCHOOL_MAP_SCHEMA_ID,
  type NavigationEdgeKind,
  type NavigationNodeKind,
  type Point2,
  type School,
} from '../types/school'

export const MAP_VALIDATION_CODES = [
  'missing-id',
  'duplicate-id',
  'invalid-dimension',
  'invalid-coordinate',
  'missing-reference',
  'invalid-navigation',
  'invalid-stair-connection',
  'unsupported-version',
  'invalid-document',
] as const

export type MapValidationCode = (typeof MAP_VALIDATION_CODES)[number]

export interface MapValidationIssue {
  code: MapValidationCode
  path: string
  message: string
}

const MAX_PLAN_EXTENT = 5000
const BOUNDS_EPSILON = 0.001
const OUTSIDE_MARGIN = 3

interface IdIndex {
  ids: Map<string, string>
}

interface DoorRecord {
  id: string
  path: string
  kind: 'room' | 'entrance'
  wallId: string
  roomId?: string
}

interface StairRecord {
  path: string
  id: string
  floorId: string
  floorElevation: number
  connectsToFloorId: string
  connectsToStaircaseId: string
}

interface EntranceRecord {
  id: string
  path: string
  doorId: string
}

interface FloorRecord {
  id: string
  width: number
  depth: number
  roomIds: Set<string>
  wallIds: Set<string>
  doors: Map<string, DoorRecord>
  walkableKinds: Map<string, 'corridor' | 'open'>
  entranceIds: Set<string>
  entrances: EntranceRecord[]
  staircaseIds: Set<string>
}

interface NodeRecord {
  id: string
  path: string
  floorId: string
  kind: NavigationNodeKind
  refId: string
}

interface EdgeRecord {
  path: string
  fromNodeId: string
  toNodeId: string
  kind: NavigationEdgeKind
}

interface MapIndexes {
  floors: Map<string, FloorRecord>
  stairs: StairRecord[]
  nodes: NodeRecord[]
  edges: EdgeRecord[]
}

export function validateSchoolMap(value: unknown): MapValidationIssue[] {
  const issues: MapValidationIssue[] = []
  const school = asRecord(value)
  if (!school) {
    return [issue('invalid-document', '', 'School map must be an object.')]
  }

  const ids: IdIndex = { ids: new Map() }
  const indexes: MapIndexes = {
    floors: new Map(),
    stairs: [],
    nodes: [],
    edges: [],
  }

  requireId(school, '', ids, issues)
  requireString(school, 'name', '', issues)
  requireString(school, 'description', '', issues)
  validateVersion(school, issues)
  validateCoordinateSystem(school.coordinateSystem, '/coordinateSystem', issues)
  validateBuildings(school.buildings, ids, indexes, issues)
  validateNavigation(school.navigation, ids, indexes, issues)
  validateReferences(indexes, issues)
  return issues
}

export function schoolFromValidation(value: unknown, issues: MapValidationIssue[]): School | null {
  if (issues.length > 0 || value === undefined || value === null) return null
  return value as School
}

function validateVersion(school: Record<string, unknown>, issues: MapValidationIssue[]) {
  if (typeof school.formatVersion !== 'number' || !Number.isInteger(school.formatVersion)) {
    issues.push(issue('invalid-document', '/formatVersion', 'formatVersion must be an integer.'))
    return
  }
  if (school.formatVersion !== SCHOOL_MAP_FORMAT_VERSION) {
    issues.push(issue(
      'unsupported-version',
      '/formatVersion',
      `Unsupported school map version ${school.formatVersion}. Expected ${SCHOOL_MAP_FORMAT_VERSION}.`,
    ))
  }
}

function validateCoordinateSystem(value: unknown, path: string, issues: MapValidationIssue[]) {
  const coordinateSystem = asRecord(value)
  if (!coordinateSystem) {
    issues.push(issue('invalid-document', path, 'A coordinateSystem object is required.'))
    return
  }
  if (coordinateSystem.units !== 'metres') {
    issues.push(issue('invalid-document', `${path}/units`, 'Coordinate units must be metres.'))
  }
  if (coordinateSystem.xAxis !== 'east' || coordinateSystem.zAxis !== 'north') {
    issues.push(issue('invalid-document', path, 'Plan axes must be +X east and +Z north.'))
  }
  if (coordinateSystem.elevationDatum !== 'building-ground') {
    issues.push(issue('invalid-document', `${path}/elevationDatum`, 'Elevation datum must be building-ground.'))
  }
  requirePositive(coordinateSystem.scale, `${path}/scale`, 'Scale', issues)
}

function validateBuildings(
  value: unknown,
  ids: IdIndex,
  indexes: MapIndexes,
  issues: MapValidationIssue[],
) {
  if (!Array.isArray(value) || value.length === 0) {
    issues.push(issue('invalid-document', '/buildings', 'At least one building is required.'))
    return
  }

  value.forEach((entry, buildingIndex) => {
    const path = `/buildings/${buildingIndex}`
    const building = asRecord(entry)
    if (!building) {
      issues.push(issue('invalid-document', path, 'Building must be an object.'))
      return
    }
    requireId(building, path, ids, issues)
    requireString(building, 'name', path, issues)
    requirePositive(building.width, `${path}/width`, 'Building width', issues)
    requirePositive(building.depth, `${path}/depth`, 'Building depth', issues)
    validateFloors(building, path, ids, indexes, issues)
  })
}

function validateFloors(
  building: Record<string, unknown>,
  buildingPath: string,
  ids: IdIndex,
  indexes: MapIndexes,
  issues: MapValidationIssue[],
) {
  if (!Array.isArray(building.floors) || building.floors.length === 0) {
    issues.push(issue('invalid-document', `${buildingPath}/floors`, 'At least one floor is required.'))
    return
  }

  building.floors.forEach((entry, floorIndex) => {
    const path = `${buildingPath}/floors/${floorIndex}`
    const floor = asRecord(entry)
    if (!floor) {
      issues.push(issue('invalid-document', path, 'Floor must be an object.'))
      return
    }

    const floorId = requireId(floor, path, ids, issues)
    requireString(floor, 'name', path, issues)
    requireFinite(floor.level, `${path}/level`, 'Floor level', issues)
    requireFinite(floor.elevation, `${path}/elevation`, 'Floor elevation', issues)
    requirePositive(floor.width, `${path}/width`, 'Floor width', issues)
    requirePositive(floor.depth, `${path}/depth`, 'Floor depth', issues)
    if (isPositive(building.width) && isPositive(floor.width) && Math.abs(building.width - floor.width) > BOUNDS_EPSILON) {
      issues.push(issue('invalid-dimension', `${path}/width`, 'Floor width must match its building width.'))
    }
    if (isPositive(building.depth) && isPositive(floor.depth) && Math.abs(building.depth - floor.depth) > BOUNDS_EPSILON) {
      issues.push(issue('invalid-dimension', `${path}/depth`, 'Floor depth must match its building depth.'))
    }

    const floorRecord: FloorRecord = {
      id: floorId ?? '',
      width: typeof floor.width === 'number' ? floor.width : 0,
      depth: typeof floor.depth === 'number' ? floor.depth : 0,
      roomIds: new Set(),
      wallIds: new Set(),
      doors: new Map(),
      walkableKinds: new Map(),
      entranceIds: new Set(),
      entrances: [],
      staircaseIds: new Set(),
    }
    if (floorId) indexes.floors.set(floorId, floorRecord)

    validateRooms(floor.rooms, path, floor, floorRecord, ids, issues)
    validateWalls(floor.walls, path, floor, floorRecord, ids, issues)
    validateDoors(floor.doors, path, floor, floorRecord, ids, issues)
    validateStaircases(floor.staircases, path, floor, floorId, floorRecord, ids, indexes, issues)
    validateEntrances(floor.entrances, path, floor, floorRecord, ids, issues)
    validateWalkableSpaces(floor.walkableSpaces, path, floor, floorRecord, ids, issues)
  })
}

function validateRooms(
  value: unknown,
  floorPath: string,
  floor: Record<string, unknown>,
  floorRecord: FloorRecord,
  ids: IdIndex,
  issues: MapValidationIssue[],
) {
  if (!Array.isArray(value)) {
    issues.push(issue('invalid-document', `${floorPath}/rooms`, 'Rooms must be an array.'))
    return
  }

  value.forEach((entry, index) => {
    const path = `${floorPath}/rooms/${index}`
    const room = asRecord(entry)
    if (!room) {
      issues.push(issue('invalid-document', path, 'Room must be an object.'))
      return
    }
    const roomId = requireId(room, path, ids, issues)
    if (roomId) floorRecord.roomIds.add(roomId)
    requireString(room, 'number', path, issues)
    requireString(room, 'name', path, issues)
    requireString(room, 'category', path, issues)
    requirePoint(room.position, `${path}/position`, issues)
    requirePositive(room.width, `${path}/width`, 'Room width', issues)
    requirePositive(room.depth, `${path}/depth`, 'Room depth', issues)
    if (isPoint(room.position) && isPositive(room.width) && isPositive(room.depth)) {
      requireInsideFloor(
        room.position[0] - room.width / 2,
        room.position[0] + room.width / 2,
        room.position[1] - room.depth / 2,
        room.position[1] + room.depth / 2,
        floor,
        path,
        0,
        issues,
      )
    }
    validateBoundary(room.boundary, room, path, ids, issues)
  })
}

function validateBoundary(
  value: unknown,
  room: Record<string, unknown>,
  roomPath: string,
  ids: IdIndex,
  issues: MapValidationIssue[],
) {
  const path = `${roomPath}/boundary`
  const boundary = asRecord(value)
  if (!boundary) {
    issues.push(issue('invalid-document', path, 'Room boundary is required.'))
    return
  }
  requireId(boundary, path, ids, issues)
  const points = readRing(boundary.points, `${path}/points`, issues)
  if (!points || !isPoint(room.position) || !isPositive(room.width) || !isPositive(room.depth)) return

  const xs = points.map((point) => point[0])
  const zs = points.map((point) => point[1])
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minZ = Math.min(...zs)
  const maxZ = Math.max(...zs)
  if (
    Math.abs((minX + maxX) / 2 - room.position[0]) > BOUNDS_EPSILON ||
    Math.abs((minZ + maxZ) / 2 - room.position[1]) > BOUNDS_EPSILON ||
    Math.abs(maxX - minX - room.width) > BOUNDS_EPSILON ||
    Math.abs(maxZ - minZ - room.depth) > BOUNDS_EPSILON
  ) {
    issues.push(issue(
      'invalid-dimension',
      path,
      'Room position, width, and depth must match the boundary bounds.',
    ))
  }
}

function validateWalls(
  value: unknown,
  floorPath: string,
  floor: Record<string, unknown>,
  floorRecord: FloorRecord,
  ids: IdIndex,
  issues: MapValidationIssue[],
) {
  if (!Array.isArray(value)) {
    issues.push(issue('invalid-document', `${floorPath}/walls`, 'Walls must be an array.'))
    return
  }

  value.forEach((entry, index) => {
    const path = `${floorPath}/walls/${index}`
    const wall = asRecord(entry)
    if (!wall) {
      issues.push(issue('invalid-document', path, 'Wall must be an object.'))
      return
    }
    const wallId = requireId(wall, path, ids, issues)
    if (wallId) floorRecord.wallIds.add(wallId)
    const startOk = requirePoint(wall.start, `${path}/start`, issues)
    const endOk = requirePoint(wall.end, `${path}/end`, issues)
    if (startOk && endOk && isPoint(wall.start) && isPoint(wall.end)) {
      if (wall.start[0] === wall.end[0] && wall.start[1] === wall.end[1]) {
        issues.push(issue('invalid-dimension', path, 'Wall segment length must be greater than zero.'))
      }
      requireInsideFloor(wall.start[0], wall.start[0], wall.start[1], wall.start[1], floor, `${path}/start`, 0, issues)
      requireInsideFloor(wall.end[0], wall.end[0], wall.end[1], wall.end[1], floor, `${path}/end`, 0, issues)
    }
    requirePositive(wall.height, `${path}/height`, 'Wall height', issues)
    requirePositive(wall.thickness, `${path}/thickness`, 'Wall thickness', issues)
    if (wall.kind !== 'exterior' && wall.kind !== 'partition') {
      issues.push(issue('invalid-document', `${path}/kind`, 'Wall kind must be exterior or partition.'))
    }
  })
}

function validateDoors(
  value: unknown,
  floorPath: string,
  floor: Record<string, unknown>,
  floorRecord: FloorRecord,
  ids: IdIndex,
  issues: MapValidationIssue[],
) {
  if (!Array.isArray(value)) {
    issues.push(issue('invalid-document', `${floorPath}/doors`, 'Doors must be an array.'))
    return
  }

  value.forEach((entry, index) => {
    const path = `${floorPath}/doors/${index}`
    const door = asRecord(entry)
    if (!door) {
      issues.push(issue('invalid-document', path, 'Door must be an object.'))
      return
    }
    const doorId = requireId(door, path, ids, issues)
    requirePoint(door.position, `${path}/position`, issues)
    requirePositive(door.width, `${path}/width`, 'Door width', issues)
    if (isPoint(door.position)) {
      requireInsideFloor(
        door.position[0],
        door.position[0],
        door.position[1],
        door.position[1],
        floor,
        `${path}/position`,
        OUTSIDE_MARGIN,
        issues,
      )
    }
    const wallId = typeof door.wallId === 'string' ? door.wallId : ''
    if (!wallId.trim()) {
      issues.push(issue('missing-reference', `${path}/wallId`, 'Door must reference a wall.'))
    }
    if (door.kind !== 'room' && door.kind !== 'entrance') {
      issues.push(issue('invalid-document', `${path}/kind`, 'Door kind must be room or entrance.'))
      return
    }
    let roomId: string | undefined
    if (door.kind === 'room') {
      roomId = typeof door.roomId === 'string' ? door.roomId : ''
      if (!roomId.trim()) {
        issues.push(issue('missing-reference', `${path}/roomId`, 'Room door must reference a room.'))
      }
    }
    if (doorId) {
      floorRecord.doors.set(doorId, { id: doorId, path, kind: door.kind, wallId, roomId })
    }
  })
}

function validateStaircases(
  value: unknown,
  floorPath: string,
  floor: Record<string, unknown>,
  floorId: string | null,
  floorRecord: FloorRecord,
  ids: IdIndex,
  indexes: MapIndexes,
  issues: MapValidationIssue[],
) {
  if (!Array.isArray(value)) {
    issues.push(issue('invalid-document', `${floorPath}/staircases`, 'Staircases must be an array.'))
    return
  }

  value.forEach((entry, index) => {
    const path = `${floorPath}/staircases/${index}`
    const staircase = asRecord(entry)
    if (!staircase) {
      issues.push(issue('invalid-document', path, 'Staircase must be an object.'))
      return
    }
    const staircaseId = requireId(staircase, path, ids, issues)
    if (staircaseId) floorRecord.staircaseIds.add(staircaseId)
    requireString(staircase, 'name', path, issues)
    requirePoint(staircase.position, `${path}/position`, issues)
    requirePositive(staircase.width, `${path}/width`, 'Staircase width', issues)
    requirePositive(staircase.depth, `${path}/depth`, 'Staircase depth', issues)
    if (!Number.isInteger(staircase.steps) || typeof staircase.steps !== 'number' || staircase.steps < 1) {
      issues.push(issue('invalid-dimension', `${path}/steps`, 'Staircase steps must be a positive integer.'))
    }
    if (isPoint(staircase.position) && isPositive(staircase.width) && isPositive(staircase.depth)) {
      requireInsideFloor(
        staircase.position[0] - staircase.width / 2,
        staircase.position[0] + staircase.width / 2,
        staircase.position[1] - staircase.depth / 2,
        staircase.position[1] + staircase.depth / 2,
        floor,
        path,
        0,
        issues,
      )
    }
    const connectsToFloorId = typeof staircase.connectsToFloorId === 'string' ? staircase.connectsToFloorId : ''
    const connectsToStaircaseId = typeof staircase.connectsToStaircaseId === 'string' ? staircase.connectsToStaircaseId : ''
    if (!connectsToFloorId.trim()) {
      issues.push(issue('missing-reference', `${path}/connectsToFloorId`, 'Staircase must reference another floor.'))
    }
    if (!connectsToStaircaseId.trim()) {
      issues.push(issue('missing-reference', `${path}/connectsToStaircaseId`, 'Staircase must reference the paired staircase.'))
    }
    if (floorId && staircaseId && connectsToFloorId && connectsToStaircaseId) {
      indexes.stairs.push({
        path,
        id: staircaseId,
        floorId,
        floorElevation: typeof floor.elevation === 'number' ? floor.elevation : Number.NaN,
        connectsToFloorId,
        connectsToStaircaseId,
      })
    }
  })
}

function validateEntrances(
  value: unknown,
  floorPath: string,
  floor: Record<string, unknown>,
  floorRecord: FloorRecord,
  ids: IdIndex,
  issues: MapValidationIssue[],
) {
  if (!Array.isArray(value)) {
    issues.push(issue('invalid-document', `${floorPath}/entrances`, 'Entrances must be an array.'))
    return
  }

  value.forEach((entry, index) => {
    const path = `${floorPath}/entrances/${index}`
    const entrance = asRecord(entry)
    if (!entrance) {
      issues.push(issue('invalid-document', path, 'Entrance must be an object.'))
      return
    }
    const entranceId = requireId(entrance, path, ids, issues)
    if (entranceId) floorRecord.entranceIds.add(entranceId)
    requireString(entrance, 'name', path, issues)
    requirePoint(entrance.position, `${path}/position`, issues)
    requirePositive(entrance.width, `${path}/width`, 'Entrance width', issues)
    requirePositive(entrance.depth, `${path}/depth`, 'Entrance depth', issues)
    if (entrance.facing !== 'north' && entrance.facing !== 'south' && entrance.facing !== 'east' && entrance.facing !== 'west') {
      issues.push(issue('invalid-document', `${path}/facing`, 'Entrance facing must be north, south, east, or west.'))
    }
    const doorId = typeof entrance.doorId === 'string' ? entrance.doorId : ''
    if (!doorId.trim()) {
      issues.push(issue('missing-reference', `${path}/doorId`, 'Entrance must reference a door.'))
    }
    if (entranceId) floorRecord.entrances.push({ id: entranceId, path, doorId })
    if (isPoint(entrance.position)) {
      requireInsideFloor(
        entrance.position[0],
        entrance.position[0],
        entrance.position[1],
        entrance.position[1],
        floor,
        `${path}/position`,
        OUTSIDE_MARGIN,
        issues,
      )
    }
  })
}

function validateWalkableSpaces(
  value: unknown,
  floorPath: string,
  floor: Record<string, unknown>,
  floorRecord: FloorRecord,
  ids: IdIndex,
  issues: MapValidationIssue[],
) {
  if (!Array.isArray(value)) {
    issues.push(issue('invalid-document', `${floorPath}/walkableSpaces`, 'Walkable spaces must be an array.'))
    return
  }

  value.forEach((entry, index) => {
    const path = `${floorPath}/walkableSpaces/${index}`
    const space = asRecord(entry)
    if (!space) {
      issues.push(issue('invalid-document', path, 'Walkable space must be an object.'))
      return
    }
    const spaceId = requireId(space, path, ids, issues)
    requireString(space, 'name', path, issues)
    if (space.kind !== 'corridor' && space.kind !== 'open') {
      issues.push(issue('invalid-document', `${path}/kind`, 'Walkable space kind must be corridor or open.'))
    } else if (spaceId) {
      floorRecord.walkableKinds.set(spaceId, space.kind)
    }
    const points = readRing(space.boundary, `${path}/boundary`, issues)
    if (!points) return
    for (const point of points) {
      requireInsideFloor(point[0], point[0], point[1], point[1], floor, `${path}/boundary`, OUTSIDE_MARGIN, issues)
    }
  })
}

function validateNavigation(
  value: unknown,
  ids: IdIndex,
  indexes: MapIndexes,
  issues: MapValidationIssue[],
) {
  const path = '/navigation'
  const navigation = asRecord(value)
  if (!navigation) {
    issues.push(issue('invalid-document', path, 'A navigation graph is required.'))
    return
  }
  if (!Array.isArray(navigation.nodes) || !Array.isArray(navigation.edges)) {
    issues.push(issue('invalid-document', path, 'Navigation nodes and edges must be arrays.'))
    return
  }

  navigation.nodes.forEach((entry, index) => {
    const nodePath = `${path}/nodes/${index}`
    const node = asRecord(entry)
    if (!node) {
      issues.push(issue('invalid-document', nodePath, 'Navigation node must be an object.'))
      return
    }
    const nodeId = requireId(node, nodePath, ids, issues)
    requirePoint(node.position, `${nodePath}/position`, issues)
    if (!isNodeKind(node.kind)) {
      issues.push(issue('invalid-document', `${nodePath}/kind`, 'Navigation node kind is invalid.'))
      return
    }
    const floorId = typeof node.floorId === 'string' ? node.floorId : ''
    const refId = typeof node.refId === 'string' ? node.refId : ''
    if (!floorId.trim()) {
      issues.push(issue('missing-reference', `${nodePath}/floorId`, 'Navigation node must reference a floor.'))
    }
    if (!refId.trim()) {
      issues.push(issue('missing-reference', `${nodePath}/refId`, 'Navigation node must reference a map element.'))
    }
    if (nodeId) {
      indexes.nodes.push({ id: nodeId, path: nodePath, floorId, kind: node.kind, refId })
    }
  })

  navigation.edges.forEach((entry, index) => {
    const edgePath = `${path}/edges/${index}`
    const edge = asRecord(entry)
    if (!edge) {
      issues.push(issue('invalid-document', edgePath, 'Navigation edge must be an object.'))
      return
    }
    requireId(edge, edgePath, ids, issues)
    const fromNodeId = typeof edge.fromNodeId === 'string' ? edge.fromNodeId : ''
    const toNodeId = typeof edge.toNodeId === 'string' ? edge.toNodeId : ''
    if (!fromNodeId.trim() || !toNodeId.trim()) {
      issues.push(issue('missing-reference', edgePath, 'Navigation edge must reference two nodes.'))
    }
    if (fromNodeId && fromNodeId === toNodeId) {
      issues.push(issue('invalid-navigation', edgePath, 'Navigation edge cannot connect a node to itself.'))
    }
    if (!isEdgeKind(edge.kind)) {
      issues.push(issue('invalid-document', `${edgePath}/kind`, 'Navigation edge kind must be walk, door, or stair.'))
      return
    }
    indexes.edges.push({ path: edgePath, fromNodeId, toNodeId, kind: edge.kind })
  })
}

function validateReferences(indexes: MapIndexes, issues: MapValidationIssue[]) {
  for (const floor of indexes.floors.values()) {
    for (const door of floor.doors.values()) {
      if (door.wallId && !floor.wallIds.has(door.wallId)) {
        issues.push(issue('missing-reference', `${door.path}/wallId`, `Door references missing wall ${door.wallId}.`))
      }
      if (door.kind === 'room' && door.roomId && !floor.roomIds.has(door.roomId)) {
        issues.push(issue('missing-reference', `${door.path}/roomId`, `Door references missing room ${door.roomId}.`))
      }
    }
    for (const entrance of floor.entrances) {
      const door = floor.doors.get(entrance.doorId)
      if (!door) {
        issues.push(issue('missing-reference', `${entrance.path}/doorId`, `Entrance references missing door ${entrance.doorId}.`))
      } else if (door.kind !== 'entrance') {
        issues.push(issue('missing-reference', `${entrance.path}/doorId`, 'Entrance must reference an entrance door.'))
      }
    }
  }

  for (const staircase of indexes.stairs) {
    validateStairPair(staircase, indexes, issues)
  }

  const nodesById = new Map(indexes.nodes.map((node) => [node.id, node]))
  for (const node of indexes.nodes) {
    const floor = indexes.floors.get(node.floorId)
    if (!floor) {
      issues.push(issue('missing-reference', `${node.path}/floorId`, `Navigation node references missing floor ${node.floorId}.`))
      continue
    }
    if (node.refId && !nodeRefExists(node, floor)) {
      issues.push(issue('missing-reference', `${node.path}/refId`, `Navigation node references missing ${node.kind} ${node.refId}.`))
    }
  }

  const seenPairs = new Set<string>()
  for (const edge of indexes.edges) {
    const from = nodesById.get(edge.fromNodeId)
    const to = nodesById.get(edge.toNodeId)
    if (!from || !to) {
      issues.push(issue('invalid-navigation', edge.path, 'Navigation edge references a missing node.'))
      continue
    }
    const pairKey = [edge.kind, ...[from.id, to.id].sort()].join('|')
    if (seenPairs.has(pairKey)) {
      issues.push(issue('invalid-navigation', edge.path, 'Duplicate navigation connection.'))
    }
    seenPairs.add(pairKey)

    if (edge.kind === 'stair') {
      validateStairEdge(edge, from, to, indexes, issues)
      continue
    }
    if (from.floorId !== to.floorId) {
      issues.push(issue('invalid-navigation', edge.path, 'Walk and door connections must stay on one floor.'))
      continue
    }
    if (edge.kind === 'door' && !isDoorConnection(from, to)) {
      issues.push(issue('invalid-navigation', edge.path, 'Door connection must join a door node to a room, entrance, or corridor node.'))
    }
  }

  validateStairGraph(indexes, issues)
}

function validateStairPair(staircase: StairRecord, indexes: MapIndexes, issues: MapValidationIssue[]) {
  if (staircase.connectsToFloorId === staircase.floorId) {
    issues.push(issue('invalid-stair-connection', staircase.path, 'Staircase must connect two different floors.'))
    return
  }
  const targetFloor = indexes.floors.get(staircase.connectsToFloorId)
  if (!targetFloor) {
    issues.push(issue(
      'missing-reference',
      `${staircase.path}/connectsToFloorId`,
      `Staircase references missing floor ${staircase.connectsToFloorId}.`,
    ))
    return
  }
  if (!targetFloor.staircaseIds.has(staircase.connectsToStaircaseId)) {
    issues.push(issue(
      'missing-reference',
      `${staircase.path}/connectsToStaircaseId`,
      `Staircase references missing staircase ${staircase.connectsToStaircaseId}.`,
    ))
    return
  }
  const reciprocal = indexes.stairs.find((entry) => entry.id === staircase.connectsToStaircaseId)
  if (
    !reciprocal ||
    reciprocal.floorId !== staircase.connectsToFloorId ||
    reciprocal.connectsToFloorId !== staircase.floorId ||
    reciprocal.connectsToStaircaseId !== staircase.id
  ) {
    issues.push(issue('invalid-stair-connection', staircase.path, 'Stair connection must be reciprocal.'))
    return
  }
  if (
    Number.isFinite(staircase.floorElevation) &&
    Number.isFinite(reciprocal.floorElevation) &&
    staircase.floorElevation === reciprocal.floorElevation &&
    staircase.id < reciprocal.id
  ) {
    issues.push(issue('invalid-stair-connection', staircase.path, 'Connected floors must have different elevations.'))
  }
}

function validateStairEdge(
  edge: EdgeRecord,
  from: NodeRecord,
  to: NodeRecord,
  indexes: MapIndexes,
  issues: MapValidationIssue[],
) {
  if (from.kind !== 'stair' || to.kind !== 'stair') {
    issues.push(issue('invalid-stair-connection', edge.path, 'Stair connection must join two staircase nodes.'))
    return
  }
  if (from.floorId === to.floorId) {
    issues.push(issue('invalid-stair-connection', edge.path, 'Stair connection must cross floors.'))
    return
  }
  const fromStair = indexes.stairs.find((entry) => entry.id === from.refId)
  const toStair = indexes.stairs.find((entry) => entry.id === to.refId)
  if (
    !fromStair ||
    !toStair ||
    fromStair.connectsToStaircaseId !== toStair.id ||
    toStair.connectsToStaircaseId !== fromStair.id
  ) {
    issues.push(issue('invalid-stair-connection', edge.path, 'Stair edge does not match a reciprocal staircase pair.'))
  }
}

function validateStairGraph(indexes: MapIndexes, issues: MapValidationIssue[]) {
  for (const staircase of indexes.stairs) {
    const nodes = indexes.nodes.filter((node) => node.kind === 'stair' && node.refId === staircase.id)
    if (nodes.length !== 1) {
      issues.push(issue('invalid-stair-connection', staircase.path, 'Each staircase needs exactly one navigation node.'))
      continue
    }
    if (nodes[0].floorId !== staircase.floorId) {
      issues.push(issue('invalid-stair-connection', nodes[0].path, 'Staircase node is on the wrong floor.'))
    }
    if (staircase.id >= staircase.connectsToStaircaseId) continue
    const pair = indexes.nodes.find((node) => node.kind === 'stair' && node.refId === staircase.connectsToStaircaseId)
    if (!pair) continue
    const linked = indexes.edges.some((edge) =>
      edge.kind === 'stair' &&
      ((edge.fromNodeId === nodes[0].id && edge.toNodeId === pair.id) ||
        (edge.fromNodeId === pair.id && edge.toNodeId === nodes[0].id)),
    )
    if (!linked) {
      issues.push(issue(
        'invalid-stair-connection',
        staircase.path,
        'Paired staircases need a stair edge in the navigation graph.',
      ))
    }
  }
}

function nodeRefExists(node: NodeRecord, floor: FloorRecord): boolean {
  if (node.kind === 'room') return floor.roomIds.has(node.refId)
  if (node.kind === 'door') return floor.doors.has(node.refId)
  if (node.kind === 'stair') return floor.staircaseIds.has(node.refId)
  if (node.kind === 'entrance') return floor.entranceIds.has(node.refId)
  return floor.walkableKinds.get(node.refId) === 'corridor'
}

function isDoorConnection(from: NodeRecord, to: NodeRecord): boolean {
  const kinds = new Set([from.kind, to.kind])
  return kinds.has('door') && (kinds.has('room') || kinds.has('entrance') || kinds.has('corridor'))
}

function requireInsideFloor(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  floor: Record<string, unknown>,
  path: string,
  margin: number,
  issues: MapValidationIssue[],
) {
  if (!isPositive(floor.width) || !isPositive(floor.depth)) return
  const halfWidth = floor.width / 2 + margin + BOUNDS_EPSILON
  const halfDepth = floor.depth / 2 + margin + BOUNDS_EPSILON
  if (minX < -halfWidth || maxX > halfWidth || minZ < -halfDepth || maxZ > halfDepth) {
    issues.push(issue('invalid-coordinate', path, 'Coordinate is outside the building footprint.'))
  }
}

function readRing(value: unknown, path: string, issues: MapValidationIssue[]): Point2[] | null {
  if (!Array.isArray(value) || value.length < 3) {
    issues.push(issue('invalid-coordinate', path, 'A boundary needs at least three points.'))
    return null
  }
  const points: Point2[] = []
  for (let index = 0; index < value.length; index += 1) {
    if (!requirePoint(value[index], `${path}/${index}`, issues)) return null
    points.push(value[index] as Point2)
  }
  const unique = new Set(points.map((point) => `${point[0]},${point[1]}`))
  if (unique.size < 3) {
    issues.push(issue('invalid-dimension', path, 'Boundary area must be greater than zero.'))
    return null
  }
  return points
}

function requireId(
  record: Record<string, unknown>,
  path: string,
  ids: IdIndex,
  issues: MapValidationIssue[],
): string | null {
  const idPath = path ? `${path}/id` : '/id'
  if (typeof record.id !== 'string' || record.id.trim() === '' || record.id !== record.id.trim()) {
    issues.push(issue('missing-id', idPath, 'A stable non-empty id is required.'))
    return null
  }
  const existing = ids.ids.get(record.id)
  if (existing) {
    issues.push(issue('duplicate-id', idPath, `Duplicate id "${record.id}" is also used at ${existing}.`))
    return record.id
  }
  ids.ids.set(record.id, idPath)
  return record.id
}

function requireString(
  record: Record<string, unknown>,
  key: string,
  path: string,
  issues: MapValidationIssue[],
) {
  const value = record[key]
  if (typeof value !== 'string' || value.trim() === '') {
    issues.push(issue('invalid-document', `${path}/${key}`, `${key} is required.`))
  }
}

function requirePoint(value: unknown, path: string, issues: MapValidationIssue[]): boolean {
  if (!isPoint(value)) {
    issues.push(issue('invalid-coordinate', path, 'Coordinate must be a finite [x, z] pair.'))
    return false
  }
  if (Math.abs(value[0]) > MAX_PLAN_EXTENT || Math.abs(value[1]) > MAX_PLAN_EXTENT) {
    issues.push(issue('invalid-coordinate', path, 'Coordinate is outside the supported plan extent.'))
    return false
  }
  return true
}

function requireFinite(value: unknown, path: string, label: string, issues: MapValidationIssue[]) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    issues.push(issue('invalid-coordinate', path, `${label} must be a finite number.`))
  }
}

function requirePositive(value: unknown, path: string, label: string, issues: MapValidationIssue[]) {
  if (!isPositive(value) || value > MAX_PLAN_EXTENT) {
    issues.push(issue('invalid-dimension', path, `${label} must be a positive finite number.`))
  }
}

function isPoint(value: unknown): value is Point2 {
  return Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === 'number' &&
    typeof value[1] === 'number' &&
    Number.isFinite(value[0]) &&
    Number.isFinite(value[1])
}

function isPositive(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

function isNodeKind(value: unknown): value is NavigationNodeKind {
  return value === 'room' || value === 'corridor' || value === 'door' || value === 'stair' || value === 'entrance'
}

function isEdgeKind(value: unknown): value is NavigationEdgeKind {
  return value === 'walk' || value === 'door' || value === 'stair'
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function issue(code: MapValidationCode, path: string, message: string): MapValidationIssue {
  return { code, path, message }
}

export function validateSchoolMapDocument(value: unknown): MapValidationIssue[] {
  const document = asRecord(value)
  if (!document) {
    return [issue('invalid-document', '', 'School map document must be an object.')]
  }
  const issues: MapValidationIssue[] = []
  if (document.format !== SCHOOL_MAP_FORMAT) {
    issues.push(issue('invalid-document', '/format', `Document format must be ${SCHOOL_MAP_FORMAT}.`))
  }
  if (document.schema !== SCHOOL_MAP_SCHEMA_ID) {
    issues.push(issue('invalid-document', '/schema', `Document schema must be ${SCHOOL_MAP_SCHEMA_ID}.`))
  }
  if (document.formatVersion !== SCHOOL_MAP_FORMAT_VERSION) {
    issues.push(issue(
      'unsupported-version',
      '/formatVersion',
      `Unsupported school map version ${String(document.formatVersion)}. Expected ${SCHOOL_MAP_FORMAT_VERSION}.`,
    ))
  }
  if (document.school === undefined) {
    issues.push(issue('invalid-document', '/school', 'Document school is required.'))
    return issues
  }
  return [
    ...issues,
    ...validateSchoolMap(document.school).map((entry) => ({
      ...entry,
      path: `/school${entry.path}`,
    })),
  ]
}
