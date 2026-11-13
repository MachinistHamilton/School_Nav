import type { DetectionProposal, DetectionResult, DetectionSource, FloorPlanDetector } from './types'

const MAX_SIDE = 512
const MAX_WALLS = 40
const INK_CUTOFF = 150
const MAX_THICKNESS = 5
const MIN_CONTRAST = 0.8

interface PreparedImage {
  ink: Uint8Array
  width: number
  height: number
  /** Original pixels per processed pixel. */
  scale: number
  reduced: boolean
  contrast: number
}

interface Segment {
  axis: 'horizontal' | 'vertical'
  x0: number
  x1: number
  y0: number
  y1: number
  confidence: number
}

/**
 * Local detector for clear, high-contrast drawings.
 * It looks for dark axis-aligned lines and rectangles those lines enclose.
 * It does not read doors, stairs, entrances, corridors, or symbols.
 */
export const localImageDetector: FloorPlanDetector = {
  id: 'local-image',
  detect(source, signal) {
    if (signal?.aborted) return Promise.resolve(emptyResult('Detection was cancelled.'))
    if (source.width < 8 || source.height < 8 || source.rgba.length < source.width * source.height * 4) {
      return Promise.resolve(emptyResult('The image is too small or incomplete to detect features.'))
    }
    const prepared = prepare(source)
    if (prepared.contrast < 12) return Promise.resolve(emptyResult('The image has too little contrast to separate lines from the background.'))
    const segments = extractSegments(prepared)
    const rooms = extractRooms(segments, prepared)
    const proposals = [...segmentsToProposals(segments, prepared), ...rooms]
    const warnings = [
      'Detection looks for dark, straight, high-contrast lines. It does not understand floor-plan symbols.',
      'Doors, stairs, entrances, and corridors are not detected. Add those manually.',
    ]
    if (prepared.reduced) warnings.push('The image was reduced before detection, so thin lines may be missed.')
    if (segments.length === 0) warnings.push('No confident wall segments were found.')
    else if (rooms.length === 0) warnings.push('No enclosed rectangular rooms were confident enough to suggest.')
    return Promise.resolve({ detectorId: localImageDetector.id, proposals, warnings })
  },
}

function emptyResult(warning: string): DetectionResult {
  return {
    detectorId: localImageDetector.id,
    proposals: [],
    warnings: [warning, 'Doors, stairs, entrances, and corridors are not detected. Add those manually.'],
  }
}

function prepare(source: DetectionSource): PreparedImage {
  const longest = Math.max(source.width, source.height)
  const sample = longest > MAX_SIDE ? MAX_SIDE / longest : 1
  const width = Math.max(1, Math.round(source.width * sample))
  const height = Math.max(1, Math.round(source.height * sample))
  const gray = new Uint8Array(width * height)
  for (let y = 0; y < height; y += 1) {
    const sourceY = Math.min(source.height - 1, Math.floor(y / sample))
    for (let x = 0; x < width; x += 1) {
      const sourceX = Math.min(source.width - 1, Math.floor(x / sample))
      const index = (sourceY * source.width + sourceX) * 4
      const red = source.rgba[index] ?? 255
      const green = source.rgba[index + 1] ?? 255
      const blue = source.rgba[index + 2] ?? 255
      gray[y * width + x] = Math.round(red * 0.299 + green * 0.587 + blue * 0.114)
    }
  }
  const stretched = stretch(gray)
  const ink = new Uint8Array(stretched.values.length)
  for (let index = 0; index < stretched.values.length; index += 1) ink[index] = stretched.values[index] < INK_CUTOFF ? 1 : 0
  return { ink, width, height, scale: 1 / sample, reduced: sample < 1, contrast: stretched.contrast }
}

function stretch(gray: Uint8Array): { values: Uint8Array; contrast: number } {
  const histogram = new Uint32Array(256)
  for (const value of gray) histogram[value] += 1
  const total = gray.length
  let low = 0
  let seen = 0
  while (low < 255 && seen < total * 0.02) {
    seen += histogram[low] ?? 0
    low += 1
  }
  let high = 255
  seen = 0
  while (high > 0 && seen < total * 0.02) {
    seen += histogram[high] ?? 0
    high -= 1
  }
  if (high - low < 12) return { values: gray, contrast: high - low }
  const values = new Uint8Array(gray.length)
  const span = high - low
  for (let index = 0; index < gray.length; index += 1) {
    values[index] = Math.max(0, Math.min(255, Math.round((((gray[index] ?? 0) - low) * 255) / span)))
  }
  return { values, contrast: span }
}

