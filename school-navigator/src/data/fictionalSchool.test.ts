import { describe, expect, it } from 'vitest'
import { fictionalSchool } from './fictionalSchool'

describe('fictional school map data', () => {
  const building = fictionalSchool.buildings[0]

  it('keeps every room within its building and outside the corridor', () => {
    for (const floor of building.floors) {
      for (const room of floor.rooms) {
        expect(Math.abs(room.position[0]) + room.width / 2).toBeLessThanOrEqual(floor.width / 2)
        expect(Math.abs(room.position[1]) + room.depth / 2).toBeLessThanOrEqual(floor.depth / 2)
        expect(Math.abs(room.position[1]) - room.depth / 2).toBeGreaterThanOrEqual(1.5)
      }
    }
  })

  it('links each door to a wall and each staircase to another floor', () => {
    for (const floor of building.floors) {
      const wallIds = new Set(floor.walls.map((wall) => wall.id))
      const floorIds = new Set(building.floors.map((entry) => entry.id))

      expect(floor.doors.length).toBeGreaterThan(0)
      expect(floor.doors.every((door) => wallIds.has(door.wallId))).toBe(true)
      expect(floor.staircases.length).toBeGreaterThan(0)
      expect(floor.staircases.every((staircase) =>
        floorIds.has(staircase.connectsToFloorId) &&
        staircase.connectsToFloorId !== floor.id,
      )).toBe(true)
    }
  })

  it('uses unique stable IDs for the modeled objects', () => {
    const ids = [
      fictionalSchool.id,
      building.id,
      ...fictionalSchool.navigation.nodes.map((node) => node.id),
      ...fictionalSchool.navigation.edges.map((edge) => edge.id),
    ]
    for (const floor of building.floors) {
      ids.push(
        floor.id,
        ...floor.rooms.flatMap((room) => [room.id, room.boundary.id]),
        ...floor.walls.map((wall) => wall.id),
        ...floor.doors.map((door) => door.id),
        ...floor.staircases.map((staircase) => staircase.id),
        ...floor.entrances.map((entrance) => entrance.id),
        ...floor.walkableSpaces.map((space) => space.id),
      )
    }

    expect(new Set(ids).size).toBe(ids.length)
  })
})
