import { afterEach, describe, expect, it, vi } from 'vitest'
import { baseIndoor, draftKey, mergeIndoor } from './indoorData'
import { addItem, applyOverrides, countOverrides, removeItem, restoreRemoved, reviewItems, setItemPosition, setItemVerified, type Overrides } from './indoorOverrides'
import { lngLatToPlan, planToLngLat } from './geographicRegistration'

describe('Indoor overrides', () => {
  it('leaves the generated data untouched when there are no corrections', () => {
    const merged = mergeIndoor({})
    expect(merged.D['1']).toBe(baseIndoor.D['1'])
    expect(countOverrides({})).toBe(0)
  })

  it('moves and verifies a door, and hands it to the nearest corridor', () => {
    const room = baseIndoor.D['1'].rooms.find((item) => item.ok && item.est === 0)!
    let o: Overrides = setItemPosition({}, 'D', 1, `door:${room.code}`, [room.d[0] + 7.04, room.d[1]])
    o = setItemVerified(o, 'D', 1, `door:${room.code}`, true)
    const door = mergeIndoor(o).D['1'].rooms.find((item) => item.code === room.code)!
    expect(door).toMatchObject({ n: -1, ov: 1, v: 1, ok: 1, est: 0 })
    expect(door.d).toEqual([Math.round((room.d[0] + 7.04) * 10) / 10, room.d[1]])
    // Untouched rooms are unchanged.
    const other = baseIndoor.D['1'].rooms.find((item) => item.code !== room.code)!
    expect(mergeIndoor(o).D['1'].rooms.find((item) => item.code === other.code)).toEqual(other)
    // Unverifying keeps the new position; removing the override goes back to the generated door.
    const unverified = setItemVerified(o, 'D', 1, `door:${room.code}`, false)
    expect(unverified.D['1'].doors![room.code]).toEqual({ d: [Math.round((room.d[0] + 7.04) * 10) / 10, room.d[1]] })
    expect(removeItem(unverified, 'D', 1, `door:${room.code}`)).toEqual({})
  })

  it('gives a room with no generated door one from the directory', () => {
    const floor = baseIndoor.K['2']
    const room = floor.rooms.find((item) => item.code === 'K218')!
    const base = { ...baseIndoor, K: { ...baseIndoor.K, '2': { ...floor, rooms: floor.rooms.filter((item) => item.code !== 'K218') } } }
    const at = floor.nodes[0]
    const directory = [{ code: 'K218', buildingId: 'K', level: 2, point: room.c }]
    const door = applyOverrides(base, setItemPosition({}, 'K', 2, 'door:K218', at), directory).K['2'].rooms.find((item) => item.code === 'K218')!
    expect(door).toMatchObject({ code: 'K218', d: at, ok: 1, n: -1, ov: 1 })
    expect(door.c).toBeDefined()
  })

  it('adds, moves, verifies, hides and restores entrances, stairs and lifts', () => {
    const floor = baseIndoor.M['1']
    let o: Overrides = addItem({}, 'M', 1, 'stair', [100, 200])
    o = addItem(o, 'M', 1, 'lift', [110, 210])
    o = addItem(o, 'M', 1, 'entrance', [90, 190])
    let merged = mergeIndoor(o).M['1']
    expect(merged.stairs).toHaveLength(floor.stairs.length + 1)
    expect(merged.stairs.at(-1)).toMatchObject({ c: [100, 200], n: -1, a: 0 })
    expect(merged.lifts.at(-1)!.c).toEqual([110, 210])
    expect(merged.entrances.at(-1)!.p).toEqual([90, 190])
    const box = merged.stairs.at(-1)!.b
    expect((box[0] + box[2]) / 2).toBeCloseTo(100)
    // A generated stair can be moved (its box follows), verified, and hidden.
    o = setItemPosition(o, 'M', 1, 'stair:g0', [floor.stairs[0].c[0] + 5, floor.stairs[0].c[1]])
    o = setItemVerified(o, 'M', 1, 'stair:g1', true)
    merged = mergeIndoor(o).M['1']
    expect(merged.stairs[0].c[0]).toBeCloseTo(floor.stairs[0].c[0] + 5, 1)
    expect(merged.stairs[0].b[0]).toBeCloseTo(floor.stairs[0].b[0] + 5, 1)
    expect(merged.stairs[1].v).toBe(1)
    o = removeItem(o, 'M', 1, 'stair:g2')
    expect(mergeIndoor(o).M['1'].stairs).toHaveLength(floor.stairs.length)
    expect(mergeIndoor(restoreRemoved(o, 'M', 1)).M['1'].stairs).toHaveLength(floor.stairs.length + 1)
    // Deleting something you added removes it for good.
    expect(mergeIndoor(removeItem(o, 'M', 1, 'lift:a0')).M['1'].lifts).toHaveLength(floor.lifts.length)
    expect(countOverrides(o)).toBeGreaterThan(5)
  })

  it('lists every reviewable item with stable ids and flags guesses and edits', () => {
    const items = reviewItems(mergeIndoor(addItem({}, 'N', 2, 'lift', [500, 1000])).N['2'])
    expect(new Set(items.map((item) => item.id)).size).toBe(items.length)
    expect(items.filter((item) => item.kind === 'door').length).toBeGreaterThanOrEqual(10)
    expect(items.find((item) => item.id === 'lift:a0')).toMatchObject({ edited: true, verified: false })
    expect(reviewItems(baseIndoor.K['2']).some((item) => item.guessed)).toBe(true)
    expect(() => setItemPosition({}, 'N', 2, 'bogus:1', [0, 0])).toThrow('Unknown review item')
  })

  it('ignores corrections for floors that do not exist and never mutates its inputs', () => {
    const before = JSON.stringify(baseIndoor.A['1'])
    const o: Overrides = { Z: { 1: { doors: { Z1: { d: [1, 1] } } } } }
    expect(() => applyOverrides(baseIndoor, o, [])).not.toThrow()
    mergeIndoor(addItem({}, 'A', 1, 'stair', [1, 1]))
    expect(JSON.stringify(baseIndoor.A['1'])).toBe(before)
  })

  it('turns a map position back into plan coordinates on every floor of every building', () => {
    for (const [building, levels] of Object.entries(baseIndoor)) {
      for (const level of Object.keys(levels)) {
        const point: [number, number] = [640.5, 1210.25]
        const back = lngLatToPlan(building as never, Number(level), planToLngLat(building as never, Number(level), point))!
        expect(back[0], `${building}${level}`).toBeCloseTo(point[0], 3)
        expect(back[1], `${building}${level}`).toBeCloseTo(point[1], 3)
      }
    }
  })
})

