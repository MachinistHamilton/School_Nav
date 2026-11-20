import { describe, expect, it } from 'vitest'
import { geographicFootprints, type LngLat } from './campusGeography'
import { verticalLinks } from './campusWalkingGraph'
import { indoor } from './interiors/indoorData'
import { fitQuality, planToLngLat } from './interiors/geographicRegistration'
import walkways from './campusWalkways.json'
import type { BuildingCode } from './barrieCampus'

// Guards the data routes rest on: each plan sits where its building is, entrances are on the wall and near a
// mapped path, and every upper floor is tied to the one below by a stair or lift. Numbers were set from a
// check against aerial imagery of the campus (OpenStreetMap footprints omit some wings, so the test uses
// entrance position rather than footprint coverage).
const metresPerDegree = Math.PI / 180 * 6371008.8
const local = (p: LngLat, o: LngLat): [number, number] => [(p[0] - o[0]) * metresPerDegree * Math.cos(o[1] * Math.PI / 180), (p[1] - o[1]) * metresPerDegree]
function toSegments(rings: LngLat[][]) { return rings.flatMap((ring) => ring.slice(1).map((b, i) => [ring[i], b] as [LngLat, LngLat])) }
function gapToSegments(p: LngLat, segments: [LngLat, LngLat][]) {
  let best = Infinity
  for (const [s, e] of segments) {
    const a = local(s, p), b = local(e, p), dx = b[0] - a[0], dy = b[1] - a[1], length = dx * dx + dy * dy
    const t = length ? Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / length)) : 0
    best = Math.min(best, Math.hypot(a[0] + dx * t, a[1] + dy * t))
  }
  return best
}
const nodes = walkways.nodes as unknown as Record<string, LngLat>
const pathSegments = toSegments((walkways.ways as [string, number[]][]).map(([, ids]) => ids.map((id) => nodes[id])))
const footprint = (id: string) => geographicFootprints.features.find((f) => f.properties.kind === 'building' && f.properties.campusId === id)!.geometry.coordinates[0] as LngLat[]
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]

describe('Campus data quality', () => {
  it('fits every plan to its building, K included', () => {
    for (const id of Object.keys(indoor)) expect(fitQuality(id as BuildingCode), id).toBeGreaterThan(.7)
  })
  it('puts each building’s entrances on its wall, not floating in a lawn or inside it', () => {
    for (const [id, levels] of Object.entries(indoor)) {
      const edge = toSegments([footprint(id)])
      const gaps = Object.entries(levels).flatMap(([level, floor]) => floor.entrances.filter((e) => !e.k).map((e) => gapToSegments(planToLngLat(id as BuildingCode, Number(level), e.p), edge)))
      if (gaps.length) expect(median(gaps), `${id} median entrance distance from its footprint edge`).toBeLessThan(5)
    }
  })
  it('keeps every entrance within reach of a mapped path', () => {
    for (const [id, levels] of Object.entries(indoor)) {
      for (const [level, floor] of Object.entries(levels)) for (const [i, e] of floor.entrances.entries()) {
        expect(gapToSegments(planToLngLat(id as BuildingCode, Number(level), e.p), pathSegments), `${id}${level} entrance ${i + 1}`).toBeLessThan(30)
      }
    }
  })
  it('ties every upper floor to the floor below with a stair or lift', () => {
    for (const [id, levels] of Object.entries(indoor)) {
      const order = Object.keys(levels).map(Number).sort((a, b) => a - b)
      for (const level of order.slice(1)) expect(verticalLinks.some((link) => link.buildingId === id && link.to === level), `${id} level ${level}`).toBe(true)
    }
  })
})
