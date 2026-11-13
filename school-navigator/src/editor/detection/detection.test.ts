import { describe, expect, it } from 'vitest'
import { addWall } from '../planAnnotations'
import { createFloorSheet } from '../planDraft'
import { localImageDetector } from './localImageDetector'
import { acceptReviewProposals, convertDetectionProposals, hitTestReviewProposal, rejectReviewProposals } from './proposalReview'
import type { DetectionSource } from './types'

function canvas(width: number, height: number, fill = 255): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4)
  for (let index = 0; index < width * height; index += 1) {
    rgba[index * 4] = fill
    rgba[index * 4 + 1] = fill
    rgba[index * 4 + 2] = fill
    rgba[index * 4 + 3] = 255
  }
  return rgba
}

function ink(rgba: Uint8ClampedArray, width: number, x: number, y: number) {
  const index = (y * width + x) * 4
  rgba[index] = 0
  rgba[index + 1] = 0
  rgba[index + 2] = 0
}

function strokeHorizontal(rgba: Uint8ClampedArray, width: number, x0: number, x1: number, y: number, thickness = 2) {
  for (let row = 0; row < thickness; row += 1) {
    for (let x = x0; x <= x1; x += 1) ink(rgba, width, x, y + row)
  }
}

function strokeVertical(rgba: Uint8ClampedArray, width: number, x: number, y0: number, y1: number, thickness = 2) {
  for (let column = 0; column < thickness; column += 1) {
    for (let y = y0; y <= y1; y += 1) ink(rgba, width, x + column, y)
  }
}

function rectanglePlan(width = 120, height = 90): DetectionSource {
  const rgba = canvas(width, height)
  strokeHorizontal(rgba, width, 20, 90, 15)
  strokeHorizontal(rgba, width, 20, 90, 70)
  strokeVertical(rgba, width, 20, 15, 71)
  strokeVertical(rgba, width, 89, 15, 71)
  return { width, height, rgba }
}

const measured = {
  origin: { x: 0, y: 0 },
  rotationRadians: 0,
  metresPerPixel: 0.1,
  reference: { start: { x: 0, y: 0 }, end: { x: 10, y: 0 }, distanceMetres: 1 },
}

describe('local image detection', () => {
  it('finds wall segments and one rectangular room on a simple plan', async () => {
    const result = await localImageDetector.detect(rectanglePlan())
    const walls = result.proposals.filter((proposal) => proposal.kind === 'wall')
    const rooms = result.proposals.filter((proposal) => proposal.kind === 'room')
    expect(walls.length).toBeGreaterThanOrEqual(4)
    expect(rooms).toHaveLength(1)
    expect(walls.every((wall) => wall.confidence > 0.4 && wall.confidence < 1)).toBe(true)
    expect(result.warnings.some((warning) => warning.includes('not detected'))).toBe(true)
    const room = rooms[0]
    expect(room?.pixels.corners?.[0]?.x).toBeCloseTo(20.5, 0)
    expect(room?.pixels.corners?.[2]?.x).toBeGreaterThan(85)
    expect(room?.pixels.corners?.[2]?.y).toBeGreaterThan(65)
  })

  it('returns no confident features for empty, noisy, diagonal, or low-contrast input', async () => {
    const empty = await localImageDetector.detect({ width: 4, height: 4, rgba: new Uint8ClampedArray(16) })
    expect(empty.proposals).toEqual([])
    expect(empty.warnings[0]).toMatch(/too small|incomplete/)

    const checker = canvas(80, 60)
    for (let y = 0; y < 60; y += 1) {
      for (let x = 0; x < 80; x += 1) {
        if ((x + y) % 2 === 0) ink(checker, 80, x, y)
      }
    }
    const noisy = await localImageDetector.detect({ width: 80, height: 60, rgba: checker })
    expect(noisy.proposals).toEqual([])

    const diagonal = canvas(80, 60)
    for (let index = 8; index < 50; index += 1) ink(diagonal, 80, index, index)
    const missed = await localImageDetector.detect({ width: 80, height: 60, rgba: diagonal })
    expect(missed.proposals.filter((proposal) => proposal.kind === 'wall')).toEqual([])

    const flat = await localImageDetector.detect({ width: 40, height: 30, rgba: canvas(40, 30, 180) })
    expect(flat.proposals).toEqual([])
    expect(flat.warnings[0]).toMatch(/contrast/)
  })
})

