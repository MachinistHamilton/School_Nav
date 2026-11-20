import type { Point2 } from '../../types/school'
import type { PlanPlace } from '../campusWalkingGraph'

export interface PlanMove { p: Point2; text: string }
export interface PlanRoute { runs: Record<number, Point2[][]>; moves: Record<number, PlanMove[]> }

// A route split by floor: each floor's stretches in its own plan coordinates, and a note where a
// stretch ends by climbing or descending.
export function splitRouteByFloor(plan: (PlanPlace | null)[], ways: ('stair' | 'lift' | null)[], buildingId: string): PlanRoute {
  const runs: Record<number, Point2[][]> = {}, moves: Record<number, PlanMove[]> = {}
  let current: Point2[] | null = null
  plan.forEach((place, i) => {
    if (!place || place.buildingId !== buildingId) { current = null; return }
    const before = plan[i - 1], next = plan[i + 1]
    if (!current || !before || before.buildingId !== place.buildingId || before.level !== place.level) { current = []; (runs[place.level] ??= []).push(current) }
    current.push(place.p)
    if (next && next.buildingId === place.buildingId && next.level !== place.level) {
      const target = next.level === 0 ? 'B' : `L${next.level}`
      ;(moves[place.level] ??= []).push({ p: place.p, text: `${(ways[i] ?? ways[i + 1]) === 'lift' ? 'Lift' : 'Stairs'} ${next.level > place.level ? 'up' : 'down'} to ${target}` })
    }
  })
  return { runs, moves }
}
