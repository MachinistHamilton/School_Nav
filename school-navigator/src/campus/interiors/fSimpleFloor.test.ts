import { describe, expect, it } from 'vitest'
import { contains, coveredBy } from '../../builder/geometry'
import { fSimpleFloor } from './fSimpleFloor'
import { classroomApproach, fEntrances, floorLabel, planRooms } from './interiorPlans'

describe('Simplified F student floor', () => {
  it('retains all transcribed room identities with labels inside their simplified source areas', () => {
    const rooms = planRooms.filter((room) => room.buildingId === 'F')
    expect(fSimpleFloor.rooms.map((room) => room.code).sort()).toEqual(rooms.map((room) => room.code).sort())
    for (const room of rooms) {
      expect(contains(room.point, fSimpleFloor.rooms.find((shape) => shape.code === room.code)!.outline), room.code).toBe(true)
    }
  })

  it('keeps the existing approaches in the simplified corridor without inventing door or stair connections', () => {
    for (const room of planRooms.filter((room) => room.corridorX !== undefined)) {
      for (const start of fEntrances) {
        const route = classroomApproach('F', 1, start.id, room.code)
        expect(route.status).toBe('found')
        if (route.status !== 'found') throw new Error('Expected the existing reviewed approach')
        for (let i = 1; i < route.points.length; i++) {
          expect(coveredBy(route.points[i - 1], route.points[i], fSimpleFloor.corridors), room.code).toBe(true)
        }
        expect(fSimpleFloor.rooms.some((shape) => contains(route.points[route.points.length - 1], shape.outline))).toBe(false)
      }
    }
    expect(classroomApproach('F', 1, 'right', 'F117').status).toBe('unavailable')
    expect(classroomApproach('F', 1, 'workshop', 'F114').status).toBe('unavailable')
  })

  it('names level zero as a basement without renumbering source floors', () => {
    expect(floorLabel(0)).toBe('Basement')
    expect(floorLabel(1)).toBe('Level 1')
    expect(floorLabel(3)).toBe('Level 3')
  })
})
