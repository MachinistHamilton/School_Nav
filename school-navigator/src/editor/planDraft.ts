import type { MapValidationIssue } from '../map/validateSchoolMap'
import type {
  Door,
  Entrance,
  Point2,
  Room,
  Staircase,
  WalkableSpace,
  Wall,
} from '../types/school'
import { emptyCalibration, isCalibrated, type PlanCalibration } from './planCoordinates'

export const PLAN_DRAFT_FORMAT = 'school-navigator-plan-draft'
export const PLAN_DRAFT_FORMAT_VERSION = 1

export const DEFAULT_WALL_HEIGHT = 2.8
export const DEFAULT_WALL_THICKNESS = 0.18
export const DEFAULT_DOOR_WIDTH = 1.1
export const MIN_FEATURE_SIZE = 0.2

/**
 * Editable floor-plan draft. Geometry uses the same object types and plan
 * coordinates as a school map, but this is not a published `school-navigator-map`.
 * Navigation, building dimensions, and reciprocal stairs are filled in only
 * when a reviewed draft is later converted.
 */
export interface FloorPlanSheet {
  id: string
  name: string
  level: number
  elevation: number | null
  image: {
    fileName: string
    mediaType: 'image/png' | 'image/jpeg'
    width: number
    height: number
  } | null
  calibration: PlanCalibration
  walls: Wall[]
  rooms: Room[]
  doors: Door[]
  entrances: Entrance[]
  staircases: Staircase[]
  walkableSpaces: WalkableSpace[]
}

export interface FloorPlanDraft {
  format: typeof PLAN_DRAFT_FORMAT
  formatVersion: typeof PLAN_DRAFT_FORMAT_VERSION
  id: string
  name: string
  activeFloorId: string
  floors: FloorPlanSheet[]
}

export function createStableId(prefix: string): string {
  const value = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  return `${prefix}-${value}`
}

export function createFloorSheet(id: string, name: string, level: number): FloorPlanSheet {
  return {
    id,
    name,
    level,
    elevation: null,
    image: null,
    calibration: emptyCalibration(),
    walls: [],
    rooms: [],
    doors: [],
    entrances: [],
    staircases: [],
    walkableSpaces: [],
  }
}

export function createFloorPlanDraft(id: string, name = 'Untitled floor plan'): FloorPlanDraft {
  const floor = createFloorSheet(`${id}-floor-1`, 'Ground floor', 1)
  return {
    format: PLAN_DRAFT_FORMAT,
    formatVersion: PLAN_DRAFT_FORMAT_VERSION,
    id,
    name,
    activeFloorId: floor.id,
    floors: [floor],
  }
}

export function rectangleGeometry(cornerA: Point2, cornerB: Point2): {
  position: Point2
  width: number
  depth: number
  points: Point2[]
} | null {
  const minX = Math.min(cornerA[0], cornerB[0])
  const maxX = Math.max(cornerA[0], cornerB[0])
  const minZ = Math.min(cornerA[1], cornerB[1])
  const maxZ = Math.max(cornerA[1], cornerB[1])
  const width = maxX - minX
  const depth = maxZ - minZ
  if (width < MIN_FEATURE_SIZE || depth < MIN_FEATURE_SIZE) return null
  return {
    position: [(minX + maxX) / 2, (minZ + maxZ) / 2],
    width,
    depth,
    points: [
      [minX, minZ],
      [maxX, minZ],
      [maxX, maxZ],
      [minX, maxZ],
    ],
  }
}

export function activeFloor(draft: FloorPlanDraft): FloorPlanSheet | null {
  return draft.floors.find((floor) => floor.id === draft.activeFloorId) ?? draft.floors[0] ?? null
}

export function replaceFloor(draft: FloorPlanDraft, floor: FloorPlanSheet): FloorPlanDraft {
  return { ...draft, floors: draft.floors.map((item) => item.id === floor.id ? floor : item) }
}

export interface PlanDraftParseSuccess {
  ok: true
  draft: FloorPlanDraft
}

export interface PlanDraftParseFailure {
  ok: false
  issues: MapValidationIssue[]
}

export function serializePlanDraft(draft: FloorPlanDraft): string {
  return `${JSON.stringify(draft, null, 2)}\n`
}

export function parsePlanDraft(input: string): PlanDraftParseSuccess | PlanDraftParseFailure {
  let parsed: unknown
  try {
    parsed = JSON.parse(input)
  } catch {
    return { ok: false, issues: [issue('invalid-document', '', 'Floor-plan draft JSON is not valid JSON.')] }
  }
  const issues = validatePlanDraft(parsed)
  if (issues.length > 0 || !isDraft(parsed)) return { ok: false, issues }
  return { ok: true, draft: parsed }
}

