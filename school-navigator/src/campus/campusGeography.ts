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
export const arrivalOverview = { center: [-79.6695, 44.4118] as LngLat, zoom: 15.15, bearing: 97.5, pitch: 0 }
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

// The map is locked to the campus plus a margin, so the app never offers the
// rest of the city. This is an approximate extent, not a surveyed boundary.
const panMargin: LngLat = [.002, .0015]
export const campusPanBounds: [LngLat, LngLat] = [
  [campusBounds[0][0] - panMargin[0], campusBounds[0][1] - panMargin[1]],
  [campusBounds[1][0] + panMargin[0], campusBounds[1][1] + panMargin[1]],
]
