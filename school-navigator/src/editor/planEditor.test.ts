import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, it } from 'vitest'
import { fictionalSchool } from '../data/fictionalSchool'
import { toSchoolMapDocument } from '../map/serializeSchoolMap'
import { createIndexedDbMapLibrary } from '../persistence/indexedDbMapRepository'
import { createIndexedDbPlanDraftRepository, planImageId } from '../persistence/planDraftRepository'
import { initialViewerSelection } from '../viewer/selection'
import {
  addDoor,
  addEntrance,
  addRoom,
  addStaircase,
  addWalkable,
  addWall,
  deleteAnnotation,
  moveAnnotation,
  updateRoom,
} from './planAnnotations'
import { calibrateScale, pixelToPlan, planToPixel } from './planCoordinates'
import {
  createFloorPlanDraft,
  createFloorSheet,
  parsePlanDraft,
  replaceFloor,
  reviewPlanDraft,
  serializePlanDraft,
  validatePlanDraft,
} from './planDraft'
import { inspectPlanFile, openPlanBytes, type PlanFileDecoder } from './planUpload'

function calibratedFloor() {
  const floor = createFloorSheet('floor-1', 'Ground floor', 1)
  floor.calibration = {
    origin: { x: 0, y: 0 },
    rotationRadians: 0,
    metresPerPixel: 0.1,
    reference: {
      start: { x: 0, y: 0 },
      end: { x: 50, y: 0 },
      distanceMetres: 5,
    },
  }
  return floor
}

describe('plan coordinates', () => {
  const calibration = {
    origin: { x: 10, y: 20 },
    rotationRadians: 0,
    metresPerPixel: 0.5,
    reference: null,
  }

  it('round-trips image pixels and plan metres without treating pixels as measurements', () => {
    const plan = pixelToPlan({ x: 14, y: 16 }, calibration)
    expect(plan).toEqual([2, 2])
    expect(planToPixel([2, 2], calibration)).toEqual({ x: 14, y: 16 })
  })

  it('rotates image-right toward east by the supplied angle', () => {
    const rotated = { ...calibration, rotationRadians: Math.PI / 2 }
      const plan = pixelToPlan({ x: 12, y: 20 }, rotated)
      expect(plan?.[0]).toBeCloseTo(0)
      expect(plan?.[1]).toBeCloseTo(-1)
      const pixel = planToPixel([0, -1], rotated)
      expect(pixel?.x).toBeCloseTo(12)
      expect(pixel?.y).toBeCloseTo(20)
  })

  it('sets scale only from two points and a real distance', () => {
    const measured = calibrateScale({ x: 0, y: 0 }, { x: 100, y: 0 }, 5)
    expect(measured).toMatchObject({ metresPerPixel: 0.05 })
    expect(calibrateScale({ x: 4, y: 4 }, { x: 4, y: 4 }, 5)).toEqual({
      error: 'The two reference points are the same. Choose two different points.',
    })
    expect(calibrateScale({ x: 0, y: 0 }, { x: 10, y: 0 }, 0)).toEqual({
      error: 'Enter a real distance greater than zero. The image itself does not supply a scale.',
    })
    expect(pixelToPlan({ x: 10, y: 0 }, { ...calibration, metresPerPixel: null })).toBeNull()
  })
})

describe('plan annotations', () => {
  it('creates, moves, renames, and deletes geometry in plan metres', () => {
    const wall = addWall(calibratedFloor(), [0, 0], [4, 0], 'wall-1')
    expect(wall).not.toHaveProperty('error')
    if ('error' in wall) return
    const moved = moveAnnotation(wall, { kind: 'wall', id: 'wall-1' }, 1, 2)
    expect(moved.walls[0]?.start).toEqual([1, 2])
    expect(moved.walls[0]?.end).toEqual([5, 2])

    const room = addRoom(moved, [0, 0], [3, 2], { room: 'room-1', boundary: 'boundary-1' })
    expect(room).not.toHaveProperty('error')
    if ('error' in room) return
    expect(updateRoom(room, 'room-1', { name: 'Lab' }).rooms[0]?.name).toBe('Lab')
    expect(deleteAnnotation(room, { kind: 'room', id: 'room-1' }).rooms).toEqual([])
  })

  it('attaches doors and entrances to walls and stores stairs and corridors as geometry', () => {
    const wall = addWall(calibratedFloor(), [0, 0], [6, 0], 'wall-1')
    if ('error' in wall) throw new Error(wall.error)
    expect(addDoor(calibratedFloor(), [1, 0], 'door-1')).toEqual({
      error: 'Doors snap to a wall. Draw the wall first, then click within 0.5 m of it.',
    })
    const door = addDoor(wall, [2, 0.2], 'door-1')
    expect(door).toMatchObject({ doors: [{ id: 'door-1', wallId: 'wall-1' }] })

    const entrance = addEntrance(wall, [4, 0], { entrance: 'entrance-1', entranceDoor: 'door-2' })
    expect(entrance).toMatchObject({ entrances: [{ id: 'entrance-1', doorId: 'door-2' }] })

    const stairs = addStaircase(wall, [0, 1], [2, 3], 'stair-1')
    const corridor = 'error' in stairs ? stairs : addWalkable(stairs, [0, 1], [4, 2], 'corridor-1')
    expect(corridor).toMatchObject({
      staircases: [{ id: 'stair-1', width: 2, depth: 2 }],
      walkableSpaces: [{ id: 'corridor-1', kind: 'corridor' }],
    })
  })
})