export function validatePlanDraft(value: unknown): MapValidationIssue[] {
  if (!isRecord(value)) return [issue('invalid-document', '', 'Floor-plan draft must be an object.')]
  const issues: MapValidationIssue[] = []
  if (value.format !== PLAN_DRAFT_FORMAT || value.formatVersion !== PLAN_DRAFT_FORMAT_VERSION) {
    issues.push(issue('unsupported-version', 'formatVersion', 'This floor-plan draft version is not supported.'))
  }
  if (!isId(value.id)) issues.push(issue('missing-id', 'id', 'Draft id is missing.'))
  if (typeof value.name !== 'string' || value.name.trim() === '') {
    issues.push(issue('invalid-document', 'name', 'Draft name is missing.'))
  }
  if (!Array.isArray(value.floors) || value.floors.length === 0) {
    issues.push(issue('invalid-document', 'floors', 'A draft needs at least one floor.'))
    return issues
  }
  const ids = new Map<string, string>()
  const floorIds = new Set<string>()
  value.floors.forEach((floor, index) => {
    const path = `floors[${index}]`
    if (!isRecord(floor) || !isId(floor.id)) {
      issues.push(issue('missing-id', `${path}.id`, 'Floor id is missing.'))
      return
    }
    rememberId(ids, floor.id, path, issues)
    floorIds.add(floor.id)
    collectFloor(floor, path, ids, issues)
  })
  if (!isId(value.activeFloorId) || !floorIds.has(value.activeFloorId)) {
    issues.push(issue('missing-reference', 'activeFloorId', 'The active floor does not exist in this draft.'))
  }
  return issues
}

/** Links that may be completed during review. These do not block saving a draft. */
export function reviewPlanDraft(draft: FloorPlanDraft): MapValidationIssue[] {
  const issues: MapValidationIssue[] = []
  for (const floor of draft.floors) {
    const path = `floors[${floor.id}]`
    if (!floor.image) issues.push(issue('invalid-document', `${path}.image`, `${floor.name} has no plan image.`))
    if (!isCalibrated(floor.calibration)) {
      issues.push(issue('invalid-dimension', `${path}.calibration`, `${floor.name} has no measured scale.`))
    }
    const wallIds = new Set(floor.walls.map((wall) => wall.id))
    const roomIds = new Set(floor.rooms.map((room) => room.id))
    for (const door of floor.doors) {
      if (!wallIds.has(door.wallId)) {
        issues.push(issue('missing-reference', `${path}.doors`, `Door ${door.id} is not attached to a wall.`))
      }
      if (door.kind === 'room' && !roomIds.has(door.roomId)) {
        issues.push(issue('missing-reference', `${path}.doors`, `Door ${door.id} is not linked to a room.`))
      }
    }
    const knownFloors = new Set(draft.floors.map((item) => item.id))
    for (const staircase of floor.staircases) {
      if (!knownFloors.has(staircase.connectsToFloorId)) {
        issues.push(issue('invalid-stair-connection', `${path}.staircases`, `${staircase.name} is not linked to another floor.`))
      }
    }
  }
  return issues
}

function collectFloor(floor: Record<string, unknown>, path: string, ids: Map<string, string>, issues: MapValidationIssue[]) {
  if (typeof floor.name !== 'string' || floor.name.trim() === '') {
    issues.push(issue('invalid-document', `${path}.name`, 'Floor name is missing.'))
  }
  if (!Number.isInteger(floor.level)) issues.push(issue('invalid-dimension', `${path}.level`, 'Floor level must be an integer.'))
  if (floor.elevation !== null && !Number.isFinite(floor.elevation)) {
    issues.push(issue('invalid-dimension', `${path}.elevation`, 'Floor elevation must be a number or empty.'))
  }
  validateCalibration(floor.calibration, `${path}.calibration`, issues)
  validateImage(floor.image, `${path}.image`, issues)
  for (const [key, label] of [
    ['walls', 'wall'],
    ['rooms', 'room'],
    ['doors', 'door'],
    ['entrances', 'entrance'],
    ['staircases', 'staircase'],
    ['walkableSpaces', 'walkable space'],
  ] as const) {
    const entries = floor[key]
    if (!Array.isArray(entries)) {
      issues.push(issue('invalid-document', `${path}.${key}`, `${label} list is missing.`))
      continue
    }
    entries.forEach((entry, index) => {
      const entryPath = `${path}.${key}[${index}]`
      if (!isRecord(entry) || !isId(entry.id)) {
        issues.push(issue('missing-id', entryPath, `${label} id is missing.`))
        return
      }
      rememberId(ids, entry.id, entryPath, issues)
      validateFeature(key, entry, entryPath, issues)
    })
  }
}

