import { describe, expect, it } from 'vitest'
import { campusLocationChoices, destinationLocation, planCampusJourney, searchCampusLocations } from './campusLocations'
import { findPlanRoom } from './interiors/interiorPlans'
import { campusDestinationUrl, readCampusDestination } from './campusLinks'
import { fGeographicPoint } from './interiors/fGeographicPilot'
import { fRouteStripe, geographicGuidanceSteps } from './interiors/campusGuidance'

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
    for (const [from, to] of [['Library', 'F114'], ['F127', 'F114'], ['F114', 'J107'], ['F114', 'F115']]) {
      expect(planCampusJourney(choice(from), choice(to)).status).toBe('unavailable')
    }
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
    const message = planCampusJourney(choice('Library'), room)
    expect(message).toMatchObject({ status: 'unavailable' })
    if (message.status === 'unavailable') expect(message.message).toContain('Library')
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
    expect(planCampusJourney(from, choice('F127')).status).toBe('unavailable')
  })
})
