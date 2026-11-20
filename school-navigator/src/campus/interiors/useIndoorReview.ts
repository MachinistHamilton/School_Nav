import { useCallback, useMemo, useState } from 'react'
import type { BuildingCode } from '../barrieCampus'
import { metresBetween } from '../campusWalkingGraph'
import type { ReviewLine, ReviewPoint } from '../GeographicCampusMap'
import { activeOverrides, committedOverrides, draftKey, mergeIndoor } from './indoorData'
import { addHallPath, addItem, countOverrides, removeHallPath, removeItem, restoreRemoved, reviewItems, setItemPosition, setItemVerified, type ItemKind, type Overrides } from './indoorOverrides'
import type { Point2 } from '../../types/school'
import { lngLatToPlan, planToLngLat } from './geographicRegistration'
import { allPlanRooms } from './interiorPlans'

export type ReviewTool = 'select' | 'move' | 'add-entrance' | 'add-stair' | 'add-lift' | 'draw-hall'
const addKinds = { 'add-entrance': 'entrance', 'add-stair': 'stair', 'add-lift': 'lift' } as const
const listKey = { entrance: 'entrances', stair: 'stairs', lift: 'lifts' } as const
// A click this close to a marker (in metres) selects it.
const pickRadius = 5

// The state behind the review panel: the draft being edited, the floor on show, the selected item,
// and what a click on the map does. The draft is saved in this browser only; routing uses it after
// a reload, and campusOverrides.json is how it is shared.
export function useIndoorReview(building: BuildingCode | null, level: number | null) {
  const [draft, setDraftState] = useState<Overrides>(activeOverrides)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [tool, setTool] = useState<ReviewTool>('select')
  const [applied, setApplied] = useState(true)
  const [hall, setHall] = useState<Point2[]>([])

  const setDraft = useCallback((next: Overrides) => {
    setDraftState(next)
    setApplied(false)
    try { localStorage.setItem(draftKey, JSON.stringify(next)) } catch { /* the draft just is not kept across reloads */ }
  }, [])

  const floor = useMemo(() => building && level !== null ? mergeIndoor(draft)[building]?.[String(level)] : undefined, [draft, building, level])
  const items = useMemo(() => floor ? reviewItems(floor) : [], [floor])
  const selected = items.find((item) => item.id === selectedId)
  const points = useMemo<ReviewPoint[]>(() => building && level !== null ? items.map((item) => ({ id: item.id, position: planToLngLat(building, level, item.p),
    kind: item.kind, verified: item.verified, guessed: item.guessed, selected: item.id === selectedId })) : [], [items, selectedId, building, level])
  // Rooms the plan lists on this floor that no route can reach.
  const unrouted = useMemo(() => building && level !== null && floor ? allPlanRooms.filter((room) => room.buildingId === building && room.level === level
    && !floor.rooms.some((entry) => entry.code === room.code && entry.ok)) : [], [floor, building, level])

  const onMapClick = useCallback((position: [number, number]) => {
    if (!building || level === null) return
    const plan = lngLatToPlan(building, level, position)
    if (!plan) return
    if (tool === 'draw-hall') { setHall((points) => [...points, plan]); return }
    if (tool === 'move' && selectedId) { setDraft(setItemPosition(draft, building, level, selectedId, plan)); setTool('select'); return }
    if (tool in addKinds) {
      const kind = addKinds[tool as keyof typeof addKinds]
      const next = addItem(draft, building, level, kind, plan)
      setDraft(next)
      setSelectedId(`${kind}:a${next[building][String(level)][listKey[kind]]!.add!.length - 1}`)
      setTool('select')
      return
    }
    let nearest: { id: string; gap: number } | undefined
    for (const point of points) {
      const gap = metresBetween(position, point.position)
      if (gap <= pickRadius && (!nearest || gap < nearest.gap)) nearest = { id: point.id, gap }
    }
    setSelectedId(nearest?.id ?? null)
  }, [building, level, tool, selectedId, draft, points, setDraft])

  const edit = (change: (o: Overrides, building: string, level: number) => Overrides) => { if (building && level !== null) setDraft(change(draft, building, level)) }
  // Hallways drawn on this floor, and the one being drawn, as map lines.
  const hallLines = useMemo<ReviewLine[]>(() => {
    if (!building || level === null) return []
    const toMap = (line: Point2[]) => line.map((p) => planToLngLat(building, level, p))
    const saved = (floor?.paths ?? []).map((flat): ReviewLine => ({ coords: toMap(flat.reduce<Point2[]>((all, v, i) => i % 2 ? all : [...all, [v, flat[i + 1]]], [])), kind: 'admin' }))
    return [...saved, ...(hall.length ? [{ coords: toMap(hall), kind: 'pending' as const }] : [])]
  }, [floor, hall, building, level])
  const stopHall = () => { setHall([]); setTool('select') }
  const kindCounts = items.reduce<Record<ItemKind, { total: number; verified: number }>>((all, item) => {
    all[item.kind].total++
    if (item.verified) all[item.kind].verified++
    return all
  }, { door: { total: 0, verified: 0 }, entrance: { total: 0, verified: 0 }, stair: { total: 0, verified: 0 }, lift: { total: 0, verified: 0 } })
  return {
    draft, floor, items, points, selected, selectedId, tool, unrouted, applied, kindCounts, hallLines, hall, halls: floor?.paths ?? [],
    startHall: () => { setHall([]); setSelectedId(null); setTool('draw-hall') },
    undoHall: () => setHall((points) => points.slice(0, -1)),
    cancelHall: stopHall,
    finishHall: () => { if (hall.length >= 2) edit((o, b, l) => addHallPath(o, b, l, hall)); stopHall() },
    removeHall: (index: number) => edit((o, b, l) => removeHallPath(o, b, l, index)),
    changes: countOverrides(draft),
    select: (id: string | null, next: ReviewTool = 'select') => { setSelectedId(id); setTool(next) },
    setTool,
    onMapClick,
    verify: (id: string, verified: boolean) => edit((o, b, l) => setItemVerified(o, b, l, id, verified)),
    remove: (id: string) => { edit((o, b, l) => removeItem(o, b, l, id)); setSelectedId(null) },
    restore: () => edit(restoreRemoved),
    json: () => `${JSON.stringify(draft, null, 1)}\n`,
    discard: () => { try { localStorage.removeItem(draftKey) } catch { /* nothing to discard */ } setDraftState(committedOverrides); setApplied(true); setSelectedId(null) },
  }
}
export type IndoorReview = ReturnType<typeof useIndoorReview>
