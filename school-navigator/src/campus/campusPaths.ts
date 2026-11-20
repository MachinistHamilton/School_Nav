import committed from './campusPaths.json'
import type { LngLat } from './campusGeography'

// Sidewalks and paths come from OpenStreetMap (campusWalkways.json), which misses some and has a few wrong.
// This is the admin's layer on top, kept in its own file so refreshing the map data never loses it:
// paths drawn by hand, and mapped paths to hide. A draft lives in this browser until it is saved to
// campusPaths.json and committed.
export interface AdminPath { pts: LngLat[]; kind: 'path' | 'steps'; v?: 1 }
export interface PathOverrides { add: AdminPath[]; hide: number[] }

export const pathDraftKey = 'school-navigator-paths-draft-v1'
export const committedPaths = committed as PathOverrides
export const emptyPaths: PathOverrides = { add: [], hide: [] }

const isPoint = (value: unknown): value is LngLat => Array.isArray(value) && value.length === 2 && value.every((v) => typeof v === 'number' && Number.isFinite(v))

// Anything stored or pasted may be damaged: keep only what is well formed.
export function readPaths(value: unknown): PathOverrides | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const { add, hide } = value as { add?: unknown; hide?: unknown }
  if (!Array.isArray(add) || !Array.isArray(hide)) return null
  return {
    add: add.flatMap((item): AdminPath[] => {
      const path = item as Partial<AdminPath> | null
      if (!path || !Array.isArray(path.pts) || path.pts.length < 2 || !path.pts.every(isPoint)) return []
      return [{ pts: path.pts, kind: path.kind === 'steps' ? 'steps' : 'path', ...(path.v ? { v: 1 as const } : {}) }]
    }),
    hide: [...new Set(hide.filter((index): index is number => Number.isInteger(index) && index >= 0))].sort((a, b) => a - b),
  }
}

function readDraft(): PathOverrides | null {
  try { return readPaths(JSON.parse(localStorage.getItem(pathDraftKey) ?? 'null')) } catch { return null }
}

const draft = readDraft()
export const activePaths: PathOverrides = draft ?? readPaths(committed) ?? emptyPaths
export const usingPathDraft = draft !== null

const round = (p: LngLat): LngLat => [Math.round(p[0] * 1e7) / 1e7, Math.round(p[1] * 1e7) / 1e7]
export const addPath = (o: PathOverrides, pts: LngLat[], kind: AdminPath['kind'] = 'path'): PathOverrides => ({ ...o, add: [...o.add, { pts: pts.map(round), kind }] })
export const removePath = (o: PathOverrides, index: number): PathOverrides => ({ ...o, add: o.add.filter((_, i) => i !== index) })
export const verifyPath = (o: PathOverrides, index: number, v: boolean): PathOverrides => ({ ...o, add: o.add.map((path, i) => {
  if (i !== index) return path
  const { v: _old, ...rest } = path
  return v ? { ...rest, v: 1 as const } : rest
}) })
export const toggleHidden = (o: PathOverrides, way: number): PathOverrides => ({ ...o, hide: o.hide.includes(way) ? o.hide.filter((i) => i !== way) : [...o.hide, way].sort((a, b) => a - b) })
export const countPathChanges = (o: PathOverrides): number => o.add.length + o.hide.length