function extractSegments(image: PreparedImage): Segment[] {
  const minLength = Math.max(12, Math.round(Math.min(image.width, image.height) * 0.08))
  const hRuns = horizontalRuns(image, minLength)
  const vRuns = verticalRuns(image, minLength)
  const horizontal = bandsToSegments(clusterRuns(hRuns, 0.65), 'horizontal', image)
  const vertical = bandsToSegments(clusterRuns(vRuns, 0.65), 'vertical', image)
  return [...horizontal, ...vertical]
    .sort((left, right) => segmentLength(right) - segmentLength(left))
      .filter((segment, index, all) => all.findIndex((other) => other === segment || overlaps(segment, other)) === index)
    .slice(0, MAX_WALLS)
}

function horizontalRuns(image: PreparedImage, minLength: number): Array<{ a: number; b: number; fixed: number }> {
  const runs = []
  for (let y = 0; y < image.height; y += 1) {
    let x = 0
    while (x < image.width) {
      if (!image.ink[y * image.width + x]) {
        x += 1
        continue
      }
      const start = x
      while (x < image.width && image.ink[y * image.width + x]) x += 1
      if (x - start >= minLength) runs.push({ a: start, b: x - 1, fixed: y })
    }
  }
  return runs
}

function verticalRuns(image: PreparedImage, minLength: number): Array<{ a: number; b: number; fixed: number }> {
  const runs = []
  for (let x = 0; x < image.width; x += 1) {
    let y = 0
    while (y < image.height) {
      if (!image.ink[y * image.width + x]) {
        y += 1
        continue
      }
      const start = y
      while (y < image.height && image.ink[y * image.width + x]) y += 1
      if (y - start >= minLength) runs.push({ a: start, b: y - 1, fixed: x })
    }
  }
  return runs
}

function clusterRuns(runs: Array<{ a: number; b: number; fixed: number }>, overlapRatio: number) {
  const used = new Set<number>()
  const groups = []
  for (let index = 0; index < runs.length; index += 1) {
    if (used.has(index)) continue
    const group = [runs[index]]
    used.add(index)
    let grew = true
    while (grew) {
      grew = false
      for (let other = 0; other < runs.length; other += 1) {
        if (used.has(other)) continue
        const candidate = runs[other]
        if (group.some((item) => Math.abs(item.fixed - candidate.fixed) <= MAX_THICKNESS && overlapRatioOf(item, candidate) >= overlapRatio)) {
          group.push(candidate)
          used.add(other)
          grew = true
        }
      }
    }
    groups.push(group)
  }
  return groups
}

function bandsToSegments(groups: Array<Array<{ a: number; b: number; fixed: number }>>, axis: Segment['axis'], image: PreparedImage): Segment[] {
  const segments: Segment[] = []
  for (const group of groups) {
    const along0 = Math.min(...group.map((run) => run.a))
    const along1 = Math.max(...group.map((run) => run.b))
    const fixedValues = group.map((run) => run.fixed)
    const fixed0 = Math.min(...fixedValues)
    const fixed1 = Math.max(...fixedValues)
    if (fixed1 - fixed0 > MAX_THICKNESS) continue
    const fixed = (fixed0 + fixed1) / 2
    const length = along1 - along0 + 1
    const contrast = edgeContrast(image, axis, along0, along1, fixed0, fixed1)
    if (contrast < MIN_CONTRAST) continue
    const confidence = Math.min(0.92, 0.42 + Math.min(0.35, length / Math.max(image.width, image.height)) + contrast * 0.15)
    const segment = axis === 'horizontal'
      ? { axis, x0: along0, x1: along1, y0: fixed, y1: fixed, confidence }
      : { axis, x0: fixed, x1: fixed, y0: along0, y1: along1, confidence }
    segments.push(segment)
  }
  return segments
}

function edgeContrast(image: PreparedImage, axis: Segment['axis'], along0: number, along1: number, fixed0: number, fixed1: number): number {
  let light = 0
  let sampled = 0
  const samples = Math.min(24, along1 - along0 + 1)
  for (let step = 0; step < samples; step += 1) {
    const along = Math.round(along0 + ((along1 - along0) * step) / Math.max(1, samples - 1))
    const outside = axis === 'horizontal'
      ? [[along, fixed0 - 3], [along, fixed1 + 3]]
      : [[fixed0 - 3, along], [fixed1 + 3, along]]
    for (const point of outside) {
      const x = point[0] ?? 0
      const y = point[1] ?? 0
      if (x < 0 || y < 0 || x >= image.width || y >= image.height) continue
      sampled += 1
      if (!image.ink[y * image.width + x]) light += 1
    }
  }
  return sampled === 0 ? 0 : light / sampled
}

