import type { MapValidationIssue } from '../map/validateSchoolMap'
import { validateSchoolMapDocument } from '../map/validateSchoolMap'
import { toSchoolMapDocument } from '../map/serializeSchoolMap'
import {
  SCHOOL_MAP_FORMAT_VERSION,
  type Door,
  type Entrance,
  type Floor,
  type Point2,
  type NavigationGraph,
    type School,
  type SchoolMapDocument,
  type Staircase,
  type WalkableSpace,
  type Wall,
} from '../types/school'
import { validatePlanDraft, type FloorPlanDraft, type FloorPlanSheet } from './planDraft'

export interface PublishNames {
  schoolName: string
  buildingName: string
}

export interface DraftPublishSuccess {
  ok: true
  document: SchoolMapDocument
  warnings: string[]
}

export interface DraftPublishFailure {
  ok: false
  issues: MapValidationIssue[]
  warnings: string[]
}

export type DraftPublishResult = DraftPublishSuccess | DraftPublishFailure

/** Stable published id derived from the draft. Republishing uses the same id. */
export function publishedSchoolId(draftId: string): string {
  return `school-from-${draftId}`
}

export function publishedBuildingId(draftId: string): string {
  return `building-from-${draftId}`
}

/**
 * Checks whether accepted draft annotations can become a school map.
 * Unaccepted detection suggestions are not part of a draft and are ignored.
 */
export function validateDraftForPublishing(draft: FloorPlanDraft, names: PublishNames): MapValidationIssue[] {
  const issues = validatePlanDraft(draft).map((issue) => ({ ...issue, path: issue.path || 'draft' }))
  if (!names.schoolName.trim()) {
    issues.push(issue('invalid-document', 'schoolName', 'Enter a school name before publishing.'))
  }
  if (!names.buildingName.trim()) {
    issues.push(issue('invalid-document', 'buildingName', 'Enter a building name before publishing.'))
  }
  const annotated = draft.floors.filter(hasPublishableGeometry)
  if (annotated.length === 0) {
    issues.push(issue(
      'invalid-document',
      'floors',
      'Add at least one accepted room, wall, door, entrance, corridor, or linked staircase before publishing.',
    ))
  }
  draft.floors.forEach((floor, index) => {
    if (!hasPublishableGeometry(floor)) return
    if (floor.elevation === null || !Number.isFinite(floor.elevation)) {
      issues.push(issue(
        'invalid-coordinate',
        `floors[${index}].elevation`,
        `${floor.name} needs an elevation in metres. It is not guessed from the image or the floor number.`,
      ))
    }
  })
  return issues
}

/**
 * Builds a versioned school map from accepted annotations only.
 * The original draft is not modified. Navigation is left empty.
 */
