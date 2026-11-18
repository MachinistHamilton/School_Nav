import { describe, expect, it } from 'vitest'
import { buildingPlanLevels, type InteriorBuilding } from './interiorPlans'
import { floorRegistration, registerFloorPoint } from './floorRegistration'
import { campusBuildingInterior, campusBuildingShells, floorElevation } from './campusBuildingModels'
import { campusReference } from '../campusReference'
import type { BuildingCode } from '../barrieCampus'
import { campusFloorPoint } from './campusGuidance'
import { fGeographicAnchors, fGeographicOutline, fGeographicPoint, fGeographicReference, geographicMetres } from './fGeographicPilot'
import { contains, distance, project, sides } from '../../builder/geometry'

describe('In-place campus buildings', () => {
  it('registers F to the geographic facade without stretching or reflecting its plan', () => {
    const source = floorRegistration('F', 1).source
    source.forEach((point, index) => {
      const mapped = fGeographicPoint(point)
      expect(mapped[0]).toBeCloseTo(fGeographicAnchors[index][0], 9)
      expect(mapped[1]).toBeCloseTo(fGeographicAnchors[index][1], 9)
    })
    const a = geographicMetres(fGeographicPoint([100, 450]))
    const x = geographicMetres(fGeographicPoint([200, 450])), y = geographicMetres(fGeographicPoint([100, 550]))
    expect(Math.hypot(x[0] - a[0], x[1] - a[1])).toBeCloseTo(Math.hypot(y[0] - a[0], y[1] - a[1]), 6)
    expect((x[0] - a[0]) * (y[1] - a[1]) - (x[1] - a[1]) * (y[0] - a[0])).toBeGreaterThan(0)
    expect(campusFloorPoint('F', 1, [832, 811])).toEqual(fGeographicPoint([832, 811]))
    expect(fGeographicReference.footprints.features.map((feature) => feature.properties.campusId)).toEqual(['F'])
    expect(campusFloorPoint('J', 1, [300, 1000])[0]).toBeGreaterThan(-1)
  })

  it('aligns shared floor anchors without reflecting or stretching the source geometry', () => {
    for (const id of Object.keys(buildingPlanLevels) as BuildingCode[]) {
      let campusAnchors
      for (const level of buildingPlanLevels[id]!) {
        const registration = floorRegistration(id, level)
        const mapped = registration.source.map((point) => registerFloorPoint(registration, point))
        expect(mapped[0][0]).toBeCloseTo(registration.campus[0][0], 8)
        expect(mapped[1][1]).toBeCloseTo(registration.campus[1][1], 8)
        if (campusAnchors) expect(registration.campus).toEqual(campusAnchors)
        campusAnchors = registration.campus
        const origin = registerFloorPoint(registration, [0, 0])
        const x = registerFloorPoint(registration, [100, 0]), y = registerFloorPoint(registration, [0, 100])
        expect(Math.hypot(x[0] - origin[0], x[1] - origin[1])).toBeCloseTo(Math.hypot(y[0] - origin[0], y[1] - origin[1]), 8)
        expect((x[0] - origin[0]) * (y[1] - origin[1]) - (x[1] - origin[1]) * (y[0] - origin[0])).toBeGreaterThan(0)
      }
    }
    expect(() => floorRegistration('B', 1)).toThrow('no reviewed display alignment')
    expect(() => registerFloorPoint({ source: [[1, 1], [1, 1]], campus: [[0, 0], [1, 1]] }, [2, 2])).toThrow('distinct')
  })

  it('creates lightweight exterior floor bands without inventing floors for missing plans', () => {
    const shells = campusBuildingShells(campusReference)
    expect(shells.features.filter((item) => item.properties.campusId === 'N' && item.properties.kind === 'shell').map((item) => item.properties.level)).toEqual([1, 2, 3])
    expect(shells.features.filter((item) => item.properties.campusId === 'E' && item.properties.kind === 'shell').map((item) => item.properties.level)).toEqual([1, 2])
    expect(shells.features.find((item) => item.properties.campusId === 'E')?.properties.base).toBe(0)
    expect(shells.features.filter((item) => item.properties.campusId === 'B')).toHaveLength(1)
    expect(shells.features.filter((item) => item.properties.campusId.startsWith('parking-'))).toHaveLength(0)
  })

  it('keeps the basement below Level 1 and exposes it only as an explicit cutaway, not a third above-ground storey', () => {
    const model: InteriorBuilding = { buildingId: 'E', sourceUrl: '/campus-plans/E.pdf', units: 'PDF points',
      floors: [0, 1, 2].map((level) => ({ id: `E-${level}`, level, crop: [0, 0, 2000, 4000], imageUrl: `/campus-plans/E-${level}.png`,
        shapes: [{ color: '#ffffff', rings: [[[700, 2400], [750, 2400], [750, 2450]]] }], walls: [], labels: [] })) }
    expect(floorElevation(0)).toBe(-4.2)
    expect(floorElevation(1)).toBe(0)
    expect(new Set(campusBuildingInterior(model, 'all').features.map((feature) => feature.properties.level))).toEqual(new Set([1, 2]))
    const basement = campusBuildingInterior(model, 0)
    expect(basement.features).toHaveLength(1)
    expect(basement.features[0].properties.level).toBe(0)
    expect(basement.features[0].properties.elevation).toBeLessThan(0)
    expect(basement.features[0].properties.base).toBe(.24)
  })

  it('keeps floor elevation and identity when isolating a floor and does not connect disjoint source contours', () => {
    const room = [[500, 1400], [550, 1400], [550, 1450], [500, 1450]] as [number, number][]
    const model: InteriorBuilding = { buildingId: 'N', sourceUrl: '/campus-plans/N.pdf', units: 'PDF points',
      floors: [1, 2, 3].map((level) => ({ id: `N-${level}`, level, crop: [0, 0, 2000, 4000], imageUrl: `/campus-plans/N-${level}.png`,
        shapes: [{ color: '#ffffff', rings: [room, room.map(([x, y]) => [x + 80, y])] }], walls: [[[500, 1400], [550, 1400]]], labels: [] })) }
    const all = campusBuildingInterior(model, 'all')
    const isolated = campusBuildingInterior(model, 2)
    expect(new Set(isolated.features.map((feature) => feature.properties.level))).toEqual(new Set([2]))
    expect(isolated.features.filter((feature) => feature.properties.kind === 'surface')).toHaveLength(2)
    expect(isolated.features.map((feature) => feature.properties.base)).toEqual(all.features.filter((feature) => feature.properties.level === 2).map((feature) => feature.properties.base))
    expect(isolated.features.every((feature) => feature.properties.campusId === 'N' && feature.properties.base > 4)).toBe(true)
    expect(() => campusBuildingInterior(model, 7)).toThrow('not supplied')
  })

  it('uses selectable F room floors and low cutaway walls, not solid room blocks', () => {
    const model: InteriorBuilding = { buildingId: 'F', sourceUrl: '/campus-plans/F.pdf', units: 'PDF points',
      floors: [{ id: 'F-1', level: 1, crop: [80, 410, 1070, 570], imageUrl: '/campus-plans/F-1.png', shapes: [], walls: [], labels: [] }] }
    const geometry = campusBuildingInterior(model, 1)
    const rooms = geometry.features.filter((feature) => feature.properties.kind === 'room')
    const walls = geometry.features.filter((feature) => feature.properties.kind === 'wall')
    expect(rooms).toHaveLength(19)
    expect(rooms.every((feature) => feature.properties.roomCode && feature.properties.height - feature.properties.base < .2)).toBe(true)
    expect(walls.length).toBeGreaterThan(19)
    expect(walls.every((feature) => feature.properties.roomCode && feature.properties.height - feature.properties.base > 2)).toBe(true)
    const thresholds = geometry.features.filter((feature) => feature.properties.kind === 'threshold')
    expect(thresholds).toHaveLength(3)
    expect(thresholds.some((feature) => feature.geometry.coordinates[0][0].join() === campusFloorPoint('F', 1, [823, 831]).join())).toBe(true)
    const overshoot = rooms.flatMap((feature) => feature.geometry.coordinates[0].map(([x, y]) => {
      const point = geographicMetres([x, y])
      return contains(point, fGeographicOutline) ? 0
        : Math.min(...sides(fGeographicOutline).map(([a, b]) => distance(point, project(a, b, point))))
    }))
    expect(Math.max(...overshoot)).toBeLessThan(6.5)
  })

  it('keeps long open partitions and clean room boundaries, omitting symbols and duplicate wall segments', () => {
    const ring: [number, number][] = [[500, 1400], [525, 1400], [550, 1400], [550, 1450], [500, 1450], [500, 1400]]
    const model: InteriorBuilding = { buildingId: 'N', sourceUrl: '/campus-plans/N.pdf', units: 'PDF points',
      floors: [1, 2, 3].map((level) => ({ id: `N-${level}`, level, crop: [0, 0, 2000, 4000], imageUrl: `/campus-plans/N-${level}.png`,
        shapes: [{ color: '#ffffff', rings: [ring] }, { color: '#a0a0a0', rings: [ring, ring] }],
        walls: [[[900, 1900], [950, 1900]], [[900, 2000], [1000, 2000], [1000, 2050]]], labels: [] })) }
    const floor = campusBuildingInterior(model, 1)
    expect(floor.features.filter((feature) => feature.properties.kind === 'wall')).toHaveLength(6)
    const surface = floor.features.find((feature) => feature.properties.kind === 'surface')!
    const room = floor.features.find((feature) => feature.properties.kind === 'room')!
    expect(surface.properties.height).toBeLessThan(room.properties.height)
    expect(room.geometry.coordinates[0]).toHaveLength(5)
    expect(floor.features.every((feature) => feature.geometry.coordinates.flat(2).every(Number.isFinite))).toBe(true)
  })
})
