import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, it } from 'vitest'
import { fictionalSchool } from '../data/fictionalSchool'
import { mapPointToScene } from '../map/coordinates'
import { toSchoolMapDocument } from '../map/serializeSchoolMap'
import { validateSchoolMapDocument } from '../map/validateSchoolMap'
import { createIndexedDbMapLibrary } from '../persistence/indexedDbMapRepository'
import { createIndexedDbPlanDraftRepository, planImageId } from '../persistence/planDraftRepository'
import { initialViewerSelection } from '../viewer/selection'
import { solidWallIntervals } from '../viewer/wallOpenings'
import { acceptReviewProposals, type ReviewProposal } from './detection/proposalReview'
import {
  addDoor,
  addEntrance,
  addRoom,
  addStaircase,
  addWalkable,
  addWall,
  updateStaircase,
} from './planAnnotations'
import { pixelToPlan } from './planCoordinates'
import {
  PLAN_DRAFT_FORMAT,
  PLAN_DRAFT_FORMAT_VERSION,
  createFloorSheet,
  serializePlanDraft,
  type FloorPlanDraft,
  type FloorPlanSheet,
} from './planDraft'
import { convertDraftToSchoolMap, publishedSchoolId, validateDraftForPublishing } from './publishDraft'

const names = { schoolName: 'North Lab', buildingName: 'Science wing' }

function sheet(id: string, name: string, level: number, elevation: number | null): FloorPlanSheet {
  return {
    ...createFloorSheet(id, name, level),
    elevation,
    image: { fileName: 'plan.png', mediaType: 'image/png', width: 200, height: 120 },
    calibration: {
      origin: { x: 0, y: 0 },
      rotationRadians: 0,
      metresPerPixel: 0.1,
      reference: { start: { x: 0, y: 0 }, end: { x: 50, y: 0 }, distanceMetres: 5 },
    },
  }
}

function draftOf(floors: FloorPlanSheet[], id = 'draft-lab'): FloorPlanDraft {
  return {
    format: PLAN_DRAFT_FORMAT,
    formatVersion: PLAN_DRAFT_FORMAT_VERSION,
    id,
    name: 'Lab draft',
    activeFloorId: floors[0]?.id ?? '',
    floors,
  }
}

function unwrap<T extends object>(result: T | { error: string }): T {
  if ('error' in result) throw new Error(result.error)
  return result
}

function published(draft: FloorPlanDraft) {
  const result = convertDraftToSchoolMap(draft, names)
  if (!result.ok) throw new Error(result.issues.map((issue) => issue.message).join('\n'))
  return result
}

