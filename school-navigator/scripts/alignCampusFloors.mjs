// Aligns each floor plan of a building to the floor below it (Level 1 is the reference).
// Floors of one building share a heading, but a sheet may draw a floor at a different scale, so
// each floor gets a scale and a shift. They are found by sliding the floor's footprint over its
// neighbour's (the building shells overlap most when the floors line up) and rewarding stairs and
// lifts that land on each other, with a mild preference for an unchanged scale. The result maps
// each floor's drawing coordinates into the Level 1 drawing: p1 = s * p + t, written to
// src/campus/interiors/floorAlignment.json as [s, tx, ty]. Run after scripts/buildCampusIndoor.mjs.
// Usage: node scripts/alignCampusFloors.mjs   (ONLY=K,M limits buildings)
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const indoor = JSON.parse(await readFile(`${root}src/campus/interiors/campusIndoor.json`, 'utf8'))
const only = process.env.ONLY?.split(',')

// Each layer (the footprint, the rooms) adds one to the cells it covers, so the overlap measure
// rewards both the outline and the room layout lining up.
function rasterise(layers, cell, origin, size) {
  const width = Math.ceil(size[0] / cell), height = Math.ceil(size[1] / cell)
  const cells = new Uint8Array(width * height)
  for (const loops of layers) {
    const covered = new Uint8Array(width * height)
    for (const flat of loops) {
      const ring = []
      for (let i = 0; i < flat.length; i += 2) ring.push([flat[i], flat[i + 1]])
      for (let row = 0; row < height; row++) {
        const y = origin[1] + (row + .5) * cell
        const hits = []
        for (let i = 0; i < ring.length; i++) {
          const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length]
          if ((ay <= y) !== (by <= y)) hits.push(ax + (y - ay) / (by - ay) * (bx - ax))
        }
        hits.sort((a, b) => a - b)
        for (let h = 0; h + 1 < hits.length; h += 2) {
          for (let col = Math.max(0, Math.ceil((hits[h] - origin[0]) / cell - .5)); col <= Math.min(width - 1, Math.floor((hits[h + 1] - origin[0]) / cell - .5)); col++) covered[row * width + col] = 1
        }
      }
    }
    for (let at = 0; at < cells.length; at++) cells[at] += covered[at]
  }
  let count = 0
  for (const cell of cells) count += cell
  return { cells, width, height, count }
}

const bounds = (loops) => {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const flat of loops) for (let i = 0; i < flat.length; i += 2) { minX = Math.min(minX, flat[i]); maxX = Math.max(maxX, flat[i]); minY = Math.min(minY, flat[i + 1]); maxY = Math.max(maxY, flat[i + 1]) }
  return { minX, minY, maxX, maxY }
}
const shafts = (floor) => [...floor.stairs, ...floor.lifts].map((item) => item.c)
// The floor's drawing after scaling about `centre` and shifting.
const place = (loops, centre, scale, shift) => loops.map((flat) => flat.map((v, i) => (v - centre[i % 2]) * scale + centre[i % 2] + shift[i % 2]))
const placePoint = (p, centre, scale, shift) => [(p[0] - centre[0]) * scale + centre[0] + shift[0], (p[1] - centre[1]) * scale + centre[1] + shift[1]]

// Slide `moving` over `reference`; returns every whole-cell shift with its overlap ratio.
function slide(moving, reference, cell, range) {
  const found = []
  const occupied = []
  for (let at = 0; at < moving.cells.length; at++) if (moving.cells[at]) occupied.push([at % moving.width, Math.floor(at / moving.width), moving.cells[at]])
  const steps = Math.ceil(range / cell)
  for (let dy = -steps; dy <= steps; dy++) for (let dx = -steps; dx <= steps; dx++) {
    let overlap = 0
    for (const [c, r, v] of occupied) {
      const rc = c + dx, rr = r + dy
      if (rc >= 0 && rr >= 0 && rc < reference.width && rr < reference.height) overlap += Math.min(v, reference.cells[rr * reference.width + rc])
    }
    const union = moving.count + reference.count - overlap
    found.push({ iou: union ? overlap / union : 0, shift: [dx * cell, dy * cell] })
  }
  return found
}

