import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { campusLocationChoices, planCampusJourney } from './campusLocations'
import { metresBetween } from './campusWalkingGraph'

it('zig', () => {
  const lot = campusLocationChoices.find((c) => c.featureId === 'parking-D')!
  const room = campusLocationChoices.find((c) => c.room?.code === 'K203')!
  const j = planCampusJourney(lot, room)
  if (j.status !== 'ready') throw new Error('x')
  writeFileSync('C:/Users/owner/.copilot/session-state/9d092a4f-85f4-4768-8534-b6c921791956/files/walk-network/route.json', JSON.stringify({ pts: j.points, lv: j.levels }))
  const bearing = (a: [number, number], b: [number, number]) => Math.atan2((b[0] - a[0]) * Math.cos(a[1] * Math.PI / 180), b[1] - a[1]) * 180 / Math.PI
  let turns = 0, sharp = 0
  const lines: string[] = []
  for (let i = 1; i < j.points.length; i++) {
    const d = metresBetween(j.points[i - 1], j.points[i])
    const t = i > 1 ? ((bearing(j.points[i - 1], j.points[i]) - bearing(j.points[i - 2], j.points[i - 1]) + 540) % 360) - 180 : 0
    if (Math.abs(t) > 25) turns++
    if (Math.abs(t) > 60 && d < 8) sharp++
    const k = j.plan[i] ? `${j.plan[i]!.buildingId}${j.plan[i]!.level}` : 'out'
    lines.push(`ZZ ${String(i).padStart(2)} ${k.padEnd(3)} ${d.toFixed(1).padStart(5)} m turn ${Math.round(t)}`)
  }
  console.log(`ZZ ${j.points.length} points, ${Math.round(j.metres)} m, turns>25°: ${turns}, sharp short: ${sharp}`)
  console.log(lines.join('\n'))
})