describe('draft-to-map conversion', () => {
  it('converts one accepted room and its wall in metres', () => {
    const floor = unwrap(addRoom(
      unwrap(addWall(sheet('floor-1', 'Ground', 1, 0), [0, 0], [4, 0], 'wall-1')),
      [0, 0],
      [4, 3],
      { room: 'room-1', boundary: 'boundary-1' },
    ))
    const result = published(draftOf([floor]))
    const publishedFloor = result.document.school.buildings[0]?.floors[0]

    expect(result.document.school.id).toBe(publishedSchoolId('draft-lab'))
    expect(result.document.school.coordinateSystem.scale).toBe(1)
    expect(publishedFloor?.elevation).toBe(0)
    expect(publishedFloor?.walls[0]).toMatchObject({ id: 'wall-1', start: [0, 0], end: [4, 0], height: 2.8, thickness: 0.18 })
    expect(publishedFloor?.rooms[0]).toMatchObject({ id: 'room-1', width: 4, depth: 3, position: [2, 1.5] })
    expect(result.document.school.navigation).toEqual({ nodes: [], edges: [] })
    expect(validateSchoolMapDocument(result.document)).toEqual([])
  })

  it('keeps every accepted room and does not invent missing rooms', () => {
    let floor = sheet('floor-1', 'Ground', 1, 0)
    floor = unwrap(addRoom(floor, [0, 0], [3, 2], { room: 'room-a', boundary: 'boundary-a' }))
    floor = unwrap(addRoom(floor, [4, 0], [7, 2], { room: 'room-b', boundary: 'boundary-b' }))
    const rooms = published(draftOf([floor])).document.school.buildings[0]?.floors[0]?.rooms ?? []
    expect(rooms.map((room) => room.id)).toEqual(['room-a', 'room-b'])
  })

  it('publishes rotated-plan metres without treating pixels as coordinates', () => {
    const calibration = {
      origin: { x: 10, y: 20 },
      rotationRadians: Math.PI / 2,
      metresPerPixel: 0.5,
      reference: { start: { x: 10, y: 20 }, end: { x: 10, y: 10 }, distanceMetres: 5 },
    }
    const start = pixelToPlan({ x: 10, y: 16 }, calibration)
    const end = pixelToPlan({ x: 10, y: 8 }, calibration)
    expect(start).not.toEqual([10, 16])
    const floor = {
      ...unwrap(addWall(sheet('floor-1', 'Ground', 1, 0), start ?? [0, 0], end ?? [1, 0], 'wall-rotated')),
      calibration,
    }
    const wall = published(draftOf([floor])).document.school.buildings[0]?.floors[0]?.walls[0]
    expect(wall?.start).toEqual(start)
    expect(wall?.end).toEqual(end)
    expect(wall?.start[0]).toBeCloseTo(2)
    expect(wall?.end[0]).toBeCloseTo(6)
  })

  it('preserves multiple floor elevations and reciprocal stair references', () => {
    const lower = updateStaircase(
      unwrap(addStaircase(sheet('floor-1', 'Ground', 1, 0), [1, 1], [3, 3], 'stair-1')),
      'stair-1',
      { connectsToFloorId: 'floor-2', connectsToStaircaseId: 'stair-2' },
    )
    const upper = updateStaircase(
      unwrap(addStaircase(sheet('floor-2', 'First', 2, 3.2), [1, 1], [3, 3], 'stair-2')),
      'stair-2',
      { connectsToFloorId: 'floor-1', connectsToStaircaseId: 'stair-1' },
    )
    const school = published(draftOf([lower, upper])).document.school
    expect(school.buildings[0]?.floors.map((floor) => floor.elevation)).toEqual([0, 3.2])
    expect(school.buildings[0]?.floors[0]?.staircases[0]).toMatchObject({
      id: 'stair-1',
      connectsToFloorId: 'floor-2',
      connectsToStaircaseId: 'stair-2',
    })
    expect(school.navigation.edges).toEqual([expect.objectContaining({ kind: 'stair' })])
    expect(school.navigation.edges.every((edge) => edge.kind === 'stair')).toBe(true)
    expect(school.navigation.nodes.map((node) => node.refId).sort()).toEqual(['stair-1', 'stair-2'])
  })

  it('omits unlinked stairs and detached doors instead of inventing connections', () => {
    const floor = unwrap(addStaircase(sheet('floor-1', 'Ground', 1, 0), [0, 0], [2, 2], 'stair-loose'))
    const result = convertDraftToSchoolMap(draftOf([floor]), names)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.warnings.join(' ')).toMatch(/omitted/i)
    expect(result.issues.some((issue) => issue.message.includes('publishable geometry'))).toBe(true)
  })

  it('blocks publishing when elevation, names, or ids are invalid', () => {
    const floor = unwrap(addWall(sheet('floor-1', 'Ground', 1, null), [0, 0], [2, 0], 'wall-1'))
    const missingElevation = validateDraftForPublishing(draftOf([floor]), names)
    expect(missingElevation.some((issue) => issue.path.includes('elevation'))).toBe(true)
    expect(convertDraftToSchoolMap(draftOf([floor]), names).ok).toBe(false)

    expect(validateDraftForPublishing(draftOf([sheet('floor-1', 'Ground', 1, 0)]), { schoolName: ' ', buildingName: '' })
      .map((issue) => issue.path)).toEqual(expect.arrayContaining(['schoolName', 'buildingName', 'floors']))

    const duplicate = unwrap(addWall(floor, [0, 1], [2, 1], 'wall-1'))
    const duplicateResult = convertDraftToSchoolMap(draftOf([{ ...duplicate, elevation: 0 }]), names)
    expect(duplicateResult.ok).toBe(false)
    if (!duplicateResult.ok) expect(duplicateResult.issues.some((issue) => issue.code === 'duplicate-id')).toBe(true)
  })

  it('is deterministic and leaves the draft unchanged', () => {
    const floor = unwrap(addWall(sheet('floor-1', 'Ground', 1, 0), [1, 1], [5, 1], 'wall-1'))
    const draft = draftOf([floor])
    const before = serializePlanDraft(draft)
    const first = published(draft).document
    const second = published(draft).document
    expect(second).toEqual(first)
    expect(serializePlanDraft(draft)).toBe(before)
  })

  it('publishes accepted suggestions only and keeps manual annotations', () => {
    const manual = unwrap(addWall(sheet('floor-1', 'Ground', 1, 0), [0, 0], [4, 0], 'wall-manual'))
    const proposals: ReviewProposal[] = [
      { id: 'proposal-accepted', kind: 'wall', confidence: 0.7, warnings: [], start: [0, 2], end: [4, 2] },
      { id: 'proposal-rejected', kind: 'wall', confidence: 0.4, warnings: [], start: [0, 4], end: [4, 4] },
    ]
    const reviewed = acceptReviewProposals(manual, proposals, new Set(['proposal-accepted']), (prefix) => `${prefix}-accepted`)
    const walls = published(draftOf([reviewed.floor])).document.school.buildings[0]?.floors[0]?.walls ?? []
    expect(walls.map((wall) => wall.id)).toEqual(['wall-manual', 'wall-accepted'])
    expect(JSON.stringify(walls)).not.toContain('proposal-rejected')
    expect(reviewed.floor.walls.map((wall) => wall.id)).toContain('wall-manual')
  })

  it('places published metres in the existing viewer without mirroring', () => {
    const floor = unwrap(addRoom(
      unwrap(addWall(sheet('floor-1', 'Ground', 1, 4), [0, 0], [6, 0], 'wall-1')),
      [1, 1],
      [5, 4],
      { room: 'room-1', boundary: 'boundary-1' },
    ))
    const school = published(draftOf([floor])).document.school
    const room = school.buildings[0]?.floors[0]?.rooms[0]
    expect(room).toBeDefined()
    if (!room) return
    expect(mapPointToScene(room.position, school.coordinateSystem, 4, 4)).toEqual([room.position[0], 0, room.position[1]])
    expect(initialViewerSelection(school)?.roomId).toBe('room-1')
  })
})

