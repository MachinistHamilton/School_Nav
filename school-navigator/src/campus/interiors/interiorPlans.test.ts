import { describe, expect, it } from 'vitest'
import { classroomApproach, fEntrances, fPilotCorridors, findPlanRoom, planRooms } from './interiorPlans'
import { coveredBy } from '../../builder/geometry'

describe('Source-backed interiors', () => {
  it('only resolves transcribed rooms, not every code with a known building letter', () => {
    expect(findPlanRoom('f-114')?.level).toBe(1)
    expect(findPlanRoom('F999')).toBeUndefined()
    expect(findPlanRoom('C108')).toBeUndefined()
  })
  it('keeps every supported entrance-to-classroom approach within the reviewed corridor', () => {
    for (const room of planRooms.filter((room) => room.corridorX !== undefined)) {
      for (const entrance of fEntrances) {
        const route = classroomApproach('F', 1, entrance.id, room.code)
        expect(route.status).toBe('found')
        if (route.status !== 'found') throw new Error(route.message)
        expect(route.points[0]).toEqual(entrance.point)
        expect(route.points.at(-1)).toEqual([room.corridorX, 811])
        expect(route.points).not.toContainEqual(room.point)
        for (let i = 1; i < route.points.length; i++) expect(coveredBy(route.points[i - 1], route.points[i], fPilotCorridors)).toBe(true)
      }
    }
  })
  it('does not invent cross-floor, workshop or unknown-start routes', () => {
    for (const args of [['F', 2, 'lower', 'F114'], ['B', 1, 'lower', 'F114'], ['F', 1, 'unknown', 'F114'], ['F', 1, 'lower', 'F127'], ['F', 1, 'lower', 'F999']] as const) {
      expect(classroomApproach(args[0], args[1], args[2], args[3]).status).toBe('unavailable')
    }
  })
})