const result = {}
const report = []
for (const [id, levels] of Object.entries(indoor)) {
  if (only && !only.includes(id)) continue
  const keys = Object.keys(levels).map(Number).sort((a, b) => a - b)
  result[id] = { 1: [1, 0, 0] }
  // Outward from Level 1: each floor against the one nearer to it.
  const order = [...keys.filter((k) => k > 1), ...keys.filter((k) => k < 1).reverse()]
  for (const level of order) {
    const reference = level > 1 ? level - 1 : level + 1
    if (!levels[reference] || !result[id][reference]) continue
    const [floor, base] = [levels[level], levels[reference]]
    // Layers: the building footprint, and its rooms (so a white void or atrium does not outweigh the walls).
    const layersOf = (f) => [f.shapes.shell, f.shapes.rooms.map((room) => room.r)]
    const [a, b] = [floor.shapes.shell, base.shapes.shell]
    if (!a.length || !b.length) continue
    const [layersA, layersB] = [layersOf(floor), layersOf(base)]
    const boxA = bounds(a), boxB = bounds(b)
    const centre = [(boxA.minX + boxA.maxX) / 2, (boxA.minY + boxA.maxY) / 2]
    const extent = Math.max(boxA.maxX - boxA.minX, boxA.maxY - boxA.minY, boxB.maxX - boxB.minX, boxB.maxY - boxB.minY)
    const coarse = extent / 60
    const range = extent * 1.7
    const origin = [Math.min(boxA.minX, boxB.minX) - range * 1.6, Math.min(boxA.minY, boxB.minY) - range * 1.6]
    const size = [Math.max(boxA.maxX, boxB.maxX) + range * 1.6 - origin[0], Math.max(boxA.maxY, boxB.maxY) + range * 1.6 - origin[1]]
    const [sa, sb] = [shafts(floor), shafts(base)]
    const tolerance = extent * .025
    const matches = (scale, shift) => sa.filter((p) => {
      const q = placePoint(p, centre, scale, shift)
      return sb.some((r) => Math.hypot(q[0] - r[0], q[1] - r[1]) <= tolerance)
    }).length
    // Stair treads are a standard depth, so their size on the sheet says how large each floor is drawn.
    // Without that, prefer an unchanged scale.
    const unitScale = floor.unit && base.unit ? base.unit / floor.unit : undefined
    const prior = (scale) => unitScale ? 1.2 * Math.abs(Math.log(scale / unitScale)) : .25 * Math.abs(Math.log(scale))
    const bonus = (matched) => .12 * Math.min(matched, 4)
    const reference0 = rasterise(layersB, coarse, origin, size)
    const pool = []
    const scales = unitScale ? [.88, .94, 1, 1.06, 1.12].map((f) => unitScale * f) : Array.from({ length: 11 }, (_, i) => .8 + i * .05)
    for (const scale of scales) {
      const moving = rasterise(layersA.map((layer) => place(layer, centre, scale, [0, 0])), coarse, origin, size)
      const ranked = slide(moving, reference0, coarse, range).map((entry) => ({ scale, shift: entry.shift, score: entry.iou + bonus(matches(scale, entry.shift)) - prior(scale) }))
        .sort((x, y) => y.score - x.score).slice(0, 40)
      pool.push(...ranked)
    }
    pool.sort((x, y) => y.score - x.score)
    if (process.env.DEBUG) console.log(id, level, pool.slice(0, 5).map((e) => `s${e.scale.toFixed(2)} ${e.shift.map(Math.round)} ${e.score.toFixed(3)} m${matches(e.scale, e.shift)}`).join(' | '), 'check', [-42, 942].join(), matches(1, [-42, 942]))
    const candidates = []
    for (const entry of pool) {
      if (candidates.length >= 8) break
      if (candidates.every((o) => Math.abs(o.scale - entry.scale) > .06 || Math.hypot(o.shift[0] - entry.shift[0], o.shift[1] - entry.shift[1]) > 4 * coarse)) candidates.push(entry)
    }
    // Refine each candidate: finer shifts and scales on a grid covering just the two footprints.
    const fine = coarse / 3
    let best
    for (const candidate of candidates) {
      for (const ds of [-.03, -.015, 0, .015, .03]) for (let fx = -2; fx <= 2; fx++) for (let fy = -2; fy <= 2; fy++) {
        const scale = candidate.scale + ds
        const shift = [candidate.shift[0] + fx * fine, candidate.shift[1] + fy * fine]
        const moved = layersA.map((layer) => place(layer, centre, scale, shift))
        const boxM = bounds(moved[0])
        const o2 = [Math.min(boxM.minX, boxB.minX) - fine, Math.min(boxM.minY, boxB.minY) - fine]
        const s2 = [Math.max(boxM.maxX, boxB.maxX) - o2[0] + 2 * fine, Math.max(boxM.maxY, boxB.maxY) - o2[1] + 2 * fine]
        const m = rasterise(moved, fine, o2, s2), r = rasterise(layersB, fine, o2, s2)
        let overlap = 0
        for (let at = 0; at < m.cells.length; at++) overlap += Math.min(m.cells[at], r.cells[at])
        const iou = overlap / Math.max(1, m.count + r.count - overlap)
        const matched = matches(scale, shift)
        const score = iou + bonus(matched) - prior(scale)
        if (!best || score > best.score) best = { score, iou, matched, scale, shift }
      }
    }
    // p_ref = scale * (p - centre) + centre + shift  =>  p_ref = scale * p + t
    const t = [centre[0] * (1 - best.scale) + best.shift[0], centre[1] * (1 - best.scale) + best.shift[1]]
    const [sr, txr, tyr] = result[id][reference]
    result[id][level] = [Math.round(sr * best.scale * 1e4) / 1e4, Math.round((sr * t[0] + txr) * 10) / 10, Math.round((sr * t[1] + tyr) * 10) / 10]
    report.push({ building: id, level, against: reference, scale: +best.scale.toFixed(3), iou: +best.iou.toFixed(3), shafts: `${best.matched}/${sa.length}` })
  }
}
console.table(report)
if (!only) await writeFile(`${root}src/campus/interiors/floorAlignment.json`, JSON.stringify(result))
