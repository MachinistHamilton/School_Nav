import { describe, expect, it } from 'vitest'
import { campusLocationChoices, destinationLocation, planCampusJourney, searchCampusLocations } from './campusLocations'
import { findPlanRoom } from './interiors/interiorPlans'
import { campusDestinationUrl, readCampusDestination } from './campusLinks'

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
  it('automatically recalculates only connected reviewed corridor approaches', () => {
    const start = campusLocationChoices.find((item) => item.startId === 'lower')!
    const result = planCampusJourney(start, choice('F114'))
    expect(result.status).toBe('ready')
    if (result.status !== 'ready') throw new Error(result.message)
    expect(result.route.points[0]).toEqual([526, 816])
    expect(result.route.points.at(-1)).toEqual([832, 811])
    const changed = planCampusJourney(choice('F114'), choice('F115'))
    expect(changed.status).toBe('ready')
    if (changed.status !== 'ready') throw new Error(changed.message)
    expect(changed.route.points).toEqual([[832, 811], [913, 811]])
    expect(planCampusJourney(choice('F114'), choice('F114')).status).toBe('same')
    expect(planCampusJourney(choice('F116B'), choice('F118')).status).toBe('same')
    expect(planCampusJourney(null, choice('F114')).status).toBe('waiting')
    for (const [from, to] of [['Library', 'F114'], ['parking lot D', 'F114'], ['F127', 'F114'], ['F114', 'J107']]) {
      expect(planCampusJourney(choice(from), choice(to)).status).toBe('unavailable')
    }
  })
})