function extractRooms(segments: Segment[], image: PreparedImage): DetectionProposal[] {
  const horizontal = segments.filter((segment) => segment.axis === 'horizontal')
  const vertical = segments.filter((segment) => segment.axis === 'vertical')
  const minSide = Math.max(16, Math.round(Math.min(image.width, image.height) * 0.1))
  const gap = 6
  const rooms: DetectionProposal[] = []
  for (const top of horizontal) {
    for (const bottom of horizontal) {
      if (bottom.y0 < top.y0 + minSide) continue
      for (const left of vertical) {
        for (const right of vertical) {
          if (right.x0 < left.x0 + minSide) continue
          if (!covers(left.y0, left.y1, top.y0, bottom.y0, gap)) continue
          if (!covers(right.y0, right.y1, top.y0, bottom.y0, gap)) continue
          if (!covers(top.x0, top.x1, left.x0, right.x0, gap)) continue
          if (!covers(bottom.x0, bottom.x1, left.x0, right.x0, gap)) continue
          if (Math.abs(top.x0 - left.x0) > gap || Math.abs(top.x1 - right.x0) > gap) continue
          if (Math.abs(bottom.x0 - left.x0) > gap || Math.abs(bottom.x1 - right.x0) > gap) continue
          const confidence = Math.min(0.9, (top.confidence + bottom.confidence + left.confidence + right.confidence) / 4)
          rooms.push({
            id: `proposal-room-${rooms.length + 1}`,
            kind: 'room',
            confidence,
            warnings: ['Room bounds follow detected wall centerlines and may need correction.'],
            pixels: {
              corners: [
                toOriginal(left.x0, top.y0, image.scale),
                toOriginal(right.x0, top.y0, image.scale),
                toOriginal(right.x0, bottom.y0, image.scale),
                toOriginal(left.x0, bottom.y0, image.scale),
              ],
            },
          })
        }
      }
    }
  }
  return rooms.filter((room, index) => rooms.findIndex((other) => sameRoom(room, other)) === index)
}

function segmentsToProposals(segments: Segment[], image: PreparedImage): DetectionProposal[] {
  return segments.map((segment, index) => ({
    id: `proposal-wall-${index + 1}`,
    kind: 'wall',
    confidence: segment.confidence,
    warnings: ['Detected walls are marked as partitions until you change them.'],
    pixels: {
      start: toOriginal(segment.x0, segment.y0, image.scale),
      end: toOriginal(segment.x1, segment.y1, image.scale),
    },
  }))
}

function toOriginal(x: number, y: number, scale: number) {
  return { x: x * scale, y: y * scale }
}

function covers(start: number, end: number, from: number, to: number, gap: number): boolean {
  return start <= from + gap && end >= to - gap
}

function sameRoom(left: DetectionProposal, right: DetectionProposal): boolean {
  const a = left.pixels.corners ?? []
  const b = right.pixels.corners ?? []
  if (a.length < 4 || b.length < 4) return false
  return Math.hypot((a[0]?.x ?? 0) - (b[0]?.x ?? 0), (a[0]?.y ?? 0) - (b[0]?.y ?? 0)) < 4
    && Math.hypot((a[2]?.x ?? 0) - (b[2]?.x ?? 0), (a[2]?.y ?? 0) - (b[2]?.y ?? 0)) < 4
}

function segmentLength(segment: Segment): number {
  return Math.hypot(segment.x1 - segment.x0, segment.y1 - segment.y0)
}

function overlaps(left: Segment, right: Segment): boolean {
  if (left === right || left.axis !== right.axis) return false
  if (left.axis === 'horizontal') {
    if (Math.abs(left.y0 - right.y0) > 2) return false
    return overlapRatioOf({ a: left.x0, b: left.x1 }, { a: right.x0, b: right.x1 }) > 0.8
  }
  if (Math.abs(left.x0 - right.x0) > 2) return false
  return overlapRatioOf({ a: left.y0, b: left.y1 }, { a: right.y0, b: right.y1 }) > 0.8
}

function overlapRatioOf(left: { a: number; b: number }, right: { a: number; b: number }): number {
  const overlap = Math.min(left.b, right.b) - Math.max(left.a, right.a) + 1
  const shorter = Math.min(left.b - left.a, right.b - right.a) + 1
  return shorter <= 0 ? 0 : overlap / shorter
}
