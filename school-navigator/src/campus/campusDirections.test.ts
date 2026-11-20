import { describe, expect, it } from 'vitest'
import { routeDirections } from './campusDirections'
import type { LngLat } from './campusGeography'

const origin: LngLat = [-79.667, 44.411]
const metresPerDegree = Math.PI / 180 * 6371008.8
// Offsets east/north in metres, so each test reads like a walk.
const at = (east: number, north: number): LngLat => [
  origin[0] + east / (metresPerDegree * Math.cos(origin[1] * Math.PI / 180)), origin[1] + north / metresPerDegree,
]

describe('Route directions', () => {
  it('describes a straight walk in one step plus the arrival', () => {
    const steps = routeDirections([at(0, 0), at(0, 40), at(0, 120)], 'Lot F', 'Building F')
    expect(steps.map((step) => step.text)).toEqual(['Leave Lot F and walk 120 m', 'Arrive at Building F'])
  })
  it('uses relative turns and says which side', () => {
    const right = routeDirections([at(0, 0), at(0, 100), at(60, 100)], 'Lot D', 'Library')
    expect(right.map((step) => step.text)).toEqual(['Leave Lot D and walk 100 m', 'Turn right, walk 60 m', 'Arrive at Library'])
    const left = routeDirections([at(0, 0), at(0, 100), at(-60, 100)], 'Lot D', 'Library')
    expect(left[1].text).toBe('Turn left, walk 60 m')
    const bear = routeDirections([at(0, 0), at(0, 100), at(60, 160)], 'Lot D', 'Library')
    expect(bear[1].text).toBe('Bear right, walk 80 m')
  })
  it('ignores a gentle kink and a doorway-sized jog instead of inventing turns', () => {
    const steps = routeDirections([at(0, 0), at(0, 50), at(5, 100), at(5, 103), at(0, 108), at(0, 200)], 'A', 'B')
    expect(steps).toHaveLength(2)
    expect(steps[0].text).toBe('Leave A and walk 200 m')
  })
  it('handles a route with no distance', () => {
    expect(routeDirections([at(0, 0), at(0, 0)], 'A', 'B').map((step) => step.text)).toEqual(['Arrive at B'])
  })
})
