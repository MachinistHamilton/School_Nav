import type { ImagePoint, PlanCalibration } from '../editor/planCoordinates'
import { pixelToPlan } from '../editor/planCoordinates'
import type { Point2 } from '../types/school'

export interface CampusFootprint {
  id: string
  label: string
  polygon: ImagePoint[]
  approved: boolean
}

export interface CampusRegion {
  x: number
  y: number
  width: number
  height: number
}

export interface CampusExperiment {
  format: 'school-navigator-campus-experiment'
  formatVersion: 1
  coordinateSpace: 'image-pixels'
  image: { width: number; height: number; fileName: string }
  footprints: CampusFootprint[]
  calibration: PlanCalibration | null
}

export function polygonArea(points: readonly ImagePoint[]): number {
  return points.reduce((area, point, index) => {
    const next = points[(index + 1) % points.length]
    return area + point.x * next.y - next.x * point.y
  }, 0) / 2
}

export function polygonProblem(points: readonly ImagePoint[]): string | null {
  if (points.length < 3) return 'A footprint needs at least three vertices.'
  if (points.length > 200) return 'Use no more than 200 vertices per footprint.'
  if (points.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y))) return 'Vertices must be finite image coordinates.'
  if (Math.abs(polygonArea(points)) < 1) return 'The footprint has no usable area.'
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    if (Math.hypot(a.x - b.x, a.y - b.y) < 0.01) return 'Adjacent vertices must be different.'
    for (let j = i + 1; j < points.length; j += 1) {
      if (j === i + 1 || (i === 0 && j === points.length - 1)) continue
      if (intersects(a, b, points[j], points[(j + 1) % points.length])) return 'The footprint crosses or touches itself. Move or remove a vertex.'
    }
  }
  return null
}

function intersects(a: ImagePoint, b: ImagePoint, c: ImagePoint, d: ImagePoint): boolean {
  const cross = (p: ImagePoint, q: ImagePoint, r: ImagePoint) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)
  const abC = cross(a, b, c)
  const abD = cross(a, b, d)
  const cdA = cross(c, d, a)
  const cdB = cross(c, d, b)
  const on = (p: ImagePoint, q: ImagePoint, r: ImagePoint) =>
    Math.abs(cross(p, q, r)) < 1e-8 && r.x >= Math.min(p.x, q.x) && r.x <= Math.max(p.x, q.x)
      && r.y >= Math.min(p.y, q.y) && r.y <= Math.max(p.y, q.y)
  return (abC * abD < 0 && cdA * cdB < 0) || on(a, b, c) || on(a, b, d) || on(c, d, a) || on(c, d, b)
}

/** Normalize for display only; these units never become published map metres. */
export function campusScenePoint(point: ImagePoint, image: { width: number; height: number }): [number, number] {
  const scale = 100 / Math.max(image.width, image.height)
  return [(point.x - image.width / 2) * scale, (point.y - image.height / 2) * scale]
}

export function calibratedFootprint(footprint: CampusFootprint, calibration: PlanCalibration): Point2[] {
  return footprint.polygon.map((point) => {
    const metres = pixelToPlan(point, calibration)
    if (!metres) throw new Error('A valid measured scale is required to convert campus footprints to metres.')
    return metres
  })
}
