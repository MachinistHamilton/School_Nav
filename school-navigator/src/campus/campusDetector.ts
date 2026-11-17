import type { DetectionSource } from '../editor/detection/types'
import { polygonArea, polygonProblem, type CampusFootprint, type CampusRegion } from './campusGeometry'
import type { ImagePoint } from '../editor/planCoordinates'

export interface CampusDetectionResult {
  footprints: CampusFootprint[]
  warnings: string[]
  filteredComponents: number
}

export interface CampusFootprintDetector {
  id: string
  detect(source: DetectionSource, region?: CampusRegion): CampusDetectionResult
}

const MAX_SIDE = 1024

export const campusFootprintDetector: CampusFootprintDetector = {
  id: 'local-blue-campus',
  detect(source, region) {
    if (!Number.isInteger(source.width) || !Number.isInteger(source.height) || source.width < 1 || source.height < 1
      || source.rgba.length !== source.width * source.height * 4) throw new Error('The campus raster is incomplete.')
    const area = region ?? { x: 0, y: 0, width: source.width, height: source.height }
    if (![area.x, area.y, area.width, area.height].every(Number.isFinite) || area.width < 1 || area.height < 1
      || area.x < 0 || area.y < 0 || area.x + area.width > source.width || area.y + area.height > source.height) {
      throw new Error('The detection region must lie inside the source image.')
    }
    const scale = Math.max(1, Math.max(area.width, area.height) / MAX_SIDE)
    const width = Math.ceil(area.width / scale)
    const height = Math.ceil(area.height / scale)
    const mask = new Uint8Array(width * height)
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const sx = Math.min(source.width - 1, Math.floor(area.x + x * scale))
        const sy = Math.min(source.height - 1, Math.floor(area.y + y * scale))
        const i = (sy * source.width + sx) * 4
        const r = source.rgba[i]
        const g = source.rgba[i + 1]
        const b = source.rgba[i + 2]
        // Saturated blue/cyan fill, not dark monochrome labels or white letters.
        mask[y * width + x] = source.rgba[i + 3] > 128 && b > 65 && g > 35
          && b > r * 1.35 && g > r * 1.15 && b >= g * 0.95 && b < g * 2.8 ? 1 : 0
      }
    }
    // Remove one-pixel blue connectors/icons without interpreting them as walls.
    const core = new Uint8Array(mask.length)
    for (let y = 1; y < height - 1; y += 1) {
      for (let x = 1; x < width - 1; x += 1) {
        const i = y * width + x
        core[i] = mask[i] && mask[i - 1] && mask[i + 1] && mask[i - width] && mask[i + width] ? 1 : 0
      }
    }
    const components = connectedComponents(core, width, height)
    const footprints: CampusFootprint[] = []
    let filteredComponents = 0
    const minimumArea = Math.max(12, width * height * 0.0003)
    for (const component of components) {
      let minX = width
      let maxX = 0
      let minY = height
      let maxY = 0
      for (const index of component) {
        const x = index % width
        const y = Math.floor(index / width)
        minX = Math.min(minX, x)
        maxX = Math.max(maxX, x)
        minY = Math.min(minY, y)
        maxY = Math.max(maxY, y)
      }
      const w = maxX - minX + 1
      const h = maxY - minY + 1
      if (component.length < minimumArea || component.length > width * height * 0.35
        || Math.max(w / h, h / w) > 12 || component.length / (w * h) < 0.15) {
        filteredComponents += 1
        continue
      }
      const contours = traceContours(component, width)
      const outer = contours.sort((a, b) => Math.abs(polygonArea(b)) - Math.abs(polygonArea(a)))[0]
      if (!outer) { filteredComponents += 1; continue }
      const simplified = simplifyContour(outer, 1.25).map((point) => ({
        x: Math.min(area.x + area.width, area.x + point.x * scale),
        y: Math.min(area.y + area.height, area.y + point.y * scale),
      }))
      if (polygonProblem(simplified)) { filteredComponents += 1; continue }
      footprints.push({ id: `campus-region-${footprints.length + 1}`, label: '', polygon: simplified, approved: false })
      if (footprints.length === 100) break
    }
    return {
      footprints,
      filteredComponents,
      warnings: [
        'Blue regions are candidates, not identified buildings. Reject roads, symbols, legends and branding.',
        'Touching building sections may merge; disconnected parts may split. Redraw section boundaries and label manually.',
        'Internal white labels and holes are not walls. Only the outer contour is retained; courtyards may be filled.',
        'A one-pixel erosion removes narrow blue connectors. Suggested outlines are slightly inset; review against the source.',
        ...(scale > 1 ? ['Detection was downsampled to 1024 pixels on the longest side; small sections may be missed.'] : []),
        ...(footprints.length === 100 ? ['Only the first 100 candidates were retained. Narrow the detection region.'] : []),
      ],
    }
  },
}

