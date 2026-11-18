import type { Point2 } from '../../types/school'
import type { LngLat } from '../campusGeography'
import type { BuildingCode } from '../barrieCampus'
import { referencePoint } from '../campusReference'
import { floorRegistration, registerFloorPoint } from './floorRegistration'
import { fGeographicPoint, geographicMetres, metresToLngLat } from './fGeographicPilot'
import type { PlanRoute } from './interiorPlans'

export type CampusCamera = '3d' | 'top' | 'follow' | 'overview'
export interface GuidanceStep { position: LngLat; bearing: number }
export interface CampusGuidance {
  roomCode: string
  points: LngLat[]
  floorStripe: LngLat[]
  steps: GuidanceStep[]
  index: number
}

// Put the stripe just above the corridor extrusion so it stays visible in 3D.
export function fRouteStripe(points: LngLat[]): LngLat[] {
  const metres = points.map(geographicMetres)
  const normals = metres.slice(1).map(([x, y], i): Point2 => {
    const dx = x - metres[i][0], dy = y - metres[i][1]
    const length = Math.hypot(dx, dy)
    return [-dy / length, dx / length]
  })
  const side = (sign: number) => metres.map(([x, y], i) => {
    const before = normals[Math.max(0, i - 1)], after = normals[Math.min(i, normals.length - 1)]
    const scale = sign * .55 / Math.max(.5, 1 + before[0] * after[0] + before[1] * after[1])
    return metresToLngLat([x + (before[0] + after[0]) * scale, y + (before[1] + after[1]) * scale])
  })
  const ring = [...side(1), ...side(-1).reverse()]
  return [...ring, ring[0]]
}

export function campusFloorPoint(buildingId: BuildingCode, level: number, point: Point2): LngLat {
  if (buildingId === 'F' && level === 1) return fGeographicPoint(point)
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
  return stepsWithBearings(positions)
}

export function geographicGuidanceSteps(points: LngLat[]): GuidanceStep[] {
  const positions = [points[0]]
  for (let i = 1; i < points.length; i++) {
    const [x, y] = geographicMetres(points[i - 1]), [a, b] = geographicMetres(points[i])
    const count = Math.ceil(Math.hypot(a - x, b - y) / 8)
    for (let j = 1; j < count; j++) positions.push(metresToLngLat([x + (a - x) * j / count, y + (b - y) * j / count]))
    positions.push(points[i])
  }
  return stepsWithBearings(positions)
}

function stepsWithBearings(positions: LngLat[]): GuidanceStep[] {
  return positions.map((position, i) => {
    const a = positions[i === positions.length - 1 ? i - 1 : i]
    let target = i === positions.length - 1 ? i : i + 1
    // Look down the corridor rather than turning toward a tiny entrance offset.
    while (target < positions.length - 1 && Math.hypot(positions[target][0] - a[0], positions[target][1] - a[1]) < .00001) target++
    const b = positions[target]
    return { position, bearing: Math.atan2((b[0] - a[0]) * Math.cos((a[1] + b[1]) / 2 * Math.PI / 180), b[1] - a[1]) * 180 / Math.PI }
  })
}
