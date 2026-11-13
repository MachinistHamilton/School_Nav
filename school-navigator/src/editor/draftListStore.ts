import { MapStorageError } from '../persistence/mapRepository'
import type { PlanDraftRepository, PlanDraftSummary } from '../persistence/planDraftRepository'

export interface DraftListSnapshot {
  summaries: PlanDraftSummary[]
  error: string | null
}

export interface DraftListStore {
  subscribe: (listener: () => void) => () => void
  getSnapshot: () => DraftListSnapshot
  reload: () => Promise<void>
}

const EMPTY_SNAPSHOT: DraftListSnapshot = { summaries: [], error: null }

/** IndexedDB list that React can subscribe to without setting state from an effect. */
export function createDraftListStore(repository: PlanDraftRepository | null): DraftListStore {
  let snapshot = EMPTY_SNAPSHOT
  let request = 0
  const listeners = new Set<() => void>()

  function emit(next: DraftListSnapshot) {
    snapshot = next
    for (const listener of listeners) listener()
  }

  async function reload() {
    const token = ++request
    if (!repository) {
      if (token === request) emit(EMPTY_SNAPSHOT)
      return
    }
    try {
      const summaries = await repository.list()
      if (token === request) emit({ summaries, error: null })
    } catch (error) {
      if (token !== request) return
      emit({
        summaries: snapshot.summaries,
        error: error instanceof MapStorageError ? error.message : 'Saved floor-plan drafts could not be listed.',
      })
    }
  }

  return {
    subscribe(listener) {
      listeners.add(listener)
      void reload()
      return () => listeners.delete(listener)
    },
    getSnapshot: () => snapshot,
    reload,
  }
}
