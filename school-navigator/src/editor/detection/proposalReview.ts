import type { Point2, Wall } from '../../types/school'
import { addRoom, addWall } from '../planAnnotations'
import { isCalibrated, pixelToPlan, type PlanCalibration } from '../planCoordinates'
import { MIN_FEATURE_SIZE, createStableId, type FloorPlanSheet } from '../planDraft'
import type { DetectionProposal } from './types'

export interface ReviewProposal {
  id: string
  kind: 'wall' | 'room'
  confidence: number
  warnings: string[]
  start?: Point2
  end?: Point2
  corners?: Point2[]
}

export interface ProposalAcceptance {
  floor: FloorPlanSheet
  acceptedIds: string[]
  skipped: string[]
}

const ALIGNMENT_TOLERANCE = 0.05
const DUPLICATE_DISTANCE = 0.35

/** Converts pixel proposals into plan metres. Refuses to invent a scale. */
export function convertDetectionProposals(
  proposals: readonly DetectionProposal[],
  calibration: PlanCalibration,
): { proposals: ReviewProposal[]; warnings: string[] } | { error: string } {
  if (!isCalibrated(calibration)) {
    return { error: 'Set a measured scale before detected features can be placed. Image resolution is not a scale.' }
  }
  const converted: ReviewProposal[] = []
  const warnings: string[] = []
  for (const proposal of proposals) {
    if (proposal.kind === 'wall' && proposal.pixels.start && proposal.pixels.end) {
      const start = pixelToPlan(proposal.pixels.start, calibration)
      const end = pixelToPlan(proposal.pixels.end, calibration)
      if (!start || !end || Math.hypot(end[0] - start[0], end[1] - start[1]) < MIN_FEATURE_SIZE) {
        warnings.push(`${proposal.id} is shorter than 0.2 m at the current scale and was not offered.`)
        continue
      }
      converted.push({ id: proposal.id, kind: 'wall', confidence: proposal.confidence, warnings: proposal.warnings, start, end })
      continue
    }
    const corners = (proposal.pixels.corners ?? []).map((corner) => pixelToPlan(corner, calibration))
    if (corners.length < 4 || corners.some((corner) => corner === null)) {
      warnings.push(`${proposal.id} could not be converted with the current calibration.`)
      continue
    }
    const points = corners.filter((corner): corner is Point2 => corner !== null)
    if (!isPlanAxisAligned(points)) {
      warnings.push(`${proposal.id} is rotated relative to plan axes, so it was not offered as a room.`)
      continue
    }
    const width = Math.max(...points.map((point) => point[0])) - Math.min(...points.map((point) => point[0]))
    const depth = Math.max(...points.map((point) => point[1])) - Math.min(...points.map((point) => point[1]))
    if (width < MIN_FEATURE_SIZE || depth < MIN_FEATURE_SIZE) {
      warnings.push(`${proposal.id} is smaller than 0.2 m and was not offered.`)
      continue
    }
    converted.push({ id: proposal.id, kind: 'room', confidence: proposal.confidence, warnings: proposal.warnings, corners: points })
  }
  return { proposals: dedupeConverted(converted), warnings }
}

export function acceptReviewProposals(
  floor: FloorPlanSheet,
  proposals: readonly ReviewProposal[],
  selectedIds: ReadonlySet<string>,
  createId: (prefix: string) => string = createStableId,
): ProposalAcceptance {
  let next = floor
  const acceptedIds: string[] = []
  const skipped: string[] = []
  const acceptedWalls: Wall[] = []
  for (const proposal of proposals) {
    if (!selectedIds.has(proposal.id)) continue
    if (proposal.kind === 'wall' && proposal.start && proposal.end) {
      if (next.walls.some((wall) => wallsConflict(wall, proposal.start ?? wall.start, proposal.end ?? wall.end))
        || acceptedWalls.some((wall) => wallsConflict(wall, proposal.start ?? wall.start, proposal.end ?? wall.end))) {
        skipped.push(`${proposal.id} matches an existing wall and was not added.`)
        continue
      }
      const id = createId('wall')
      const added = addWall(next, proposal.start, proposal.end, id)
      if ('error' in added) {
        skipped.push(added.error)
        continue
      }
      next = added
      const created = added.walls[added.walls.length - 1]
      if (created) acceptedWalls.push(created)
      acceptedIds.push(proposal.id)
      continue
    }
    const corners = proposal.corners
    if (!corners || corners.length < 4 || !corners[0] || !corners[2]) {
      skipped.push(`${proposal.id} has no room geometry.`)
      continue
    }
    if (next.rooms.some((room) => roomsConflict(room.position, room.width, room.depth, corners))) {
      skipped.push(`${proposal.id} overlaps an existing room and was not added.`)
      continue
    }
    const id = createId('room')
    const added = addRoom(next, corners[0], corners[2], { room: id, boundary: createId('boundary') })
    if ('error' in added) {
      skipped.push(added.error)
      continue
    }
    next = added
    acceptedIds.push(proposal.id)
  }
  return { floor: next, acceptedIds, skipped }
}

