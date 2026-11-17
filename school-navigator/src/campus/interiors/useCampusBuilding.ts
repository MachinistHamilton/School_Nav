import { useEffect, useMemo, useState } from 'react'
import type { BuildingCode } from '../barrieCampus'
import { buildingPlanLevels, parseInteriorBuilding, type InteriorBuilding } from './interiorPlans'
import { campusBuildingInterior, type BuildingFloorView } from './campusBuildingModels'

type LoadState = { id: BuildingCode; status: 'ready'; model: InteriorBuilding }
  | { id: BuildingCode; status: 'error'; error: string }

export function useCampusBuilding(id: BuildingCode | null, initialLevel?: number) {
  const [loaded, setLoaded] = useState<LoadState | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [choice, setChoice] = useState<{ id: BuildingCode; initialLevel?: number; view: BuildingFloorView } | null>(null)
  const levels = id ? buildingPlanLevels[id] : undefined
  const view = choice && choice.id === id && choice.initialLevel === initialLevel ? choice.view : initialLevel ?? levels?.find((level) => level > 0) ?? 'exterior'
  const model = loaded?.id === id && loaded.status === 'ready' ? loaded.model : null
  const error = loaded?.id === id && loaded.status === 'error' ? loaded.error : ''
  useEffect(() => {
    if (!id || !buildingPlanLevels[id]) return
    const controller = new AbortController()
    async function load(buildingId: BuildingCode) {
      try {
        const response = await fetch(`${import.meta.env.BASE_URL}campus-plans/${buildingId}.json`, { signal: controller.signal })
        if (!response.ok) throw new Error(`Building ${buildingId} could not load (${response.status}).`)
        const model = parseInteriorBuilding(await response.json(), buildingId)
        if (!controller.signal.aborted) setLoaded({ id: buildingId, status: 'ready', model })
      } catch (cause) {
        if (!controller.signal.aborted) setLoaded({ id: buildingId, status: 'error',
          error: cause instanceof Error ? cause.message : 'The building interior could not load.' })
      }
    }
    void load(id)
    return () => controller.abort()
  }, [id, attempt])
  const geometry = useMemo(() => model && view !== 'exterior' ? campusBuildingInterior(model, view) : null, [model, view])
  const labels = typeof view === 'number' ? model?.floors.find((floor) => floor.level === view)?.labels ?? [] : []
  return { geometry, labels, levels, view, error, loading: !!levels && !model && !error,
    setView: (view: BuildingFloorView) => { if (id) setChoice({ id, initialLevel, view }) },
    resetView: () => setChoice(null),
    retry: () => { setLoaded(null); setAttempt((value) => value + 1) },
  }
}
