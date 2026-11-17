import { barrieBuildings, campusLandmarks, campusPlaces, searchCampus, type CampusFeatureId } from './barrieCampus'

export interface CampusDestination {
  selected: CampusFeatureId | null
  placeId: string | null
  roomCode: string | null
}

export function readCampusDestination(params: URLSearchParams): CampusDestination {
  const building = barrieBuildings.find((item) => item.id === params.get('building'))
  const landmark = campusLandmarks.find((item) => item.id === params.get('landmark'))
  const place = campusPlaces.find((item) => item.id === params.get('place'))
  const room = searchCampus(params.get('room') ?? '').room
  const selected = building?.id ?? landmark?.id ?? place?.buildings[0] ?? room?.buildingId ?? null
  const selectedBuilding = barrieBuildings.find((item) => item.id === selected)
  const placeId = selectedBuilding && place?.buildings.includes(selectedBuilding.id) ? place.id : null
  const roomCode = !placeId && room?.buildingId && room.buildingId === selected ? room.code : null
  return { selected, placeId, roomCode }
}

export function campusDestinationUrl(base: string, destination: CampusDestination): string {
  if (!destination.selected) throw new Error('Choose a destination before sharing.')
  const url = new URL(base)
  for (const key of ['building', 'landmark', 'place', 'room']) url.searchParams.delete(key)
  const building = barrieBuildings.some((item) => item.id === destination.selected)
  url.searchParams.set(building ? 'building' : 'landmark', destination.selected)
  if (destination.placeId) url.searchParams.set('place', destination.placeId)
  if (destination.roomCode) url.searchParams.set('room', destination.roomCode)
  return url.href
}
