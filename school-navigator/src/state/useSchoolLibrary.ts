import { useCallback, useEffect, useState } from 'react'
import { fictionalSchool } from '../data/fictionalSchool'
import { toSchoolMapDocument } from '../map/serializeSchoolMap'
import { validateSchoolMapDocument } from '../map/validateSchoolMap'
import { exportSchoolMap, formatMapIssues, planImport } from '../persistence/importExport'
import { createIndexedDbMapLibrary } from '../persistence/indexedDbMapRepository'
import { MapStorageError, type MapLibrary, type MapSummary } from '../persistence/mapRepository'
import { seedDemoMapIfNeeded } from '../persistence/seedDemoMap'
import type { School, SchoolMapDocument } from '../types/school'

function createBrowserLibrary(): MapLibrary {
  try {
    return createIndexedDbMapLibrary()
  } catch (error) {
    return unavailableLibrary(error)
  }
}

function unavailableLibrary(cause: unknown): MapLibrary {
  const error = cause instanceof MapStorageError
    ? cause
    : new MapStorageError('Saved maps are unavailable because this browser does not allow site data.', cause)
  const fail = () => Promise.reject(error)
  return {
    list: async () => [],
    load: async () => null,
    save: fail,
    update: fail,
    delete: fail,
    count: fail,
    hasSeededDemo: async () => false,
    markDemoSeeded: fail,
    getLastOpenedId: async () => null,
    setLastOpenedId: fail,
  }
}

export type LibraryStatus = 'loading' | 'ready' | 'empty'

export interface SchoolLibraryController {
  status: LibraryStatus
  school: School | null
  activeUpdatedAt: string | null
  maps: MapSummary[]
  storageMessage: string | null
  importIssues: string[]
  pendingOverwrite: { id: string; name: string } | null
  busy: boolean
  usingSessionDemo: boolean
  openMap: (id: string) => Promise<void>
  deleteMap: (id: string) => Promise<void>
  importJson: (json: string) => Promise<void>
  confirmOverwrite: () => Promise<void>
  cancelOverwrite: () => void
  exportMap: (id: string) => Promise<{ filename: string; contents: string } | null>
  saveSchool: (school: School, overwrite: boolean) => Promise<boolean>
  retry: () => void
}