describe('proposal conversion and review', () => {
  it('converts pixels to metres and applies rotation without using image resolution as scale', async () => {
    const detected = await localImageDetector.detect(rectanglePlan())
    const converted = convertDetectionProposals(detected.proposals, measured)
    expect(converted).not.toHaveProperty('error')
    if ('error' in converted) return
    const wall = converted.proposals.find((proposal) => proposal.kind === 'wall' && proposal.start && proposal.end && Math.abs((proposal.start[1] ?? 0) - (proposal.end?.[1] ?? 0)) < 0.05)
    expect(wall?.start?.[0]).toBeCloseTo(2, 0)
    expect(Math.abs((wall?.end?.[0] ?? 0) - (wall?.start?.[0] ?? 0))).toBeGreaterThan(5)

    const rotated = convertDetectionProposals(detected.proposals, { ...measured, rotationRadians: Math.PI / 2 })
    expect(rotated).not.toHaveProperty('error')
    if ('error' in rotated) return
    const rotatedWall = rotated.proposals.find((proposal) => proposal.kind === 'wall')
    expect(rotatedWall?.start?.[0]).toBeCloseTo(rotatedWall?.end?.[0] ?? 0, 1)
    expect(rotated.proposals.some((proposal) => proposal.kind === 'room')).toBe(true)

    expect(convertDetectionProposals(detected.proposals, { ...measured, metresPerPixel: null })).toEqual({
      error: 'Set a measured scale before detected features can be placed. Image resolution is not a scale.',
    })
  })

  it('skips walls that are too short at the current scale', async () => {
    const detected = await localImageDetector.detect(rectanglePlan())
    const converted = convertDetectionProposals(detected.proposals, { ...measured, metresPerPixel: 0.001 })
    expect(converted).toMatchObject({ proposals: [], warnings: expect.any(Array) })
  })

  it('accepts selected proposals, rejects others, and preserves manual annotations', async () => {
    const detected = await localImageDetector.detect(rectanglePlan())
    const converted = convertDetectionProposals(detected.proposals, measured)
    if ('error' in converted) throw new Error(converted.error)
    const floor = addWall(createFloorSheet('floor-1', 'Ground', 1), [0, 0], [1, 0], 'manual-wall')
    if ('error' in floor) throw new Error(floor.error)
    const wallProposal = converted.proposals.find((proposal) => proposal.kind === 'wall')
    const roomProposal = converted.proposals.find((proposal) => proposal.kind === 'room')
    expect(wallProposal && roomProposal).toBeTruthy()
    if (!wallProposal || !roomProposal) return

    const rejected = rejectReviewProposals(converted.proposals, new Set([wallProposal.id]))
    expect(rejected.some((proposal) => proposal.id === wallProposal.id)).toBe(false)
    expect(rejected.some((proposal) => proposal.id === roomProposal.id)).toBe(true)
    expect(floor.walls).toHaveLength(1)

    let ids = 0
    const accepted = acceptReviewProposals(floor, converted.proposals, new Set([roomProposal.id]), (prefix) => `${prefix}-${ids += 1}`)
    expect(accepted.acceptedIds).toEqual([roomProposal.id])
    expect(accepted.floor.walls.map((wall) => wall.id)).toEqual(['manual-wall'])
    expect(accepted.floor.rooms).toHaveLength(1)
    expect(accepted.floor.rooms[0]?.id).toBe('room-1')

    const duplicate = acceptReviewProposals(accepted.floor, converted.proposals, new Set([roomProposal.id]), (prefix) => `${prefix}-again`)
    expect(duplicate.acceptedIds).toEqual([])
    expect(duplicate.skipped[0]).toMatch(/overlaps/)
    expect(duplicate.floor.rooms).toHaveLength(1)
    expect(hitTestReviewProposal(converted.proposals, roomProposal.corners?.[0] ?? [0, 0])?.kind).toBe('wall')
  })
})
