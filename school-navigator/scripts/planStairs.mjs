// Finds stair flights on the plan sheets. Each flight is drawn as a run of thin, evenly spaced
// parallel tread lines (about 4 pt apart); a stair core is one or more flights next to each other.
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { multiply, pathRings } from './planVectors.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))

async function strokeSegments(id) {
  const pdf = await getDocument({ data: new Uint8Array(await readFile(`${root}public/campus-plans/${id}.pdf`)), useSystemFonts: false }).promise
  const page = await pdf.getPage(1)
  const ops = await page.getOperatorList()
  let matrix = page.getViewport({ scale: 1 }).transform
  const stack = []
  const strokes = new Set([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke])
  const fills = new Set([OPS.fill, OPS.eoFill])
  const segments = []
  for (let i = 0; i < ops.fnArray.length; i++) {
    const op = ops.fnArray[i], args = ops.argsArray[i]
    if (op === OPS.save) stack.push(matrix)
    else if (op === OPS.restore) matrix = stack.pop()
    else if (op === OPS.transform) matrix = multiply(matrix, args)
    else if (op === OPS.constructPath && strokes.has(args[0])) {
      for (const ring of pathRings(args[1][0], matrix, 2, false)) for (let k = 1; k < ring.length; k++) segments.push([ring[k - 1], ring[k]])
    } else if (op === OPS.constructPath && fills.has(args[0])) {
      // Some sheets draw each tread as a hairline filled rectangle instead of a stroked line.
      for (const ring of pathRings(args[1][0], matrix, 4, true)) {
        if (ring.length > 5) continue
        const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1])
        const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
        if (Math.min(x1 - x0, y1 - y0) > 3 || Math.max(x1 - x0, y1 - y0) < 3 * Math.min(x1 - x0, y1 - y0)) continue
        if (x1 - x0 < y1 - y0) segments.push([[(x0 + x1) / 2, y0], [(x0 + x1) / 2, y1]])
        else segments.push([[x0, (y0 + y1) / 2], [x1, (y0 + y1) / 2]])
      }
    }
  }
  return segments
}

function flightsIn(segments) {
  // Tread lines: axis-aligned, 8-40 pt long.
  const treads = []
  for (const [a, b] of segments) {
    const dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]), length = Math.max(dx, dy)
    if (length < 5 || length > 45 || Math.min(dx, dy) > .4) continue
    const vertical = dx < dy
    treads.push({ vertical, at: vertical ? (a[0] + b[0]) / 2 : (a[1] + b[1]) / 2,
      from: vertical ? Math.min(a[1], b[1]) : Math.min(a[0], b[0]), to: vertical ? Math.max(a[1], b[1]) : Math.max(a[0], b[0]), length })
  }
  const parent = treads.map((_, i) => i)
  const find = (i) => parent[i] === i ? i : (parent[i] = find(parent[i]))
  for (let i = 0; i < treads.length; i++) for (let j = i + 1; j < treads.length; j++) {
    const a = treads[i], b = treads[j]
    if (a.vertical !== b.vertical || Math.abs(a.at - b.at) > 12 || Math.abs(a.length - b.length) > 3) continue
    if (Math.abs(a.from - b.from) > 3 || Math.abs(a.to - b.to) > 3) continue
    parent[find(i)] = find(j)
  }
  const groups = new Map()
  treads.forEach((tread, i) => groups.set(find(i), [...groups.get(find(i)) ?? [], tread]))
  const flights = []
  for (const group of groups.values()) {
    const positions = [...new Set(group.map((t) => Math.round(t.at * 4) / 4))].sort((a, b) => a - b)
    if (positions.length < 5) continue
    const gaps = positions.slice(1).map((p, i) => p - positions[i]).filter((gap) => gap < 8).sort((a, b) => a - b)
    if (gaps.length < 4 || gaps[Math.floor(gaps.length / 2)] < 1.2) continue
    const vertical = group[0].vertical
    const across = [Math.min(...group.map((t) => t.at)), Math.max(...group.map((t) => t.at))]
    const along = [Math.min(...group.map((t) => t.from)), Math.max(...group.map((t) => t.to))]
    flights.push({ box: vertical ? [across[0], along[0], across[1], along[1]] : [along[0], across[0], along[1], across[1]], runAxis: vertical ? 0 : 1, treads: positions.length, gap: gaps[Math.floor(gaps.length / 2)] })
  }
  return flights
}

