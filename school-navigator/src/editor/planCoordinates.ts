import type { Point2 } from '../types/school'

/**
 * Image pixels and school-map coordinates are different spaces.
 *
 * Image space: origin at the top-left of the uploaded raster, +x right, +y down.
 * These values are display pixels of the stored image. They are not metres.
 * A PDF page is rasterized only so it can be shown; that render scale is not a
 * real-world measurement.
 *
 * Plan space is the Milestone 2A frame: `[x, z]`, +x east, +z north. Draft
 * annotations are stored in this frame in metres. Nothing in the image — DPI,
 * PDF page size, or pixel dimensions — is treated as a measured length.
 *
 * The administrator supplies the only scale: two image points and the real
 * distance between them. `origin` is the image pixel that maps to plan [0, 0].
 * `rotationRadians` is the counterclockwise angle, in a y-up image frame, from
 * image +x (right) to plan +x (east). Zero means image right is east and image
 * up is north.
 *
 *   ux = px - origin.x
 *   uy = origin.y - py
 *   east  = ux cos θ + uy sin θ
 *   north = -ux sin θ + uy cos θ
 *   plan  = [east, north] * metresPerPixel
 *
 * Publishing copies these plan metres into a school map and does not apply the
  * image transform again. With scale 1, `mapPointToScene` keeps scene X/Z equal
  * to these metres. Image pixels and DPI are never a measurement.
 */
export interface ImagePoint {
  x: number
  y: number
}

export interface PlanCalibration {
  origin: ImagePoint
  rotationRadians: number
  metresPerPixel: number | null
  reference: {
    start: ImagePoint
    end: ImagePoint
    distanceMetres: number
  } | null
}

export interface ScaleCalibration {
  metresPerPixel: number
  reference: {
    start: ImagePoint
    end: ImagePoint
    distanceMetres: number
  }
}

export function emptyCalibration(): PlanCalibration {
  return {
    origin: { x: 0, y: 0 },
    rotationRadians: 0,
    metresPerPixel: null,
    reference: null,
  }
}

export function imageCenterOrigin(width: number, height: number): ImagePoint {
  return { x: width / 2, y: height / 2 }
}

export function pixelDistance(start: ImagePoint, end: ImagePoint): number {
  return Math.hypot(end.x - start.x, end.y - start.y)
}

/** Real metres per image pixel. Rejects missing, zero, or negative distances. */
export function calibrateScale(
  start: ImagePoint,
  end: ImagePoint,
  distanceMetres: number,
): ScaleCalibration | { error: string } {
  if (!Number.isFinite(distanceMetres) || distanceMetres <= 0) {
    return { error: 'Enter a real distance greater than zero. The image itself does not supply a scale.' }
  }
  if (!isFinitePoint(start) || !isFinitePoint(end)) {
    return { error: 'Choose two points on the plan image.' }
  }
  const pixels = pixelDistance(start, end)
  if (pixels <= 0) {
    return { error: 'The two reference points are the same. Choose two different points.' }
  }
  return {
    metresPerPixel: distanceMetres / pixels,
    reference: { start: { ...start }, end: { ...end }, distanceMetres },
  }
}

export function pixelToPlan(pixel: ImagePoint, calibration: PlanCalibration): Point2 | null {
  if (!isCalibrated(calibration) || !isFinitePoint(pixel)) return null
  const ux = pixel.x - calibration.origin.x
  const uy = calibration.origin.y - pixel.y
  const cosine = Math.cos(calibration.rotationRadians)
  const sine = Math.sin(calibration.rotationRadians)
  const east = ux * cosine + uy * sine
  const north = -ux * sine + uy * cosine
  return [east * calibration.metresPerPixel, north * calibration.metresPerPixel]
}

export function planToPixel(point: Point2, calibration: PlanCalibration): ImagePoint | null {
  if (!isCalibrated(calibration) || !isFinitePlanPoint(point)) return null
  const east = point[0] / calibration.metresPerPixel
  const north = point[1] / calibration.metresPerPixel
  const cosine = Math.cos(calibration.rotationRadians)
  const sine = Math.sin(calibration.rotationRadians)
  const ux = east * cosine - north * sine
  const uy = east * sine + north * cosine
  return {
    x: calibration.origin.x + ux,
    y: calibration.origin.y - uy,
  }
}

export function isCalibrated(calibration: PlanCalibration): calibration is PlanCalibration & { metresPerPixel: number } {
  return Number.isFinite(calibration.metresPerPixel) && (calibration.metresPerPixel ?? 0) > 0
    && Number.isFinite(calibration.rotationRadians)
    && isFinitePoint(calibration.origin)
}

function isFinitePoint(point: ImagePoint): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y)
}

function isFinitePlanPoint(point: Point2): boolean {
  return Number.isFinite(point[0]) && Number.isFinite(point[1])
}
