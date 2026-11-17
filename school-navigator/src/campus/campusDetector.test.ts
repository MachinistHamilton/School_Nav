import { describe, expect, it } from 'vitest'
import type { DetectionSource } from '../editor/detection/types'
import { calibrateScale } from '../editor/planCoordinates'
import { campusFootprintDetector } from './campusDetector'
import { calibratedFootprint, campusScenePoint, polygonArea, polygonProblem } from './campusGeometry'

function raster(width = 120, height = 100): DetectionSource {
  return { width, height, rgba: new Uint8ClampedArray(width * height * 4).fill(255) }
}

function rectangle(source: DetectionSource, x: number, y: number, w: number, h: number, rgb = [0, 105, 160]) {
  for (let py = y; py < y + h; py += 1) {
    for (let px = x; px < x + w; px += 1) {
      source.rgba.set([...rgb, 255], (py * source.width + px) * 4)
    }
  }
}

describe('campus footprint detection', () => {
  it('retains separate relative footprints with no automatic approval or building labels', () => {
    const source = raster()
    rectangle(source, 10, 15, 25, 30)
    rectangle(source, 70, 55, 35, 25)
    const result = campusFootprintDetector.detect(source)
    expect(result.footprints).toHaveLength(2)
    const [a, b] = result.footprints
    expect(a.approved).toBe(false)
    expect(a.label).toBe('')
    expect(a.polygon).toHaveLength(4)
    expect(Math.min(...a.polygon.map((point) => point.x))).toBe(11)
    expect(Math.min(...b.polygon.map((point) => point.x))).toBe(71)
    expect(new Set(result.footprints.map((footprint) => footprint.id)).size).toBe(2)
  })

  it('extracts a concave outline rather than replacing it with a bounding rectangle', () => {
    const source = raster()
    rectangle(source, 10, 10, 20, 60)
    rectangle(source, 10, 50, 55, 20)
    const result = campusFootprintDetector.detect(source)
    expect(result.footprints).toHaveLength(1)
    expect(result.footprints[0].polygon.length).toBeGreaterThan(4)
    expect(polygonProblem(result.footprints[0].polygon)).toBeNull()
    expect(Math.abs(polygonArea(result.footprints[0].polygon))).toBeLessThan(55 * 60)
  })

  it('does not treat interior white letter strokes as walls or extra footprints', () => {
    const source = raster()
    rectangle(source, 20, 20, 50, 50)
    rectangle(source, 35, 30, 5, 20, [255, 255, 255])
    rectangle(source, 35, 45, 20, 5, [255, 255, 255])
    const result = campusFootprintDetector.detect(source)
    expect(result.footprints).toHaveLength(1)
    expect(result.footprints[0].polygon).toHaveLength(4)
    expect(result.warnings.join(' ')).toContain('holes')
  })

  it('filters small icons, thin blue borders, and non-blue shapes', () => {
    const source = raster()
    rectangle(source, 1, 1, 110, 2)
    rectangle(source, 15, 15, 2, 2)
    rectangle(source, 30, 30, 20, 20, [30, 170, 30])
    rectangle(source, 70, 30, 20, 20, [20, 20, 20])
    expect(campusFootprintDetector.detect(source).footprints).toEqual([])
  })

  it('uses the chosen region without moving candidates to a crop-local origin', () => {
    const source = raster()
    rectangle(source, 10, 10, 20, 20)
    rectangle(source, 70, 50, 30, 30)
    const result = campusFootprintDetector.detect(source, { x: 60, y: 40, width: 55, height: 55 })
    expect(result.footprints).toHaveLength(1)
    expect(Math.min(...result.footprints[0].polygon.map((point) => point.x))).toBe(71)
    expect(Math.min(...result.footprints[0].polygon.map((point) => point.y))).toBe(51)
  })

  it('honestly leaves touching building sections merged and blue non-buildings reviewable', () => {
    const source = raster()
    rectangle(source, 20, 20, 25, 40)
    rectangle(source, 45, 40, 30, 20)
    const result = campusFootprintDetector.detect(source)
    expect(result.footprints).toHaveLength(1)
    expect(result.warnings.join(' ')).toContain('merge')
    expect(result.footprints[0].approved).toBe(false)
  })

  it('returns no candidates for blank images and refuses invalid regions/rasters', () => {
    const source = raster()
    expect(campusFootprintDetector.detect(source).footprints).toEqual([])
    expect(() => campusFootprintDetector.detect({ ...source, rgba: new Uint8ClampedArray(4) })).toThrow('incomplete')
    expect(() => campusFootprintDetector.detect(source, { x: -1, y: 0, width: 10, height: 10 })).toThrow('inside')
  })
})

describe('campus geometry and calibration', () => {
  const footprint = { id: 'building-A', label: 'A', approved: true,
    polygon: [{ x: 20, y: 10 }, { x: 40, y: 10 }, { x: 40, y: 30 }, { x: 20, y: 30 }] }

  it('keeps unscaled image placement and does not pretend normalization is metres', () => {
    expect(campusScenePoint({ x: 20, y: 10 }, { width: 100, height: 80 })).toEqual([-30, -30])
    expect(campusScenePoint({ x: 40, y: 30 }, { width: 100, height: 80 })).toEqual([-10, -10])
  })

  it('supports a measured conversion through the existing calibrated pixel transform', () => {
    const measured = calibrateScale({ x: 20, y: 10 }, { x: 40, y: 10 }, 10)
    if ('error' in measured) throw new Error(measured.error)
    const points = calibratedFootprint(footprint, { ...measured, origin: { x: 20, y: 10 }, rotationRadians: 0 })
    expect(points).toEqual([[0, 0], [10, 0], [10, -10], [0, -10]])
    expect(() => calibratedFootprint(footprint, { origin: { x: 0, y: 0 }, rotationRadians: 0, metresPerPixel: null, reference: null })).toThrow('measured scale')
  })

  it('blocks self-intersections and degenerate edited polygons while accepting concave ones', () => {
    expect(polygonProblem([{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 10, y: 0 }, { x: 0, y: 5 }])).not.toBeNull()
    expect(polygonProblem([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }])).not.toBeNull()
    expect(polygonProblem([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 5 }, { x: 10, y: 10 }, { x: 0, y: 10 }])).toBeNull()
  })
})
