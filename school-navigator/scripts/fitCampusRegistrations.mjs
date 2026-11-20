// Fits each building's ground-floor plan to its OpenStreetMap footprint.
// Usage: node scripts/fitCampusRegistrations.mjs
// The plan "plate" (all room and circulation shapes on Level 1) is rotated, scaled and
// translated to maximise overlap with the footprint. Output: per-building similarity
// transforms from plan points to Web Mercator metres (y positive south, like the plan).
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const R = 6378137
const mercator = ([lon, lat]) => [lon * Math.PI / 180 * R, -Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) * R]
const geography = JSON.parse(await readFile(`${root}src/campus/barrieGeography.json`, 'utf8'))

function area(ring) {
  return Math.abs(ring.reduce((sum, p, i) => { const n = ring[(i + 1) % ring.length]; return sum + p[0] * n[1] - n[0] * p[1] }, 0) / 2)
}

// Scanline-fill rings into a boolean grid in plan space (cell points square).
function plateMask(rings, cell) {
  const xs = rings.flat().map((p) => p[0]), ys = rings.flat().map((p) => p[1])
  const minX = Math.min(...xs), minY = Math.min(...ys)
  const width = Math.ceil((Math.max(...xs) - minX) / cell) + 1, height = Math.ceil((Math.max(...ys) - minY) / cell) + 1
  const grid = new Uint8Array(width * height)
  for (const ring of rings) {
    for (let row = 0; row < height; row++) {
      const y = minY + (row + .5) * cell
      const hits = []
      for (let i = 0; i < ring.length; i++) {
        const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length]
        if ((ay <= y) !== (by <= y)) hits.push(ax + (y - ay) / (by - ay) * (bx - ax))
      }
      hits.sort((a, b) => a - b)
      for (let h = 0; h + 1 < hits.length; h += 2) {
        for (let col = Math.max(0, Math.ceil((hits[h] - minX) / cell - .5)); col <= Math.min(width - 1, Math.floor((hits[h + 1] - minX) / cell - .5)); col++) grid[row * width + col] = 1
      }
    }
  }
  let filled = 0
  for (const v of grid) filled += v
  return { grid, width, height, minX, minY, cell, area: filled * cell * cell }
}

function insideRing(point, ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    if ((ring[i][1] > point[1]) !== (ring[j][1] > point[1])
      && point[0] < (ring[j][0] - ring[i][0]) * (point[1] - ring[i][1]) / (ring[j][1] - ring[i][1]) + ring[i][0]) inside = !inside
  }
  return inside
}

// Transform: x' = s(cos t * x - sin t * y) + tx ; y' = s(sin t * x + cos t * y) + ty  (no reflection)
function evaluate(mask, footprintPoints, footprintArea, t) {
  const cos = Math.cos(t.theta) * t.scale, sin = Math.sin(t.theta) * t.scale
  const det = cos * cos + sin * sin
  let both = 0
  for (const [fx, fy] of footprintPoints) {
    const dx = fx - t.tx, dy = fy - t.ty
    const px = (cos * dx + sin * dy) / det, py = (-sin * dx + cos * dy) / det
    const col = Math.floor((px - mask.minX) / mask.cell), row = Math.floor((py - mask.minY) / mask.cell)
    if (col >= 0 && row >= 0 && col < mask.width && row < mask.height && mask.grid[row * mask.width + col]) both++
  }
  const intersection = both * footprintPoints.step ** 2
  const plateArea = mask.area * t.scale ** 2
  return intersection / (plateArea + footprintArea - intersection)
}

