import { describe, expect, it } from 'vitest'
import { buildingPlanLevels, type InteriorBuilding } from './interiorPlans'
import { floorRegistration, registerFloorPoint } from './floorRegistration'
import { campusBuildingInterior, campusBuildingShells, floorElevation } from './campusBuildingModels'
import { campusReference } from '../campusReference'
import type { BuildingCode } from '../barrieCampus'
import type { Point2 } from '../../types/school'
import { campusFloorPoint } from './campusGuidance'
import { fGeographicAnchors, fGeographicOutline, fGeographicPoint, fGeographicReference, geographicMetres } from './fGeographicPilot'
import { fitQuality, planToMetres, registeredBuildings } from './geographicRegistration'
import { geographicFootprints } from '../campusGeography'
import { contains, distance, project, sides } from '../../builder/geometry'
import indoorPlans from './campusIndoor.json'

describe('In-place campus buildings', () => {
  it('gives each room in a block its own door beside it, not one door for the whole block', () => {
    const rooms = (indoorPlans as unknown as Record<string, Record<string, { rooms: { code: string; c: [number, number]; d: [number, number]; w: number }[] }>>).K['2'].rooms
    const block = rooms.filter((room) => ['K218', 'K220', 'K222', 'K226', 'K240', 'K238', 'K236', 'K232'].includes(room.code))
    expect(new Set(block.map((room) => room.d.join())).size).toBeGreaterThanOrEqual(6)
    for (const room of block) expect(Math.hypot(room.d[0] - room.c[0], room.d[1] - room.c[1])).toBeLessThan(90)
  })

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
  })

  it('registers every building with plans to its footprint; F agrees with its hand registration', () => {
    expect(registeredBuildings.sort()).toEqual(Object.keys(buildingPlanLevels).sort())
    for (const id of registeredBuildings) {
      expect(fitQuality(id), `${id} fit`).toBeGreaterThan(.65)
      const base = floorRegistration(id, 1)
      // The plan's centre of mass lands inside the building it describes.
      const outline = geographicFootprints.features.filter((feature) => feature.properties.campusId === id)
        .map((feature) => feature.geometry.coordinates[0].map(([x, y]) => geographicMetres([x, y])))
      const centre = planToMetres(id, 1, [(base.source[0][0] + base.source[1][0]) / 2, (base.source[0][1] + base.source[1][1]) / 2])
      expect(outline.some((ring) => contains(centre, ring) || Math.min(...sides(ring).map(([a, b]) => distance(centre, project(a, b, centre)))) < 25), `${id} placement`).toBe(true)
      // Floors sit on top of each other: each upper floor's footprint centre lands near Level 1's, and
      // its stairs and lifts meet the ones below (checked for routing in campusLocations.test.ts).
      const outlineOf = (level: number) => (indoorPlans as unknown as Record<string, Record<string, { shapes: { shell: number[][] } }>>)[id][level].shapes.shell
      const centreOf = (level: number): Point2 => {
        const xs = outlineOf(level).flatMap((flat) => flat.filter((_, i) => i % 2 === 0)), ys = outlineOf(level).flatMap((flat) => flat.filter((_, i) => i % 2 === 1))
        return planToMetres(id, level, [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2])
      }
      for (const level of id === 'F' ? [] : buildingPlanLevels[id]!) {
        const [a, b] = [centreOf(level), centreOf(1)]
        expect(Math.hypot(a[0] - b[0], a[1] - b[1]), `${id} L${level} stacks on L1`).toBeLessThan(110)
      }
    }
    // The automatic fit reproduces the hand-measured facade registration of F within a few metres.
    for (const point of floorRegistration('F', 1).source) {
      const fitted = planToMetres('F', 1, point), measured = geographicMetres(fGeographicPoint(point))
      expect(Math.hypot(fitted[0] - measured[0], fitted[1] - measured[1])).toBeLessThan(4)
    }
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
      floors: [0, 1, 2].map((level) => ({ id: `E-${level}`, level, crop: [0, 0, 2000, 4000], imageUrl: `/campus-plans/E-${level}.png`, shapes: [], walls: [], labels: [] })) }
    expect(floorElevation(0)).toBe(-4.2)
    expect(floorElevation(1)).toBe(0)
    expect(new Set(campusBuildingInterior(model, 'all').features.map((feature) => feature.properties.level))).toEqual(new Set([1, 2]))
    const basement = campusBuildingInterior(model, 0)
    expect(basement.features.length).toBeGreaterThan(10)
    expect(basement.features.every((feature) => feature.properties.level === 0 && feature.properties.elevation < 0 && feature.properties.base === .24)).toBe(true)
  })

  it('keeps floor elevation and identity when isolating a floor', () => {
    const model: InteriorBuilding = { buildingId: 'N', sourceUrl: '/campus-plans/N.pdf', units: 'PDF points',
      floors: [1, 2, 3].map((level) => ({ id: `N-${level}`, level, crop: [0, 0, 2000, 4000], imageUrl: `/campus-plans/N-${level}.png`, shapes: [], walls: [], labels: [] })) }
    const all = campusBuildingInterior(model, 'all')
    const isolated = campusBuildingInterior(model, 2)
    expect(new Set(isolated.features.map((feature) => feature.properties.level))).toEqual(new Set([2]))
    expect(isolated.features.map((feature) => feature.properties.base)).toEqual(all.features.filter((feature) => feature.properties.level === 2).map((feature) => feature.properties.base))
    expect(isolated.features.every((feature) => feature.properties.campusId === 'N' && feature.properties.base > 4)).toBe(true)
    expect(() => campusBuildingInterior(model, 7)).toThrow('not supplied')
  })

  it('draws every supplied floor from cleaned rooms, corridors, walls, stairs and lifts', () => {
    for (const id of Object.keys(buildingPlanLevels).filter((code) => code !== 'F') as BuildingCode[]) {
      const model: InteriorBuilding = { buildingId: id, sourceUrl: `/campus-plans/${id}.pdf`, units: 'PDF points',
        floors: buildingPlanLevels[id]!.map((level) => ({ id: `${id}-${level}`, level, crop: [0, 0, 2000, 4000], imageUrl: '', shapes: [], walls: [], labels: [] })) }
      for (const level of buildingPlanLevels[id]!) {
        const kinds = new Set(campusBuildingInterior(model, level).features.map((feature) => feature.properties.kind))
        expect([...kinds].sort(), `${id} L${level}`).toEqual(expect.arrayContaining(['room', 'surface', 'wall']))
      }
    }
    const model: InteriorBuilding = { buildingId: 'N', sourceUrl: '/campus-plans/N.pdf', units: 'PDF points',
      floors: [1, 2, 3].map((level) => ({ id: `N-${level}`, level, crop: [0, 0, 2000, 4000], imageUrl: '', shapes: [], walls: [], labels: [] })) }
    const floor = campusBuildingInterior(model, 2)
    const stairs = floor.features.filter((feature) => feature.properties.kind === 'stair')
    expect(stairs.length).toBeGreaterThanOrEqual(8)
    // A stair is a ramp: its steps rise one after another.
    const byHeight = stairs.slice(0, 8).map((feature) => feature.properties.height)
    expect(byHeight).toEqual([...byHeight].sort((a, b) => a - b))
    expect(floor.features.some((feature) => feature.properties.kind === 'lift')).toBe(true)
    expect(floor.features.some((feature) => feature.properties.roomCode === 'N208')).toBe(true)
    expect(floor.features.every((feature) => feature.geometry.coordinates.flat(2).every(Number.isFinite))).toBe(true)
  })

  it('opens a doorway gap and threshold at the derived door of every room it can', () => {
    const model: InteriorBuilding = { buildingId: 'D', sourceUrl: '/campus-plans/D.pdf', units: 'PDF points',
      floors: [{ id: 'D-1', level: 1, crop: [0, 0, 2000, 4000], imageUrl: '', shapes: [], walls: [], labels: [] }] }
    const floor = campusBuildingInterior(model, 1)
    const doors = indoorPlans.D['1'].rooms.filter((room) => room.ok && room.w > 0)
    const thresholds = floor.features.filter((feature) => feature.properties.kind === 'threshold')
    expect(doors.length).toBeGreaterThanOrEqual(30)
    // Most doors sit on a room wall and cut a gap in it; a few share a gap with a neighbour.
    expect(thresholds.length).toBeGreaterThan(doors.length * .6)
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
    expect(thresholds).toHaveLength(11)
    expect(thresholds.some((feature) => feature.geometry.coordinates[0][0].join() === campusFloorPoint('F', 1, [823, 831]).join())).toBe(true)
    // North rooms open onto the corridor's upper edge.
    expect(thresholds.some((feature) => feature.geometry.coordinates[0][0].join() === campusFloorPoint('F', 1, [714.5, 800]).join())).toBe(true)
    const overshoot = rooms.flatMap((feature) => feature.geometry.coordinates[0].map(([x, y]) => {
      const point = geographicMetres([x, y])
      return contains(point, fGeographicOutline) ? 0
        : Math.min(...sides(fGeographicOutline).map(([a, b]) => distance(point, project(a, b, point))))
    }))
    expect(Math.max(...overshoot)).toBeLessThan(6.5)
  })
})