export function useSchoolLibrary(library?: MapLibrary): SchoolLibraryController {
  const [storage] = useState(() => library ?? createBrowserLibrary())
  const [status, setStatus] = useState<LibraryStatus>('loading')
  const [school, setSchool] = useState<School | null>(null)
  const [activeUpdatedAt, setActiveUpdatedAt] = useState<string | null>(null)
  const [maps, setMaps] = useState<MapSummary[]>([])
  const [storageMessage, setStorageMessage] = useState<string | null>(null)
  const [importIssues, setImportIssues] = useState<string[]>([])
  const [pendingDocument, setPendingDocument] = useState<SchoolMapDocument | null>(null)
  const [busy, setBusy] = useState(false)
  const [usingSessionDemo, setUsingSessionDemo] = useState(false)
  const [attempt, setAttempt] = useState(0)

  const applyStored = useCallback(async (id: string) => {
    const stored = await storage.load(id)
    if (!stored) {
      setStorageMessage('That saved map could not be found.')
      return false
    }
    const issues = validateSchoolMapDocument(stored.document)
    if (issues.length > 0) {
      setImportIssues(formatMapIssues(issues))
      setStorageMessage('The saved map is no longer valid and was not opened.')
      return false
    }
    setSchool(stored.document.school)
    setActiveUpdatedAt(stored.updatedAt)
    setUsingSessionDemo(false)
    setStatus('ready')
    setStorageMessage(null)
    setImportIssues([])
    await storage.setLastOpenedId(id)
    setMaps(await storage.list())
    return true
  }, [storage])

  useEffect(() => {
    let cancelled = false
    async function loadLibrary() {
      setStatus('loading')
      try {
        await seedDemoMapIfNeeded(storage, toSchoolMapDocument(fictionalSchool))
        const saved = await storage.list()
        if (cancelled) return
        setMaps(saved)
        if (saved.length === 0) {
          setSchool(null)
          setActiveUpdatedAt(null)
          setStatus('empty')
          setUsingSessionDemo(false)
          return
        }
        const lastOpened = await storage.getLastOpenedId()
        const nextId = lastOpened && saved.some((map) => map.id === lastOpened) ? lastOpened : saved[0].id
        if (!cancelled) await applyStored(nextId)
      } catch (error) {
        if (cancelled) return
        setSchool(fictionalSchool)
        setActiveUpdatedAt(null)
        setMaps([])
        setUsingSessionDemo(true)
        setStatus('ready')
        setStorageMessage(error instanceof MapStorageError
          ? error.message
          : 'Saved maps could not be opened. Showing the demo map for this session only.')
      }
    }
    void loadLibrary()
    return () => {
      cancelled = true
    }
  }, [applyStored, attempt, storage])

  const openMap = useCallback(async (id: string) => {
    setBusy(true)
    try {
      await applyStored(id)
    } catch (error) {
      setStorageMessage(error instanceof MapStorageError ? error.message : 'The saved map could not be opened.')
    } finally {
      setBusy(false)
    }
  }, [applyStored])

  const deleteMap = useCallback(async (id: string) => {
    setBusy(true)
    setStorageMessage(null)
    try {
      await storage.delete(id)
      const saved = await storage.list()
      setMaps(saved)
      if (school?.id === id) {
        if (saved.length === 0) {
          setSchool(null)
          setActiveUpdatedAt(null)
          setStatus('empty')
        } else {
          await applyStored(saved[0].id)
        }
      }
    } catch (error) {
      setStorageMessage(error instanceof MapStorageError ? error.message : 'The map could not be deleted.')
    } finally {
      setBusy(false)
    }
  }, [applyStored, storage, school])

  const commitDocument = useCallback(async (document: SchoolMapDocument, overwrite: boolean) => {
    const result = overwrite
      ? await storage.update(document.school.id, document)
      : await storage.save(document)
    if (result.status === 'invalid') {
      setImportIssues(formatMapIssues(result.issues))
      setStorageMessage('The map could not be saved because it is invalid.')
      return
    }
    if (result.status === 'duplicate') {
      setPendingDocument(document)
      return
    }
    if (result.status === 'missing' || result.status === 'id-mismatch') {
      setStorageMessage('The saved map could not be updated.')
      return
    }
    setPendingDocument(null)
    setImportIssues([])
    await applyStored(document.school.id)
  }, [applyStored, storage])

  const importJson = useCallback(async (json: string) => {
    setBusy(true)
    setStorageMessage(null)
    try {
      const saved = await storage.list()
      const plan = planImport(json, saved.map((map) => map.id))
      if (plan.action === 'reject') {
        setImportIssues(formatMapIssues(plan.issues))
        setStorageMessage('The file is not a valid school map.')
        return
      }
      if (plan.action === 'confirm') {
        setPendingDocument(plan.document)
        setImportIssues([])
        return
      }
      await commitDocument(plan.document, false)
    } catch (error) {
      setStorageMessage(error instanceof MapStorageError
        ? `${error.message} The map was not saved.`
        : 'The map could not be imported.')
    } finally {
      setBusy(false)
    }
  }, [commitDocument, storage])

  const confirmOverwrite = useCallback(async () => {
    if (!pendingDocument) return
    setBusy(true)
    try {
      await commitDocument(pendingDocument, true)
    } catch (error) {
      setStorageMessage(error instanceof MapStorageError ? error.message : 'The saved map could not be replaced.')
    } finally {
      setBusy(false)
    }
  }, [commitDocument, pendingDocument])

  const cancelOverwrite = useCallback(() => {
    setPendingDocument(null)
  }, [])

  const saveSchool = useCallback(async (next: School, overwrite: boolean): Promise<boolean> => {
    setBusy(true)
    setStorageMessage(null)
    setImportIssues([])
    let saved = false
    try {
      const result = await storage.save(toSchoolMapDocument(next), { overwrite })
      if (result.status === 'invalid') {
        setImportIssues(formatMapIssues(result.issues))
        setStorageMessage(`Map not saved: ${result.issues[0]?.message ?? 'invalid map'}`)
        return false
      }
      if (result.status === 'duplicate') {
        setStorageMessage('This map already exists. Confirm replacement before saving.')
        return false
      }
      saved = true
      return await applyStored(next.id)
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Browser storage failed.'
      setStorageMessage(`${saved ? 'Map saved, but it could not be reopened.' : 'Map not saved.'} ${detail}`)
      return false
    } finally {
      setBusy(false)
    }
  }, [applyStored, storage])

  const exportMap = useCallback(async (id: string) => {
    try {
      const stored = usingSessionDemo && school?.id === id
        ? { document: toSchoolMapDocument(school) }
        : await storage.load(id)
      if (!stored) {
        setStorageMessage('That saved map could not be found.')
        return null
      }
      return exportSchoolMap(stored.document.school)
    } catch (error) {
      setStorageMessage(error instanceof MapStorageError ? error.message : 'The map could not be exported.')
      return null
    }
  }, [storage, school, usingSessionDemo])

  return {
    status,
    school,
    activeUpdatedAt,
    maps,
    storageMessage,
    importIssues,
    pendingOverwrite: pendingDocument
      ? { id: pendingDocument.school.id, name: pendingDocument.school.name }
      : null,
    busy,
    usingSessionDemo,
    openMap,
    deleteMap,
    importJson,
    confirmOverwrite,
    cancelOverwrite,
    exportMap,
    saveSchool,
    retry: () => setAttempt((current) => current + 1),
  }
}