export function rejectReviewProposals(proposals: readonly ReviewProposal[], selectedIds: ReadonlySet<string>): ReviewProposal[] {
  return proposals.filter((proposal) => !selectedIds.has(proposal.id))
}

export function hitTestReviewProposal(proposals: readonly ReviewProposal[], point: Point2, tolerance = 0.4): ReviewProposal | null {
  for (const proposal of proposals) {
    if (proposal.kind === 'wall' && proposal.start && proposal.end && distanceToSegment(point, proposal.start, proposal.end) <= tolerance) {
      return proposal
    }
  }
  return proposals.find((proposal) => proposal.kind === 'room' && proposal.corners && pointInPolygon(point, proposal.corners)) ?? null
}

function dedupeConverted(proposals: ReviewProposal[]): ReviewProposal[] {
  const kept: ReviewProposal[] = []
  for (const proposal of proposals) {
    const start = proposal.start
        const end = proposal.end
        const duplicate = proposal.kind === 'wall' && start && end
          ? kept.some((item) => {
            const itemStart = item.start
            const itemEnd = item.end
            return item.kind === 'wall' && itemStart && itemEnd && wallsConflict(
              { id: item.id, start: itemStart, end: itemEnd, height: 1, thickness: 0.1, kind: 'partition' },
              start,
              end,
            )
          })
      : false
    if (!duplicate) kept.push(proposal)
  }
  return kept
}

function isPlanAxisAligned(points: readonly Point2[]): boolean {
  const minX = Math.min(...points.map((point) => point[0]))
  const maxX = Math.max(...points.map((point) => point[0]))
  const minZ = Math.min(...points.map((point) => point[1]))
  const maxZ = Math.max(...points.map((point) => point[1]))
  return points.every((point) => (
    (Math.abs(point[0] - minX) <= ALIGNMENT_TOLERANCE || Math.abs(point[0] - maxX) <= ALIGNMENT_TOLERANCE)
    && (Math.abs(point[1] - minZ) <= ALIGNMENT_TOLERANCE || Math.abs(point[1] - maxZ) <= ALIGNMENT_TOLERANCE)
  ))
}

function wallsConflict(wall: Wall, start: Point2, end: Point2): boolean {
  if (directionDot(wall.start, wall.end, start, end) < 0.95) return false
  if (distanceToSegment(start, wall.start, wall.end) > DUPLICATE_DISTANCE) return false
  if (distanceToSegment(end, wall.start, wall.end) > DUPLICATE_DISTANCE) return false
  return Math.min(segmentLength(wall.start, wall.end), segmentLength(start, end)) >= MIN_FEATURE_SIZE
}

function roomsConflict(position: Point2, width: number, depth: number, corners: readonly Point2[]): boolean {
  const minX = Math.min(...corners.map((point) => point[0]))
  const maxX = Math.max(...corners.map((point) => point[0]))
  const minZ = Math.min(...corners.map((point) => point[1]))
  const maxZ = Math.max(...corners.map((point) => point[1]))
  const left = Math.max(position[0] - width / 2, minX)
  const right = Math.min(position[0] + width / 2, maxX)
  const bottom = Math.max(position[1] - depth / 2, minZ)
  const top = Math.min(position[1] + depth / 2, maxZ)
  const overlap = Math.max(0, right - left) * Math.max(0, top - bottom)
  const smaller = Math.min(width * depth, (maxX - minX) * (maxZ - minZ))
  return smaller > 0 && overlap / smaller > 0.6
}

function directionDot(a0: Point2, a1: Point2, b0: Point2, b1: Point2): number {
  const ax = a1[0] - a0[0]
  const az = a1[1] - a0[1]
  const bx = b1[0] - b0[0]
  const bz = b1[1] - b0[1]
  const denom = Math.hypot(ax, az) * Math.hypot(bx, bz)
  if (denom === 0) return 0
  return Math.abs(ax * bx + az * bz) / denom
}

function distanceToSegment(point: Point2, start: Point2, end: Point2): number {
  const dx = end[0] - start[0]
  const dz = end[1] - start[1]
  const lengthSq = dx * dx + dz * dz
  if (lengthSq === 0) return Math.hypot(point[0] - start[0], point[1] - start[1])
  const t = Math.min(1, Math.max(0, ((point[0] - start[0]) * dx + (point[1] - start[1]) * dz) / lengthSq))
  return Math.hypot(point[0] - (start[0] + dx * t), point[1] - (start[1] + dz * t))
}

function segmentLength(start: Point2, end: Point2): number {
  return Math.hypot(end[0] - start[0], end[1] - start[1])
}

function pointInPolygon(point: Point2, corners: readonly Point2[]): boolean {
  let inside = false
  for (let index = 0, previous = corners.length - 1; index < corners.length; previous = index, index += 1) {
    const current = corners[index]
    const prior = corners[previous]
    if (!current || !prior) continue
    const crosses = (current[1] > point[1]) !== (prior[1] > point[1])
    const x = ((prior[0] - current[0]) * (point[1] - current[1])) / (prior[1] - current[1] || 1) + current[0]
    if (crosses && point[0] < x) inside = !inside
  }
  return inside
}