describe('publishing a reviewed plan', () => {
  it('saves the generated map, reopens it, and preserves the draft and Willow Creek', async () => {
    const indexedDB = new IDBFactory()
    const maps = createIndexedDbMapLibrary({ indexedDB, now: () => '2026-08-14T12:00:00.000Z' })
    const drafts = createIndexedDbPlanDraftRepository({ indexedDB, now: () => '2026-08-14T12:00:00.000Z' })
    await maps.save(toSchoolMapDocument(fictionalSchool))

    let floor = sheet('floor-1', 'Ground', 1, 0)
    floor = unwrap(addWall(floor, [0, 0], [8, 0], 'wall-south'))
    floor = unwrap(addRoom(floor, [0, 0], [4, 3], { room: 'room-1', boundary: 'boundary-1' }))
    floor = unwrap(addDoor(floor, [2, 0], 'door-1'))
    floor = unwrap(addEntrance(floor, [6, 0], { entrance: 'entrance-1', entranceDoor: 'door-entrance' }))
    floor = unwrap(addWalkable(floor, [0, 3], [8, 4], 'corridor-1'))
    const draft = draftOf([floor], 'draft-upload')
    const before = serializePlanDraft(draft)
    const image = {
      id: planImageId(draft.id, floor.id),
      draftId: draft.id,
      floorId: floor.id,
      fileName: 'plan.png',
      mediaType: 'image/png' as const,
      width: 200,
      height: 120,
      bytes: new Uint8Array([1, 2, 3]).buffer,
    }
    expect(await drafts.save(draft, [image])).toEqual({ status: 'saved', id: draft.id })

    const preview = convertDraftToSchoolMap(draft, names)
    expect(preview.ok).toBe(true)
    if (!preview.ok) return
    expect(preview.document.school.description).toContain('draft-upload')
    expect(preview.document.school.buildings[0]?.floors[0]?.doors.map((door) => door.id).sort()).toEqual(['door-1', 'door-entrance'])
    expect(preview.document.school.buildings[0]?.floors[0]?.entrances[0]?.id).toBe('entrance-1')
    expect(preview.document.school.buildings[0]?.floors[0]?.walkableSpaces[0]?.id).toBe('corridor-1')

    expect(await maps.save(preview.document)).toEqual({ status: 'saved', id: publishedSchoolId('draft-upload') })
    expect(await maps.save(preview.document)).toEqual({ status: 'duplicate', id: publishedSchoolId('draft-upload') })
    const reopened = await maps.load(publishedSchoolId('draft-upload'))
    expect(reopened?.document).toEqual(preview.document)
    expect((await maps.load(fictionalSchool.id))?.document.school.name).toBe(fictionalSchool.name)
    expect(serializePlanDraft((await drafts.load(draft.id))?.document ?? draft)).toBe(before)
    expect(serializePlanDraft(draft)).toBe(before)
  })
})

