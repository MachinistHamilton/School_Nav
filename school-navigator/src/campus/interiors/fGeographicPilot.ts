import type { Point2 } from '../../types/school'
import { campusBounds, geographicFootprints, geographicPlaces, type LngLat } from '../campusGeography'
import type { CampusReferenceData } from '../campusReference'
import { floorRegistration, registerFloorPoint, type FloorRegistration } from './floorRegistration'

const footprint = geographicFootprints.features.find((feature) => feature.properties.campusId === 'F')
if (!footprint) throw new Error('The F overlay needs its geographic footprint.')

// North-east and south-east ends of the long workshop facade, from the stored
// OSM outline (way 77371243). Checked against provider tiles; not surveyed points.
export const fGeographicAnchors: [LngLat, LngLat] = [
  [-79.6662744, 44.411362], [-79.6664246, 44.4105159],
]
const radius = 6378137
export function geographicMetres([longitude, latitude]: LngLat): Point2 {
  return [longitude * Math.PI / 180 * radius, -Math.log(Math.tan(Math.PI / 4 + latitude * Math.PI / 360)) * radius]
}
const registration: FloorRegistration = {
  source: floorRegistration('F', 1).source,
  campus: [geographicMetres(fGeographicAnchors[0]), geographicMetres(fGeographicAnchors[1])],
}

export function fGeographicPoint(point: Point2): LngLat {
  return metresToLngLat(registerFloorPoint(registration, point))
}

export function metresToLngLat([x, y]: Point2): LngLat {
  return [x / radius * 180 / Math.PI, Math.atan(Math.sinh(-y / radius)) * 180 / Math.PI]
}

export const fGeographicOutline = footprint.geometry.coordinates[0].map(([x, y]): Point2 => geographicMetres([x, y]))
export const fGeographicReference: CampusReferenceData = {
  geographic: true,
  bounds: campusBounds,
  mapBounds: campusBounds,
  corners: [
    [campusBounds[0][0], campusBounds[1][1]], campusBounds[1],
    [campusBounds[1][0], campusBounds[0][1]], campusBounds[0],
  ],
  footprints: { type: 'FeatureCollection', features: [{
    type: 'Feature', geometry: footprint.geometry,
    properties: { campusId: 'F', height: 4.2, color: '#a5a8a8' },
  }] },
  places: geographicPlaces,
}
