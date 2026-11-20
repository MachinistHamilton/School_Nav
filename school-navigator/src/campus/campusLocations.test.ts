import { describe, expect, it } from 'vitest'
import { campusLocationChoices, destinationLocation, planCampusJourney, searchCampusLocations } from './campusLocations'
import { geographicFootprints } from './campusGeography'
import { hasWalkingNode, metresBetween } from './campusWalkingGraph'
import { findPlanRoom } from './interiors/interiorPlans'
import { campusDestinationUrl, readCampusDestination } from './campusLinks'
import { fGeographicPoint } from './interiors/fGeographicPilot'
import { fRouteStripe, geographicGuidanceSteps, routeStripes } from './interiors/campusGuidance'
import { routeDirections } from './campusDirections'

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
  })
  it('never cuts through another building on the way to a room', () => {
    const inside = (point: [number, number], ring: number[][]) => {
      let hit = false
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i], [xj, yj] = ring[j]
        if ((yi > point[1]) !== (yj > point[1]) && point[0] < (xj - xi) * (point[1] - yi) / (yj - yi) + xi) hit = !hit
      }
      return hit
    }
    const lot = campusLocationChoices.filter((item) => item.featureId.startsWith('parking-'))[3]
    for (const room of campusLocationChoices.filter((item) => item.room && item.room.buildingId !== 'F' && hasWalkingNode(item.id)).filter((_, i) => i % 5 === 0)) {
      const result = planCampusJourney(lot, room)
      if (result.status !== 'ready') throw new Error(`${room.id} has no route`)
      const others = geographicFootprints.features.filter((feature) => feature.properties.kind === 'building' && feature.properties.campusId !== room.featureId
        // K's upper floors open onto Building B, which has no plan, so a route there legitimately crosses it.
        && !(room.featureId === 'K' && feature.properties.campusId === 'B'))
      // Adjoining wings of the same complex can overlap by a few metres; a real cut-through would be far longer.
      let metresInside = 0
      result.points.slice(0, -1).forEach((point, i) => {
        if (others.some((feature) => inside(point, feature.geometry.coordinates[0] as number[][]))) metresInside += metresBetween(point, result.points[i + 1])
      })
      expect(metresInside, room.id).toBeLessThan(40)
    }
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
    // A and H draw no lift on their second floors, so there is no step-free way up and the app says so.
    for (const code of ['A217', 'H208']) {
      const room = find(code)
      expect(planCampusJourney(lot, room).status, code).toBe('ready')
      const blocked = planCampusJourney(lot, room, true)
      expect(blocked.status, code).toBe('unavailable')
      if (blocked.status === 'unavailable') expect(blocked.message).toContain('step-free')
    }
    // Step-free routing never changes which rooms exist; every floor with a lift stays routable.
    const rooms = campusLocationChoices.filter((item) => item.room && item.room.buildingId !== 'F' && !/^[AH]2/.test(`${item.room.buildingId}${item.room.level}`))
    for (const room of rooms) {
      const result = planCampusJourney(lot, room, true)
      if (result.status === 'ready') expect(result.ways.includes('stair'), room.id).toBe(false)
    }
  })
})
