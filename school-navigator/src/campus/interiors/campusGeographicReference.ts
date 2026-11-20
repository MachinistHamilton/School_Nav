import type { Point2 } from '../../types/school'
import { campusBounds, geographicFootprints, geographicPlaces } from '../campusGeography'
import type { CampusReferenceData } from '../campusReference'
import { geographicMetres } from './fGeographicPilot'
import { buildingPlanLevels } from './interiorPlans'

// Every building with supplied floor plans is drawn from our own shell and floors,
// registered to its OpenStreetMap footprint. Others (for example B) keep the provider's shape.
export const registeredFootprints = geographicFootprints.features.filter((feature) =>
  feature.properties.kind === 'building' && Object.hasOwn(buildingPlanLevels, feature.properties.campusId))
export const registeredOutlines: Point2[][] = registeredFootprints.map((feature) =>
  feature.geometry.coordinates[0].map(([x, y]): Point2 => geographicMetres([x, y])))

export const campusGeographicReference: CampusReferenceData = {
  geographic: true,
  bounds: campusBounds,
  mapBounds: campusBounds,
  corners: [
    [campusBounds[0][0], campusBounds[1][1]], campusBounds[1],
    [campusBounds[1][0], campusBounds[0][1]], campusBounds[0],
  ],
  footprints: { type: 'FeatureCollection', features: registeredFootprints.map((feature) => ({
    type: 'Feature' as const, geometry: feature.geometry,
    properties: { campusId: feature.properties.campusId, height: 4.2, color: '#a5a8a8' },
  })) },
  places: geographicPlaces,
}
