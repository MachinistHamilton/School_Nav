import { barrieBuildings, campusLandmarks, campusPlaces, type CampusFeatureId } from './barrieCampus'
import { coveredBy } from '../builder/geometry'
import { allPlanRooms, classroomApproach, fEntrances, fPilotCorridors, floorLabel, type PlanRoom, type PlanRoute } from './interiors/interiorPlans'

export interface CampusLocationChoice {
  id: string
  label: string
  detail: string
  featureId: CampusFeatureId
  placeId?: string
  room?: PlanRoom
  startId?: string
  keywords: string
}

export const campusLocationChoices: CampusLocationChoice[] = [
  ...fEntrances.map((start) => ({ id: `start:${start.id}`, label: `F / ${start.id === 'lower' ? 'Corridor by washrooms' : 'Inside right-hand entrance'}`,
    detail: 'Building F / Level 1 / reviewed inside-corridor position', featureId: 'F' as const, startId: start.id,
    keywords: `F entrance corridor ${start.name}` })),
  ...campusLandmarks.map((item) => ({ id: `feature:${item.id}`, label: item.name, detail: item.kind, featureId: item.id,
    keywords: `${item.name} ${item.kind === 'Parking' ? item.name.replace('Parking ', 'parking lot ') : ''}` })),
  ...campusPlaces.flatMap((place) => place.buildings.map((building) => ({ id: `service:${place.id}:${building}`,
    label: `${place.name} / Building ${building}`, detail: 'Service / building location; floor not established', featureId: building, placeId: place.id,
    keywords: `${place.name} ${place.aliases?.join(' ') ?? ''} ${building}` }))),
  ...barrieBuildings.map((building) => ({ id: `feature:${building.id}`, label: `Building ${building.id}`,
    detail: building.shortName, featureId: building.id, keywords: `${building.id} ${building.name} ${building.shortName}` })),
  ...allPlanRooms.map((room) => ({ id: `room:${room.code}:${room.level}`, label: `${room.code} / ${floorLabel(room.level)}`,
    detail: `Building ${room.buildingId} / ${room.name}`, featureId: room.buildingId, room,
    keywords: `${room.code} room ${room.code} ${room.name}` })),
]

function normalized(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

export function searchCampusLocations(query: string): CampusLocationChoice[] {
  const text = normalized(query)
  if (!text) return campusLocationChoices.filter((item) => !item.room)
  const roomCode = text.replace(/^room\s+/, '').replace(/\s/g, '').toUpperCase()
  const exactRooms = campusLocationChoices.filter((item) => item.room?.code === roomCode)
  if (exactRooms.length) return exactRooms
  if (/^(?:room\s+)?[a-z](?:\s*\d{1,4}[a-z]?)?$/.test(text)) {
    return campusLocationChoices.filter((item) => item.room ? item.room.code.startsWith(roomCode) : item.featureId === roomCode)
  }
  return campusLocationChoices.filter((item) => normalized(`${item.label} ${item.detail} ${item.keywords}`).includes(text)
    || !!item.room && item.room.code.startsWith(roomCode))
}

export function destinationLocation(featureId: CampusFeatureId | null, placeId: string | null, roomCode: string | null, level?: number) {
  const matches = campusLocationChoices.filter((item) => item.featureId === featureId && (roomCode
    ? item.room?.code === roomCode && (level === undefined || item.room.level === level)
    : placeId ? item.placeId === placeId : item.id === `feature:${featureId}`))
  return matches.length === 1 ? matches[0] : null
}

export type CampusJourney = { status: 'ready'; route: Extract<PlanRoute, { status: 'found' }>; from: string }
  | { status: 'waiting' | 'unavailable' | 'same'; message: string }

export function planCampusJourney(from: CampusLocationChoice | null, to: CampusLocationChoice | null): CampusJourney {
  if (!from || !to) return { status: 'waiting', message: 'Choose From and To to plan your journey.' }
  if (from.id === to.id) return { status: 'same', message: 'From and To are the same location.' }
  const target = to.room
  if (target?.buildingId === 'F' && target.level === 1 && target.corridorX !== undefined && from.featureId === 'F') {
    if (from.startId) {
      const route = classroomApproach('F', 1, from.startId, target.code)
      if (route.status === 'found') return { status: 'ready', route, from: from.label }
    }
    if (from.room?.level === 1 && from.room.corridorX !== undefined) {
      if (from.room.corridorX === target.corridorX) return { status: 'same', message: `You are already alongside ${target.code}'s corridor position. Check the posted number for the final door.` }
      const points: Extract<PlanRoute, { status: 'found' }>['points'] = [[from.room.corridorX, 811], [target.corridorX, 811]]
      if (coveredBy(points[0], points[1], fPilotCorridors)) return { status: 'ready', from: `Corridor alongside ${from.room.code}`,
        route: { status: 'found', points, instructions: [`Start in the corridor alongside ${from.room.code}.`, `Follow the corridor to ${target.code}. Check the posted number for the final door.`] } }
    }
  }
  return { status: 'unavailable', message: from.placeId || to.placeId
    ? 'Locations selected. This service is located by building only; its floor and connected walking path still need mapping.'
    : 'Locations selected. A connected walking path between these points has not been mapped yet.' }
}
