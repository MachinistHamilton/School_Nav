import { validatePlanDraft, type FloorPlanDraft } from '../editor/planDraft'
import type { MapValidationIssue } from '../map/validateSchoolMap'
import { PLAN_DRAFTS_STORE, PLAN_IMAGES_STORE, requestStore } from './indexedDb'
import { MapStorageError } from './mapRepository'

export interface PlanImageRecord {
  id: string
  draftId: string
  floorId: string
  fileName: string
  mediaType: 'image/png' | 'image/jpeg'
  width: number
  height: number
  bytes: ArrayBuffer
}

export interface StoredPlanDraft {
  id: string
  name: string
  savedAt: string
  updatedAt: string
  document: FloorPlanDraft
  images: PlanImageRecord[]
}

export interface PlanDraftSummary {
  id: string
  name: string
  savedAt: string
  updatedAt: string
}

export type SavePlanDraftResult =
  | { status: 'saved'; id: string }
  | { status: 'invalid'; issues: MapValidationIssue[] }

export interface PlanDraftRepository {
  list(): Promise<PlanDraftSummary[]>
  load(id: string): Promise<StoredPlanDraft | null>
  save(draft: FloorPlanDraft, images: PlanImageRecord[]): Promise<SavePlanDraftResult>
  delete(id: string): Promise<void>
}

export function planImageId(draftId: string, floorId: string): string {
  return `${draftId}:${floorId}`
}

export function createIndexedDbPlanDraftRepository(options: { indexedDB?: IDBFactory; now?: () => string } = {}): PlanDraftRepository {
  const factory = options.indexedDB ?? globalThis.indexedDB
  if (!factory) {
    throw new MapStorageError('Floor-plan drafts are unavailable because this browser does not allow site data.')
  }
  return new IndexedDbPlanDraftRepository(factory, options.now ?? (() => new Date().toISOString()))
}

class IndexedDbPlanDraftRepository implements PlanDraftRepository {
  private readonly indexedDB: IDBFactory
  private readonly now: () => string

  constructor(indexedDB: IDBFactory, now: () => string) {
    this.indexedDB = indexedDB
    this.now = now
  }

  async list(): Promise<PlanDraftSummary[]> {
    const records = await requestStore<StoredPlanDraftRecord[]>(
      this.indexedDB,
      PLAN_DRAFTS_STORE,
      'readonly',
      (store) => store.getAll(),
      'A floor-plan draft could not be read.',
    )
    return records
      .map((record) => ({ id: record.id, name: record.name, savedAt: record.savedAt, updatedAt: record.updatedAt }))
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt) || left.name.localeCompare(right.name))
  }

  async load(id: string): Promise<StoredPlanDraft | null> {
    const record = await requestStore<StoredPlanDraftRecord | undefined>(
      this.indexedDB,
      PLAN_DRAFTS_STORE,
      'readonly',
      (store) => store.get(id),
      'A floor-plan draft could not be read.',
    )
    if (!record) return null
    const images = await requestStore<PlanImageRecord[]>(
      this.indexedDB,
      PLAN_IMAGES_STORE,
      'readonly',
      (store) => store.getAll(),
      'A floor-plan image could not be read.',
    )
    return {
      ...structuredClone(record),
      images: images.filter((image) => image.draftId === id).map((image) => structuredClone(image)),
    }
  }

  async save(draft: FloorPlanDraft, images: PlanImageRecord[]): Promise<SavePlanDraftResult> {
    const issues = validatePlanDraft(draft)
    if (issues.length > 0) return { status: 'invalid', issues }
    const existing = await this.load(draft.id)
    const timestamp = this.now()
    await requestStore(
      this.indexedDB,
      PLAN_DRAFTS_STORE,
      'readwrite',
      (store) => store.put({
        id: draft.id,
        name: draft.name,
        savedAt: existing?.savedAt ?? timestamp,
        updatedAt: timestamp,
        document: structuredClone(draft),
      }),
      'The floor-plan draft could not be saved.',
    )
    const retained = new Set(images.map((image) => image.id))
    const current = await requestStore<PlanImageRecord[]>(
      this.indexedDB,
      PLAN_IMAGES_STORE,
      'readonly',
      (store) => store.getAll(),
      'A floor-plan image could not be read.',
    )
    for (const image of current.filter((item) => item.draftId === draft.id && !retained.has(item.id))) {
      await requestStore(
        this.indexedDB,
        PLAN_IMAGES_STORE,
        'readwrite',
        (store) => store.delete(image.id),
        'The floor-plan image could not be saved.',
      )
    }
    for (const image of images) {
      await requestStore(
        this.indexedDB,
        PLAN_IMAGES_STORE,
        'readwrite',
        (store) => store.put({ ...image, bytes: image.bytes.slice(0) }),
        'The floor-plan image could not be saved.',
      )
    }
    return { status: 'saved', id: draft.id }
  }

  async delete(id: string): Promise<void> {
    await requestStore(this.indexedDB, PLAN_DRAFTS_STORE, 'readwrite', (store) => store.delete(id), 'The floor-plan draft could not be deleted.')
    const images = await requestStore<PlanImageRecord[]>(
      this.indexedDB,
      PLAN_IMAGES_STORE,
      'readonly',
      (store) => store.getAll(),
      'The floor-plan draft could not be deleted.',
    )
    for (const image of images.filter((item) => item.draftId === id)) {
      await requestStore(
        this.indexedDB,
        PLAN_IMAGES_STORE,
        'readwrite',
        (store) => store.delete(image.id),
        'The floor-plan draft could not be deleted.',
      )
    }
  }
}

interface StoredPlanDraftRecord {
  id: string
  name: string
  savedAt: string
  updatedAt: string
  document: FloorPlanDraft
}
