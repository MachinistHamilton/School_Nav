import type { FeatureCollection, Polygon } from 'geojson'
import type { Point2 } from '../types/school'
import { barrieBuildings, campusLandmarks, campusSource, type CampusFeatureId } from './barrieCampus'
import type { LngLat, MapPlace } from './campusGeography'

const { width, height } = campusSource.rasterSize

// A synthetic Mercator display frame at (0, 0), NOT geographic campus coordinates.
// A quarter display metre per raster pixel preserves the full page's aspect ratio.
function rasterPoint([x, y]: Point2): LngLat {
  return [(x - width / 2) * .25 / 6378137 * 180 / Math.PI,
    Math.atan(Math.sinh((height / 2 - y) * .25 / 6378137)) * 180 / Math.PI]
}

export function referencePoint([x, y]: Point2): LngLat {
  return rasterPoint([campusSource.crop.x + x * 2, campusSource.crop.y + y * 2])
}

// Representative OpenFreeMap render heights observed 2026-11-15. The live floor
// uses native per-part heights instead; this schematic has simplified footprints.
const referenceHeights: Partial<Record<CampusFeatureId, number>> = {
  A: 5, B: 8, C: 11, D: 4, E: 8, F: 5, H: 8, J: 5, K: 8, M: 11, N: 11,
  residence: 30, childcare: 5,
}

export interface CampusReferenceData {
  geographic: boolean
  bounds: [LngLat, LngLat]
  mapBounds: [LngLat, LngLat]
  corners: [LngLat, LngLat, LngLat, LngLat]
  footprints: FeatureCollection<Polygon, { campusId: CampusFeatureId; color: string; height: number }>
  places: MapPlace[]
}

const items = [...barrieBuildings, ...campusLandmarks]
const buildingPoints = items.flatMap((item) => item.polygon ?? [])
const buildingX = buildingPoints.map(([x]) => x), buildingY = buildingPoints.map(([, y]) => y)
export const campusReference: CampusReferenceData = {
  geographic: false,
  bounds: [rasterPoint([0, height]), rasterPoint([width, 0])],
  mapBounds: [
    referencePoint([Math.min(...buildingX) - 40, Math.max(...buildingY) + 40]),
    referencePoint([Math.max(...buildingX) + 40, Math.min(...buildingY) - 40]),
  ],
  corners: [rasterPoint([0, 0]), rasterPoint([width, 0]), rasterPoint([width, height]), rasterPoint([0, height])],
  footprints: {
    type: 'FeatureCollection',
    features: items.flatMap((item) => {
      if (!item.polygon) return []
      const height = referenceHeights[item.id]
      if (height === undefined) throw new Error(`Missing reference height for ${item.id}`)
      const ring = item.polygon.map(referencePoint)
      return [{
        type: 'Feature' as const,
        properties: { campusId: item.id, color: 'color' in item ? item.color : '#91afc3', height },
        geometry: { type: 'Polygon' as const, coordinates: [[...ring, ring[0]]] },
      }]
    }),
  },
  places: items.map((item) => ({
    id: item.id, name: item.name, label: 'shortLabel' in item ? item.shortLabel : item.id,
    position: referencePoint(item.label),
    kind: 'kind' in item && item.kind === 'Parking' ? 'parking'
      : 'kind' in item && item.kind === 'Campus entrance' ? 'entrance' : 'building',
  })),
}
