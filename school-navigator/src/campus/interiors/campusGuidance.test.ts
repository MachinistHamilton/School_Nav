import { describe, expect, it } from 'vitest'
import { classroomApproach, fEntrances } from './interiorPlans'
import { campusFloorPoint, guidanceSteps } from './campusGuidance'

describe('Campus guided camera positions', () => {
  it('keeps bends and endpoints in the same registered frame as the building', () => {
    for (const entrance of fEntrances) {
      const route = classroomApproach('F', 1, entrance.id, 'F114')
      if (route.status !== 'found') throw new Error(route.message)
      const steps = guidanceSteps(route)
      expect(steps[0].position).toEqual(campusFloorPoint('F', 1, entrance.point))
      expect(steps.at(-1)?.position).toEqual(campusFloorPoint('F', 1, route.points.at(-1)!))
      for (const point of route.points) expect(steps.map((step) => step.position)).toContainEqual(campusFloorPoint('F', 1, point))
      expect(steps.length).toBeGreaterThan(route.points.length)
      expect(steps.every((step) => Number.isFinite(step.bearing))).toBe(true)
      expect(steps.at(-1)?.bearing).toBe(steps.at(-2)?.bearing)
    }
  })

  it('faces opposite ways for opposite corridor approaches and ignores duplicate points', () => {
    const lower = guidanceSteps({ status: 'found', points: [[526, 811], [526, 811], [832, 811]], instructions: [] })
    const right = guidanceSteps({ status: 'found', points: [[1068, 811], [832, 811]], instructions: [] })
    expect(Math.abs(lower[0].bearing - right[0].bearing)).toBeCloseTo(180, 5)
    expect(lower.slice(1).every((step, i) => step.position.join() !== lower[i].position.join())).toBe(true)
    expect(() => guidanceSteps({ status: 'found', points: [[1, 1], [1, 1]], instructions: [] })).toThrow('distinct')
  })
})
