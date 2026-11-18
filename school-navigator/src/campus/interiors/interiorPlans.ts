import type { BuildingCode } from '../barrieCampus'
import type { Point2 } from '../../types/school'
import { coveredBy, distance } from '../../builder/geometry'
import { shortestPath } from '../../builder/shortestPath'
import roomDirectory from './campusRooms.json'

export const buildingPlanLevels: Partial<Record<BuildingCode, readonly number[]>> = {
  A: [1, 2], C: [1, 2, 3], D: [1], E: [0, 1, 2], F: [1],
  H: [1, 2], J: [1, 2], K: [1, 2, 3], M: [1, 2, 3], N: [1, 2, 3],
}

export function floorLabel(level: number): string {
  return level === 0 ? 'Basement' : `Level ${level}`
}

export interface InteriorFloor {
  id: string
  level: number
  crop: [number, number, number, number]
  imageUrl: string
  shapes: { color: string; rings: Point2[][] }[]
  walls: Point2[][]
  labels: { code: string; point: Point2 }[]
}
export interface InteriorBuilding {
  buildingId: string
  sourceUrl: string
  units: string
  floors: InteriorFloor[]
}
export interface PlanRoom {
  code: string
  buildingId: BuildingCode
  level: number
  name: string
  point: Point2
  corridorX?: number
  sourceCode?: string
}

// Transcribed from the supplied F sheet. Corridor approaches are not surveyed doors.
export const planRooms: PlanRoom[] = [
  { code: 'F110', buildingId: 'F', level: 1, name: 'Academic Upgrades', point: [628, 902], corridorX: 628 },
  { code: 'F112', buildingId: 'F', level: 1, name: 'Cafeteria', point: [752, 902], corridorX: 752 },
  { code: 'F114', buildingId: 'F', level: 1, name: 'Classroom', point: [832, 902], corridorX: 832 },
  { code: 'F115', buildingId: 'F', level: 1, name: 'Classroom', point: [913, 902], corridorX: 913 },
  { code: 'F116A', buildingId: 'F', level: 1, name: 'Classroom', point: [993, 902], corridorX: 993 },
  { code: 'F116B', buildingId: 'F', level: 1, name: 'Classroom', point: [1072, 902], corridorX: 1066 },
  { code: 'F117', buildingId: 'F', level: 1, name: 'Physical Resources', point: [1008, 567] },
  { code: 'F118', buildingId: 'F', level: 1, name: 'Purchasing', point: [1073, 745], corridorX: 1066 },
  { code: 'F119', buildingId: 'F', level: 1, name: 'School/College Partnership', point: [977, 745], corridorX: 977 },
  { code: 'F120A', buildingId: 'F', level: 1, name: 'Classroom', point: [878, 745], corridorX: 878 },
  { code: 'F120B', buildingId: 'F', level: 1, name: 'Classroom', point: [821, 745], corridorX: 821 },
  { code: 'F121', buildingId: 'F', level: 1, name: 'CAD Lab', point: [720, 745], corridorX: 720 },
  { code: 'F125A', buildingId: 'F', level: 1, name: 'Skills Shop', point: [284, 575] },
  { code: 'F126A', buildingId: 'F', level: 1, name: 'Machine Shop', point: [747, 622] },
  { code: 'F126B', buildingId: 'F', level: 1, name: 'Machine Shop', point: [747, 501] },
  { code: 'F127', buildingId: 'F', level: 1, name: 'CNC Lab / College and Career Preparation', point: [533, 468] },
  { code: 'F128', buildingId: 'F', level: 1, name: 'Room shown on source plan', point: [541, 526] },
  { code: 'F129', buildingId: 'F', level: 1, name: 'Tool Crib', point: [533, 577] },
  { code: 'F130', buildingId: 'F', level: 1, name: 'Room shown on source plan', point: [533, 627] },
]

function suppliedBuilding(value: string): value is BuildingCode {
  return Object.hasOwn(buildingPlanLevels, value)
}

export const allPlanRooms: PlanRoom[] = [...planRooms, ...roomDirectory.filter((row) => row.buildingId !== 'F').map((row): PlanRoom => {
  if (!suppliedBuilding(row.buildingId) || !buildingPlanLevels[row.buildingId]?.includes(row.level)
    || row.point.length !== 2 || !row.point.every(Number.isFinite)) throw new Error('Invalid source room directory.')
  return { code: row.code, buildingId: row.buildingId, level: row.level, point: [row.point[0], row.point[1]],
    sourceCode: row.sourceCode, name: row.code === row.sourceCode ? 'Source-plan room' : `Source label ${row.sourceCode}` }
})]

export const fEntrances: { id: string; name: string; point: Point2 }[] = [
  { id: 'lower', name: 'Inside corridor by washrooms (bottom entrance)', point: [526, 816] },
  { id: 'right', name: 'Inside main corridor near right-hand entrance', point: [1068, 811] },
]
export const fPilotCorridors: Point2[][] = [
  [[516, 803], [1070, 803], [1070, 820], [516, 820]],
]
export function findPlanRooms(code: string): PlanRoom[] {
  const normalized = code.trim().toUpperCase().replace(/^ROOM\s+/, '').replace(/[\s-]+/g, '')
  return allPlanRooms.filter((room) => room.code === normalized)
}

export function findPlanRoom(code: string, level?: number): PlanRoom | undefined {
  const matches = findPlanRooms(code).filter((room) => level === undefined || room.level === level)
  return matches.length === 1 ? matches[0] : undefined
}

