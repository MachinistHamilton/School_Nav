import type { Door, Wall } from '../types/school'

const MIN_SOLID = 0.02

/**
 * Solid intervals along a wall, in scaled metres, with gaps only where a door
 * actually lies on that wall. A door that does not sit on the segment does not
 * open a gap.
 */
export function solidWallIntervals(wall: Wall, doors: readonly Door[], scale: number): Array<[number, number]> {
  const dx = (wall.end[0] - wall.start[0]) * scale
  const dz = (wall.end[1] - wall.start[1]) * scale
  const length = Math.hypot(dx, dz)
  if (length === 0) return []

  const gaps = doors
    .filter((door) => door.wallId === wall.id)
    .map((door) => openingOnWall(wall, door, scale, length))
    .filter((gap): gap is [number, number] => gap !== null)
    .sort((left, right) => left[0] - right[0])

  const merged: Array<[number, number]> = []
  for (const gap of gaps) {
    const last = merged[merged.length - 1]
    if (last && gap[0] <= last[1]) last[1] = Math.max(last[1], gap[1])
    else merged.push([gap[0], gap[1]])
  }

  const solid: Array<[number, number]> = []
  let cursor = 0
  for (const [start, end] of merged) {
    if (start - cursor > MIN_SOLID) solid.push([cursor, start])
    cursor = Math.max(cursor, end)
  }
  if (length - cursor > MIN_SOLID) solid.push([cursor, length])
  return solid
}

function openingOnWall(wall: Wall, door: Door, scale: number, length: number): [number, number] | null {
  const dx = wall.end[0] - wall.start[0]
  const dz = wall.end[1] - wall.start[1]
  const lengthSq = dx * dx + dz * dz
  if (lengthSq === 0) return null
  const t = ((door.position[0] - wall.start[0]) * dx + (door.position[1] - wall.start[1]) * dz) / lengthSq
  if (t < -0.02 || t > 1.02) return null
  const clamped = Math.min(1, Math.max(0, t))
  const closestX = wall.start[0] + dx * clamped
  const closestZ = wall.start[1] + dz * clamped
  const distance = Math.hypot(door.position[0] - closestX, door.position[1] - closestZ)
  if (distance > Math.max(wall.thickness, 0.25)) return null
  const center = clamped * length
  const half = (door.width * scale) / 2
  const start = Math.max(0, center - half)
  const end = Math.min(length, center + half)
  return end - start > MIN_SOLID ? [start, end] : null
}