function cores(flights) {
  const pad = 9
  const parent = flights.map((_, i) => i)
  const find = (i) => parent[i] === i ? i : (parent[i] = find(parent[i]))
  for (let i = 0; i < flights.length; i++) for (let j = i + 1; j < flights.length; j++) {
    const a = flights[i].box, b = flights[j].box
    if (a[0] - pad <= b[2] && b[0] - pad <= a[2] && a[1] - pad <= b[3] && b[1] - pad <= a[3]) parent[find(i)] = find(j)
  }
  const merged = new Map()
  flights.forEach((flight, i) => merged.set(find(i), [...merged.get(find(i)) ?? [], flight]))
  return [...merged.values()].map((group) => {
    const box = [Math.min(...group.map((f) => f.box[0])), Math.min(...group.map((f) => f.box[1])), Math.max(...group.map((f) => f.box[2])), Math.max(...group.map((f) => f.box[3]))]
    return { box, runAxis: group[0].runAxis, flights: group.length, treads: group.reduce((sum, f) => sum + f.treads, 0), gap: median(group.map((f) => f.gap)) }
  })
}

const isStairIcon = (parts) => parts.length === 3 && parts[0] === 21 && parts[2] === 65
const isLiftIcon = (parts) => parts.length === 8 && parts[0] === 10 && parts[2] === 69 && parts[4] === 109

// Round blue symbol badges: a stair badge and a lift badge each carry a distinct white glyph.
async function icons(id) {
  const pdf = await getDocument({ data: new Uint8Array(await readFile(`${root}public/campus-plans/${id}.pdf`)), useSystemFonts: false }).promise
  const page = await pdf.getPage(1)
  const ops = await page.getOperatorList()
  let matrix = page.getViewport({ scale: 1 }).transform, color = '#000000'
  const stack = []
  const paints = new Set([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke])
  const found = []
  let current = null
  for (let i = 0; i < ops.fnArray.length; i++) {
    const op = ops.fnArray[i], args = ops.argsArray[i]
    if (op === OPS.save) stack.push({ matrix, color })
    else if (op === OPS.restore) ({ matrix, color } = stack.pop())
    else if (op === OPS.transform) matrix = multiply(matrix, args)
    else if (op === OPS.setFillRGBColor) color = args[0]
    else if (op === OPS.constructPath && paints.has(args[0])) {
      for (const ring of pathRings(args[1][0], matrix, 3, true)) {
        const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1])
        const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
        const w = box[2] - box[0], h = box[3] - box[1]
        if (color === '#005d9b' && ring.length >= 60 && w > 6 && w < 45 && Math.abs(w - h) < 2.5) { current = { box, parts: [] }; found.push(current) }
        else if (current && color === '#ffffff' && box[0] >= current.box[0] - 1 && box[2] <= current.box[2] + 1 && box[1] >= current.box[1] - 1 && box[3] <= current.box[3] + 1) current.parts.push(ring.length)
      }
    }
  }
  return found
}

const near = (box, p, pad) => p[0] >= box[0] - pad && p[0] <= box[2] + pad && p[1] >= box[1] - pad && p[1] <= box[3] + pad
const unite = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]
const median = (values) => { const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b); return sorted.length ? sorted[Math.floor(sorted.length / 2)] : undefined }

// Stairs and lifts per level: a stair is its badge plus the tread runs next to it; stairs drawn
// without a badge are kept when they have enough treads to be sure.
export async function detectVertical(id, floors) {
  const [segments, badges] = [await strokeSegments(id), await icons(id)]
  const result = {}
  for (const floor of floors) {
    const [x, y, w, h] = floor.crop
    const inside = (p, pad = 5) => p[0] >= x - pad && p[0] <= x + w + pad && p[1] >= y - pad && p[1] <= y + h + pad
    const runs = cores(flightsIn(segments.filter(([a, b]) => inside(a) && inside(b))))
    const here = badges.filter((badge) => inside([(badge.box[0] + badge.box[2]) / 2, (badge.box[1] + badge.box[3]) / 2], 0))
    const stairs = [], lifts = []
    const used = new Set()
    for (const badge of here) {
      const centre = [(badge.box[0] + badge.box[2]) / 2, (badge.box[1] + badge.box[3]) / 2]
      if (isLiftIcon(badge.parts)) { lifts.push({ c: centre }); continue }
      if (!isStairIcon(badge.parts)) continue
      let box = badge.box.slice()
      const gaps = []
      runs.forEach((run, i) => { if (!used.has(i) && near(run.box, centre, 28)) { used.add(i); box = unite(box, run.box); gaps.push(run.gap) } })
      stairs.push({ c: [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2], box, gap: median(gaps) })
    }
    runs.forEach((run, i) => {
      if (used.has(i) || run.treads < 8 || stairs.some((stair) => near(stair.box, [(run.box[0] + run.box[2]) / 2, (run.box[1] + run.box[3]) / 2], 30))) return
      stairs.push({ c: [(run.box[0] + run.box[2]) / 2, (run.box[1] + run.box[3]) / 2], box: run.box, gap: run.gap })
    })
    // The spacing of stair treads is the same everywhere (a few tens of centimetres), so its size on
    // the sheet says how large the sheet draws this floor.
    result[floor.level] = { stairs, lifts, unit: median(stairs.map((stair) => stair.gap)) }
  }
  return result
}
