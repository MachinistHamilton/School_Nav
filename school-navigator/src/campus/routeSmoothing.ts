import { indoor } from './interiors/indoorData'
import type { Point2 } from '../types/school'

// The corridors are traced over a pixel grid, so a route that follows them wobbles by 45 degrees every few
// metres. Smoothing drops the points between two fixed waypoints (doors, entrances, stairs, lifts, walkway
// ends) wherever the straight line between the points left stays on hall floor and out of rooms.
const CELL = 2

interface Mask { minX: number; minY: number; width: number; height: number; walk: Uint8Array }
const masks = new Map<string, Mask | null>()

function fill(mask: Mask, rings: number[][], value: number) {
  for (const flat of rings) {
    const n = flat.length / 2
    for (let row = 0; row < mask.height; row++) {
      const y = mask.minY + (row + .5) * CELL
      const hits: number[] = []
      for (let i = 0; i < n; i++) {
        const [ax, ay, bx, by] = [flat[2 * i], flat[2 * i + 1], flat[2 * ((i + 1) % n)], flat[2 * ((i + 1) % n) + 1]]
        if ((ay <= y) !== (by <= y)) hits.push(ax + (y - ay) / (by - ay) * (bx - ax))
      }
      hits.sort((p, q) => p - q)
      for (let h = 0; h + 1 < hits.length; h += 2) {
        for (let col = Math.max(0, Math.ceil((hits[h] - mask.minX) / CELL - .5)); col <= Math.min(mask.width - 1, Math.floor((hits[h + 1] - mask.minX) / CELL - .5)); col++) mask.walk[row * mask.width + col] = value
      }
    }
  }
}

function maskFor(buildingId: string, level: number): Mask | null {
  const key = `${buildingId}:${level}`
  if (masks.has(key)) return masks.get(key)!
  const floor = indoor[buildingId]?.[String(level)]
  let mask: Mask | null = null
  if (floor && floor.shapes.halls.length) {
    const all = [...floor.shapes.halls, ...floor.shapes.rooms.map((room) => room.r)]
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
    for (const ring of all) for (let i = 0; i < ring.length; i += 2) { x0 = Math.min(x0, ring[i]); x1 = Math.max(x1, ring[i]); y0 = Math.min(y0, ring[i + 1]); y1 = Math.max(y1, ring[i + 1]) }
    mask = { minX: x0 - 4, minY: y0 - 4, width: Math.ceil((x1 - x0 + 8) / CELL), height: Math.ceil((y1 - y0 + 8) / CELL), walk: new Uint8Array(0) }
    mask.walk = new Uint8Array(mask.width * mask.height)
    fill(mask, floor.shapes.halls, 1)
    fill(mask, floor.shapes.rooms.map((room) => room.r), 0)
  }
  masks.set(key, mask)
  return mask
}

function clear(mask: Mask, a: Point2, b: Point2): boolean {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]), steps = Math.max(1, Math.ceil(length / (CELL * .5)))
  for (let s = 0; s <= steps; s++) {
    const x = a[0] + (b[0] - a[0]) * s / steps, y = a[1] + (b[1] - a[1]) * s / steps
    const col = Math.floor((x - mask.minX) / CELL), row = Math.floor((y - mask.minY) / CELL)
    if (col < 0 || row < 0 || col >= mask.width || row >= mask.height || !mask.walk[row * mask.width + col]) return false
  }
  return true
}

export interface SmoothStep { id: string; plan: { buildingId: string; level: number; p: Point2 } | null; way: 'stair' | 'lift' | null }
// A waypoint is something the route really passes through, not just a bend in a corridor.
const fixed = (id: string) => /^(entry|doorway|room|walkway|stair|lift|snap|ih):/.test(id)

// Returns which steps to keep.
export function smoothIndoor(steps: SmoothStep[]): boolean[] {
  const keep = steps.map(() => true)
  let i = 0
  while (i < steps.length) {
    const here = steps[i].plan
    if (!here) { i++; continue }
    let end = i
    while (end + 1 < steps.length && steps[end + 1].plan && steps[end + 1].plan!.buildingId === here.buildingId && steps[end + 1].plan!.level === here.level) end++
    const mask = maskFor(here.buildingId, here.level)
    if (mask) {
      let a = i
      for (let k = i + 1; k <= end; k++) {
        if (!fixed(steps[k].id) && k !== end) continue
        // Pull the stretch a..k straight where it stays on the hall floor.
        let from = a
        while (from < k) {
          let to = from + 1
          for (let j = k; j > from + 1; j--) if (clear(mask, steps[from].plan!.p, steps[j].plan!.p)) { to = j; break }
          for (let m = from + 1; m < to; m++) keep[m] = false
          from = to
        }
        a = k
      }
    }
    i = end + 1
  }
  return keep
}