describe('A saved draft changes routing', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules() })

  it('moves a door from a saved draft, and says it was checked on site', async () => {
    const room0 = baseIndoor.K['2'].rooms.find((item) => item.code === 'K218')!
    const at: [number, number] = [room0.d[0] + 6, room0.d[1]]
    const draft = setItemVerified(setItemPosition({}, 'K', 2, 'door:K218', at), 'K', 2, 'door:K218', true)
    const read = async () => {
      vi.resetModules()
      const locations = await import('../campusLocations')
      const lot = locations.campusLocationChoices.find((item) => item.featureId === 'parking-D')!
      const room = locations.campusLocationChoices.find((item) => item.room?.code === 'K218')!
      return { room, journey: locations.planCampusJourney(lot, room), graph: await import('../campusWalkingGraph') }
    }
    const without = await read()
    expect(without.journey.status === 'ready' && without.journey.note).not.toContain('checked on site')
    vi.stubGlobal('localStorage', { getItem: (key: string) => key === draftKey ? JSON.stringify(draft) : null, setItem: () => undefined })
    const withDraft = await read()
    expect(withDraft.graph.hasWalkingNode(withDraft.room.id)).toBe(true)
    expect(withDraft.journey.status).toBe('ready')
    if (withDraft.journey.status === 'ready') {
      expect(withDraft.journey.floor).toEqual({ buildingId: 'K', level: 2 })
      expect(withDraft.journey.note).toContain('checked on site')
    }
  })

  it('falls back to the committed corrections when the draft is garbage', async () => {
    vi.stubGlobal('localStorage', { getItem: () => '{"K":{"2":{"doors":{"K201":{"d":[1,1]}}}},"Q": 7', setItem: () => undefined })
    vi.resetModules()
    const data = await import('./indoorData')
    expect(data.usingDraft).toBe(false)
  })
})
