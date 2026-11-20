import { barrieBuildings, campusLandmarks, campusPlaces, type BuildingCode, type CampusFeatureId } from './barrieCampus'
import type { LngLat } from './campusGeography'
import { approachHub, buildingApproach, campusWalk, hasWalkingNode, type PlanPlace } from './campusWalkingGraph'
import { verifiedRooms } from './interiors/indoorData'
import { allPlanRooms, fEntrances, floorLabel, type PlanRoom } from './interiors/interiorPlans'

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
  // Campus entrances are street gates with no mapped position, so no route can start or end at one.
  ...campusLandmarks.filter((item) => item.kind !== 'Campus entrance').map((item) => ({ id: `feature:${item.id}`, label: item.name, detail: item.kind, featureId: item.id,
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
  if (!text) return query.trim() ? [] : campusLocationChoices.filter((item) => !item.room)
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

export type CampusJourney = { status: 'ready'; points: LngLat[]; levels: (number | null)[]; ways: ('stair' | 'lift' | null)[]; plan: (PlanPlace | null)[]; metres: number; from: string; to: string; indoor: boolean
  floor?: { buildingId: BuildingCode; level: number }; note?: string }
  | { status: 'waiting' | 'unavailable' | 'same'; message: string }

function placeName(featureId: CampusFeatureId): string {
  return barrieBuildings.some((building) => building.id === featureId) ? `Building ${featureId}`
    : campusLandmarks.find((landmark) => landmark.id === featureId)?.name ?? featureId
}

// A place with no mapped doorway of its own is reached at its building's entrance,
// unless the other end is in the same building (the way inside is unknown).
function endpoint(choice: CampusLocationChoice, other: CampusLocationChoice, role: 'from' | 'to') {
  if (hasWalkingNode(choice.id)) return { id: choice.id, partial: false }
  if (choice.featureId === other.featureId) return undefined
  const hub = choice.featureId === 'F' ? 'feature:F' : approachHub(choice.featureId, role)
  return hub ? { id: hub, partial: true } : undefined
}

export function planCampusJourney(from: CampusLocationChoice | null, to: CampusLocationChoice | null, stepFree = false): CampusJourney {
  if (!from || !to) return { status: 'waiting', message: 'Choose From and To to plan your journey.' }
  if (from.id === to.id) return { status: 'same', message: 'From and To are the same location.' }
  const start = endpoint(from, to, 'from'), finish = endpoint(to, from, 'to')
  const walk = start && finish ? campusWalk(start.id, finish.id, stepFree) : undefined
  if (stepFree && start && finish && !walk && campusWalk(start.id, finish.id)) {
    return { status: 'unavailable', message: 'No step-free way was found on the plans or the mapped paths (it needs stairs or steps). '
      + 'Turn off Step-free to see the route that uses them.' }
  }
  if (start && finish && walk && walk.points.length > 1) {
    const label = (choice: CampusLocationChoice, partial: boolean) => partial ? placeName(choice.featureId)
      : choice.id === 'feature:F' ? 'Building F south entrance' : choice.room?.code ?? choice.label
    const approach = (choice: CampusLocationChoice) => choice.featureId === 'F' ? 'Building F’s south entrance'
      : buildingApproach(choice.featureId)?.kind === 'entrance' ? `a Building ${choice.featureId} entrance read from its floor plan`
        : `the closest path to ${placeName(choice.featureId)}`
    const floorChoice = [to, from].find((choice) => !!choice.startId || !!choice.room && hasWalkingNode(choice.id))
    const derivedRooms = [from, to].filter((choice) => !!choice.room && choice.featureId !== 'F' && hasWalkingNode(choice.id))
    const derived = derivedRooms.length > 0
    const checked = derived && derivedRooms.every((choice) => verifiedRooms.has(choice.id))
    const finishNote = (choice: CampusLocationChoice) => choice.featureId === 'F' ? ' The way inside to this room isn’t mapped yet.'
      : choice.room ? ' The way inside to this room isn’t mapped yet.'
        : buildingApproach(choice.featureId)?.kind === 'entrance' ? '' : ' Its entrance and the way inside aren’t mapped yet.'
    const own = new Set<string>([from.featureId, to.featureId])
    const through = [...new Set(walk.plan.flatMap((place) => place ? [place.buildingId] : []))].filter((id) => !own.has(id))
    const notes = [
      through.length > 0 && `Cuts through Building ${through.join(' and ')}. Check it is open; some doors lock after hours.`,
      finish.partial && `Ends at ${approach(to)}.${finishNote(to)}`,
      start.partial && `Starts at ${approach(from)}.`,
      derived && (checked ? 'The room door was checked on site; entrances, stairs and corridors are still read from the floor plans.'
        : 'Doors and indoor paths are read from the floor plans, not field-verified.'),
    ].filter((note): note is string => !!note)
    return { status: 'ready', points: walk.points, levels: walk.levels, ways: walk.ways, plan: walk.plan, metres: walk.metres, from: label(from, start.partial), to: label(to, finish.partial),
      indoor: !!floorChoice, floor: floorChoice ? floorChoice.startId ? { buildingId: 'F', level: 1 }
        : { buildingId: floorChoice.room!.buildingId, level: floorChoice.room!.level } : undefined, note: notes.join(' ') || undefined }
  }
  if (from.featureId === to.featureId) {
    return { status: 'unavailable', message: `Both places are inside ${placeName(to.featureId)}, and the way between them isn’t mapped (a room without a found door, or a floor with no connected stair). Try a start outside the building.` }
  }
  const missing = !finish ? to : from
  return { status: 'unavailable', message: `${missing.room?.code ?? missing.label} can’t be routed yet. Routes reach any campus lot or building.` }
}
