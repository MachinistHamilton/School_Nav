import { describe, expect, it } from 'vitest'
import { multiply, pathRings, ringArea } from './planVectors.mjs'
import { readFileSync } from 'node:fs'
import { buildingPlanLevels, parseInteriorBuilding, planRooms, fEntrances, classroomApproach } from '../src/campus/interiors/interiorPlans'
import { contains } from '../src/builder/geometry'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { campusBuildingInterior } from '../src/campus/interiors/campusBuildingModels'
import { sourceRoomLabels, roomDirectoryEntries } from './campusRoomLabels.mjs'

describe('Source PDF vector conversion', () => {
  it('draws every pilot approach on the white corridor in the supplied F plan, not through shaded rooms', async () => {
    const floor = parseInteriorBuilding(JSON.parse(readFileSync('public/campus-plans/F.json', 'utf8')), 'F').floors[0]
    const image = await loadImage('public/campus-plans/F-1.png')
    const canvas = createCanvas(image.width, image.height)
    const context = canvas.getContext('2d')
    context.drawImage(image, 0, 0)
    for (const room of planRooms.filter((room) => room.corridorX !== undefined)) {
      for (const entrance of fEntrances) {
        const route = classroomApproach('F', 1, entrance.id, room.code)
        expect(route.status).toBe('found')
        for (let i = 1; i < route.points.length; i++) {
          const a = route.points[i - 1], b = route.points[i]
          const samples = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]))
          for (let step = 0; step <= samples; step++) {
            const t = step / samples
            const x = Math.round((a[0] + (b[0] - a[0]) * t - floor.crop[0]) / floor.crop[2] * image.width)
            const y = Math.round((a[1] + (b[1] - a[1]) * t - floor.crop[1]) / floor.crop[3] * image.height)
            const [r, g, blue] = context.getImageData(x, y, 1, 1).data
            expect(Math.min(r, g, blue), `${room.code} from ${entrance.id}, source sample ${x},${y}`).toBeGreaterThan(238)
          }
        }
      }
    }
  })
  it('loads every supplied floor with source-aligned geometry, including E level zero but not B', () => {
    let floors = 0
    const directory = []
    for (const code of Object.keys(buildingPlanLevels)) {
      const model = parseInteriorBuilding(JSON.parse(readFileSync(`public/campus-plans/${code}.json`, 'utf8')), code)
      directory.push(...roomDirectoryEntries(model))
      for (const floor of model.floors) {
        expect(floor.shapes.length).toBeGreaterThan(0)
        expect(floor.walls.length).toBeGreaterThan(0)
        expect(floor.labels.length).toBeGreaterThan(0)
        expect(floor.labels).toEqual(sourceRoomLabels(code, floor.level, floor.crop))
        const [x, y, w, h] = floor.crop
        for (const point of [...floor.walls.flat(), ...floor.shapes.flatMap((shape) => shape.rings.flat()), ...floor.labels.map((label) => label.point)]) {
          expect(contains(point, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]])).toBe(true)
        }
      }
      floors += model.floors.length
    }
    expect(floors).toBe(23)
    expect(JSON.parse(readFileSync('src/campus/interiors/campusRooms.json', 'utf8'))).toEqual(directory)
    expect(() => parseInteriorBuilding({}, 'B')).toThrow()
  })
  it('retains the printed room labels without guessing floors from digits or removing repeated labels', () => {
    const c = parseInteriorBuilding(JSON.parse(readFileSync('public/campus-plans/C.json', 'utf8')), 'C')
    expect(c.floors.filter((floor) => floor.labels.some((label) => label.code === 'C108')).map((floor) => floor.level)).toEqual([1, 2])
    const m = parseInteriorBuilding(JSON.parse(readFileSync('public/campus-plans/M.json', 'utf8')), 'M')
    expect(m.floors.find((floor) => floor.level === 3).labels.filter((label) => label.code === 'M324')).toHaveLength(2)
    const a = parseInteriorBuilding(JSON.parse(readFileSync('public/campus-plans/A.json', 'utf8')), 'A')
    expect(a.floors[0].labels.some((label) => label.code === 'A111/A110')).toBe(true)
    const invalid = JSON.parse(readFileSync('public/campus-plans/J.json', 'utf8'))
    invalid.floors[0].labels[0].point = [-1, -1]
    expect(() => parseInteriorBuilding(invalid, 'J')).toThrow('invalid room label')
    invalid.floors[0].labels[0] = { code: 'F114', point: [500, 1000] }
    expect(() => parseInteriorBuilding(invalid, 'J')).toThrow('invalid room label')
  })
  it('registers all 23 real source floors as finite closed polygons with stable floor identities and elevations', () => {
    let floors = 0
    for (const code of Object.keys(buildingPlanLevels)) {
      const model = parseInteriorBuilding(JSON.parse(readFileSync(`public/campus-plans/${code}.json`, 'utf8')), code)
      const combined = campusBuildingInterior(model, 'all')
      for (const floor of model.floors) {
        const geometry = campusBuildingInterior(model, floor.level)
        const expected = combined.features.filter((feature) => feature.properties.level === floor.level)
        if (floor.level === 0) expect(expected).toHaveLength(0)
        else expect(geometry.features).toEqual(expected)
        expect(geometry.features.some((feature) => feature.properties.kind === (code === 'F' ? 'room' : 'wall'))).toBe(true)
        expect(geometry.features.some((feature) => feature.properties.kind !== 'wall')).toBe(true)
        for (const feature of geometry.features) {
          expect(feature.properties.campusId).toBe(code)
          expect(feature.properties.height).toBeGreaterThan(feature.properties.base)
          const ring = feature.geometry.coordinates[0]
          expect(ring[ring.length - 1]).toEqual(ring[0])
          expect(ring.flat().every(Number.isFinite)).toBe(true)
        }
        floors++
      }
    }
    expect(floors).toBe(23)
  })
  it('composes nested PDF transforms before converting to top-left page coordinates', () => {
    const matrix = multiply([1, 0, 0, -1, 0, 100], multiply([2, 0, 0, 2, 10, 20], [1, 0, 0, 1, 3, 4]))
    const rings = pathRings([0, 0, 0, 1, 4, 0, 1, 4, 2, 1, 0, 2, 4], matrix)
    expect(rings).toEqual([[[16, 72], [24, 72], [24, 68], [16, 68]]])
    expect(ringArea(rings[0])).toBe(32)
  })
  it('keeps disjoint contours separate and retains curved boundaries', () => {
    const rings = pathRings([0, 0, 0, 2, 0, 4, 4, 4, 4, 0, 1, 0, 0, 4,
      0, 10, 0, 1, 12, 0, 1, 12, 2, 4], [1, 0, 0, 1, 0, 0])
    expect(rings).toHaveLength(2)
    expect(rings[0]).toContainEqual([4, 0])
    expect(rings[0].length).toBeGreaterThan(10)
    expect(() => pathRings([99], [1, 0, 0, 1, 0, 0])).toThrow('Unsupported')
  })
})
