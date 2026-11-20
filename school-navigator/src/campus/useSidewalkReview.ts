import { useCallback, useMemo, useState } from 'react'
import walkways from './campusWalkways.json'
import type { LngLat } from './campusGeography'
import type { ReviewLine } from './GeographicCampusMap'
import { activePaths, addPath, committedPaths, countPathChanges, pathDraftKey, removePath, toggleHidden, verifyPath, type PathOverrides } from './campusPaths'
import { metresBetween } from './campusWalkingGraph'

export type PathTool = 'off' | 'draw-path' | 'draw-steps' | 'hide'
// A click this close to a mapped path (metres) picks it.
const pickReach = 6
const nodes = walkways.nodes as unknown as Record<string, LngLat>
const ways = walkways.ways as [string, number[]][]

// The mapped path nearest a click, if one is close enough to mean it.
export function nearestWay(position: LngLat): number | undefined {
  const cosine = Math.cos(position[1] * Math.PI / 180), scale = metresBetween([0, 0], [0, 1])
  const local = ([x, y]: LngLat): [number, number] => [(x - position[0]) * scale * cosine, (y - position[1]) * scale]
  let best: { way: number; gap: number } | undefined
  ways.forEach(([, ids], way) => {
    for (let i = 1; i < ids.length; i++) {
      const [ax, ay] = local(nodes[ids[i - 1]]), [bx, by] = local(nodes[ids[i]])
      const dx = bx - ax, dy = by - ay, length = dx * dx + dy * dy
      const t = length ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length)) : 0
      const gap = Math.hypot(ax + dx * t, ay + dy * t)
      if (gap <= pickReach && (!best || gap < best.gap)) best = { way, gap }
    }
  })
  return best?.way
}

// The state behind the "Sidewalks and paths" part of review mode: paths drawn by hand and mapped paths
// hidden. Like the indoor draft it stays in this browser until saved to campusPaths.json.
export function useSidewalkReview() {
  const [draft, setDraftState] = useState<PathOverrides>(activePaths)
  const [tool, setTool] = useState<PathTool>('off')
  const [pending, setPending] = useState<LngLat[]>([])
  const [applied, setApplied] = useState(true)

  const setDraft = useCallback((next: PathOverrides) => {
    setDraftState(next)
    setApplied(false)
    try { localStorage.setItem(pathDraftKey, JSON.stringify(next)) } catch { /* the draft just is not kept across reloads */ }
  }, [])

  const lines = useMemo<ReviewLine[]>(() => [
    ...draft.add.map((path): ReviewLine => ({ coords: path.pts, kind: path.kind === 'steps' ? 'steps' : 'admin', verified: !!path.v })),
    ...draft.hide.flatMap((way): ReviewLine[] => ways[way] ? [{ coords: ways[way][1].map((id) => nodes[id]), kind: 'hidden' }] : []),
    ...(pending.length ? [{ coords: pending, kind: 'pending' as const }] : []),
  ], [draft, pending])

  const onMapClick = useCallback((position: LngLat): boolean => {
    if (tool === 'draw-path' || tool === 'draw-steps') { setPending((points) => [...points, position]); return true }
    if (tool === 'hide') {
      const way = nearestWay(position)
      if (way !== undefined) setDraft(toggleHidden(draft, way))
      return true
    }
    return false
  }, [tool, draft, setDraft])

  const stop = () => { setTool('off'); setPending([]) }
  return {
    draft, tool, pending, lines, applied, changes: countPathChanges(draft), drawing: tool !== 'off', onMapClick,
    start: (next: PathTool) => { setPending([]); setTool(next) },
    undo: () => setPending((points) => points.slice(0, -1)),
    cancel: stop,
    finish: () => { if (pending.length >= 2) setDraft(addPath(draft, pending, tool === 'draw-steps' ? 'steps' : 'path')); stop() },
    remove: (index: number) => setDraft(removePath(draft, index)),
    verify: (index: number, v: boolean) => setDraft(verifyPath(draft, index, v)),
    unhide: (way: number) => setDraft(toggleHidden(draft, way)),
    json: () => `${JSON.stringify(draft, null, 1)}\n`,
    discard: () => { try { localStorage.removeItem(pathDraftKey) } catch { /* nothing to discard */ } setDraftState(committedPaths); setApplied(true); stop() },
  }
}
export type SidewalkReview = ReturnType<typeof useSidewalkReview>
