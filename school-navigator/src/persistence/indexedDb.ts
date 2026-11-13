import { MapStorageError } from './mapRepository'

export const DATABASE_NAME = 'school-navigator'
export const DATABASE_VERSION = 2
export const MAPS_STORE = 'maps'
export const META_STORE = 'meta'
export const PLAN_DRAFTS_STORE = 'plan-drafts'
export const PLAN_IMAGES_STORE = 'plan-images'

export function upgradeSchoolNavigatorDatabase(database: IDBDatabase): void {
  if (!database.objectStoreNames.contains(MAPS_STORE)) {
    database.createObjectStore(MAPS_STORE, { keyPath: 'id' })
  }
  if (!database.objectStoreNames.contains(META_STORE)) {
    database.createObjectStore(META_STORE, { keyPath: 'key' })
  }
  if (!database.objectStoreNames.contains(PLAN_DRAFTS_STORE)) {
    database.createObjectStore(PLAN_DRAFTS_STORE, { keyPath: 'id' })
  }
  if (!database.objectStoreNames.contains(PLAN_IMAGES_STORE)) {
    database.createObjectStore(PLAN_IMAGES_STORE, { keyPath: 'id' })
  }
}

export function openSchoolNavigatorDatabase(indexedDB: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    request.onupgradeneeded = () => upgradeSchoolNavigatorDatabase(request.result)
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

export async function requestStore<T>(
  indexedDB: IDBFactory,
  storeName: string,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
  message: string,
): Promise<T> {
  const database = await openSchoolNavigatorDatabase(indexedDB)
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
