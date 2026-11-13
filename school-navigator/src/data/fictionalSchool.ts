import { SCHOOL_MAP_FORMAT_VERSION, type Building, type Door, type Floor, type NavigationGraph, type Point2, type Room, type School, type Wall } from '../types/school'

const wallHeight = 2.8
const wallThickness = 0.18
const corridorHalfWidth = 1.5
const halfBuildingWidth = 12
const halfBuildingDepth = 8
const roomDoorWidth = 1.1
const upperFloorElevation = 3.2

interface RoomLayout {
  name: string
  category: string
  position: Point2
  width: number
  depth: number
}

function rectangleBoundary(position: Point2, width: number, depth: number): Point2[] {
  const [x, z] = position
  const halfWidth = width / 2
  const halfDepth = depth / 2
  return [
    [x - halfWidth, z - halfDepth],
    [x + halfWidth, z - halfDepth],
    [x + halfWidth, z + halfDepth],
    [x - halfWidth, z + halfDepth],
  ]
}

function createRooms(level: number): Room[] {
  const entries: RoomLayout[] = [
    { name: 'Reception', category: 'Administration', position: [-9.375, -4.75], width: 5.25, depth: 6.5 },
    { name: 'Main Office', category: 'Administration', position: [-4.125, -4.75], width: 5.25, depth: 6.5 },
    { name: 'Cafeteria', category: 'Common area', position: [4.125, -4.75], width: 5.25, depth: 6.5 },
    { name: 'Music Room', category: 'Arts', position: [9.375, -4.75], width: 5.25, depth: 6.5 },
    { name: 'Library', category: 'Learning', position: [-9.375, 4.75], width: 5.25, depth: 6.5 },
    { name: 'Makerspace', category: 'Learning', position: [-4.125, 4.75], width: 5.25, depth: 6.5 },
    { name: 'Science Lab', category: 'Learning', position: [4.125, 4.75], width: 5.25, depth: 6.5 },
    { name: 'Student Services', category: 'Student support', position: [9.375, 4.75], width: 5.25, depth: 6.5 },
  ]

  return entries.map((room, index) => {
    const id = `room-${level}-${index + 1}`
    return {
      id,
      number: `${level}${String(index + 1).padStart(2, '0')}`,
      ...room,
      boundary: {
        id: `${id}-boundary`,
        points: rectangleBoundary(room.position, room.width, room.depth),
      },
    }
  })
}

function createWalls(level: number): Wall[] {
  const floorId = `floor-${level}`
  const walls: Wall[] = [
    { id: `${floorId}-north-exterior`, start: [-12, 8], end: [12, 8], height: wallHeight, thickness: wallThickness, kind: 'exterior' },
    { id: `${floorId}-west-exterior`, start: [-12, -8], end: [-12, 8], height: wallHeight, thickness: wallThickness, kind: 'exterior' },
    { id: `${floorId}-east-exterior`, start: [12, -8], end: [12, 8], height: wallHeight, thickness: wallThickness, kind: 'exterior' },
    { id: `${floorId}-south-exterior-west`, start: [-12, -8], end: [-1.4, -8], height: wallHeight, thickness: wallThickness, kind: 'exterior' },
    { id: `${floorId}-south-entrance-opening`, start: [-1.4, -8], end: [1.4, -8], height: wallHeight, thickness: wallThickness, kind: 'exterior' },
    { id: `${floorId}-south-exterior-east`, start: [1.4, -8], end: [12, -8], height: wallHeight, thickness: wallThickness, kind: 'exterior' },
    { id: `${floorId}-west-room-split-south`, start: [-6.75, -8], end: [-6.75, -1.5], height: wallHeight, thickness: wallThickness, kind: 'partition' },
    { id: `${floorId}-east-room-split-south`, start: [6.75, -8], end: [6.75, -1.5], height: wallHeight, thickness: wallThickness, kind: 'partition' },
    { id: `${floorId}-west-room-split-north`, start: [-6.75, 1.5], end: [-6.75, 8], height: wallHeight, thickness: wallThickness, kind: 'partition' },
    { id: `${floorId}-east-room-split-north`, start: [6.75, 1.5], end: [6.75, 8], height: wallHeight, thickness: wallThickness, kind: 'partition' },
  ]

  for (let index = 0; index < 4; index += 1) {
    const left = index < 2 ? -12 + index * 5.25 : 1.5 + (index - 2) * 5.25
    const right = left + 5.25
    for (const [side, z] of [['south', -corridorHalfWidth], ['north', corridorHalfWidth]] as const) {
      walls.push({
        id: `${floorId}-${side}-room-wall-${index + 1}`,
        start: [left, z],
        end: [right, z],
        height: wallHeight,
        thickness: wallThickness,
        kind: 'partition',
      })
    }
  }

  return walls
}

