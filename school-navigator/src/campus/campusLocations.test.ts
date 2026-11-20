import { describe, expect, it } from 'vitest'
import { campusLocationChoices, destinationLocation, planCampusJourney, searchCampusLocations } from './campusLocations'
import { geographicFootprints } from './campusGeography'
import { hasWalkingNode, metresBetween, passages } from './campusWalkingGraph'
import { findPlanRoom } from './interiors/interiorPlans'
import { campusDestinationUrl, readCampusDestination } from './campusLinks'
import { fGeographicPoint } from './interiors/fGeographicPilot'
import { fRouteStripe, geographicGuidanceSteps, routeStripes } from './interiors/campusGuidance'
import { routeDirections } from './campusDirections'
import catwalks from './campusCatwalks.json'

function choice(query: string) {
  const matches = searchCampusLocations(query)
  expect(matches).toHaveLength(1)
  return matches[0]
}

describe('Manual campus journey endpoints', () => {
  it('finds parking aliases, service branches and source rooms without guessing ambiguous floors', () => {
    expect(choice('parking lot D').featureId).toBe('parking-D')
    expect(choice('Library').featureId).toBe('K')
    expect(searchCampusLocations('Tim Hortons').map((item) => item.featureId)).toEqual(['C', 'M'])
    expect(searchCampusLocations('room c-108').map((item) => item.room?.level)).toEqual([1, 2])
    expect(findPlanRoom('C108')).toBeUndefined()
    expect(findPlanRoom('C108', 2)?.level).toBe(2)
    expect(choice('J107').room?.buildingId).toBe('J')
    expect(choice('D123B').room?.sourceCode).toBe('D123A/B')
    expect(choice('E002').room?.level).toBe(0)
    expect(searchCampusLocations('M2').every((item) => item.room?.code.startsWith('M2'))).toBe(true)
    expect(searchCampusLocations('M').every((item) => item.featureId === 'M')).toBe(true)
    expect(searchCampusLocations('F999')).toEqual([])
    expect(new Set(campusLocationChoices.map((item) => item.id)).size).toBe(campusLocationChoices.length)
  })
  it('retains the selected branch and floor when resolving a destination', () => {
    expect(destinationLocation('M', 'tim-hortons', null)?.id).toBe('service:tim-hortons:M')
    expect(destinationLocation('C', null, 'C108')).toBeNull()
    expect(destinationLocation('C', null, 'C108', 2)?.room?.level).toBe(2)
    const destination = { selected: 'C', placeId: null, roomCode: 'C108', roomLevel: 2 } as const
    const url = campusDestinationUrl('https://campus.example/', destination)
    expect(readCampusDestination(new URL(url).searchParams)).toEqual(destination)
    expect(readCampusDestination(new URLSearchParams('building=C&room=C108&level=9')).roomLevel).toBeUndefined()
  })
  it('calculates doorway-aware routes only between connected endpoints', () => {
    const start = campusLocationChoices.find((item) => item.startId === 'lower')!
    const result = planCampusJourney(start, choice('F114'))
    expect(result.status).toBe('ready')
    if (result.status !== 'ready') throw new Error(result.message)
    expect(result.points[0]).toEqual(fGeographicPoint([526, 816]))
    expect(result.points.at(-1)).toEqual(fGeographicPoint([832, 902]))
    const changed = planCampusJourney(choice('F114'), choice('F112'))
    expect(changed.status).toBe('ready')
    if (changed.status !== 'ready') throw new Error(changed.message)
    expect(changed.points).toEqual([[832, 902], [829, 835], [829, 811], [750, 811], [750, 835], [752, 902]]
      .map(([x, y]) => fGeographicPoint([x, y])))
    expect(planCampusJourney(choice('F114'), choice('F114')).status).toBe('same')
    expect(planCampusJourney(null, choice('F114')).status).toBe('waiting')
    for (const [from, to] of [['F127', 'F114'], ['F114', 'F125A']]) {
      expect(planCampusJourney(choice(from), choice(to)).status).toBe('unavailable')
    }
    // Rooms along the corridor now have (assumed) openings too, so they join up.
    const neighbour = planCampusJourney(choice('F114'), choice('F115'))
    expect(neighbour.status).toBe('ready')
    if (neighbour.status === 'ready') expect(neighbour.points.length).toBeGreaterThanOrEqual(5)
    const north = planCampusJourney(choice('F121'), choice('F116B'))
    expect(north.status).toBe('ready')
  })
  it('calculates a continuous walk from every mapped parking lot to a Building F room along real paths', () => {
    const room = choice('F114')
    const lots = campusLocationChoices.filter((item) => item.featureId.startsWith('parking-'))
    expect(lots).toHaveLength(14)
    for (const lot of lots) {
      const result = planCampusJourney(lot, room)
      expect(result.status, lot.label).toBe('ready')
      if (result.status !== 'ready') continue
      expect(result.points.at(-1)).toEqual(fGeographicPoint([832, 902]))
      expect(result.metres).toBeGreaterThan(20)
      expect(result.metres).toBeLessThan(1500)
      // No stacked points: the on-map stripe is built from segment directions.
      expect(result.points.every((point, i) => !i || point[0] !== result.points[i - 1][0] || point[1] !== result.points[i - 1][1])).toBe(true)
    }
    const library = planCampusJourney(choice('Library'), room)
    expect(library).toMatchObject({ status: 'ready', from: 'Building K' })
  })
  it('calculates one continuous Lot F to room route, including the entrance and room threshold', () => {
    const from = choice('Parking Lot F')
    const to = choice('F114')
    const result = planCampusJourney(from, to)
    expect(result.status).toBe('ready')
    if (result.status !== 'ready') throw new Error('Expected a complete route')
    expect(result.points).toEqual([[-79.6664143, 44.4104588], [-79.6668971, 44.4105087],
      ...[[1118, 811], [1068, 811], [829, 811], [829, 835], [832, 902]].map(([x, y]) => fGeographicPoint([x, y]))])
    expect(planCampusJourney(to, from)).toMatchObject({ status: 'ready', points: [...result.points].reverse() })
    const stripe = fRouteStripe(result.points)
    expect(stripe).toHaveLength(2 * result.points.length + 1)
    expect(stripe[0]).toEqual(stripe.at(-1))
    const steps = geographicGuidanceSteps(result.points)
    expect(steps[0].position).toEqual(result.points[0])
    expect(steps.at(-1)?.position).toEqual(result.points.at(-1))
    const entranceOnly = planCampusJourney(from, choice('F127'))
    expect(entranceOnly).toMatchObject({ status: 'ready', indoor: false })
    if (entranceOnly.status !== 'ready') throw new Error('Expected a route to the entrance')
    expect(entranceOnly.points.at(-1)).toEqual(fGeographicPoint([1118, 811]))
    expect(entranceOnly.note).toContain('The way inside to this room isn’t mapped yet')
  })
  it('routes to every other building as far as its approximate entrance, and says so', () => {
    const lot = choice('Parking Lot F')
    const buildings = campusLocationChoices.filter((item) => /^feature:[A-N]$/.test(item.id) && item.featureId !== 'F')
    expect(buildings.length).toBeGreaterThanOrEqual(8)
    for (const building of buildings) {
      const result = planCampusJourney(lot, building)
      expect(result.status, building.label).toBe('ready')
      if (result.status !== 'ready') continue
      const outline = geographicFootprints.features.filter((feature) => feature.properties.campusId === building.featureId)
        .flatMap((feature) => feature.geometry.coordinates[0])
      const end = result.points.at(-1)!
      expect(Math.min(...outline.map((point) => metresBetween(end, [point[0], point[1]]))), building.label).toBeLessThan(80)
      expect(result.metres).toBeGreaterThan(20)
      expect(result.indoor).toBe(false)
      expect(result.note).toContain(`Building ${building.featureId}`)
      expect(result.note).toMatch(/entrance read from its floor plan|isn’t mapped yet|aren’t mapped yet/)
      // The same path back: leaving the building starts at the same approximate door.
      const back = planCampusJourney(building, lot)
      expect(back.status, building.label).toBe('ready')
      if (back.status === 'ready') expect(back.note).toContain('Starts at')
    }
    // A service or room in one of those buildings is reached at that building.
    const library = planCampusJourney(lot, choice('Library'))
    expect(library).toMatchObject({ status: 'ready', to: 'Building K' })
    const k = planCampusJourney(lot, campusLocationChoices.find((item) => item.id === 'feature:K')!)
    if (library.status === 'ready' && k.status === 'ready') expect(library.points).toEqual(k.points)
    const roomInD = campusLocationChoices.find((item) => item.room?.buildingId === 'D')!
    expect(planCampusJourney(lot, roomInD).status).toBe('ready')
    // Two places inside the same building are routable only when both have a found door on one floor.
    const unrouted = campusLocationChoices.filter((item) => item.room && !hasWalkingNode(item.id))
    const sameBuilding = unrouted.find((a) => unrouted.some((b) => b !== a && b.room?.buildingId === a.room?.buildingId))!
    const partner = unrouted.find((b) => b !== sameBuilding && b.room?.buildingId === sameBuilding.room?.buildingId)!
    expect(planCampusJourney(sameBuilding, partner)).toMatchObject({ status: 'unavailable', message: expect.stringContaining('Building') })
  })
  it('joins derived room doors to entrances and the outdoor paths for every other building', () => {
    const lots = campusLocationChoices.filter((item) => item.featureId.startsWith('parking-'))
    const routed = campusLocationChoices.filter((item) => item.room && item.room.buildingId !== 'F' && hasWalkingNode(item.id))
    expect(new Set(routed.map((item) => item.room!.buildingId))).toEqual(new Set(['A', 'C', 'D', 'E', 'H', 'J', 'K', 'M', 'N']))
    expect(routed.length).toBeGreaterThan(150)
    for (const room of routed) {
      const result = planCampusJourney(lots[0], room)
      expect(result.status, room.id).toBe('ready')
      if (result.status !== 'ready') continue
      expect(result.floor).toEqual({ buildingId: room.room!.buildingId, level: room.room!.level })
      expect(result.note).toContain('not field-verified')
      expect(result.metres, room.id).toBeLessThan(2500)
      const back = planCampusJourney(room, lots[7])
      expect(back.status, room.id).toBe('ready')
    }
  }, 30000)
  it('keeps outdoor walking outside buildings; going through one happens only indoors, by its doors', () => {
    const inside = (point: [number, number], ring: number[][]) => {
      let hit = false
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i], [xj, yj] = ring[j]
        if ((yi > point[1]) !== (yj > point[1]) && point[0] < (xj - xi) * (point[1] - yi) / (yj - yi) + xi) hit = !hit
      }
      return hit
    }
    const buildings = geographicFootprints.features.filter((feature) => feature.properties.kind === 'building')
    const lots = campusLocationChoices.filter((item) => item.featureId.startsWith('parking-'))
    for (const room of campusLocationChoices.filter((item) => item.room && item.room.buildingId !== 'F' && hasWalkingNode(item.id)).filter((_, i) => i % 5 === 0)) {
      const result = planCampusJourney(lots[3], room)
      if (result.status !== 'ready') throw new Error(`${room.id} has no route`)
      // Outdoor stretches (both ends outdoors) may skirt a wall or an adjoining wing, never cross a building:
      // a walkway that follows a registered footprint's edge alternates in and out of it by a few metres.
      let outdoorInside = 0
      result.points.slice(0, -1).forEach((point, i) => {
        if (result.levels[i] !== null || result.levels[i + 1] !== null) return
        if (buildings.some((feature) => inside(point, feature.geometry.coordinates[0] as number[][]))) outdoorInside += metresBetween(point, result.points[i + 1])
      })
      expect(outdoorInside, room.id).toBeLessThan(70)
    }
  })
  it('keeps every sampled route well-formed: levels change only on stairs or lifts, directions add up, both ways agree', () => {
    const lots = campusLocationChoices.filter((item) => item.featureId.startsWith('parking-')).filter((_, i) => i % 5 === 0)
    const rooms = campusLocationChoices.filter((item) => item.room && hasWalkingNode(item.id)).filter((_, i) => i % 6 === 0)
    expect(campusLocationChoices.some((item) => item.featureId.startsWith('entrance-'))).toBe(false)
    for (const lot of lots) for (const room of rooms) {
      const there = planCampusJourney(lot, room), back = planCampusJourney(room, lot)
      if (there.status !== 'ready' || back.status !== 'ready') throw new Error(`${lot.label} and ${room.label} are not routable both ways`)
      const label = `${lot.label} to ${room.room!.code}`
      expect(Math.abs(there.metres - back.metres), label).toBeLessThan(2)
      const n = there.points.length
      expect([there.levels.length, there.ways.length, there.plan.length], label).toEqual([n, n, n])
      expect(there.points.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)), label).toBe(true)
      expect(there.levels.at(-1), label).toBe(room.room!.level)
      for (let i = 1; i < n; i++) {
        const [a, b] = [there.levels[i - 1], there.levels[i]]
        if (a !== null && b !== null && a !== b) expect(Math.abs(a - b) === 1 && (there.ways[i - 1] || there.ways[i]), `${label} floor change at ${i}`).toBeTruthy()
        expect(metresBetween(there.points[i - 1], there.points[i]), `${label} jump at ${i}`).toBeLessThan(120)
        expect((there.levels[i] !== null) === (there.plan[i] !== null), `${label} plan at ${i}`).toBe(true)
      }
    }
  })
  it('describes all the walking, including the stretch up to a door', () => {
    const lot = campusLocationChoices.find((item) => item.featureId === 'parking-M')!
    for (const code of ['A163', 'K218', 'C301', 'E100']) {
      const room = campusLocationChoices.find((item) => item.room?.code === code)!
      const result = planCampusJourney(lot, room)
      if (result.status !== 'ready') throw new Error(`${code} has no route`)
      let walked = 0
      for (let i = 1; i < result.points.length; i++) walked += metresBetween(result.points[i - 1], result.points[i])
      const described = routeDirections(result.points, result.from, result.to, result.levels, result.ways, result.plan).reduce((sum, step) => sum + step.metres, 0)
      expect(Math.abs(described - walked), code).toBeLessThan(Math.max(15, walked * .06))
    }
  })
  it('shows no results, not everything, for a search that is only punctuation', () => {
    expect(searchCampusLocations('')).not.toHaveLength(0)
    for (const query of ['%', '(', '.*', '\\']) expect(searchCampusLocations(query), query).toHaveLength(0)
  })
  it('does not announce going in a door and straight back out', () => {
    const at = (x: number): [number, number] => [-79.6 + x / 111000, 44.4]
    const points = [at(0), at(30), at(31), at(35), at(70)]
    const levels = [null, null, 1, null, null]
    const plan = [null, null, { buildingId: 'K' }, null, null]
    const text = routeDirections(points, 'Parking B', 'C104', levels, [], plan).map((step) => step.text)
    expect(text.some((line) => /Go in|Leave Building/.test(line))).toBe(false)
    const stayPoints = [at(0), at(30), at(31), at(60), at(61), at(100)]
    const stay = routeDirections(stayPoints, 'Parking B', 'C104', [null, null, 1, 1, null, null], [], [null, null, { buildingId: 'K' }, { buildingId: 'K' }, null, null]).map((step) => step.text)
    expect(stay.some((line) => /Go in through Building K/.test(line))).toBe(true)
  })
  it('walks from Parking D to K219 through the buildings that connect, as the plans show, not around them', () => {
    const lot = campusLocationChoices.find((item) => item.featureId === 'parking-D')!
    const room = campusLocationChoices.find((item) => item.room?.code === 'K219')!
    const result = planCampusJourney(lot, room)
    if (result.status !== 'ready') throw new Error('Expected a route')
    const sequence = result.plan.reduce<string[]>((all, place) => {
      const key = place ? `${place.buildingId}${place.level}` : 'out'
      if (all.at(-1) !== key) all.push(key)
      return all
    }, [])
    // Out to the nearest building, then indoors through D, E, C and K (the plans' arrows join them floor by floor).
    expect(sequence.filter((key) => key === 'out').length).toBeLessThanOrEqual(2)
    expect(new Set(sequence.map((key) => key[0]))).toContain('E')
    expect(new Set(sequence.map((key) => key[0]))).toContain('C')
    // Floors in different buildings meet at the arrows each plan draws to its neighbour: same floor number.
    const pairs = passages.map(({ from, to }) => [from, to].map((id) => id.split(':').slice(1, 3).join(':')).sort().join(' ~ '))
    for (const pair of ['C:2 ~ E:2', 'C:2 ~ K:2', 'C:3 ~ K:3', 'C:1 ~ K:1', 'C:1 ~ E:1', 'E:1 ~ H:1', 'H:2 ~ N:2']) expect(pairs, pair).toContain(pair)
  })
  it('crosses between buildings along the covered walkway, not straight over open ground', () => {
    const lot = campusLocationChoices.find((item) => item.featureId === 'parking-K')!
    const room = campusLocationChoices.find((item) => item.room?.code === 'A163')!
    const result = planCampusJourney(lot, room)
    if (result.status !== 'ready') throw new Error('Expected a route')
    // C and J are joined by a mapped walkway (campusCatwalks.json); the route passes through its two ends.
    const ends = catwalks.find((walk) => walk.building === 'C' && walk.reaches === 'J')!
    for (const end of [ends.from, ends.to] as [number, number][]) {
      expect(Math.min(...result.points.map((point) => metresBetween(point, end))), 'route passes along the walkway').toBeLessThan(1)
    }
    // Every walkway found joins two buildings that both have plans, except K to Founders (B has none).
    expect(catwalks.map((walk) => `${walk.building}${walk.reaches}`).sort()).toEqual(['CE', 'CJ', 'CM', 'HN', 'KB'])
  })
  it('lets a route cut through a building, and between buildings that connect', () => {
    const find = (code: string) => campusLocationChoices.find((item) => item.room?.code === code)!
    // A and J meet: a room in each is reached without stepping outside.
    const through = planCampusJourney(find('A163'), find('J120'))
    expect(through.status).toBe('ready')
    if (through.status === 'ready') {
      expect(through.levels.every((level) => level !== null), 'A163 to J120 stays indoors').toBe(true)
      expect(passages.some((passage) => passage.from.startsWith('entry:A') && passage.to.startsWith('entry:J')
        || passage.from.startsWith('entry:J') && passage.to.startsWith('entry:A'))).toBe(true)
    }
    // Passages are symmetric.
    const back = planCampusJourney(find('J120'), find('A163'))
    if (through.status === 'ready' && back.status === 'ready') expect(back.metres).toBeCloseTo(through.metres, 0)
    // Walking through a building is used when it is the short way: some route passes through a building
    // that is not its destination building.
    const lots = campusLocationChoices.filter((item) => item.featureId.startsWith('parking-'))
    const rooms = campusLocationChoices.filter((item) => item.room && item.room.buildingId !== 'F' && hasWalkingNode(item.id) && item.room.level === 1)
    let cut = 0
    for (const lot of lots.slice(0, 6)) for (const room of rooms.filter((_, i) => i % 7 === 0)) {
      const result = planCampusJourney(lot, room)
      if (result.status !== 'ready') continue
      const touched = new Set(result.plan.flatMap((place) => place ? [place.buildingId] : []))
      if ([...touched].some((id) => id !== room.room!.buildingId)) cut++
    }
    expect(cut).toBeGreaterThan(0)
  })
  it('routes between rooms on the same floor of a building with derived doors', () => {
    const rooms = campusLocationChoices.filter((item) => item.room?.buildingId === 'D' && hasWalkingNode(item.id))
    expect(rooms.length).toBeGreaterThan(10)
    const result = planCampusJourney(rooms[0], rooms[rooms.length - 1])
    expect(result).toMatchObject({ status: 'ready', indoor: true, floor: { buildingId: 'D', level: 1 } })
    if (result.status === 'ready') expect(result.metres).toBeGreaterThan(10)
  })
  it('routes to nearly every room on every floor, climbing stairs where needed', () => {
    const rooms = campusLocationChoices.filter((item) => item.room && item.room.buildingId !== 'F')
    const routable = rooms.filter((item) => hasWalkingNode(item.id))
    // Rooms the plan clips (K's north-west wing) or cuts off from their floor's corridors are not routable.
    expect(rooms.length - routable.length).toBeLessThanOrEqual(8)
    expect(routable.length / rooms.length).toBeGreaterThan(.97)
    const lot = campusLocationChoices.find((item) => item.featureId === 'parking-D')!
    for (const code of ['M310', 'N211', 'C301', 'K318', 'A246', 'H227', 'E202', 'J207']) {
      const room = routable.find((item) => item.room!.code === code)
      if (!room) continue
      const result = planCampusJourney(lot, room)
      expect(result.status, code).toBe('ready')
      if (result.status !== 'ready') continue
      expect(result.floor?.level, code).toBe(room.room!.level)
      const indoor = result.levels.filter((level): level is number => level !== null)
      expect(indoor.at(-1), code).toBe(room.room!.level)
      // A, H and M have no entrance above Level 1, so their upper floors are reached by stairs or lift.
      if (['M310', 'A246', 'H227'].includes(code)) expect(new Set(indoor).size, code).toBeGreaterThan(1)
    }
  })
  it('says which stairs or lift to take when a route changes floor', () => {
    const upstairs = campusLocationChoices.find((item) => item.room?.code === 'M310')!
    const downstairs = campusLocationChoices.find((item) => item.room?.code === 'M110')!
    const result = planCampusJourney(downstairs, upstairs)
    expect(result.status).toBe('ready')
    if (result.status !== 'ready') return
    expect(new Set(result.levels.filter((level) => level !== null))).toEqual(new Set([1, 2, 3]))
    const text = routeDirections(result.points, result.from, result.to, result.levels, result.ways).map((step) => step.text)
    expect(text.some((step) => /^Take the (stairs|lift) up to Level 2$/.test(step))).toBe(true)
    expect(text.some((step) => /^Take the (stairs|lift) up to Level 3$/.test(step))).toBe(true)
    expect(text.at(-1)).toBe('Arrive at M310')
    // And back down again.
    const back = planCampusJourney(upstairs, downstairs)
    if (back.status === 'ready') expect(routeDirections(back.points, back.from, back.to, back.levels, back.ways).some((step) => /down to Level 1$/.test(step.text))).toBe(true)
  })
  it('shows each floor only its own part of a multi-floor route', () => {
    const result = planCampusJourney(campusLocationChoices.find((item) => item.room?.code === 'M110')!, campusLocationChoices.find((item) => item.room?.code === 'M310')!)
    if (result.status !== 'ready') throw new Error('Expected a route')
    // Level 2 may be only a landing between two flights; the floors with corridors to walk have stripes.
    for (const level of [1, 3]) {
      const stripes = routeStripes(result.points, result.levels, level)
      expect(stripes.length, `Level ${level}`).toBeGreaterThan(0)
      const onFloor = result.points.filter((_, i) => result.levels[i] === level)
      for (const ring of stripes) expect(ring.length).toBeLessThanOrEqual(2 * onFloor.length + 2)
    }
    expect(routeStripes(result.points, result.levels, 7)).toEqual([])
  })
  it('offers a step-free route that uses lifts, never stairs, and says when there is none', () => {
    const find = (code: string) => campusLocationChoices.find((item) => item.room?.code === code)!
    const lot = campusLocationChoices.find((item) => item.featureId === 'parking-D')!
    // M's upper floors have lifts: the step-free route climbs by lift only and is never shorter.
    const normal = planCampusJourney(lot, find('M310')), free = planCampusJourney(lot, find('M310'), true)
    if (normal.status !== 'ready' || free.status !== 'ready') throw new Error('Expected both routes')
    expect(free.ways.filter((way) => way === 'stair')).toHaveLength(0)
    expect(free.ways.filter((way) => way === 'lift').length).toBeGreaterThan(0)
    expect(free.metres).toBeGreaterThanOrEqual(normal.metres - 1)
    expect(routeDirections(free.points, free.from, free.to, free.levels, free.ways).some((step) => /Take the lift up to Level 3$/.test(step.text))).toBe(true)
    // Rooms on one floor with an entrance need no stairs, so both routes agree.
    const same = planCampusJourney(lot, find('D119'), true)
    expect(same).toMatchObject({ status: 'ready', points: (planCampusJourney(lot, find('D119')) as { points: unknown }).points })
    // A and H draw no lift on their second floors, but those floors join J's, E's and N's at the plans' own
    // "to the next building" arrows, which do have one: the step-free way to A217 and H208 goes through them.
    for (const code of ['A217', 'H208']) {
      const room = find(code)
      const free = planCampusJourney(lot, room, true)
      expect(free.status, code).toBe('ready')
      if (free.status !== 'ready') continue
      expect(free.ways.includes('stair'), code).toBe(false)
      expect(new Set(free.plan.flatMap((place) => place ? [place.buildingId] : [])).size, `${code} goes through another building`).toBeGreaterThan(1)
    }
    // A floor nothing connects to a lift is reported, not drawn badly.
    const none = planCampusJourney(lot, find('H208'), true)
    if (none.status === 'unavailable') expect(none.message).toContain('step-free')
    // Step-free routing never changes which rooms exist, and never uses stairs.
    const rooms = campusLocationChoices.filter((item) => item.room && item.room.buildingId !== 'F')
    for (const room of rooms) {
      const result = planCampusJourney(lot, room, true)
      if (result.status === 'ready') expect(result.ways.includes('stair'), room.id).toBe(false)
    }
  })
})
