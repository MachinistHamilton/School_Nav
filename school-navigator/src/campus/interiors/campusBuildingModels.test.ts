import { describe, expect, it } from 'vitest'
import { buildingPlanLevels, type InteriorBuilding } from './interiorPlans'
import { floorRegistration, registerFloorPoint } from './floorRegistration'
import { campusBuildingInterior, campusBuildingShells } from './campusBuildingModels'
import { campusReference } from '../campusReference'
import type { BuildingCode } from '../barrieCampus'

describe('In-place campus buildings', () => {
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
    expect(shells.features.filter((item) => item.properties.campusId === 'E' && item.properties.kind === 'shell').map((item) => item.properties.level)).toEqual([0, 1, 2])
    expect(shells.features.filter((item) => item.properties.campusId === 'B')).toHaveLength(1)
    expect(shells.features.filter((item) => item.properties.campusId.startsWith('parking-'))).toHaveLength(0)
  })

  it('keeps floor elevation and identity when isolating a floor and does not connect disjoint source contours', () => {
    const room = [[500, 1400], [550, 1400], [550, 1450], [500, 1450]] as [number, number][]
    const model: InteriorBuilding = { buildingId: 'N', sourceUrl: '/campus-plans/N.pdf', units: 'PDF points',
      floors: [1, 2, 3].map((level) => ({ id: `N-${level}`, level, crop: [0, 0, 2000, 4000], imageUrl: `/campus-plans/N-${level}.png`,
        shapes: [{ color: '#ffffff', rings: [room, room.map(([x, y]) => [x + 80, y])] }], walls: [[[500, 1400], [550, 1400]]] })) }
    const all = campusBuildingInterior(model, 'all')
    const isolated = campusBuildingInterior(model, 2)
    expect(new Set(isolated.features.map((feature) => feature.properties.level))).toEqual(new Set([2]))
    expect(isolated.features.filter((feature) => feature.properties.kind === 'surface')).toHaveLength(2)
    expect(isolated.features.map((feature) => feature.properties.base)).toEqual(all.features.filter((feature) => feature.properties.level === 2).map((feature) => feature.properties.base))
    expect(isolated.features.every((feature) => feature.properties.campusId === 'N' && feature.properties.base > 4)).toBe(true)
    expect(() => campusBuildingInterior(model, 7)).toThrow('not supplied')
  })
})