function createDoors(walls: Wall[], rooms: Room[], level: number): Door[] {
  const floorId = `floor-${level}`
  const corridorWalls = walls.filter((wall) =>
    wall.id.includes('-south-room-wall-') || wall.id.includes('-north-room-wall-'),
  )

  const roomDoors: Door[] = corridorWalls.map((wall) => {
    const x = (wall.start[0] + wall.end[0]) / 2
    const z = wall.start[1]
    const room = rooms.find((entry) =>
      Math.abs(entry.position[0] - x) < 0.01 &&
      Math.sign(entry.position[1]) === Math.sign(z),
    )
    if (!room) {
      throw new Error(`No room matches door on ${wall.id}`)
    }
    return {
      id: `${wall.id}-door`,
      wallId: wall.id,
      roomId: room.id,
      position: [x, z],
      width: roomDoorWidth,
      kind: 'room',
    }
  })

  return [
    ...roomDoors,
    {
      id: `${floorId}-entrance-door`,
      wallId: `${floorId}-south-entrance-opening`,
      position: [0, -8],
      width: 2.8,
      kind: 'entrance',
    },
  ]
}

function createFloor(level: number, name: string, connectsToFloorId: string, connectsToStaircaseId: string): Floor {
  const floorId = `floor-${level}`
  const rooms = createRooms(level)
  const walls = createWalls(level)
  const staircaseId = `${floorId}-staircase`

  return {
    id: floorId,
    name,
    level,
    elevation: level === 1 ? 0 : upperFloorElevation,
    width: halfBuildingWidth * 2,
    depth: halfBuildingDepth * 2,
    rooms,
    walls,
    doors: createDoors(walls, rooms, level),
    staircases: [{
      id: staircaseId,
      name: 'Main staircase',
      position: [9.5, 0],
      width: 2.1,
      depth: 2.4,
      steps: 8,
      connectsToFloorId,
      connectsToStaircaseId,
    }],
    entrances: [{
      id: `${floorId}-entrance`,
      name: 'Main entrance',
      position: [0, -8.65],
      width: 2.8,
      depth: 1.3,
      facing: 'south',
      doorId: `${floorId}-entrance-door`,
    }],
    walkableSpaces: [{
      id: `${floorId}-corridor`,
      name: 'Central corridor',
      kind: 'corridor',
      boundary: [
        [-12, -corridorHalfWidth],
        [12, -corridorHalfWidth],
        [12, corridorHalfWidth],
        [-12, corridorHalfWidth],
      ],
    }],
  }
}

function spineNameForX(x: number): string {
  if (x < -6) return 'west'
  if (x < 0) return 'mid-west'
  if (x < 6) return 'mid-east'
  return 'east'
}

