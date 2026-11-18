import type { CampusPlace } from './barrieCampus'
import type { LngLat } from './campusGeography'

export interface ProviderPlace {
  name: string
  position: LngLat
}

export function resolveCampusService(name: string, buildingIds: string[], services: CampusPlace[]) {
  const normalize = (text: string) => text.trim().toLocaleLowerCase().replace(/\s+/g, ' ')
  const matches = services.filter((service) => [service.name, ...service.aliases ?? []].some((alias) => normalize(alias) === normalize(name)))
    .flatMap((service) => service.buildings.filter((id) => buildingIds.includes(id))
      .map((buildingId) => ({ placeId: service.id, buildingId })))
  return matches.length === 1 ? matches[0] : null
}