export type PlanRoute = { status: 'found'; points: Point2[]; instructions: string[] }
  | { status: 'unavailable'; message: string }

export function fCorridorPath(start: Point2, end: Point2): Point2[] | undefined {
  const spine = [...new Set([526, 1068, ...planRooms.flatMap((room) => room.corridorX ?? [])])].sort((a, b) => a - b)
  const points = new Map<string, Point2>(spine.map((x) => [`${x},811`, [x, 811]]))
  const lower = fEntrances[0].point
  points.set(lower.join(','), lower)
  const startId = start.join(','), endId = end.join(',')
  if (!points.has(startId) || !points.has(endId)) return
  const edges = new Map<string, { id: string; cost: number }[]>()
  const links = [...spine.slice(1).map((x, i) => [`${spine[i]},811`, `${x},811`]), [lower.join(','), '526,811']]
  for (const [a, b] of links) {
    const first = points.get(a)!, second = points.get(b)!
    if (!coveredBy(first, second, fPilotCorridors)) continue
    const cost = distance(first, second)
    edges.set(a, [...(edges.get(a) ?? []), { id: b, cost }])
    edges.set(b, [...(edges.get(b) ?? []), { id: a, cost }])
  }
  const path = shortestPath(edges, startId, endId)?.ids.map((id) => points.get(id)!)
  return path?.filter((point, i) => i === 0 || i === path.length - 1
    || point[1] !== path[i - 1][1] || point[1] !== path[i + 1][1])
}

export function classroomApproach(buildingId: string, level: number, startId: string, code: string): PlanRoute {
  const room = findPlanRoom(code)
  if (buildingId !== 'F' || level !== 1 || room?.buildingId !== 'F' || room.level !== level || room.corridorX === undefined) {
    return { status: 'unavailable', message: 'No reviewed corridor approach is available for this room. Use the original plan and campus signs.' }
  }
  const entrance = fEntrances.find((item) => item.id === startId)
  if (!entrance) return { status: 'unavailable', message: 'Choose the inside-corridor starting point you actually occupy. This is not live indoor positioning.' }
  const points = fCorridorPath(entrance.point, [room.corridorX, 811])
  if (!points) {
    return { status: 'unavailable', message: 'The approach leaves the reviewed corridor. This plan needs correction before guidance can be shown.' }
  }
  const side = room.point[1] > 811 ? 'bottom' : 'top'
  return { status: 'found', points, instructions: [
    `Start at: ${entrance.name}.`,
    entrance.id === 'lower' ? 'From inside the entrance, follow the highlighted line right along the main corridor.' : 'Continue left along the highlighted corridor.',
    `Stop alongside ${room.code}, on the ${side} side of this plan. Check the posted room number for the final door; the line does not enter the room.`,
  ] }
}

const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)
const point = (value: unknown): value is [number, number] => Array.isArray(value) && value.length === 2 && value.every(Number.isFinite)
const paths = (value: unknown): value is Point2[][] => Array.isArray(value) && value.every((path) => Array.isArray(path) && path.length >= 2 && path.every(point))

export function parseInteriorBuilding(value: unknown, buildingId: BuildingCode): InteriorBuilding {
  const levels = buildingPlanLevels[buildingId]
  if (!levels || !record(value) || value.buildingId !== buildingId || value.sourceUrl !== `/campus-plans/${buildingId}.pdf`
    || typeof value.units !== 'string' || !Array.isArray(value.floors) || value.floors.length !== levels.length) {
    throw new Error('The building model does not match its source-plan record.')
  }
  const floors: InteriorFloor[] = value.floors.map((floor) => {
    if (!record(floor) || typeof floor.level !== 'number' || !levels.includes(floor.level)
      || floor.id !== `${buildingId}-${floor.level}` || floor.imageUrl !== `/campus-plans/${floor.id}.png`
      || !Array.isArray(floor.crop) || floor.crop.length !== 4 || !floor.crop.every(Number.isFinite)
      || floor.crop[2] <= 0 || floor.crop[3] <= 0 || !paths(floor.walls) || !Array.isArray(floor.shapes) || !Array.isArray(floor.labels)) {
      throw new Error('A source floor has invalid geometry or identity.')
    }
    const shapes = floor.shapes.map((shape) => {
      if (!record(shape) || typeof shape.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(shape.color) || !paths(shape.rings)) {
        throw new Error('A source floor contains an invalid surface.')
      }
      return { color: shape.color, rings: shape.rings }
    })
    const [x, y, width, height] = floor.crop
    const labels = floor.labels.map((label) => {
      if (!record(label) || typeof label.code !== 'string' || !label.code.startsWith(buildingId)
        || !/^[A-Z]\d{3}[A-Z]?(?:\/(?:[A-Z]\d{3}[A-Z]?|[A-Z]))?$/.test(label.code) || !point(label.point)
        || label.point[0] < x || label.point[0] > x + width || label.point[1] < y || label.point[1] > y + height) {
        throw new Error('A source floor contains an invalid room label.')
      }
      return { code: label.code, point: label.point }
    })
    return { id: `${buildingId}-${floor.level}`, level: floor.level, imageUrl: `/campus-plans/${floor.id}.png`,
      crop: [x, y, width, height], shapes, walls: floor.walls, labels }
  })
  if (new Set(floors.map((floor) => floor.level)).size !== levels.length) throw new Error('The source model contains duplicate floors.')
  return { buildingId, sourceUrl: `/campus-plans/${buildingId}.pdf`, units: value.units, floors }
}