function createNavigation(floors: Floor[]): NavigationGraph {
  const nodes: NavigationGraph['nodes'] = []
  const edges: NavigationGraph['edges'] = []
  const spine = [
    ['west', -9.375],
    ['mid-west', -4.125],
    ['center', 0],
    ['mid-east', 4.125],
    ['east', 9.375],
  ] as const

  for (const floor of floors) {
    const corridor = floor.walkableSpaces.find((space) => space.kind === 'corridor')
    if (!corridor) throw new Error(`Missing corridor on ${floor.id}`)
    const spineIds = spine.map(([name, x]) => {
      const id = `node-${floor.id}-corridor-${name}`
      nodes.push({
        id,
        floorId: floor.id,
        position: [x, 0],
        kind: 'corridor',
        refId: corridor.id,
      })
      return id
    })

    for (let index = 0; index < spineIds.length - 1; index += 1) {
      edges.push({
        id: `edge-${floor.id}-corridor-${index + 1}`,
        fromNodeId: spineIds[index],
        toNodeId: spineIds[index + 1],
        kind: 'walk',
      })
    }

    for (const door of floor.doors.filter((entry) => entry.kind === 'room')) {
      const room = floor.rooms.find((entry) => entry.id === door.roomId)
      if (!room) throw new Error(`Missing room for ${door.id}`)
      const roomNodeId = `node-${room.id}`
      const doorNodeId = `node-${door.id}`
      nodes.push(
        { id: roomNodeId, floorId: floor.id, position: room.position, kind: 'room', refId: room.id },
        { id: doorNodeId, floorId: floor.id, position: door.position, kind: 'door', refId: door.id },
      )
      edges.push(
        { id: `edge-${room.id}-door`, fromNodeId: roomNodeId, toNodeId: doorNodeId, kind: 'door' },
        {
          id: `edge-${door.id}-corridor`,
          fromNodeId: doorNodeId,
          toNodeId: `node-${floor.id}-corridor-${spineNameForX(door.position[0])}`,
          kind: 'walk',
        },
      )
    }

    const entrance = floor.entrances[0]
    const entranceDoor = floor.doors.find((door) => door.id === entrance.doorId)
    if (!entranceDoor) throw new Error(`Missing entrance door on ${floor.id}`)
    nodes.push(
      { id: `node-${entrance.id}`, floorId: floor.id, position: entrance.position, kind: 'entrance', refId: entrance.id },
      { id: `node-${entranceDoor.id}`, floorId: floor.id, position: entranceDoor.position, kind: 'door', refId: entranceDoor.id },
    )
    edges.push(
      { id: `edge-${entrance.id}-door`, fromNodeId: `node-${entrance.id}`, toNodeId: `node-${entranceDoor.id}`, kind: 'door' },
      {
        id: `edge-${entrance.id}-corridor`,
        fromNodeId: `node-${entranceDoor.id}`,
        toNodeId: `node-${floor.id}-corridor-center`,
        kind: 'walk',
      },
    )

    const staircase = floor.staircases[0]
    nodes.push({
      id: `node-${staircase.id}`,
      floorId: floor.id,
      position: staircase.position,
      kind: 'stair',
      refId: staircase.id,
    })
    edges.push({
      id: `edge-${staircase.id}-corridor`,
      fromNodeId: `node-${staircase.id}`,
      toNodeId: `node-${floor.id}-corridor-east`,
      kind: 'walk',
    })
  }

  const lowerStair = floors[0].staircases[0]
  const upperStair = floors[1].staircases[0]
  edges.push({
    id: `edge-${lowerStair.id}-${upperStair.id}`,
    fromNodeId: `node-${lowerStair.id}`,
    toNodeId: `node-${upperStair.id}`,
    kind: 'stair',
  })

  return { nodes, edges }
}

const firstFloor = createFloor(1, 'Ground floor', 'floor-2', 'floor-2-staircase')
const secondFloor = createFloor(2, 'Upper floor', 'floor-1', 'floor-1-staircase')

const building: Building = {
  id: 'building-willow-creek',
  name: 'Willow Creek School',
  width: halfBuildingWidth * 2,
  depth: halfBuildingDepth * 2,
  floors: [firstFloor, secondFloor],
}

export const fictionalSchool: School = {
  id: 'school-willow-creek',
  name: 'Willow Creek School',
  description: 'A fictional two-floor school campus for interactive wayfinding.',
  formatVersion: SCHOOL_MAP_FORMAT_VERSION,
  coordinateSystem: {
    units: 'metres',
    scale: 1,
    xAxis: 'east',
    zAxis: 'north',
    elevationDatum: 'building-ground',
  },
  buildings: [building],
  navigation: createNavigation(building.floors),
}
