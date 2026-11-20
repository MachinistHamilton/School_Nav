import { afterEach, describe, expect, it, vi } from 'vitest'
import { addPath, countPathChanges, emptyPaths, pathDraftKey, readPaths, removePath, toggleHidden, verifyPath } from './campusPaths'
import { addHallPath, applyOverrides, countOverrides, removeHallPath } from './interiors/indoorOverrides'
import { baseIndoor } from './interiors/indoorData'
import walkways from './campusWalkways.json'

const stub = (draft: unknown) => vi.stubGlobal('localStorage', { getItem: (key: string) => key === pathDraftKey ? JSON.stringify(draft) : null, setItem: () => undefined })

describe('Admin-drawn sidewalks', () => {
  it('keeps only well-formed paths from a stored or pasted file', () => {
    expect(readPaths(null)).toBeNull()
    expect(readPaths([])).toBeNull()
    expect(readPaths({ add: 'x', hide: [] })).toBeNull()
    const read = readPaths({ add: [{ pts: [[-79.66, 44.41], [-79.661, 44.411]], kind: 'steps' }, { pts: [[1, 2]] }, { pts: [[1, 'a'], [2, 3]] }, null, { pts: [[1, 2], [3, 4]], v: 1 }], hide: [4, 2, 2, -1, 1.5, 'x'] })
    expect(read?.add).toHaveLength(2)
    expect(read?.add[0].kind).toBe('steps')
    expect(read?.add[1]).toMatchObject({ kind: 'path', v: 1 })
    expect(read?.hide).toEqual([2, 4])
  })
  it('adds, verifies, deletes and hides without changing what it was given', () => {
    const a = addPath(emptyPaths, [[-79.66, 44.41], [-79.6601, 44.4101]])
    expect(emptyPaths.add).toHaveLength(0)
    expect(verifyPath(a, 0, true).add[0].v).toBe(1)
    expect(verifyPath(verifyPath(a, 0, true), 0, false).add[0].v).toBeUndefined()
    expect(removePath(a, 0).add).toHaveLength(0)
    const hidden = toggleHidden(toggleHidden(a, 7), 3)
    expect(hidden.hide).toEqual([3, 7])
    expect(toggleHidden(hidden, 3).hide).toEqual([7])
    expect(countPathChanges(hidden)).toBe(3)
  })
})

describe('Admin-drawn paths in routing', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules() })
  const load = async () => {
    vi.resetModules()
    const locations = await import('./campusLocations')
    const lots = locations.campusLocationChoices.filter((item) => item.featureId.startsWith('parking-'))
    return { ...locations, lots }
  }

  it('lets a drawn shortcut shorten a route that joins the mapped paths at both ends', async () => {
    stub(null)
    const base = await load()
    const from = base.lots.find((l) => l.featureId === 'parking-M')!, to = base.lots.find((l) => l.featureId === 'parking-A')!
    const route = base.planCampusJourney(from, to)
    if (route.status !== 'ready') throw new Error('Expected a route')
    const metres = (a: [number, number], b: [number, number]) => Math.hypot((a[0] - b[0]) * Math.cos(a[1] * Math.PI / 180), a[1] - b[1]) * 111194.9
    // The pair of route points where the mapped way is longest compared with going straight.
    let best = { i: 0, j: 0, saving: 0 }
    for (let i = 1; i < route.points.length - 2; i++) {
      let along = 0
      for (let j = i + 1; j < route.points.length - 1; j++) {
        along += metres(route.points[j - 1], route.points[j])
        const saving = along - metres(route.points[i], route.points[j])
        if (saving > best.saving) best = { i, j, saving }
      }
    }
    expect(best.saving).toBeGreaterThan(15)
    const shortcut = [route.points[best.i], route.points[best.j]]
    stub({ add: [{ pts: shortcut, kind: 'path' }], hide: [] })
    const drawn = await load()
    const faster = drawn.planCampusJourney(drawn.lots.find((l) => l.featureId === 'parking-M')!, drawn.lots.find((l) => l.featureId === 'parking-A')!)
    expect(faster.status).toBe('ready')
    if (faster.status === 'ready') {
      expect(faster.metres).toBeLessThan(route.metres - 5)
      expect(faster.points.some((p) => p[0] === shortcut[0][0] && p[1] === shortcut[0][1])).toBe(true)
    }
  })

  it('stops using a mapped path that is hidden, and ignores a garbage draft', async () => {
    stub({ add: [], hide: walkways.ways.map((_, i) => i) })
    const none = await load()
    expect(none.planCampusJourney(none.lots[0], none.lots[5]).status).toBe('unavailable')
    stub('not paths')
    const fine = await load()
    expect(fine.planCampusJourney(fine.lots[0], fine.lots[5]).status).toBe('ready')
  })
})

describe('Admin-drawn hallways', () => {
  it('stores a hallway on its floor, carries it into the merged data, and removes it again', () => {
    const o = addHallPath({}, 'K', 2, [[100, 100], [200, 100], [200, 180]])
    expect(o.K['2'].paths).toEqual([[100, 100, 200, 100, 200, 180]])
    expect(countOverrides(o)).toBe(1)
    const merged = applyOverrides(baseIndoor, o, [])
    expect(merged.K['2'].paths).toEqual([[100, 100, 200, 100, 200, 180]])
    expect(merged.K['1'].paths).toBeUndefined()
    expect(removeHallPath(o, 'K', 2, 0)).toEqual({})
  })
})

describe('A drawn hallway in routing', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules() })
  it('joins the corridors and is walked when it is the way through', async () => {
    const floor = baseIndoor.K['2']
    const room = floor.rooms.find((r) => r.code === 'K218')!
    // A hallway from K218's door straight to the K2 stair, whichever way the generated corridors go.
    const stair = floor.stairs[0]
    const draft = addHallPath({}, 'K', 2, [room.d, stair.c])
    vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'school-navigator-indoor-draft-v1' ? JSON.stringify(draft) : null, setItem: () => undefined })
    vi.resetModules()
    const locations = await import('./campusLocations')
    const graph = await import('./campusWalkingGraph')
    expect(graph.hasWalkingNode(`room:K218:2`)).toBe(true)
    expect(graph.hasWalkingNode('ih:K:2:0:0') && graph.hasWalkingNode('ih:K:2:0:1')).toBe(true)
    const lot = locations.campusLocationChoices.find((item) => item.featureId === 'parking-K')!
    const to = locations.campusLocationChoices.find((item) => item.room?.code === 'K218')!
    expect(locations.planCampusJourney(lot, to).status).toBe('ready')
  })
})
