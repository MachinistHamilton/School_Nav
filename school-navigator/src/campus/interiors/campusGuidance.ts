import type { Point2 } from '../../types/school'
import type { LngLat } from '../campusGeography'
import type { BuildingCode } from '../barrieCampus'
import { referencePoint } from '../campusReference'
import { floorRegistration, registerFloorPoint } from './floorRegistration'
import type { PlanRoute } from './interiorPlans'

export type CampusCamera = '3d' | 'top' | 'follow' | 'overview'
export interface GuidanceStep { position: LngLat; bearing: number }
export interface CampusGuidance {
  roomCode: string
  points: LngLat[]
  steps: GuidanceStep[]
  index: number
}

export function campusFloorPoint(buildingId: BuildingCode, level: number, point: Point2): LngLat {
  return referencePoint(registerFloorPoint(floorRegistration(buildingId, level), point))
}

// Keep every corridor bend and stop exactly at the reviewed approach endpoint.
// The spacing is in source drawing units, not a measured walking distance.
export function guidanceSteps(route: Extract<PlanRoute, { status: 'found' }>): GuidanceStep[] {
  if (route.points.length < 2) throw new Error('Guided viewing needs a reviewed corridor segment.')
  const positions: LngLat[] = [campusFloorPoint('F', 1, route.points[0])]
  for (let i = 1; i < route.points.length; i++) {
    const a = route.points[i - 1], b = route.points[i]
    const count = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 60)
    for (let step = 1; step <= count; step++) {
      positions.push(campusFloorPoint('F', 1, [a[0] + (b[0] - a[0]) * step / count, a[1] + (b[1] - a[1]) * step / count]))
    }
  }
  if (positions.length < 2) throw new Error('Guided viewing needs two distinct corridor positions.')
  return positions.map((position, i) => {
    const a = positions[i === positions.length - 1 ? i - 1 : i]
    let target = i === positions.length - 1 ? i : i + 1
    // Look down the corridor rather than turning toward a tiny entrance offset.
    while (target < positions.length - 1 && Math.hypot(positions[target][0] - a[0], positions[target][1] - a[1]) < .00001) target++
    const b = positions[target]
    return { position, bearing: Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI }
  })
}
