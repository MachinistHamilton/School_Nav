import { validateSchoolMapDocument } from '../map/validateSchoolMap'
import type { SchoolMapDocument } from '../types/school'
import {
  MapStorageError,
  type MapLibrary,
  type MapSummary,
  type SaveMapResult,
  type SaveOptions,
  type StoredSchoolMap,
  type UpdateMapResult,
} from './mapRepository'

const DATABASE_NAME = 'school-navigator'
const DATABASE_VERSION = 1
const MAPS_STORE = 'maps'
const META_STORE = 'meta'
const DEMO_SEEDED_KEY = 'demo-seeded'
const LAST_OPENED_KEY = 'last-opened-id'

interface MetaRecord {
  key: string
  value: string
}

export interface IndexedDbMapLibraryOptions {
  indexedDB?: IDBFactory
  now?: () => string
}

export function createIndexedDbMapLibrary(options: IndexedDbMapLibraryOptions = {}): MapLibrary {
  const factory = options.indexedDB ?? globalThis.indexedDB
  if (!factory) {
    throw new MapStorageError('Saved maps are unavailable because this browser does not allow site data.')
  }
  return new IndexedDbMapLibrary(factory, options.now ?? (() => new Date().toISOString()))
}

class IndexedDbMapLibrary implements MapLibrary {
  private readonly indexedDB: IDBFactory
  private readonly now: () => string

  constructor(indexedDB: IDBFactory, now: () => string) {
    this.indexedDB = indexedDB
    this.now = now
  }

  async list(): Promise<MapSummary[]> {
    const records = await this.request<StoredSchoolMap[]>(
      MAPS_STORE,
      'readonly',
      (store) => store.getAll(),
      'A saved map could not be read.',
    )
    return records
      .map((record) => ({
        id: record.id,
        name: record.name,
        savedAt: record.savedAt,
        updatedAt: record.updatedAt,
      }))
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt) || left.name.localeCompare(right.name))
  }

  async load(id: string): Promise<StoredSchoolMap | null> {
    const record = await this.request<StoredSchoolMap | undefined>(
      MAPS_STORE,
      'readonly',
      (store) => store.get(id),
      'A saved map could not be read.',
    )
    return record ? structuredClone(record) : null
  }

  async save(document: SchoolMapDocument, options: SaveOptions = {}): Promise<SaveMapResult> {
    const issues = validateSchoolMapDocument(document)
    if (issues.length > 0) return { status: 'invalid', issues }
    const existing = await this.load(document.school.id)
    if (existing && !options.overwrite) return { status: 'duplicate', id: existing.id }
    const timestamp = this.now()
    await this.writeRecord({
      id: document.school.id,
      name: document.school.name,
      savedAt: existing?.savedAt ?? timestamp,
      updatedAt: timestamp,
      document: structuredClone(document),
    })
    return { status: 'saved', id: document.school.id }
  }

  async update(id: string, document: SchoolMapDocument): Promise<UpdateMapResult> {
    const issues = validateSchoolMapDocument(document)
    if (issues.length > 0) return { status: 'invalid', issues }
    if (document.school.id !== id) return { status: 'id-mismatch', id }
    const existing = await this.load(id)
    if (!existing) return { status: 'missing', id }
    await this.writeRecord({
      id,
      name: document.school.name,
      savedAt: existing.savedAt,
      updatedAt: this.now(),
      document: structuredClone(document),
    })
    return { status: 'updated', id }
  }

  async delete(id: string): Promise<void> {
    await this.request(MAPS_STORE, 'readwrite', (store) => store.delete(id), 'The map could not be deleted.')
    if (await this.getLastOpenedId() === id) await this.deleteMeta(LAST_OPENED_KEY)
  }

  async count(): Promise<number> {
    return this.request<number>(MAPS_STORE, 'readonly', (store) => store.count(), 'Saved maps could not be opened.')
  }

  async hasSeededDemo(): Promise<boolean> {
    return (await this.readMeta(DEMO_SEEDED_KEY)) === 'true'
  }

  async markDemoSeeded(): Promise<void> {
    await this.writeMeta(DEMO_SEEDED_KEY, 'true')
  }

  async getLastOpenedId(): Promise<string | null> {
    return this.readMeta(LAST_OPENED_KEY)
  }

  async setLastOpenedId(id: string): Promise<void> {
    await this.writeMeta(LAST_OPENED_KEY, id)
  }

  private async writeRecord(record: StoredSchoolMap): Promise<void> {
    await this.request(MAPS_STORE, 'readwrite', (store) => store.put(record), 'The map could not be saved.')
  }

  private async readMeta(key: string): Promise<string | null> {
    const record = await this.request<MetaRecord | undefined>(
      META_STORE,
      'readonly',
      (store) => store.get(key),
      'Saved maps could not be opened.',
    )
    return record?.value ?? null
  }

  private async writeMeta(key: string, value: string): Promise<void> {
    await this.request(
      META_STORE,
      'readwrite',
      (store) => store.put({ key, value }),
      'Saved maps could not be opened.',
    )
  }

  private async deleteMeta(key: string): Promise<void> {
    await this.request(META_STORE, 'readwrite', (store) => store.delete(key), 'Saved maps could not be opened.')
  }

  private async request<T>(
    storeName: string,
    mode: IDBTransactionMode,
    run: (store: IDBObjectStore) => IDBRequest<T>,
    message: string,
  ): Promise<T> {
    const database = await this.open()
    try {
      return await new Promise<T>((resolve, reject) => {
              let settled = false
              const succeed = (value: T) => {
                if (settled) return
                settled = true
                resolve(value)
              }
              const fail = (cause: unknown) => {
                if (settled) return
                settled = true
                reject(new MapStorageError(message, cause))
              }
        const transaction = database.transaction(storeName, mode)
        const request = run(transaction.objectStore(storeName))
              request.onerror = () => fail(request.error)
              transaction.oncomplete = () => succeed(request.result)
              transaction.onerror = () => fail(transaction.error)
              transaction.onabort = () => fail(transaction.error)
      })
    } finally {
      database.close()
    }
  }

  private open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = this.indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
      request.onupgradeneeded = () => {
        const database = request.result
        if (!database.objectStoreNames.contains(MAPS_STORE)) {
          database.createObjectStore(MAPS_STORE, { keyPath: 'id' })
        }
        if (!database.objectStoreNames.contains(META_STORE)) {
          database.createObjectStore(META_STORE, { keyPath: 'key' })
        }
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => {
        reject(new MapStorageError(
          'Saved maps could not be opened. Check that this browser allows site data, then try again.',
          request.error,
        ))
      }
      request.onblocked = () => {
        reject(new MapStorageError('Saved maps could not be opened because the database is in use in another tab.'))
      }
    })
  }
}