function connectedComponents(mask: Uint8Array, width: number, height: number): number[][] {
  const components: number[][] = []
  const seen = new Uint8Array(mask.length)
  for (let start = 0; start < mask.length; start += 1) {
    if (!mask[start] || seen[start]) continue
    const component = [start]
    seen[start] = 1
    for (let cursor = 0; cursor < component.length; cursor += 1) {
      const index = component[cursor]
      const x = index % width
      const y = Math.floor(index / width)
      const neighbors = [x > 0 ? index - 1 : -1, x + 1 < width ? index + 1 : -1,
        y > 0 ? index - width : -1, y + 1 < height ? index + width : -1]
      for (const next of neighbors) {
        if (next < 0 || seen[next] || !mask[next]) continue
        seen[next] = 1
        component.push(next)
      }
    }
    components.push(component)
  }
  return components
}

function traceContours(component: number[], width: number): ImagePoint[][] {
  const pixels = new Set(component)
  const edges = new Map<string, ImagePoint[]>()
  const key = (point: ImagePoint) => `${point.x},${point.y}`
  const edge = (x: number, y: number, nx: number, ny: number) => {
    const id = `${x},${y}`
    const list = edges.get(id) ?? []
    list.push({ x: nx, y: ny })
    edges.set(id, list)
  }
  for (const index of component) {
    const x = index % width
    const y = Math.floor(index / width)
    if (!pixels.has(index - width)) edge(x, y, x + 1, y)
    if (x + 1 === width || !pixels.has(index + 1)) edge(x + 1, y, x + 1, y + 1)
    if (!pixels.has(index + width)) edge(x + 1, y + 1, x, y + 1)
    if (x === 0 || !pixels.has(index - 1)) edge(x, y + 1, x, y)
  }
  const contours: ImagePoint[][] = []
  while (edges.size) {
    const start = edges.keys().next().value
    if (!start) break
    let current = start
    const contour: ImagePoint[] = []
    do {
      const [x, y] = current.split(',').map(Number)
      contour.push({ x, y })
      const outgoing = edges.get(current)
      const next = outgoing?.pop()
      if (!outgoing?.length) edges.delete(current)
      if (!next) break
      current = key(next)
    } while (current !== start)
    if (current === start && contour.length >= 3) contours.push(contour)
  }
  return contours
}

function simplifyContour(points: ImagePoint[], tolerance: number): ImagePoint[] {
  const corners = points.filter((point, i) => {
    const before = points[(i + points.length - 1) % points.length]
    const after = points[(i + 1) % points.length]
    return (point.x - before.x) * (after.y - point.y) !== (point.y - before.y) * (after.x - point.x)
  })
  if (corners.length <= 4) return corners
  const start = corners[0]
  let farthest = 1
  for (let i = 2; i < corners.length; i += 1) {
    if (Math.hypot(corners[i].x - start.x, corners[i].y - start.y)
      > Math.hypot(corners[farthest].x - start.x, corners[farthest].y - start.y)) farthest = i
  }
  return [...simplifyLine(corners.slice(0, farthest + 1), tolerance).slice(0, -1),
    ...simplifyLine([...corners.slice(farthest), corners[0]], tolerance).slice(0, -1)]
}

function simplifyLine(points: ImagePoint[], tolerance: number): ImagePoint[] {
  const a = points[0]
  const b = points[points.length - 1]
  let furthest = 0
  let distance = tolerance
  for (let i = 1; i < points.length - 1; i += 1) {
    const point = points[i]
    const dx = b.x - a.x
    const dy = b.y - a.y
    const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy)))
    const d = Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy)
    if (d > distance) { distance = d; furthest = i }
  }
  if (!furthest) return [a, b]
  return [...simplifyLine(points.slice(0, furthest + 1), tolerance).slice(0, -1),
    ...simplifyLine(points.slice(furthest), tolerance)]
}