function fit(plateRings, footprintRings, doors = [], rectilinear = false) {
  const mask = plateMask(plateRings, 2)
  const outlines = footprintRings.map((ring) => ring.map(mercator))
  const footprintArea = outlines.reduce((sum, ring) => sum + area(ring), 0)
  const all = outlines.flat()
  const minX = Math.min(...all.map((p) => p[0])), maxX = Math.max(...all.map((p) => p[0]))
  const minY = Math.min(...all.map((p) => p[1])), maxY = Math.max(...all.map((p) => p[1]))
  const step = 1.2
  const points = []
  for (let x = minX; x <= maxX; x += step) for (let y = minY; y <= maxY; y += step) {
    if (outlines.some((ring) => insideRing([x, y], ring))) points.push([x, y])
  }
  points.step = step
  const centroid = (list) => [list.reduce((s, p) => s + p[0], 0) / list.length, list.reduce((s, p) => s + p[1], 0) / list.length]
  const fpCentre = centroid(points)
  // Centroid of the plate in plan space.
  let cx = 0, cy = 0, count = 0
  for (let row = 0; row < mask.height; row++) for (let col = 0; col < mask.width; col++) if (mask.grid[row * mask.width + col]) {
    cx += mask.minX + (col + .5) * mask.cell; cy += mask.minY + (row + .5) * mask.cell; count++
  }
  cx /= count; cy /= count
  const baseScale = Math.sqrt(footprintArea / mask.area)
  const place = (theta, scale) => {
    const cos = Math.cos(theta) * scale, sin = Math.sin(theta) * scale
    return { theta, scale, tx: fpCentre[0] - (cos * cx - sin * cy), ty: fpCentre[1] - (sin * cx + cos * cy) }
  }
  let best = null
  const refined = []
  const candidates = []
  for (let degrees = 0; degrees < 360; degrees += 2) for (const factor of [.8, .9, 1, 1.1, 1.25]) {
    const t = place(degrees * Math.PI / 180, baseScale * factor)
    candidates.push({ t, iou: evaluate(mask, points, footprintArea, t) })
  }
  candidates.sort((a, b) => b.iou - a.iou)
  // Refine the strongest few candidates with a shrinking pattern search.
  for (const { t: start } of candidates.slice(0, 12)) {
    let t = { ...start }, iou = evaluate(mask, points, footprintArea, t)
    for (let step = 4, rotation = .03; step > .15; step *= .6, rotation *= .6) {
      let improved = true
      while (improved) {
        improved = false
        for (const move of [[step, 0, 0, 0], [-step, 0, 0, 0], [0, step, 0, 0], [0, -step, 0, 0], [0, 0, rotation, 0], [0, 0, -rotation, 0],
          [0, 0, 0, 1 + step / 120], [0, 0, 0, 1 - step / 120]]) {
          const next = { tx: t.tx + move[0], ty: t.ty + move[1], theta: t.theta + move[2], scale: move[3] ? t.scale * move[3] : t.scale }
          const value = evaluate(mask, points, footprintArea, next)
          if (value > iou + 1e-6) { t = next; iou = value; improved = true }
        }
      }
    }
    if (!best || iou > best.iou) best = { t, iou }
    refined.push({ t, iou })
  }
  // Several placements can overlap the footprint almost equally (a symmetric plate, or a footprint that omits
  // a wing). Doors that the plan draws on its outer wall must sit on the footprint's edge; break ties with that.
  const edgeGap = (list, point) => {
    let near = Infinity
    for (const ring of outlines) for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dy = b[1] - a[1], length = dx * dx + dy * dy
      const u = length ? Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / length)) : 0
      near = Math.min(near, Math.hypot(a[0] + dx * u - point[0], a[1] + dy * u - point[1]))
    }
    return near
  }
  const rank = (candidate) => {
    if (!doors.length) return candidate.iou
    const cos = Math.cos(candidate.t.theta) * candidate.t.scale, sin = Math.sin(candidate.t.theta) * candidate.t.scale
    const cost = doors.reduce((sum, [x, y]) => sum + Math.min(edgeGap(outlines, [cos * x - sin * y + candidate.t.tx, sin * x + cos * y + candidate.t.ty]) * .714, 12), 0) / doors.length
    return candidate.iou - .012 * cost
  }
  // When no placement overlaps the footprint well, the footprint may be wrong or incomplete (OpenStreetMap's K
  // is). A rectilinear plan then belongs on the campus street grid, so try the grid headings as well.
  const grid = [0, 1, 2, 3].map((k) => (8 + 90 * k) * Math.PI / 180)
  const refine = (start) => {
    let t = { ...start }, iou = evaluate(mask, points, footprintArea, t)
    for (let step = 4, rotation = .03; step > .15; step *= .6, rotation *= .6) {
      let improved = true
      while (improved) {
        improved = false
        for (const move of [[step, 0, 0, 0], [-step, 0, 0, 0], [0, step, 0, 0], [0, -step, 0, 0], [0, 0, rotation, 0], [0, 0, -rotation, 0],
          [0, 0, 0, 1 + step / 120], [0, 0, 0, 1 - step / 120]]) {
          const next = { tx: t.tx + move[0], ty: t.ty + move[1], theta: t.theta + move[2], scale: move[3] ? t.scale * move[3] : t.scale }
          const value = evaluate(mask, points, footprintArea, next)
          if (value > iou + 1e-6) { t = next; iou = value; improved = true }
        }
      }
    }
    return { t, iou }
  }
  if (rectilinear && refined.every((c) => c.iou < .75)) {
    for (const theta of grid) for (const factor of [.85, 1, 1.15]) {
      const found = refine(place(theta, baseScale * factor))
      // Keep the heading close to the grid: this search exists to test that heading, not to wander off it.
      const off = Math.abs((((found.t.theta - theta) * 180 / Math.PI) + 540) % 360 - 180)
      if (off < 6) refined.push({ ...found, grid: true })
    }
  }
  refined.sort((p, q) => rank(q) - rank(p))
  if (process.env.DEBUG) console.log(refined.slice(0, 5).map((c) => `    iou ${c.iou.toFixed(3)} rank ${rank(c).toFixed(3)} rot ${((c.t.theta * 180 / Math.PI) % 360 + 360) % 360 | 0}`).join('\n'))
  if (refined.length) best = refined[0]
  const second = candidates.find(({ t }) => Math.abs(((t.theta - best.t.theta + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < Math.PI - .35)
  return { ...best, runnerUp: second ? evaluate(mask, points, footprintArea, second.t) : 0, plateArea: mask.area, footprintArea }
}

const result = {}
// Entrances come from scripts/buildCampusIndoor.mjs, which works in plan space and does not need this fit: run it first.
const indoorData = JSON.parse(await readFile(`${root}src/campus/interiors/campusIndoor.json`, 'utf8'))
for (const id of ['A', 'C', 'D', 'E', 'F', 'H', 'J', 'K', 'M', 'N']) {
  const plan = JSON.parse(await readFile(`${root}public/campus-plans/${id}.json`, 'utf8'))
  const floor = plan.floors.find((item) => item.level === 1)
  // Icons are tiny; rooms and circulation make up the plate.
  const rings = floor.shapes.flatMap((shape) => shape.rings).filter((ring) => area(ring) > 60)
  const footprints = geography.features.filter((feature) => feature.campusId === id).map((feature) => feature.ring)
  const doors = (indoorData[id]?.['1']?.entrances ?? []).map((entrance) => entrance.p)
  // Most of the plan's wall length runs along its own page axes (K, unlike the diagonal C).
  let axis = 0, wall = 0
  for (const ring of rings) for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy)
    wall += length
    const angle = Math.abs(Math.atan2(dy, dx) * 180 / Math.PI) % 90
    if (Math.min(angle, 90 - angle) < 3) axis += length
  }
  const { t, iou, runnerUp, plateArea, footprintArea } = fit(rings, footprints, doors, axis / wall > .7)
  const degrees = ((t.theta * 180 / Math.PI) % 360 + 360) % 360
  result[id] = {
    // x' = a*x - b*y + tx ; y' = b*x + a*y + ty
    a: +(t.scale * Math.cos(t.theta)).toFixed(6), b: +(t.scale * Math.sin(t.theta)).toFixed(6), tx: +t.tx.toFixed(2), ty: +t.ty.toFixed(2),
    metricsPlan: { iou: +iou.toFixed(3), runnerUpIou: +runnerUp.toFixed(3), rotationDegrees: +degrees.toFixed(1),
      mercatorMetresPerPoint: +t.scale.toFixed(4), plateOverFootprint: +(plateArea * t.scale ** 2 / footprintArea).toFixed(2) },
  }
  console.log(id, JSON.stringify(result[id].metricsPlan))
}
await writeFile(`${root}src/campus/interiors/campusRegistrations.json`, `${JSON.stringify(result, null, 1)}\n`)
