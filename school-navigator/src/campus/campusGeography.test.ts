import { describe, expect, it } from 'vitest'
import { arrivalOverview, campusBounds, campusPanBounds, clampToBounds, geographicFootprints, geographicPlaces, isOnCampus } from './campusGeography'
import { campusReference, referencePoint } from './campusReference'
import { barrieBuildings, campusPlaces, campusSource } from './barrieCampus'
import { resolveCampusService } from './campusMapPresentation'

describe('Real-world campus geometry', () => {
  it('uses geographic footprints for buildings and parking, not a stretched PDF', () => {
    expect(geographicPlaces.find((item) => item.id === 'K')?.position[0]).toBeCloseTo(-79.66992, 4)
    expect(geographicPlaces.find((item) => item.id === 'K')?.position[1]).toBeCloseTo(44.41125, 4)
    expect(geographicFootprints.features.filter((item) => item.properties.campusId === 'A')).toHaveLength(2)
    expect(geographicPlaces.filter((item) => item.kind === 'parking')).toHaveLength(14)
    expect(geographicPlaces.some((item) => item.id === 'entrance-cook')).toBe(false)
    for (const feature of geographicFootprints.features) {
      const ring = feature.geometry.coordinates[0]
      expect(ring.length).toBeGreaterThan(3)
      expect(ring[0]).toEqual(ring.at(-1))
      for (const [longitude, latitude] of ring) {
        expect(longitude).toBeGreaterThan(-79.675)
        expect(longitude).toBeLessThan(-79.66)
        expect(latitude).toBeGreaterThan(44.409)
        expect(latitude).toBeLessThan(44.416)
      }
    }
  })
  it('limits campus panning without moving coordinates outside the campus to an edge', () => {
    const outside: [number, number] = [-79.8, 44.5]
    expect(isOnCampus(outside)).toBe(false)
    expect(clampToBounds(outside, campusBounds)).toEqual([campusBounds[0][0], campusBounds[1][1]])
    expect(outside).toEqual([-79.8, 44.5])
    expect(isOnCampus(geographicPlaces[0].position)).toBe(true)
  })
  it('locks the map to the campus with a margin, and starts inside that area', () => {
    expect(campusPanBounds[0][0]).toBeLessThan(campusBounds[0][0])
    expect(campusPanBounds[0][1]).toBeLessThan(campusBounds[0][1])
    expect(campusPanBounds[1][0]).toBeGreaterThan(campusBounds[1][0])
    expect(campusPanBounds[1][1]).toBeGreaterThan(campusBounds[1][1])
    expect(clampToBounds(arrivalOverview.center, campusPanBounds)).toEqual(arrivalOverview.center)
    // Every footprint, including parking, stays inside what the map can show.
    for (const feature of geographicFootprints.features) {
      for (const point of feature.geometry.coordinates[0]) expect(clampToBounds([point[0], point[1]], campusPanBounds)).toEqual(point)
    }
  })
  it('resolves provider places only to a matching service in an unambiguous mapped building', () => {
    expect(resolveCampusService('Tim Hortons', ['C'], campusPlaces)).toEqual({ placeId: 'tim-hortons', buildingId: 'C' })
    expect(resolveCampusService(' TIM  HORTONS ', ['M'], campusPlaces)).toEqual({ placeId: 'tim-hortons', buildingId: 'M' })
    expect(resolveCampusService('Library', ['K', 'K'], campusPlaces)).toEqual({ placeId: 'library', buildingId: 'K' })
    expect(resolveCampusService('The Last Class', ['J'], campusPlaces)).toEqual({ placeId: 'last-class', buildingId: 'J' })
    expect(resolveCampusService('Tim Hortons', ['C', 'M'], campusPlaces)).toBeNull()
    expect(resolveCampusService('Tim Hortons', ['K'], campusPlaces)).toBeNull()
    expect(resolveCampusService('Tim Hortons', [], campusPlaces)).toBeNull()
    expect(resolveCampusService('Unlisted cafe', ['C'], campusPlaces)).toBeNull()
  })
  it('keeps source footprints registered to an isolated, aspect-correct image frame', () => {
    const project = ([lon, lat]: number[]) => [lon * Math.PI / 180, Math.asinh(Math.tan(lat * Math.PI / 180))]
    const [nw, ne, se] = campusReference.corners.map(project)
    expect((ne[0] - nw[0]) / (ne[1] - se[1])).toBeCloseTo(campusSource.rasterSize.width / campusSource.rasterSize.height, 8)
    const origin = project(referencePoint([0, 0]))
    expect((origin[0] - nw[0]) / (ne[0] - nw[0])).toBeCloseTo(campusSource.crop.x / campusSource.rasterSize.width, 8)
    expect((nw[1] - origin[1]) / (ne[1] - se[1])).toBeCloseTo(campusSource.crop.y / campusSource.rasterSize.height, 8)
    const source = barrieBuildings.find((item) => item.id === 'K')!
    const footprint = campusReference.footprints.features.find((item) => item.properties.campusId === 'K')!
    expect(footprint.geometry.coordinates[0].slice(0, -1)).toEqual(source.polygon.map(referencePoint))
    expect(campusReference.places.find((item) => item.id === 'K')?.position).toEqual(referencePoint(source.label))
    expect(campusReference.places.every((item) => !isOnCampus(item.position))).toBe(true)
    expect(campusReference.places.some((item) => item.id === 'entrance-cook')).toBe(true)
    expect(geographicPlaces.some((item) => item.id === 'entrance-cook')).toBe(false)
  })
})
