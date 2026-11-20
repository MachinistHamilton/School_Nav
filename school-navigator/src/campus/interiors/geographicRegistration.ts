import type { Point2 } from '../../types/school'
import type { BuildingCode } from '../barrieCampus'
import type { LngLat } from '../campusGeography'
import registrations from './campusRegistrations.json'
import alignment from './floorAlignment.json'
import { geographicMetres, metresToLngLat } from './fGeographicPilot'
import { floorRegistration, registerFloorPoint } from './floorRegistration'

// Each building's Level 1 plan was fitted to its OpenStreetMap footprint by
// scripts/fitCampusRegistrations.mjs (rotation, scale and position that maximise overlap).
// Other floors are drawn on the same sheet with the same heading but possibly a different scale, so
// each is placed by a scale and shift into the Level 1 drawing (scripts/alignCampusFloors.mjs:
// footprints and rooms overlap most, stairs and lifts line up, and stair-tread size gives the scale).
// The reviewed stair-core anchors remain the fallback.
// Positions are display alignment, not a survey.
interface Fit { a: number; b: number; tx: number; ty: number; metricsPlan: { iou: number } }
const fits = registrations as Record<string, Fit>
const shifts = alignment as unknown as Record<string, Record<string, [number, number, number]>>

export const registeredBuildings = Object.keys(fits) as BuildingCode[]

export function fitQuality(buildingId: BuildingCode): number | undefined {
  return fits[buildingId]?.metricsPlan.iou
}

// A floor's drawing coordinates in the Level 1 drawing.
export function planToGround(buildingId: BuildingCode, level: number, point: Point2): Point2 {
  if (level === 1) return point
  const shift = shifts[buildingId]?.[level]
  if (shift) return [point[0] * shift[0] + shift[1], point[1] * shift[0] + shift[2]]
  // Floor -> shared campus frame -> Level 1 plan frame.
  const floor = floorRegistration(buildingId, level), base = floorRegistration(buildingId, 1)
  return registerFloorPoint({ source: base.campus, campus: base.source }, registerFloorPoint(floor, point))
}

export function planToMetres(buildingId: BuildingCode, level: number, point: Point2): Point2 {
  const fit = fits[buildingId]
  if (!fit) throw new Error(`Building ${buildingId} has no geographic registration.`)
  const ground = planToGround(buildingId, level, point)
  return [fit.a * ground[0] - fit.b * ground[1] + fit.tx, fit.b * ground[0] + fit.a * ground[1] + fit.ty]
}

export function planToLngLat(buildingId: BuildingCode, level: number, point: Point2): LngLat {
  return metresToLngLat(planToMetres(buildingId, level, point))
}

// The inverse of planToLngLat, for turning a click on the map into a position on a floor plan.
export function lngLatToPlan(buildingId: BuildingCode, level: number, position: LngLat): Point2 | undefined {
  const fit = fits[buildingId]
  if (!fit) return undefined
  const [mx, my] = geographicMetres(position)
  const x = mx - fit.tx, y = my - fit.ty, det = fit.a * fit.a + fit.b * fit.b
  const ground: Point2 = [(fit.a * x + fit.b * y) / det, (-fit.b * x + fit.a * y) / det]
  if (level === 1) return ground
  const shift = shifts[buildingId]?.[level]
  if (!shift) return undefined
  return [(ground[0] - shift[1]) / shift[0], (ground[1] - shift[2]) / shift[0]]
}