function validateFeature(key: string, entry: Record<string, unknown>, path: string, issues: MapValidationIssue[]) {
  if (key === 'walls') {
    requirePoint(entry.start, `${path}.start`, issues)
    requirePoint(entry.end, `${path}.end`, issues)
    requirePositive(entry.height, `${path}.height`, 'Wall height', issues)
    requirePositive(entry.thickness, `${path}.thickness`, 'Wall thickness', issues)
  } else if (key === 'rooms') {
    requirePoint(entry.position, `${path}.position`, issues)
    requirePositive(entry.width, `${path}.width`, 'Room width', issues)
    requirePositive(entry.depth, `${path}.depth`, 'Room depth', issues)
    if (!isRecord(entry.boundary) || !isId(entry.boundary.id) || !Array.isArray(entry.boundary.points)) {
      issues.push(issue('invalid-document', `${path}.boundary`, 'Room boundary is missing.'))
    }
  } else if (key === 'doors') {
    requirePoint(entry.position, `${path}.position`, issues)
    requirePositive(entry.width, `${path}.width`, 'Door width', issues)
    if (!isId(entry.wallId)) issues.push(issue('missing-reference', `${path}.wallId`, 'Door wall id is missing.'))
  } else if (key === 'entrances' || key === 'staircases') {
    requirePoint(entry.position, `${path}.position`, issues)
    requirePositive(entry.width, `${path}.width`, 'Width', issues)
    requirePositive(entry.depth, `${path}.depth`, 'Depth', issues)
  } else if (key === 'walkableSpaces' && (!Array.isArray(entry.boundary) || entry.boundary.length < 3)) {
    issues.push(issue('invalid-document', `${path}.boundary`, 'A walkable area needs at least three points.'))
  }
}

function validateCalibration(value: unknown, path: string, issues: MapValidationIssue[]) {
  if (!isRecord(value) || !isRecord(value.origin)) {
    issues.push(issue('invalid-document', path, 'Calibration is missing.'))
    return
  }
  if (!Number.isFinite(value.origin.x) || !Number.isFinite(value.origin.y) || !Number.isFinite(value.rotationRadians)) {
    issues.push(issue('invalid-coordinate', path, 'Calibration origin or rotation is not a finite number.'))
  }
  if (value.metresPerPixel !== null && (!Number.isFinite(value.metresPerPixel) || Number(value.metresPerPixel) <= 0)) {
    issues.push(issue('invalid-dimension', `${path}.metresPerPixel`, 'Measured scale must be empty or greater than zero.'))
  }
}

function validateImage(value: unknown, path: string, issues: MapValidationIssue[]) {
  if (value === null) return
  if (!isRecord(value) || (value.mediaType !== 'image/png' && value.mediaType !== 'image/jpeg')) {
    issues.push(issue('invalid-document', path, 'Plan image metadata is invalid.'))
    return
  }
  if (!Number.isFinite(value.width) || !Number.isFinite(value.height) || Number(value.width) < 1 || Number(value.height) < 1) {
    issues.push(issue('invalid-dimension', path, 'Plan image dimensions are invalid.'))
  }
}

function rememberId(ids: Map<string, string>, id: string, path: string, issues: MapValidationIssue[]) {
  const existing = ids.get(id)
  if (existing) issues.push(issue('duplicate-id', path, `Duplicate id "${id}" is also used at ${existing}.`))
  else ids.set(id, path)
}

function requirePoint(value: unknown, path: string, issues: MapValidationIssue[]) {
  if (!Array.isArray(value) || value.length !== 2 || !value.every((item) => typeof item === 'number' && Number.isFinite(item))) {
    issues.push(issue('invalid-coordinate', path, 'Coordinate must be a finite [x, z] pair.'))
  }
}

function requirePositive(value: unknown, path: string, label: string, issues: MapValidationIssue[]) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    issues.push(issue('invalid-dimension', path, `${label} must be greater than zero.`))
  }
}

function isDraft(value: unknown): value is FloorPlanDraft {
  return isRecord(value) && value.format === PLAN_DRAFT_FORMAT
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== ''
}

function issue(code: MapValidationIssue['code'], path: string, message: string): MapValidationIssue {
  return { code, path, message }
}