describe('door openings follow the door position', () => {
  const wall = { id: 'wall-1', start: [0, 0] as [number, number], end: [4, 0] as [number, number], height: 2.8, thickness: 0.18, kind: 'partition' as const }

  it('cuts an off-center door at the door, not the midpoint', () => {
    const door = { id: 'door-1', kind: 'entrance' as const, wallId: 'wall-1', position: [1, 0] as [number, number], width: 1 }
    expect(solidWallIntervals(wall, [door], 1)).toEqual([[0, 0.5], [1.5, 4]])
  })

  it('does not cut a door that is off the wall or attached to another wall', () => {
    const offWall = { id: 'door-off', kind: 'entrance' as const, wallId: 'wall-1', position: [1, 2] as [number, number], width: 1 }
    const other = { id: 'door-other', kind: 'entrance' as const, wallId: 'wall-2', position: [1, 0] as [number, number], width: 1 }
    expect(solidWallIntervals(wall, [offWall, other], 1)).toEqual([[0, 4]])
  })

  it('still opens fictional Willow Creek doors at their recorded positions', () => {
    const floor = fictionalSchool.buildings[0]?.floors[0]
    const door = floor?.doors[0]
    const doorWall = floor?.walls.find((item) => item.id === door?.wallId)
    expect(door && doorWall).toBeTruthy()
    if (!door || !doorWall) return
    const intervals = solidWallIntervals(doorWall, floor?.doors ?? [], 1)
    const length = Math.hypot(doorWall.end[0] - doorWall.start[0], doorWall.end[1] - doorWall.start[1])
    const center = ((door.position[0] - doorWall.start[0]) * (doorWall.end[0] - doorWall.start[0])
      + (door.position[1] - doorWall.start[1]) * (doorWall.end[1] - doorWall.start[1])) / (length * length) * length
    expect(intervals.some(([start, end]) => start < center && end > center)).toBe(false)
    expect(intervals.some(([start]) => Math.abs(start - (center + door.width / 2)) < 0.02)
      || intervals.some(([, end]) => Math.abs(end - (center - door.width / 2)) < 0.02)).toBe(true)
  })
})