export function convertDraftToSchoolMap(draft: FloorPlanDraft, names: PublishNames): DraftPublishResult {
  const issues = validateDraftForPublishing(draft, names)
  if (issues.length > 0) return { ok: false, issues, warnings: [] }

  const warnings: string[] = []
  const prepared = draft.floors.flatMap((floor) => {
    if (!hasPublishableGeometry(floor)) {
      if (floor.elevation === null) {
        warnings.push(`${floor.name} was omitted because it has no accepted annotations and no elevation.`)
      }
      return []
    }
    return [prepareFloor(floor, draft.floors, warnings)]
  })
  if (prepared.length === 0) {
    return {
      ok: false,
      issues: [issue('invalid-document', 'floors', 'No floor had accepted annotations that can be published.')],
      warnings,
    }
  }

  const points = prepared.flatMap((floor) => floor.points)
  if (points.length === 0) {
    return {
      ok: false,
      issues: [issue('invalid-document', 'floors', 'Accepted annotations did not produce any publishable geometry. Link stairs or attach doors to walls before publishing.')],
      warnings,
    }
  }
  const footprint = footprintFrom(points)
  const school: School = {
    id: publishedSchoolId(draft.id),
    name: names.schoolName.trim(),
    description: `Published from floor-plan draft ${draft.id}. Navigation is not configured, so this map is not wayfinding-ready.`,
    formatVersion: SCHOOL_MAP_FORMAT_VERSION,
    coordinateSystem: {
      units: 'metres',
      scale: 1,
      xAxis: 'east',
      zAxis: 'north',
      elevationDatum: 'building-ground',
    },
    buildings: [{
      id: publishedBuildingId(draft.id),
      name: names.buildingName.trim(),
      width: footprint.width,
      depth: footprint.depth,
      floors: prepared.map((floor) => ({
        ...floor.floor,
        width: footprint.width,
        depth: footprint.depth,
      })),
    }],
    navigation: { nodes: [], edges: [] },
  }
  school.navigation = stairNavigation(school.buildings[0]?.floors ?? [])
    warnings.push(school.navigation.edges.length > 0
      ? 'Navigation includes only stair links that were already marked. Rooms are not connected, and this map is not wayfinding-ready.'
      : 'Navigation was left empty. No routes were generated, and adjacent rooms were not connected automatically.')
  const document = toSchoolMapDocument(school)
  const schemaIssues = validateSchoolMapDocument(document)
  if (schemaIssues.length > 0) return { ok: false, issues: schemaIssues, warnings }
  return { ok: true, document, warnings }
}

export function buildMapFromAnnotations(draft: FloorPlanDraft, names: PublishNames): DraftPublishResult {
  return convertDraftToSchoolMap(draft, names)
}

function prepareFloor(floor: FloorPlanSheet, floors: readonly FloorPlanSheet[], warnings: string[]): {
  floor: Floor
  points: Point2[]
} {
  const walls = floor.walls.map(copyWall)
  const wallIds = new Set(walls.map((wall) => wall.id))
  const rooms = floor.rooms.map(copyRoom)
  const roomIds = new Set(rooms.map((room) => room.id))
  const doors = floor.doors.filter((door) => {
    if (!wallIds.has(door.wallId)) {
      warnings.push(`${door.id} was omitted because it does not reference a wall on ${floor.name}.`)
      return false
    }
    if (door.kind === 'room' && !roomIds.has(door.roomId)) {
      warnings.push(`${door.id} was omitted because its room is not on ${floor.name}.`)
      return false
    }
    return true
  }).map(copyDoor)
  const doorIds = new Set(doors.filter((door) => door.kind === 'entrance').map((door) => door.id))
  const entrances = floor.entrances.filter((entrance) => {
    if (doorIds.has(entrance.doorId)) return true
    warnings.push(`${entrance.id} was omitted because its entrance door is not on ${floor.name}.`)
    return false
  }).map(copyEntrance)
  const staircases = includedStairs(floor, floors, warnings)
  const walkableSpaces = floor.walkableSpaces.filter((space) => {
    if (space.boundary.length >= 3) return true
    warnings.push(`${space.id} was omitted because its boundary is incomplete.`)
    return false
  }).map(copyWalkable)

  const points = [
    ...walls.flatMap((wall) => [wall.start, wall.end]),
    ...rooms.flatMap((room) => room.boundary.points),
    ...doors.map((door) => door.position),
    ...entrances.map((entrance) => entrance.position),
    ...staircases.flatMap((staircase) => rectangleCorners(staircase.position, staircase.width, staircase.depth)),
    ...walkableSpaces.flatMap((space) => space.boundary),
  ]
  return {
    points,
    floor: {
      id: floor.id,
      name: floor.name,
      level: floor.level,
      elevation: floor.elevation ?? 0,
      width: 1,
      depth: 1,
      rooms,
      walls,
      doors,
      staircases,
      entrances,
      walkableSpaces,
    },
  }
}

