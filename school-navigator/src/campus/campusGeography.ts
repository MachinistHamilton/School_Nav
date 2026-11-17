import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson'
import { barrieBuildings, campusLandmarks, type CampusFeatureId } from './barrieCampus'
import imported from './barrieGeography.json'

export type LngLat = [number, number]
export interface MapPlace {
  id: CampusFeatureId
  name: string
  label: string
  subtitle?: string
  providerNames?: string[]
  position: LngLat
  kind: 'building' | 'parking' | 'entrance'
}

interface Properties {
  campusId: CampusFeatureId
  kind: 'building' | 'parking'
  color: string
  osmWayId: number
}

export const campusBounds: [LngLat, LngLat] = [[-79.6738, 44.4094], [-79.6623, 44.4148]]
export const geographicFootprints: FeatureCollection<Polygon, Properties> = {
  type: 'FeatureCollection',
  features: imported.features.map((feature) => {
    const building = barrieBuildings.find((item) => item.id === feature.campusId)
    const landmark = campusLandmarks.find((item) => item.id === feature.campusId)
    const item = building ?? landmark
    if (!item) throw new Error(`Unknown geographic campus identity: ${feature.campusId}`)
    return {
      type: 'Feature',
      id: feature.osmWayId,
      properties: {
        campusId: item.id,
        kind: landmark?.kind === 'Parking' ? 'parking' : 'building',
        color: building?.color ?? '#91afc3',
        osmWayId: feature.osmWayId,
      },
      geometry: { type: 'Polygon', coordinates: [feature.ring] },
    }
  }),
}

export const geographicPlaces: MapPlace[] = [...barrieBuildings, ...campusLandmarks].flatMap((item) => {
  const feature = geographicFootprints.features.find((entry) => entry.properties.campusId === item.id)
  if (!feature) return []
  const ring = feature.geometry.coordinates[0].slice(0, -1)
  const position: LngLat = [
    ring.reduce((sum, point) => sum + point[0], 0) / ring.length,
    ring.reduce((sum, point) => sum + point[1], 0) / ring.length,
  ]
  const subtitle = 'shortName' in item ? item.id === 'K' ? 'Library & University Partnership' : item.shortName : item.name
  const providerNames = feature.properties.kind === 'building'
    ? [item.name, `${item.name} (${item.id})`, `Georgian College ${item.name}`] : []
  return [{ id: item.id, name: item.name, label: 'shortLabel' in item ? item.shortLabel : item.id, subtitle, providerNames, position, kind: feature.properties.kind }]
})

export const campusBuildingPoiNames = ['Georgian College', ...geographicPlaces.flatMap((place) => place.providerNames ?? [])]

export const parkingArea: MultiPolygon = {
  type: 'MultiPolygon',
  coordinates: geographicFootprints.features.filter((feature) => feature.properties.kind === 'parking').map((feature) => feature.geometry.coordinates),
}

export function boundsRing([[west, south], [east, north]]: [LngLat, LngLat]): LngLat[] {
  return [[west, south], [east, south], [east, north], [west, north], [west, south]]
}

export const campusArea: Polygon = { type: 'Polygon', coordinates: [boundsRing(campusBounds)] }
export const outsideCampus: Polygon = {
  type: 'Polygon',
  coordinates: [boundsRing([[-180, -85], [180, 85]]), [...boundsRing(campusBounds)].reverse()],
}

export function clampToBounds([longitude, latitude]: LngLat, [[west, south], [east, north]]: [LngLat, LngLat]): LngLat {
  return [Math.max(west, Math.min(east, longitude)), Math.max(south, Math.min(north, latitude))]
}

export function isOnCampus(position: LngLat): boolean {
  const clamped = clampToBounds(position, campusBounds)
  return position[0] === clamped[0] && position[1] === clamped[1]
}

export interface LocationFix {
  longitude: number
  latitude: number
  accuracy: number
  timestamp: number
}

export const locationMaxAge = 30_000

export type CampusLocationZone = 'on-campus' | 'off-campus'

// This is the existing approximate geographic campus extent, not a surveyed
// property boundary. Require the accuracy circle plus a buffer to clear its edge.
export function campusLocationZone(fix: LocationFix, now = Date.now()): CampusLocationZone | null {
  if (locationProblem(fix, now) || fix.accuracy > 50) return null
  const [[west, south], [east, north]] = campusBounds
  const latitudeMetres = Math.PI / 180 * 6371008.8
  const longitudeMetres = latitudeMetres * Math.cos(fix.latitude * Math.PI / 180)
  const x = Math.min(fix.longitude - west, east - fix.longitude) * longitudeMetres
  const y = Math.min(fix.latitude - south, north - fix.latitude) * latitudeMetres
  const clearance = fix.accuracy + 15
  if (x > clearance && y > clearance) return 'on-campus'
  if (Math.hypot(Math.min(0, x), Math.min(0, y)) > clearance) return 'off-campus'
  return null
}

export function locationProblem(fix: LocationFix, now = Date.now()): string | null {
  if (![fix.longitude, fix.latitude, fix.accuracy, fix.timestamp].every(Number.isFinite)
    || Math.abs(fix.longitude) > 180 || Math.abs(fix.latitude) > 85 || fix.accuracy < 0) {
    return 'The device returned an unusable location. Try again outdoors.'
  }
  if (now - fix.timestamp > locationMaxAge || fix.timestamp > now + 5000) {
    return 'The location is out of date. Request a fresh location.'
  }
  return null
}

export function accuracyRing(fix: LocationFix): LngLat[] {
  const radians = Math.PI / 180
  const latitude = fix.latitude * radians
  const longitude = fix.longitude * radians
  const distance = fix.accuracy / 6371008.8
  const ring: LngLat[] = []
  for (let index = 0; index < 64; index++) {
    const bearing = index / 64 * Math.PI * 2
    const lat = Math.asin(Math.sin(latitude) * Math.cos(distance) + Math.cos(latitude) * Math.sin(distance) * Math.cos(bearing))
    const lon = longitude + Math.atan2(Math.sin(bearing) * Math.sin(distance) * Math.cos(latitude), Math.cos(distance) - Math.sin(latitude) * Math.sin(lat))
    ring.push([((lon / radians + 540) % 360) - 180, lat / radians])
  }
  ring.push(ring[0])
  return ring
}