describe('plan draft serialization', () => {
  it('preserves a draft through export and import and rejects duplicate ids', () => {
    const draft = createFloorPlanDraft('draft-1', 'Science wing')
    const floor = addWall(draft.floors[0], [0, 0], [2, 0], 'wall-1')
    if ('error' in floor) throw new Error(floor.error)
    const saved = replaceFloor(draft, floor)
    const parsed = parsePlanDraft(serializePlanDraft(saved))
    expect(parsed).toEqual({ ok: true, draft: saved })

    const duplicate = replaceFloor(saved, {
      ...floor,
      walls: [...floor.walls, { ...floor.walls[0], end: [4, 0] }],
    })
    expect(validatePlanDraft(duplicate).some((issue) => issue.code === 'duplicate-id')).toBe(true)
    expect(parsePlanDraft('{')).toMatchObject({ ok: false })
  })

  it('allows an unlinked staircase to be saved and reports it as a review warning', () => {
    const draft = createFloorPlanDraft('draft-2')
    const stairs = addStaircase(draft.floors[0], [0, 0], [2, 2], 'stair-1')
    if ('error' in stairs) throw new Error(stairs.error)
    const next = replaceFloor(draft, stairs)
    expect(validatePlanDraft(next)).toEqual([])
    expect(reviewPlanDraft(next).some((issue) => issue.code === 'invalid-stair-connection')).toBe(true)
  })
})

describe('plan draft persistence', () => {
  function storage() {
    const indexedDB = new IDBFactory()
    return {
      indexedDB,
      drafts: createIndexedDbPlanDraftRepository({ indexedDB, now: () => '2026-08-14T12:00:00.000Z' }),
      maps: createIndexedDbMapLibrary({ indexedDB, now: () => '2026-08-14T12:00:00.000Z' }),
    }
  }

  it('saves, reopens, updates, and deletes a draft with its plan image', async () => {
    const { drafts } = storage()
    const draft = createFloorPlanDraft('draft-1', 'Wing A')
    const bytes = new Uint8Array([1, 2, 3, 4]).buffer
    const image = {
      id: planImageId(draft.id, draft.floors[0].id),
      draftId: draft.id,
      floorId: draft.floors[0].id,
      fileName: 'ground.png',
      mediaType: 'image/png' as const,
      width: 20,
      height: 10,
      bytes,
    }
    const withImage = replaceFloor(draft, {
      ...draft.floors[0],
      image: { fileName: 'ground.png', mediaType: 'image/png', width: 20, height: 10 },
    })

    expect(await drafts.save(withImage, [image])).toEqual({ status: 'saved', id: 'draft-1' })
    const reopened = await drafts.load('draft-1')
    expect(reopened?.document).toEqual(withImage)
    expect(new Uint8Array(reopened?.images[0]?.bytes ?? new ArrayBuffer(0))).toEqual(new Uint8Array([1, 2, 3, 4]))

    const renamed = { ...withImage, name: 'Wing A revised' }
    expect(await drafts.save(renamed, [image])).toEqual({ status: 'saved', id: 'draft-1' })
    expect((await drafts.load('draft-1'))?.name).toBe('Wing A revised')
    expect(await drafts.list()).toHaveLength(1)

    await drafts.delete('draft-1')
    expect(await drafts.load('draft-1')).toBeNull()
    expect(await drafts.list()).toEqual([])
  })

  it('rejects an invalid draft and does not change a published school map', async () => {
    const { drafts, maps } = storage()
    const published = toSchoolMapDocument(fictionalSchool)
    expect(await maps.save(published)).toEqual({ status: 'saved', id: fictionalSchool.id })

    const invalid = createFloorPlanDraft('')
    expect(await drafts.save(invalid, [])).toMatchObject({ status: 'invalid' })
    expect(await drafts.list()).toEqual([])

    const stored = await maps.load(fictionalSchool.id)
    expect(stored?.document).toEqual(published)
    expect(initialViewerSelection(stored?.document.school ?? fictionalSchool)?.roomId).toBe(
      initialViewerSelection(fictionalSchool)?.roomId,
    )
  })
})

describe('plan upload inspection', () => {
  it('rejects the wrong type, an oversized file, and a corrupt decode', async () => {
    expect(inspectPlanFile({ name: 'plan.txt', type: 'text/plain', size: 12 }).ok).toBe(false)
    expect(inspectPlanFile({ name: 'plan.png', type: 'image/png', size: 21 * 1024 * 1024 }).ok).toBe(false)
    expect(inspectPlanFile({ name: 'plan.png', type: 'application/pdf', size: 12 }).ok).toBe(false)

    const decoder: PlanFileDecoder = {
      decodeRaster: () => Promise.reject(new Error('corrupt')),
      renderPdfFirstPage: () => Promise.reject(new Error('corrupt')),
    }
    const bytes = new Uint8Array([1]).buffer
    const image = await openPlanBytes({ name: 'plan.png', type: 'image/png', size: 1, bytes }, decoder)
    const pdf = await openPlanBytes({ name: 'plan.pdf', type: 'application/pdf', size: 1, bytes }, decoder)
    expect(image).toMatchObject({ ok: false })
    expect(pdf).toMatchObject({ ok: false })
  })
})