function includedStairs(floor: FloorPlanSheet, floors: readonly FloorPlanSheet[], warnings: string[]): Staircase[] {
  return floor.staircases.filter((staircase) => {
    const otherFloor = floors.find((item) => item.id === staircase.connectsToFloorId)
    const other = otherFloor?.staircases.find((item) => item.id === staircase.connectsToStaircaseId)
    const reciprocal = other
      && other.connectsToFloorId === floor.id
      && other.connectsToStaircaseId === staircase.id
      && otherFloor
      && otherFloor.id !== floor.id
      && floor.elevation !== null
      && otherFloor.elevation !== null
      && floor.elevation !== otherFloor.elevation
    if (reciprocal) return true
    warnings.push(`${staircase.name} was omitted. Stairs are published only when two floors already link to each other.`)
    return false
  }).map(copyStaircase)
}

function hasPublishableGeometry(floor: FloorPlanSheet): boolean {
  return floor.walls.length > 0
    || floor.rooms.length > 0
    || floor.doors.length > 0
    || floor.entrances.length > 0
    || floor.staircases.length > 0
    || floor.walkableSpaces.length > 0
}

function stairNavigation(floors: readonly Floor[]): NavigationGraph {
  const nodes: NavigationGraph['nodes'] = []
  const edges: NavigationGraph['edges'] = []
  const seen = new Set<string>()
  for (const floor of floors) {
    for (const staircase of floor.staircases) {
      nodes.push({
        id: `node-${staircase.id}`,
        floorId: floor.id,
        position: [staircase.position[0], staircase.position[1]],
        kind: 'stair',
        refId: staircase.id,
      })
      const pair = [staircase.id, staircase.connectsToStaircaseId].sort().join('--')
      if (seen.has(pair)) continue
      seen.add(pair)
      edges.push({
        id: `edge-${pair}`,
        fromNodeId: `node-${staircase.id}`,
        toNodeId: `node-${staircase.connectsToStaircaseId}`,
        kind: 'stair',
      })
    }
  }
  return { nodes, edges }
}

function footprintFrom(points: readonly Point2[]): { width: number; depth: number } {
  const maxX = Math.max(...points.map((point) => Math.abs(point[0])))
  const maxZ = Math.max(...points.map((point) => Math.abs(point[1])))
  return {
    width: Math.max(1, (maxX + 0.05) * 2),
    depth: Math.max(1, (maxZ + 0.05) * 2),
  }
}

function rectangleCorners(position: Point2, width: number, depth: number): Point2[] {
  return [
    [position[0] - width / 2, position[1] - depth / 2],
    [position[0] + width / 2, position[1] - depth / 2],
    [position[0] + width / 2, position[1] + depth / 2],
    [position[0] - width / 2, position[1] + depth / 2],
  ]
}

function copyWall(wall: Wall): Wall {
  return {
    id: wall.id,
    start: [wall.start[0], wall.start[1]],
    end: [wall.end[0], wall.end[1]],
    height: wall.height,
    thickness: wall.thickness,
    kind: wall.kind,
  }
}

function copyRoom(room: FloorPlanSheet['rooms'][number]) {
  return {
    ...room,
    position: [room.position[0], room.position[1]] as Point2,
    boundary: {
      id: room.boundary.id,
      points: room.boundary.points.map((point) => [point[0], point[1]] as Point2),
    },
  }
}

function copyDoor(door: Door): Door {
  const position: Point2 = [door.position[0], door.position[1]]
  if (door.kind === 'room') {
    return { id: door.id, kind: 'room', wallId: door.wallId, roomId: door.roomId, position, width: door.width }
  }
  return { id: door.id, kind: 'entrance', wallId: door.wallId, position, width: door.width }
}

function copyEntrance(entrance: Entrance): Entrance {
  return { ...entrance, position: [entrance.position[0], entrance.position[1]] }
}

function copyStaircase(staircase: Staircase): Staircase {
  return { ...staircase, position: [staircase.position[0], staircase.position[1]] }
}

function copyWalkable(space: WalkableSpace): WalkableSpace {
  return { ...space, boundary: space.boundary.map((point) => [point[0], point[1]] as Point2) }
}

function issue(code: MapValidationIssue['code'], path: string, message: string): MapValidationIssue {
  return { code, path, message }
}
