import { describe, expect, it } from 'vitest'
import { accuracyRing, campusBounds, campusLocationZone, clampToBounds, geographicFootprints, geographicPlaces, isOnCampus, locationMaxAge, locationProblem } from './campusGeography'
import { campusReference, referencePoint } from './campusReference'
import { barrieBuildings, campusPlaces, campusSource } from './barrieCampus'
import { resolveCampusService, visibleMapPlaces } from './campusMapPresentation'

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
  it('limits campus panning without moving real location coordinates to an edge', () => {
    const outside: [number, number] = [-79.8, 44.5]
    expect(isOnCampus(outside)).toBe(false)
    expect(clampToBounds(outside, campusBounds)).toEqual([campusBounds[0][0], campusBounds[1][1]])
    expect(outside).toEqual([-79.8, 44.5])
    expect(isOnCampus(geographicPlaces[0].position)).toBe(true)
  })
  it('separates parking and building labels while retaining a selected destination across views', () => {
    expect(visibleMapPlaces(geographicPlaces, 'driving', null).every((place) => place.kind === 'parking')).toBe(true)
    expect(visibleMapPlaces(geographicPlaces, 'driving', 'K').filter((place) => place.kind === 'building').map((place) => place.id)).toEqual(['K'])
    expect(visibleMapPlaces(geographicPlaces, 'walking', null).every((place) => place.kind === 'building')).toBe(true)
    expect(visibleMapPlaces(geographicPlaces, 'walking', 'parking-G').filter((place) => place.kind === 'parking').map((place) => place.id)).toEqual(['parking-G'])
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

describe('Outdoor location confidence', () => {
  const now = 1_000_000
  const fix = { longitude: -79.66992, latitude: 44.41125, accuracy: 20, timestamp: now }
  it('switches only when a reliable accuracy circle clears the campus edge and buffer', () => {
    expect(campusLocationZone(fix, now)).toBe('on-campus')
    expect(campusLocationZone({ ...fix, longitude: -79.7 }, now)).toBe('off-campus')
    const south = campusBounds[0][1]
    const metresToLatitude = 180 / (Math.PI * 6371008.8)
    for (const metres of [-34, -1, 0, 1, 34]) {
      expect(campusLocationZone({ ...fix, latitude: south + metres * metresToLatitude }, now)).toBeNull()
    }
    expect(campusLocationZone({ ...fix, latitude: south + 36 * metresToLatitude }, now)).toBe('on-campus')
    expect(campusLocationZone({ ...fix, latitude: south - 36 * metresToLatitude }, now)).toBe('off-campus')
    expect(campusLocationZone({ ...fix, accuracy: 50 }, now)).toBe('on-campus')
    expect(campusLocationZone({ ...fix, accuracy: 51 }, now)).toBeNull()
    expect(campusLocationZone({ ...fix, timestamp: now - locationMaxAge - 1 }, now)).toBeNull()
    expect(campusLocationZone({ ...fix, longitude: NaN }, now)).toBeNull()
  })
  it('rejects stale and unusable readings rather than showing a misleading dot', () => {
    expect(locationProblem(fix, now)).toBeNull()
    expect(locationProblem({ ...fix, accuracy: 150 }, now)).toBeNull()
    expect(locationProblem({ ...fix, timestamp: now - locationMaxAge - 1 }, now)).toContain('out of date')
    expect(locationProblem({ ...fix, timestamp: now + 5001 }, now)).toContain('out of date')
    for (const invalid of [{ accuracy: -1 }, { longitude: NaN }, { latitude: 91 }, { longitude: 181 }]) {
      expect(locationProblem({ ...fix, ...invalid }, now)).toContain('unusable')
    }
  })
  it('draws the reported accuracy in metres, not degrees or a fixed screen radius', () => {
    const ring = accuracyRing(fix)
    expect(ring[0]).toEqual(ring.at(-1))
    const radians = Math.PI / 180
    for (const [lon, lat] of ring) {
      const dLat = (lat - fix.latitude) * radians
      const dLon = (lon - fix.longitude) * radians
      const a = Math.sin(dLat / 2) ** 2 + Math.cos(fix.latitude * radians) * Math.cos(lat * radians) * Math.sin(dLon / 2) ** 2
      expect(2 * 6371008.8 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toBeCloseTo(fix.accuracy, 3)
    }
  })
})
