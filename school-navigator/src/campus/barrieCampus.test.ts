import { describe, expect, it } from 'vitest'
import { barrieBuildings, campusLandmarks, campusPlaces, campusPoint, campusSource, campusSourcePlane, searchCampus } from './barrieCampus'
import { polygonProblem } from './campusGeometry'
import { campusDestinationUrl, readCampusDestination } from './campusLinks'

describe('Barrie source-guided campus directory', () => {
  it('registers the full image floor to building geometry without mirroring or stretching', () => {
    const imageWidth = 2967
    const imageHeight = 4096
    const plane = campusSourcePlane(imageWidth, imageHeight)
    expect(plane.width / plane.depth).toBeCloseTo(imageWidth / imageHeight)
    for (const feature of [...barrieBuildings, ...campusLandmarks]) for (const point of [...feature.polygon ?? [], feature.label]) {
      const u = (point[0] * 2 + campusSource.crop.x) / imageWidth
      const imageY = (point[1] * 2 + campusSource.crop.y) / imageHeight
      const expected = campusPoint(point)
      expect(plane.position[0] + (u - .5) * plane.width).toBeCloseTo(expected[0])
      expect(plane.position[2] + (imageY - .5) * plane.depth).toBeCloseTo(expected[2])
    }
    expect(plane.position[1]).toBeLessThan(0)
  })
  it('has individually selectable valid polygons for every lettered building', () => {
    expect(barrieBuildings.map((building) => building.id).sort()).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'H', 'J', 'K', 'M', 'N'])
    for (const building of barrieBuildings) {
      expect(polygonProblem(building.polygon.map(([x, y]) => ({ x, y }))), building.id).toBeNull()
    }
    for (const place of campusPlaces) expect(place.buildings.every((id) => barrieBuildings.some((building) => building.id === id))).toBe(true)
  })
  it('finds source-listed services and preserves multi-building locations', () => {
    expect(searchCampus(' library ').places.map((place) => place.buildings)).toEqual([['K']])
    expect(searchCampus('cafeteria').places[0].buildings).toEqual(['C', 'F'])
    expect(searchCampus('tim hortons').places[0].buildings).toEqual(['C', 'M'])
    expect(searchCampus('building n').buildings[0].id).toBe('N')
    expect(searchCampus('Library', 'Food & drink').places).toEqual([])
    expect(searchCampus('nonexistent').places).toEqual([])
  })
  it('finds arrival points without treating parking letters as building codes', () => {
    expect(searchCampus(' parking ').landmarks).toHaveLength(14)
    expect(searchCampus('parking').places.map((place) => place.id)).toEqual(['parking'])
    expect(searchCampus('entrance').landmarks).toHaveLength(4)
    expect(searchCampus('residence', 'Facilities').landmarks.map((item) => item.id)).toEqual(['residence', 'parking-residence'])
    expect(searchCampus('parking', 'Study').landmarks).toEqual([])
    expect(searchCampus('building G').buildings).toEqual([])
    expect(searchCampus('Parking G').landmarks[0].id).toBe('parking-G')
  })
  it('offers only a building lookup for room-shaped queries without inventing a room or floor', () => {
    for (const query of ['C102', 'c 102', 'Room C-102']) {
      const result = searchCampus(query)
      expect(result.room).toEqual({ code: 'C102', buildingId: 'C' })
      expect(result.buildings.map((building) => building.id)).toEqual(['C'])
      expect(result.places).toEqual([])
      expect(result.landmarks).toEqual([])
    }
    expect(searchCampus('G102').room).toEqual({ code: 'G102', buildingId: null })
    expect(searchCampus('G102').buildings).toEqual([])
    expect(searchCampus('COMP1000').room).toBeNull()
    expect(searchCampus('Parking G').room).toBeNull()
    expect(searchCampus('Bldg. N').buildings.map((building) => building.id)).toEqual(['N'])
    expect(searchCampus('C102', 'Food & drink').buildings.map((building) => building.id)).toEqual(['C'])
  })
  it('suggests known names for typos without silently changing the search or ignoring categories', () => {
    expect(searchCampus('libary').suggestion).toBe('Library')
    expect(searchCampus('tim hrotons').suggestion).toBe('Tim Hortons')
    expect(searchCampus('libary').places).toEqual([])
    expect(searchCampus('libary', 'Food & drink').suggestion).toBeNull()
    expect(searchCampus('Library').suggestion).toBeNull()
    expect(searchCampus('C102').suggestion).toBeNull()
    expect(searchCampus('zzzzzzzz').suggestion).toBeNull()
  })
  it('shares and restores a service at the chosen building rather than losing its identity', () => {
    const url = campusDestinationUrl('https://campus.example/?landmark=parking-K', {
      selected: 'M', placeId: 'tim-hortons', roomCode: null,
    })
    expect(readCampusDestination(new URL(url).searchParams)).toEqual({
      selected: 'M', placeId: 'tim-hortons', roomCode: null,
    })
    expect(new URL(url).searchParams.has('landmark')).toBe(false)
    expect(readCampusDestination(new URLSearchParams('place=library'))).toEqual({
      selected: 'K', placeId: 'library', roomCode: null,
    })
    expect(readCampusDestination(new URLSearchParams('building=N&place=library'))).toEqual({
      selected: 'N', placeId: null, roomCode: null,
    })
    expect(readCampusDestination(new URLSearchParams('building=K'))?.selected).toBe('K')
    expect(readCampusDestination(new URLSearchParams('landmark=parking-G'))?.selected).toBe('parking-G')
  })
  it('retains unverified room context in links only when it agrees with the building', () => {
    const destination = { selected: 'C', placeId: null, roomCode: 'C102' } as const
    const url = campusDestinationUrl('https://campus.example/?place=library', destination)
    expect(readCampusDestination(new URL(url).searchParams)).toEqual(destination)
    expect(readCampusDestination(new URLSearchParams('building=N&room=C102')).roomCode).toBeNull()
    expect(readCampusDestination(new URLSearchParams('room=G102')).selected).toBeNull()
    expect(readCampusDestination(new URLSearchParams('building=unknown&place=unknown'))).toEqual({
      selected: null, placeId: null, roomCode: null,
    })
  })
  it('keeps landmark footprints valid and map identities unambiguous', () => {
    const features = [...barrieBuildings, ...campusLandmarks]
    expect(new Set(features.map((item) => item.id)).size).toBe(features.length)
    for (const landmark of campusLandmarks) {
      if (landmark.polygon) expect(polygonProblem(landmark.polygon.map(([x, y]) => ({ x, y }))), landmark.id).toBeNull()
      expect(landmark.label[0]).toBeGreaterThanOrEqual(0)
      expect(landmark.label[0]).toBeLessThanOrEqual(campusSource.crop.width / 2)
      expect(landmark.label[1]).toBeGreaterThanOrEqual(0)
      expect(landmark.label[1]).toBeLessThanOrEqual(campusSource.crop.height / 2)
    }
  })
})
