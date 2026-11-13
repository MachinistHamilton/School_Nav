import type { Building, Door, Floor, Room, School, Wall } from '../types/school'

const wallHeight = 2.8
const wallThickness = 0.18
const corridorHalfWidth = 1.5
const halfBuildingWidth = 12
const halfBuildingDepth = 8
const roomDoorWidth = 1.1

interface RoomLayout {
  name: string
  category: string
  position: readonly [number, number]
  width: number
  depth: number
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

  return entries.map((room, index) => ({
    id: `room-${level}-${index + 1}`,
    number: `${level}${String(index + 1).padStart(2, '0')}`,
    ...room,
  }))
}

function createWalls(): Wall[] {
  const walls: Wall[] = [
    { id: 'north-exterior', start: [-12, 8], end: [12, 8], height: wallHeight, thickness: wallThickness, kind: 'exterior' },
    { id: 'west-exterior', start: [-12, -8], end: [-12, 8], height: wallHeight, thickness: wallThickness, kind: 'exterior' },
    { id: 'east-exterior', start: [12, -8], end: [12, 8], height: wallHeight, thickness: wallThickness, kind: 'exterior' },
    { id: 'south-exterior-west', start: [-12, -8], end: [-1.4, -8], height: wallHeight, thickness: wallThickness, kind: 'exterior' },
    { id: 'south-entrance-opening', start: [-1.4, -8], end: [1.4, -8], height: wallHeight, thickness: wallThickness, kind: 'exterior' },
    { id: 'south-exterior-east', start: [1.4, -8], end: [12, -8], height: wallHeight, thickness: wallThickness, kind: 'exterior' },
    { id: 'west-room-split-south', start: [-6.75, -8], end: [-6.75, -1.5], height: wallHeight, thickness: wallThickness, kind: 'partition' },
    { id: 'east-room-split-south', start: [6.75, -8], end: [6.75, -1.5], height: wallHeight, thickness: wallThickness, kind: 'partition' },
    { id: 'west-room-split-north', start: [-6.75, 1.5], end: [-6.75, 8], height: wallHeight, thickness: wallThickness, kind: 'partition' },
    { id: 'east-room-split-north', start: [6.75, 1.5], end: [6.75, 8], height: wallHeight, thickness: wallThickness, kind: 'partition' },
  ]

  for (let index = 0; index < 4; index += 1) {
    const left = index < 2 ? -12 + index * 5.25 : 1.5 + (index - 2) * 5.25
    const right = left + 5.25
    for (const [side, z] of [['south', -corridorHalfWidth], ['north', corridorHalfWidth]] as const) {
      walls.push({
        id: `${side}-room-wall-${index + 1}`,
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

function createDoors(walls: Wall[], level: number): Door[] {
  const corridorWalls = walls.filter((wall) => wall.id.startsWith('south-room-wall') || wall.id.startsWith('north-room-wall'))

  return [
    ...corridorWalls.map((wall): Door => ({
      id: `${wall.id}-door`,
      wallId: wall.id,
      position: [(wall.start[0] + wall.end[0]) / 2, wall.start[1]],
      width: roomDoorWidth,
      kind: 'room' as const,
    })),
    {
      id: `main-entrance-door-${level}`,
      wallId: 'south-entrance-opening',
      position: [0, -8],
      width: 2.8,
      kind: 'entrance' as const,
    },
  ]
}

function createFloor(level: number, name: string, connectsToFloorId: string): Floor {
  const rooms = createRooms(level)
  const walls = createWalls()

  return {
    id: `floor-${level}`,
    name,
    level,
    width: halfBuildingWidth * 2,
    depth: halfBuildingDepth * 2,
    rooms,
    walls,
    doors: createDoors(walls, level),
    staircases: [{
      id: `main-staircase-${level}`,
      name: 'Main staircase',
      position: [9.5, 0],
      width: 2.1,
      depth: 2.4,
      steps: 8,
      connectsToFloorId,
    }],
    entrances: [{
      id: `main-entrance-${level}`,
      name: 'Main entrance',
      position: [0, -8.65],
      width: 2.8,
      depth: 1.3,
      facing: 'south',
    }],
  }
}

const firstFloor = createFloor(1, 'Ground floor', 'floor-2')
const secondFloor = createFloor(2, 'Upper floor', 'floor-1')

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
  buildings: [building],
}
