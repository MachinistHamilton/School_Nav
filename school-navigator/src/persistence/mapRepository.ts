import type { MapValidationIssue } from '../map/validateSchoolMap'
import type { SchoolMapDocument } from '../types/school'

/** Plain JSON document plus save metadata. Never includes React or Three.js objects. */
export interface StoredSchoolMap {
  id: string
  name: string
  savedAt: string
  updatedAt: string
  document: SchoolMapDocument
}

export interface MapSummary {
  id: string
  name: string
  savedAt: string
  updatedAt: string
}

export interface SaveOptions {
  /** Required to replace a map that is already stored under the same school id. */
  overwrite?: boolean
}

export type SaveMapResult =
  | { status: 'saved'; id: string }
  | { status: 'duplicate'; id: string }
  | { status: 'invalid'; issues: MapValidationIssue[] }

export type UpdateMapResult =
  | { status: 'updated'; id: string }
  | { status: 'missing'; id: string }
  | { status: 'id-mismatch'; id: string }
  | { status: 'invalid'; issues: MapValidationIssue[] }

/**
 * Persistence seam for school maps. IndexedDB is the current implementation;
 * a later Supabase repository can implement this same contract.
 */
export interface MapRepository {
  list(): Promise<MapSummary[]>
  load(id: string): Promise<StoredSchoolMap | null>
  save(document: SchoolMapDocument, options?: SaveOptions): Promise<SaveMapResult>
  update(id: string, document: SchoolMapDocument): Promise<UpdateMapResult>
  delete(id: string): Promise<void>
  count(): Promise<number>
}

/** Local-only preferences. A remote repository does not need to implement these. */
export interface MapLibraryPreferences {
  hasSeededDemo(): Promise<boolean>
  markDemoSeeded(): Promise<void>
  getLastOpenedId(): Promise<string | null>
  setLastOpenedId(id: string): Promise<void>
}

export type MapLibrary = MapRepository & MapLibraryPreferences

export class MapStorageError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message, { cause })
    this.name = 'MapStorageError'
  }
}
