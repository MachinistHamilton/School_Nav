import type { LngLat } from './campusGeography'
import { metresBetween } from './campusWalkingGraph'

export interface DirectionStep {
  text: string
  metres: number
}

const bearing = (a: LngLat, b: LngLat) =>
  (Math.atan2((b[0] - a[0]) * Math.cos((a[1] + b[1]) / 2 * Math.PI / 180), b[1] - a[1]) * 180 / Math.PI + 360) % 360
const turnBetween = (from: number, to: number) => ((to - from + 540) % 360) - 180
const roundedMetres = (metres: number) => Math.max(10, Math.round(metres / 10) * 10)

function turnText(turn: number): string {
  const side = turn > 0 ? 'right' : 'left'
  const size = Math.abs(turn)
  return size < 25 ? 'Continue straight' : size < 60 ? `Bear ${side}` : size < 135 ? `Turn ${side}` : `Turn sharp ${side}`
}

// Group the calculated path into straight legs and describe each with a relative turn; a change of
// floor is its own step. Compass headings are avoided on purpose: the map can be rotated, so
// "north" is not "up".
type Leg = { heading: number; metres: number } | { floor: number; up: boolean; way: 'stair' | 'lift' | null }
const floorName = (level: number) => level === 0 ? 'the basement' : `Level ${level}`
export function routeDirections(points: LngLat[], from: string, to: string, levels: (number | null)[] = [], ways: ('stair' | 'lift' | null)[] = []): DirectionStep[] {
  const legs: Leg[] = []
  for (let i = 1; i < points.length; i++) {
    const [below, above] = [levels[i - 1] ?? null, levels[i] ?? null]
    if (below !== null && above !== null && below !== above) {
      legs.push({ floor: above, up: above > below, way: ways[i - 1] ?? ways[i] ?? null })
      continue
    }
    const metres = metresBetween(points[i - 1], points[i])
    if (metres < 0.5) continue
    const heading = bearing(points[i - 1], points[i])
    const last = legs.at(-1)
    // Short or nearly straight segments continue the current leg instead of starting a new step.
    if (last && 'heading' in last && (metres < 6 || Math.abs(turnBetween(last.heading, heading)) < 28)) last.metres += metres
    else legs.push({ heading, metres })
  }
  // A leg of only a few metres is a doorway wobble, not an instruction; legs that end up
  // heading the same way once it is removed are one step.
  const merged = legs.reduce<Leg[]>((all, leg) => {
    const last = all.at(-1)
    if (last && 'heading' in last && 'heading' in leg && (leg.metres < 8 || Math.abs(turnBetween(last.heading, leg.heading)) < 28)) last.metres += leg.metres
    else all.push({ ...leg })
    return all
  }, [])
  const steps = merged.map((leg, i): DirectionStep => {
    if ('floor' in leg) return { text: `Take the ${leg.way === 'lift' ? 'lift' : 'stairs'} ${leg.up ? 'up' : 'down'} to ${floorName(leg.floor)}`, metres: 0 }
    const before = merged[i - 1]
    if (i === 0) return { text: `Leave ${from} and walk ${roundedMetres(leg.metres)} m`, metres: leg.metres }
    // After a staircase there is no heading to turn from.
    if (before && 'floor' in before) return { text: `Step off and walk ${roundedMetres(leg.metres)} m`, metres: leg.metres }
    return { text: `${turnText(turnBetween((before as { heading: number }).heading, leg.heading))}, walk ${roundedMetres(leg.metres)} m`, metres: leg.metres }
  })
  return [...steps, { text: `Arrive at ${to}`, metres: 0 }]
}
