import type { Point2 } from '../types/school'

export const EPSILON = 1e-7
export const distance = (a: Point2, b: Point2) => Math.hypot(b[0] - a[0], b[1] - a[1])
export const along = (a: Point2, b: Point2, t: number): Point2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
const cross = (a: Point2, b: Point2) => a[0] * b[1] - a[1] * b[0]
const subtract = (a: Point2, b: Point2): Point2 => [a[0] - b[0], a[1] - b[1]]

export function project(a: Point2, b: Point2, point: Point2): Point2 {
  const delta = subtract(b, a)
  const lengthSquared = delta[0] ** 2 + delta[1] ** 2
  const t = lengthSquared === 0 ? 0 : ((point[0] - a[0]) * delta[0] + (point[1] - a[1]) * delta[1]) / lengthSquared
  return along(a, b, Math.max(0, Math.min(1, t)))
}

export function sides(polygon: readonly Point2[]): Array<[Point2, Point2]> {
  return polygon.map((point, i) => [point, polygon[(i + 1) % polygon.length]])
}

export function contains(point: Point2, polygon: readonly Point2[]): boolean {
  let inside = false
  for (const [a, b] of sides(polygon)) {
    if (distance(point, project(a, b, point)) < EPSILON) return true
    if ((a[1] > point[1]) !== (b[1] > point[1]) &&
      point[0] < (b[0] - a[0]) * (point[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside
  }
  return inside
}

// Parameters of segment AB at intersections with CD, including collinear overlap.
export function intersections(a: Point2, b: Point2, c: Point2, d: Point2): number[] {
  const r = subtract(b, a)
  const s = subtract(d, c)
  const offset = subtract(c, a)
  const denominator = cross(r, s)
  if (Math.abs(denominator) > EPSILON) {
    const t = cross(offset, s) / denominator
    const u = cross(offset, r) / denominator
    return t >= -EPSILON && t <= 1 + EPSILON && u >= -EPSILON && u <= 1 + EPSILON
      ? [Math.max(0, Math.min(1, t))] : []
  }
  if (Math.abs(cross(offset, r)) > EPSILON) return []
  const lengthSquared = r[0] ** 2 + r[1] ** 2
  if (lengthSquared < EPSILON) return distance(a, project(c, d, a)) < EPSILON ? [0] : []
  const parameter = (point: Point2) => ((point[0] - a[0]) * r[0] + (point[1] - a[1]) * r[1]) / lengthSquared
  const t1 = parameter(c)
  const t2 = parameter(d)
  const start = Math.max(0, Math.min(t1, t2))
  const end = Math.min(1, Math.max(t1, t2))
  return start <= end + EPSILON ? [start, end] : []
}

export function coveredBy(a: Point2, b: Point2, polygons: readonly Point2[][]): boolean {
  const cuts = [0, 1, ...polygons.flatMap((polygon) => sides(polygon).flatMap(([c, d]) => intersections(a, b, c, d)))]
    .sort((left, right) => left - right)
  if (![a, b].every((point) => polygons.some((polygon) => contains(point, polygon)))) return false
  // Test each exact boundary interval, not fixed samples that could skip small gaps.
  return cuts.slice(1).every((end, i) =>
    polygons.some((polygon) => contains(along(a, b, (cuts[i] + end) / 2), polygon)))
}

export function bounds(points: readonly Point2[]) {
  return {
    minX: Math.min(...points.map((point) => point[0])),
    maxX: Math.max(...points.map((point) => point[0])),
    minZ: Math.min(...points.map((point) => point[1])),
    maxZ: Math.max(...points.map((point) => point[1])),
  }
}

export function rectanglesOverlap(a: readonly Point2[], b: readonly Point2[]): boolean {
  const left = bounds(a)
  const right = bounds(b)
  return Math.min(left.maxX, right.maxX) - Math.max(left.minX, right.minX) > EPSILON &&
    Math.min(left.maxZ, right.maxZ) - Math.max(left.minZ, right.minZ) > EPSILON
}
