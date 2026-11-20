import base from './campusIndoor.json'
import committed from './campusOverrides.json'
import { allPlanRooms } from './interiorPlans'
import { applyOverrides, type IndoorData, type Overrides } from './indoorOverrides'

// The generated data with the hand-made corrections applied. Corrections come from
// campusOverrides.json (committed, shared with everyone) or, on the admin's own browser, a draft
// being edited in review mode. A draft replaces the committed file until it is discarded.
export const draftKey = 'school-navigator-indoor-draft-v1'
export const committedOverrides = committed as Overrides
const directory = allPlanRooms.map((room) => ({ code: room.code, buildingId: room.buildingId, level: room.level, point: room.point }))

function readDraft(): Overrides | null {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(draftKey) ?? 'null')
    return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored as Overrides : null
  } catch { return null }
}

export const baseIndoor = base as unknown as IndoorData
export function mergeIndoor(overrides: Overrides): IndoorData { return applyOverrides(baseIndoor, overrides, directory) }

let used: Overrides = readDraft() ?? committedOverrides
let merged: IndoorData
try { merged = mergeIndoor(used) } catch { used = committedOverrides; merged = mergeIndoor(used) }

export const activeOverrides: Overrides = used
export const indoor: IndoorData = merged
export const usingDraft = used !== committedOverrides

// Rooms whose door an admin has checked on site.
export const verifiedRooms: ReadonlySet<string> = new Set(Object.entries(indoor).flatMap(([, levels]) => Object.entries(levels)
  .flatMap(([level, floor]) => floor.rooms.filter((room) => room.v).map((room) => `room:${room.code}:${level}`))))
