// Derives doorways, entrances and indoor walking paths from the supplied floor plans.
// Usage: node scripts/buildCampusIndoor.mjs   (ONLY=K,M limits buildings; DEBUG=1 logs progress)
//
// The plans are simplified wayfinding sheets: grey = rooms, white = circulation, blue lines =
// walls, small rectangular pockets in a wall = doorways, blue triangles = building entrances.
// Shapes are layered (grey base, white circulation over it, more grey over that), so each floor
// is first painted in drawing order and rooms/circulation are read from the result. Then, per floor:
//   1. each room's doorway is found where its outline meets circulation (a pocket of circulation
//      cut into the room when there is one, else the middle of the longest shared wall),
//   2. entrance arrowheads are read straight from the PDF,
//   3. shortest corridor paths are computed between doorways and entrances, and
//   4. src/campus/interiors/campusIndoor.json and a coverage report are written.
// Everything is derived, not surveyed. F keeps its reviewed hand-built graph.
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { multiply, pathRings, ringArea } from './planVectors.mjs'
import { detectVertical } from './planStairs.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const CELL = 2
const ROOM = 1, CIRCULATION = 2, PARTITION = 3
const buildings = (process.env.ONLY ?? 'A,C,D,E,H,J,K,M,N').split(',')
const directory = JSON.parse(await readFile(`${root}src/campus/interiors/campusRooms.json`, 'utf8'))
const round = (v) => Math.round(v * 10) / 10

function cleanRing(ring) {
  const out = ring.filter((p, i) => !i || Math.hypot(p[0] - ring[i - 1][0], p[1] - ring[i - 1][1]) > .05)
  if (out.length > 1 && Math.hypot(out[0][0] - out.at(-1)[0], out[0][1] - out.at(-1)[1]) < .05) out.pop()
  let changed = true
  while (changed && out.length > 3) {
    changed = false
    for (let i = 0; i < out.length && out.length > 3; i++) {
      const a = out[(i + out.length - 1) % out.length], b = out[i], c = out[(i + 1) % out.length]
      if (Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) < .4) { out.splice(i--, 1); changed = true }
    }
  }
  return out
}

function makeGrid(rings) {
  const all = rings.flat()
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const [x, y] of all) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y) }
  minX -= 12; minY -= 12
  const width = Math.ceil((maxX + 12 - minX) / CELL), height = Math.ceil((maxY + 12 - minY) / CELL)
  return { minX, minY, width, height, cells: new Uint8Array(width * height) }
}
function paint(grid, ring, value) {
  for (let row = 0; row < grid.height; row++) {
    const y = grid.minY + (row + .5) * CELL
    const hits = []
    for (let i = 0; i < ring.length; i++) {
      const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length]
      if ((ay <= y) !== (by <= y)) hits.push(ax + (y - ay) / (by - ay) * (bx - ax))
    }
    hits.sort((a, b) => a - b)
    for (let h = 0; h + 1 < hits.length; h += 2) {
      for (let col = Math.max(0, Math.ceil((hits[h] - grid.minX) / CELL - .5)); col <= Math.min(grid.width - 1, Math.floor((hits[h + 1] - grid.minX) / CELL - .5)); col++) grid.cells[row * grid.width + col] = value
    }
  }
}
const cellOf = (grid, p) => [Math.floor((p[0] - grid.minX) / CELL), Math.floor((p[1] - grid.minY) / CELL)]
const centreOf = (grid, col, row) => [grid.minX + (col + .5) * CELL, grid.minY + (row + .5) * CELL]
const valueAt = (grid, col, row) => col >= 0 && row >= 0 && col < grid.width && row < grid.height ? grid.cells[row * grid.width + col] : 0
const open = (grid, col, row) => valueAt(grid, col, row) === CIRCULATION

// Connected components of one cell value. Returns {id per cell, sizes}.
function components(grid, value) {
  const id = new Int32Array(grid.width * grid.height).fill(-1)
  const sizes = []
  for (let start = 0; start < id.length; start++) {
    if (grid.cells[start] !== value || id[start] !== -1) continue
    const stack = [start]
    id[start] = sizes.length
    let size = 0
    while (stack.length) {
      const at = stack.pop(); size++
      const col = at % grid.width, row = (at - col) / grid.width
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const c = col + dc, r = row + dr
        if (c < 0 || r < 0 || c >= grid.width || r >= grid.height) continue
        const next = r * grid.width + c
        if (grid.cells[next] === value && id[next] === -1) { id[next] = sizes.length; stack.push(next) }
      }
    }
    sizes.push(size)
  }
  return { id, sizes }
}

// Outline of one room component as rectilinear loops (cell corners), interior on the right.
function traceLoops(grid, roomOf, wanted) {
  const edges = new Map()
  const add = (a, b) => { const key = `${a[0]},${a[1]}`; (edges.get(key) ?? edges.set(key, []).get(key)).push(b) }
  for (let row = 0; row < grid.height; row++) for (let col = 0; col < grid.width; col++) {
    if (roomOf[row * grid.width + col] !== wanted) continue
    const same = (c, r) => c >= 0 && r >= 0 && c < grid.width && r < grid.height && roomOf[r * grid.width + c] === wanted
    if (!same(col, row - 1)) add([col, row], [col + 1, row])
    if (!same(col + 1, row)) add([col + 1, row], [col + 1, row + 1])
    if (!same(col, row + 1)) add([col + 1, row + 1], [col, row + 1])
    if (!same(col - 1, row)) add([col, row + 1], [col, row])
  }
  const loops = []
  for (const [startKey, targets] of edges) {
    while (targets.length) {
      const first = startKey.split(',').map(Number)
      const loop = [first]
      let at = first, to = targets.pop()
      for (let guard = 0; guard < 1e6; guard++) {
        loop.push(to)
        at = to
        const next = edges.get(`${at[0]},${at[1]}`)
        if (!next?.length || (at[0] === first[0] && at[1] === first[1])) break
        to = next.pop()
      }
      loop.pop()
      if (loop.length >= 4) loops.push(loop.map(([c, r]) => [grid.minX + c * CELL, grid.minY + r * CELL]))
    }
  }
  return loops
}

function nearestOpen(grid, p, radius) {
  const [c0, r0] = cellOf(grid, p)
  let best = null
  const reach = Math.ceil(radius / CELL)
  for (let dr = -reach; dr <= reach; dr++) for (let dc = -reach; dc <= reach; dc++) {
    if (!open(grid, c0 + dc, r0 + dr)) continue
    const d = Math.hypot(dc, dr) * CELL
    if (d <= radius && (!best || d < best.d)) best = { col: c0 + dc, row: r0 + dr, d }
  }
  return best
}

// Dijkstra over circulation cells (8-neighbourhood, no corner cutting).
function distances(grid, start) {
  const total = grid.width * grid.height
  const dist = new Float64Array(total).fill(Infinity)
  const prev = new Int32Array(total).fill(-1)
  const heap = [[0, start]]
  dist[start] = 0
  const push = (item) => { heap.push(item); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p } }
  const pop = () => {
    const top = heap[0], last = heap.pop()
    if (heap.length) { heap[0] = last; let i = 0; for (;;) { let m = i; const l = 2 * i + 1, r = l + 1; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m } }
    return top
  }
  while (heap.length) {
    const [d, at] = pop()
    if (d > dist[at]) continue
    const col = at % grid.width, row = (at - col) / grid.width
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if (!dc && !dr) continue
      if (!open(grid, col + dc, row + dr)) continue
      if (dc && dr && (!open(grid, col + dc, row) || !open(grid, col, row + dr))) continue
      const to = (row + dr) * grid.width + col + dc, next = d + (dc && dr ? 1.4142 : 1) * CELL
      if (next < dist[to]) { dist[to] = next; prev[to] = at; push([next, to]) }
    }
  }
  return { dist, prev }
}

function simplify(points, tolerance) {
  if (points.length < 3) return points
  const [a, b] = [points[0], points.at(-1)]
  let far = 0, index = 0
  for (let i = 1; i < points.length - 1; i++) {
    const t = Math.max(0, Math.min(1, ((points[i][0] - a[0]) * (b[0] - a[0]) + (points[i][1] - a[1]) * (b[1] - a[1])) / (((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2) || 1)))
    const d = Math.hypot(points[i][0] - (a[0] + t * (b[0] - a[0])), points[i][1] - (a[1] + t * (b[1] - a[1])))
    if (d > far) { far = d; index = i }
  }
  return far > tolerance ? [...simplify(points.slice(0, index + 1), tolerance).slice(0, -1), ...simplify(points.slice(index), tolerance)] : [a, b]
}

const signedArea = (ring) => ring.reduce((sum, p, i) => { const q = ring[(i + 1) % ring.length]; return sum + p[0] * q[1] - q[0] * p[1] }, 0) / 2

// Smooths the stair-stepping a raster leaves on diagonal walls without moving straight ones.
function simplifyClosed(ring, tolerance) {
  if (ring.length < 6) return ring
  let far = 0, at = 0
  ring.forEach((p, i) => { const d = Math.hypot(p[0] - ring[0][0], p[1] - ring[0][1]); if (d > far) { far = d; at = i } })
  const out = [...simplify(ring.slice(0, at + 1), tolerance).slice(0, -1), ...simplify([...ring.slice(at), ring[0]], tolerance).slice(0, -1)]
  return out.length >= 3 ? out : ring
}

// Walls that run through a grey area separate the rooms the plan merged into one grey shape.
// Walls on the edge of a room are left alone so rooms still touch their corridor.
function paintPartitions(grid, walls) {
  const marked = new Set()
  for (const path of walls) {
    for (let i = 1; i < path.length; i++) {
      const [ax, ay] = cellOf(grid, path[i - 1]), [bx, by] = cellOf(grid, path[i])
      if (Math.hypot(bx - ax, by - ay) < 5) continue
      const steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay))
      for (let s = 0; s <= steps; s++) {
        const c = Math.round(ax + (bx - ax) * s / steps), r = Math.round(ay + (by - ay) * s / steps)
        if (valueAt(grid, c, r) === ROOM) marked.add(r * grid.width + c)
      }
    }
  }
  const interior = [...marked].filter((at) => {
    const col = at % grid.width, row = (at - col) / grid.width
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const v = valueAt(grid, col + dc, row + dr)
      if (v !== ROOM && v !== PARTITION && !marked.has((row + dr) * grid.width + col + dc)) return false
    }
    return true
  })
  for (const at of interior) grid.cells[at] = PARTITION
}

// A pocket of circulation cut into a room: in, across, out, with an opening about as wide as the pocket.
function pockets(grid, ring) {
  const found = []
  const n = ring.length
  for (let i = 0; i < n; i++) {
    const [v0, v1, v2, v3] = [0, 1, 2, 3].map((k) => ring[(i + k) % n])
    const e1 = [v1[0] - v0[0], v1[1] - v0[1]], e2 = [v2[0] - v1[0], v2[1] - v1[1]], e3 = [v3[0] - v2[0], v3[1] - v2[1]]
    const l1 = Math.hypot(...e1), l2 = Math.hypot(...e2), l3 = Math.hypot(...e3)
    if (l1 < 1.9 || l3 < 1.9 || l1 > 16 || l3 > 16 || l2 < 5 || l2 > 34) continue
    const cos = (a, b, la, lb) => (a[0] * b[0] + a[1] * b[1]) / (la * lb)
    if (Math.abs(cos(e1, e2, l1, l2)) > .3 || Math.abs(cos(e2, e3, l2, l3)) > .3) continue
    if (cos(e1, e3, l1, l3) > -.7) continue
    const mouth = Math.hypot(v3[0] - v0[0], v3[1] - v0[1])
    if (Math.abs(mouth - l2) > .35 * l2) continue
    // It is a doorway only if the cut-in is circulation (a bump of the room into the corridor is not).
    const [c, r] = cellOf(grid, [(v0[0] + v1[0] + v2[0] + v3[0]) / 4, (v0[1] + v1[1] + v2[1] + v3[1]) / 4])
    if (!open(grid, c, r)) continue
    found.push({ at: [(v0[0] + v3[0]) / 2, (v0[1] + v3[1]) / 2], width: l2 })
  }
  return found
}

// Some plans draw a hall only as an outline, with no white fill, so no corridor is found. Floor that sits
// between rooms and outlines, and is not a room, is a hall, provided it joins circulation that was found.
const closingReach = 16
// Grows the set cells by `reach` cells in every direction (a square window, done as two running sums).
function dilate(mask, width, height, reach) {
  const across = new Uint8Array(mask.length)
  for (let row = 0; row < height; row++) {
    const sums = new Int32Array(width + 1)
    for (let col = 0; col < width; col++) sums[col + 1] = sums[col] + (mask[row * width + col] ? 1 : 0)
    for (let col = 0; col < width; col++) across[row * width + col] = sums[Math.min(width, col + reach + 1)] - sums[Math.max(0, col - reach)] > 0 ? 1 : 0
  }
  const out = new Uint8Array(mask.length)
  for (let col = 0; col < width; col++) {
    const sums = new Int32Array(height + 1)
    for (let row = 0; row < height; row++) sums[row + 1] = sums[row] + across[row * width + col]
    for (let row = 0; row < height; row++) out[row * width + col] = sums[Math.min(height, row + reach + 1)] - sums[Math.max(0, row - reach)] > 0 ? 1 : 0
  }
  return out
}
const erode = (mask, width, height, reach) => dilate(mask.map((v) => v ? 0 : 1), width, height, reach).map((v) => v ? 0 : 1)

function fillEnclosedHalls(grid, walls) {
  const { width, height, cells } = grid
  const barrier = new Uint8Array(width * height)
  for (const path of walls) for (let i = 1; i < path.length; i++) {
    const [ax, ay] = cellOf(grid, path[i - 1]), [bx, by] = cellOf(grid, path[i])
    const steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay), 1) * 2
    for (let s = 0; s <= steps; s++) {
      const c = Math.round(ax + (bx - ax) * s / steps), r = Math.round(ay + (by - ay) * s / steps)
      if (c >= 0 && r >= 0 && c < width && r < height) barrier[r * width + c] = 1
    }
  }
  // Close the gaps between room blocks and outlines (a hall is narrower than this); what the closing fills,
  // and nothing else occupies, is open floor. A flood from the page edge cannot be used: entrance gaps leak.
  const occupied = new Uint8Array(width * height)
  for (let at = 0; at < occupied.length; at++) occupied[at] = cells[at] || barrier[at] ? 1 : 0
  const closed = erode(dilate(occupied, width, height, closingReach), width, height, closingReach)
  const free = new Uint8Array(width * height)
  for (let at = 0; at < free.length; at++) if (closed[at] && !cells[at] && !barrier[at]) free[at] = 1
  const outside = new Uint8Array(width * height).map((_, at) => closed[at] ? 0 : 1)
  // A single drawn line inside open space (a hatch, a threshold) does not split a hall.
  for (let row = 1; row < height - 1; row++) for (let col = 1; col < width - 1; col++) {
    const at = row * width + col
    if (cells[at] || !barrier[at] || outside[at]) continue
    if ((free[at - 1] && free[at + 1]) || (free[at - width] && free[at + width])) free[at] = 2
  }
  for (let at = 0; at < free.length; at++) if (free[at] === 2) free[at] = 1
  const pieces = components({ width, height, cells: free }, 1)
  const keep = new Set()
  const reach = 3
  for (let at = 0; at < free.length; at++) {
    if (!free[at]) continue
    const piece = pieces.id[at]
    if (keep.has(piece) || pieces.sizes[piece] < 60) continue
    const col = at % width, row = (at - col) / width
    for (let dr = -reach; dr <= reach && !keep.has(piece); dr++) for (let dc = -reach; dc <= reach; dc++) {
      if (valueAt(grid, col + dc, row + dr) === CIRCULATION) { keep.add(piece); break }
    }
  }
  if (process.env.DEBUG) console.log(`  enclosed: free ${free.reduce((n, v) => n + v, 0)} cells, pieces ${pieces.sizes.filter((s) => s >= 60).length}, kept ${keep.size}, grid ${width}x${height}`)
  for (let at = 0; at < free.length; at++) if (free[at] && keep.has(pieces.id[at])) cells[at] = CIRCULATION
}

// Doors that were guessed (no doorway drawn), or that several rooms share, show the corridors were not found.
function guessedDoors(rooms) {
  const used = new Map()
  for (const room of rooms) if (room.w) used.set(room.d.join(), (used.get(room.d.join()) ?? 0) + 1)
  return rooms.filter((room) => room.w && (room.est === 2 || (used.get(room.d.join()) ?? 0) > 2
    || (room.est > 0 && Math.hypot(room.d[0] - room.c[0], room.d[1] - room.c[1]) > 120))).length
}

async function arrowheads(id) {
  const pdf = await getDocument({ data: new Uint8Array(await readFile(`${root}public/campus-plans/${id}.pdf`)), useSystemFonts: false }).promise
  const page = await pdf.getPage(1)
  const viewport = page.getViewport({ scale: 1 })
  const operators = await page.getOperatorList()
  let matrix = viewport.transform, color = '#000000'
  const stack = []
  const paints = new Set([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke])
  const arrows = []
  for (let i = 0; i < operators.fnArray.length; i++) {
    const op = operators.fnArray[i], args = operators.argsArray[i]
    if (op === OPS.save) stack.push({ matrix, color })
    else if (op === OPS.restore) { const s = stack.pop(); matrix = s.matrix; color = s.color }
    else if (op === OPS.transform) matrix = multiply(matrix, args)
    else if (op === OPS.setFillRGBColor) color = args[0]
    else if (op === OPS.constructPath && args[2] && paints.has(args[0]) && color === '#005d9b') {
      for (const ring of pathRings(args[1][0], matrix, 3, true)) {
        const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1])
        const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys)
        if (w < 4 || h < 4 || w > 24 || h > 24) continue
        const clean = cleanRing(ring)
        if (clean.length !== 3) continue
        // The point of the arrow is the corner between its two equal sides. A near-equilateral head is ambiguous
        // that way; its tip is then the corner whose direction lies on a multiple of 45 degrees, as drawn arrows do.
        const side = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
        const evenness = (p) => Math.abs(side(clean[p], clean[(p + 1) % 3]) - side(clean[p], clean[(p + 2) % 3]))
        const lean = (p) => {
          const mid = [(clean[(p + 1) % 3][0] + clean[(p + 2) % 3][0]) / 2, (clean[(p + 1) % 3][1] + clean[(p + 2) % 3][1]) / 2]
          const turns = Math.atan2(clean[p][1] - mid[1], clean[p][0] - mid[0]) / (Math.PI / 4)
          return Math.abs(turns - Math.round(turns))
        }
        const sides = [side(clean[0], clean[1]), side(clean[1], clean[2]), side(clean[2], clean[0])]
        const equilateral = Math.max(...sides) / Math.min(...sides) < 1.12
        const apexIndex = [0, 1, 2].sort((p, q) => equilateral ? lean(p) - lean(q) : evenness(p) - evenness(q))[0]
        const apex = clean[apexIndex], b = clean[(apexIndex + 1) % 3], c = clean[(apexIndex + 2) % 3]
        const base = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2]
        const length = Math.hypot(apex[0] - base[0], apex[1] - base[1])
        // Arrowheads are isosceles triangles roughly as tall as they are wide.
        const baseLength = side(b, c)
        if (length / baseLength < .25 || length / baseLength > 1.8 || Math.abs(side(apex, b) - side(apex, c)) > .4 * baseLength) continue
        arrows.push({ apex, direction: [(apex[0] - base[0]) / length, (apex[1] - base[1]) / length], small: w < 6 || h < 6 })
      }
    }
  }
  return arrows
}

const output = {}
const report = []
for (const id of buildings) {
  const plan = JSON.parse(await readFile(`${root}public/campus-plans/${id}.json`, 'utf8'))
  const arrows = await arrowheads(id)
  const vertical = await detectVertical(id, plan.floors)
  output[id] = {}
  const processFloor = (floor, enclosed) => {
    const level = floor.level
    if (process.env.DEBUG) console.log(id, level)
    const shapes = floor.shapes.map((shape) => ({ white: shape.color === '#ffffff',
      rings: shape.rings.map(cleanRing).filter((ring) => ring.length >= 3 && ringArea(ring) > 15) })).filter((shape) => shape.rings.length)
    const grid = makeGrid(shapes.flatMap((shape) => shape.rings))
    // Paint in drawing order, so a white corridor drawn over a grey base cuts it out.
    for (const shape of shapes) for (const ring of shape.rings) paint(grid, ring, shape.white ? CIRCULATION : ROOM)
    // Icons and slivers of white are not circulation; keep only substantial connected areas.
    const circulation = components(grid, CIRCULATION)
    for (let at = 0; at < grid.cells.length; at++) if (circulation.id[at] >= 0 && circulation.sizes[circulation.id[at]] < 60) grid.cells[at] = 0
    paintPartitions(grid, floor.walls)
    if (enclosed) fillEnclosedHalls(grid, floor.walls)
    const rooms = directory.filter((row) => row.buildingId === id && row.level === level)
    const roomParts = components(grid, ROOM)
    const [cropX, cropY, cropW, cropH] = floor.crop
    const here = arrows.filter(({ apex }) => apex[0] >= cropX - 30 && apex[1] >= cropY - 30 && apex[0] <= cropX + cropW + 30 && apex[1] <= cropY + cropH + 30)

    const nodes = [], nodeOf = new Map()
    const addNode = (cell) => {
      const key = `${cell.col},${cell.row}`
      if (!nodeOf.has(key)) { nodeOf.set(key, nodes.length); nodes.push({ col: cell.col, row: cell.row }) }
      return nodeOf.get(key)
    }
    // Entrances: the arrow's point, then the nearest circulation on the line it points along. An arrow with
    // no hall in front of it is the plan's pointer to a neighbouring building ("K | University Centre"): the
    // hall is behind it, inside, and the arrow marks a link to that building, not a door to the street.
    const entrances = []
    for (const { apex, direction, small } of here) {
      let attach = null, link = false
      for (let reach = 0; reach <= 70 && !attach; reach += CELL) {
        const [c, r] = cellOf(grid, [apex[0] + direction[0] * reach, apex[1] + direction[1] * reach])
        if (open(grid, c, r)) attach = { col: c, row: r }
      }
      if (!attach) {
        for (let reach = CELL; reach <= 70 && !attach; reach += CELL) {
          const [c, r] = cellOf(grid, [apex[0] - direction[0] * reach, apex[1] - direction[1] * reach])
          if (open(grid, c, r)) { attach = { col: c, row: r }; link = true }
        }
      }
      attach ??= nearestOpen(grid, apex, 24)
      if (process.env.DEBUG) console.log(`  ${id}${level} arrow at ${apex.map(round)} dir ${direction.map(round)} ${attach ? (link ? 'link' : 'attached') : 'NO circulation'}`)
      if (process.env.ARROWS) (globalThis.arrowDump ??= []).push({ b: id, level, p: apex.map(round), d: direction.map(round), attached: !!attach, link })
      // The small pointers upper floors use for "to the next building" are always links; a small triangle is
      // too small to be a street-door symbol.
      if (small && attach) link = true
      if (attach) entrances.push({ p: apex.map(round), node: addNode(attach), ...(link ? { link: 1 } : {}) })
    }

    // Doorways.
    const loopCache = new Map()
    const outline = (part) => {
      if (!loopCache.has(part)) {
        const loops = traceLoops(grid, roomParts.id, part).map(cleanRing)
        loops.sort((a, b) => ringArea(b) - ringArea(a))
        loopCache.set(part, loops[0] ?? [])
      }
      return loopCache.get(part)
    }
    const out = []
    for (const row of rooms) {
      const [lc, lr] = cellOf(grid, row.point)
      let part = valueAt(grid, lc, lr) === ROOM ? roomParts.id[lr * grid.width + lc] : -1
      if (valueAt(grid, lc, lr) === CIRCULATION) {
        // Named open areas (lobbies, atria) are drawn as circulation, not as a room: they need no door.
        out.push({ code: row.code, c: row.point.map(round), d: row.point.map(round), w: 0, est: 3, node: addNode({ col: lc, row: lr }) }); continue
      }
      if (part < 0) {
        // The label may sit on lettering or a wall line; accept the closest room cell around it.
        for (let d = 1; d <= 12 && part < 0; d++) for (let dr = -d; dr <= d && part < 0; dr++) for (let dc = -d; dc <= d; dc++) {
          if (Math.max(Math.abs(dc), Math.abs(dr)) !== d) continue
          if (valueAt(grid, lc + dc, lr + dr) === ROOM) { part = roomParts.id[(lr + dr) * grid.width + lc + dc]; break }
        }
      }
      if (part < 0) {
        const lobby = nearestOpen(grid, row.point, 140)
        if (lobby) { out.push({ code: row.code, c: row.point.map(round), d: row.point.map(round), w: 0, est: 3, node: addNode(lobby) }); continue }
        out.push({ code: row.code, c: row.point.map(round), why: 'label is not inside a room' }); continue
      }
      const ring = outline(part)
      const circulationNear = (p) => nearestOpen(grid, p, 4) !== null
      const pocketsHere = pockets(grid, ring).filter(({ at }) => circulationNear(at))
        .sort((p, q) => Math.hypot(p.at[0] - row.point[0], p.at[1] - row.point[1]) - Math.hypot(q.at[0] - row.point[0], q.at[1] - row.point[1]))
      let door, width, estimated = 0, attach = null
      if (pocketsHere.length) { door = pocketsHere[0].at; width = pocketsHere[0].width }
      else {
        // No pocket: a stretch of the outline that borders circulation, near this room's label. Rooms the
        // plan merged into one shape each get the stretch beside them, not one door for the whole block.
        const runs = []
        let run = null
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i], b = ring[(i + 1) % ring.length], length = Math.hypot(b[0] - a[0], b[1] - a[1])
          const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
          const outward = [-(b[1] - a[1]) / length, (b[0] - a[0]) / length]
          const touches = [1, -1].some((side) => open(grid, ...cellOf(grid, [mid[0] + outward[0] * side * CELL, mid[1] + outward[1] * side * CELL])))
          if (touches) run = run ? { start: run.start, end: i, length: run.length + length } : { start: i, end: i, length }
          else { if (run) runs.push(run); run = null }
        }
        if (run) runs.push(run)
        const nearestOnRun = (candidate) => {
          let best = null
          for (let i = candidate.start; i <= candidate.end; i++) {
            const a = ring[i % ring.length], b = ring[(i + 1) % ring.length], length = Math.hypot(b[0] - a[0], b[1] - a[1])
            for (let s = 0; s <= Math.ceil(length / 2); s++) {
              const t = s / Math.max(1, Math.ceil(length / 2)), p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
              const gap = Math.hypot(p[0] - row.point[0], p[1] - row.point[1])
              if (!best || gap < best.gap) best = { p, gap }
            }
          }
          return best
        }
        const choices = runs.filter((candidate) => candidate.length >= 6).map((candidate) => ({ candidate, ...nearestOnRun(candidate) }))
          .sort((p, q) => p.gap - q.gap)
        if (choices.length) {
          door = choices[0].p
          width = 9
          estimated = 1
        }
      }
      if (door) attach = nearestOpen(grid, door, 12)
      if (!attach) {
        // The room does not touch circulation (it opens through another room, or the plan leaves a gap):
        // put the door on the stretch of wall closest to the nearest corridor.
        let best = null
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i], b = ring[(i + 1) % ring.length], length = Math.hypot(b[0] - a[0], b[1] - a[1])
          for (let s = 0; s <= Math.ceil(length / 3); s++) {
            const t = s / Math.max(1, Math.ceil(length / 3)), p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
            const found = nearestOpen(grid, p, 140)
            const lean = found && Math.hypot(p[0] - row.point[0], p[1] - row.point[1]) * .25
            if (found && (!best || found.d + lean < best.found.d + best.lean)) best = { p, found, lean }
          }
        }
        if (!best) { out.push({ code: row.code, c: row.point.map(round), why: 'no circulation within reach' }); continue }
        door = best.p; width = 9; estimated = 2; attach = best.found
      }
      out.push({ code: row.code, c: row.point.map(round), d: door.map(round), w: round(Math.min(14, Math.max(7, width))), est: estimated, node: addNode(attach), part })
    }

    // Stairs and lifts, joined to the corridor network beside them.
    const attachVertical = (list) => list.flatMap((item) => {
      const at = nearestOpen(grid, item.c, 16) ?? nearestOpen(grid, item.c, 70)
      if (!at && process.env.DEBUG) console.log(`  ${id}${level}: stair/lift at ${item.c.map(round)} has no corridor beside it (cell ${cellOf(grid, item.c)} value ${valueAt(grid, ...cellOf(grid, item.c))})`)
      return at ? [{ ...item, node: addNode(at) }] : []
    })
    const stairs = attachVertical(vertical[level]?.stairs ?? []), lifts = attachVertical(vertical[level]?.lifts ?? [])

    // Clean outlines for drawing: every room part, the corridors and the building shell.
    const flat = (ring) => simplifyClosed(ring, 1.4).flatMap((p) => p.map(round))
    const mainLoops = (loops, minArea) => {
      const cleaned = loops.map(cleanRing).filter((ring) => ring.length >= 3)
      if (!cleaned.length) return []
      const lead = cleaned.reduce((a, b) => ringArea(b) > ringArea(a) ? b : a)
      // Same winding as the largest loop means an outer boundary; opposite winding is a hole.
      return cleaned.filter((ring) => Math.sign(signedArea(ring)) === Math.sign(signedArea(lead)) && ringArea(ring) >= minArea)
    }
    const codesByPart = new Map()
    for (const room of out) if (room.part !== undefined) codesByPart.set(room.part, [...codesByPart.get(room.part) ?? [], room.code])
    const spaces = []
    for (let part = 0; part < roomParts.sizes.length; part++) {
      if (roomParts.sizes[part] * CELL * CELL < 30) continue
      const ring = outline(part)
      if (ring.length >= 3 && ringArea(ring) >= 30) spaces.push({ k: codesByPart.get(part) ?? [], r: flat(ring) })
    }
    const corridorParts = components(grid, CIRCULATION)
    const halls = []
    for (let part = 0; part < corridorParts.sizes.length; part++) {
      if (corridorParts.sizes[part] < 120) continue
      for (const ring of mainLoops(traceLoops(grid, corridorParts.id, part), 60)) halls.push(flat(ring))
    }
    const occupied = new Int32Array(grid.cells.length)
    for (let at = 0; at < occupied.length; at++) occupied[at] = grid.cells[at] ? 1 : -1
    const shell = mainLoops(traceLoops(grid, occupied, 1), 200).map(flat)

    // Corridor paths between every doorway/entrance attach point.
    const edges = []
    if (nodes.length > 1) {
      const search = nodes.map((node) => distances(grid, node.row * grid.width + node.col))
      const pairs = []
      for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
        const d = search[i].dist[nodes[j].row * grid.width + nodes[j].col]
        if (Number.isFinite(d)) pairs.push([d, i, j])
      }
      pairs.sort((a, b) => a[0] - b[0])
      const parent = nodes.map((_, i) => i)
      const find = (i) => parent[i] === i ? i : (parent[i] = find(parent[i]))
      const chosen = new Set()
      for (const [, i, j] of pairs) if (find(i) !== find(j)) { parent[find(i)] = find(j); chosen.add(`${i}:${j}`) }
      const degree = nodes.map(() => 0)
      for (const [, i, j] of pairs) { if (degree[i] < 4 || degree[j] < 4) { chosen.add(`${i}:${j}`); degree[i]++; degree[j]++ } }
      for (const key of chosen) {
        const [i, j] = key.split(':').map(Number)
        const trail = []
        for (let at = nodes[j].row * grid.width + nodes[j].col; at !== -1; at = search[i].prev[at]) trail.push(at)
        const points = simplify(trail.reverse().map((at) => centreOf(grid, at % grid.width, Math.floor(at / grid.width))), 1.2)
        edges.push([i, j, points.flat().map(round)])
      }
    }

    // Corridors the plan draws in separate pieces (a landing, a lobby cut off by a wall line) are joined
    // by a short straight link to the nearest piece that leads to an entrance, stair or lift.
    {
      // On a floor with an entrance, everything is joined toward the entrance; on one without, toward its stairs and lifts.
      const roots = entrances.length ? entrances.map((entrance) => entrance.node) : [...stairs.map((stair) => stair.node), ...lifts.map((lift) => lift.node)]
      const parent = nodes.map((_, i) => i)
      const find = (i) => parent[i] === i ? i : (parent[i] = find(parent[i]))
      for (const [i, j] of edges) parent[find(i)] = find(j)
      const position = (i) => centreOf(grid, nodes[i].col, nodes[i].row)
      // A cut-off piece may be joined across up to about half the floor's width.
      const limit = Math.max(140, .5 * Math.max(grid.width, grid.height) * CELL)
      for (let guard = 0; guard < nodes.length; guard++) {
        const main = new Set(roots.map(find))
        let best = null
        for (let a = 0; a < nodes.length; a++) {
          if (main.has(find(a))) continue
          for (let b = 0; b < nodes.length; b++) {
            if (!main.has(find(b))) continue
            const d = Math.hypot(position(a)[0] - position(b)[0], position(a)[1] - position(b)[1])
            if (d <= limit && (!best || d < best.d)) best = { a, b, d }
          }
        }
        if (!best) break
        edges.push([best.a, best.b, [...position(best.a), ...position(best.b)].map(round)])
        parent[find(best.a)] = find(best.b)
      }
    }

    // Which rooms can actually be reached from an entrance?
    const reach = new Set([...entrances.map((entrance) => entrance.node), ...stairs.map((stair) => stair.node), ...lifts.map((lift) => lift.node)])
    const neighbours = nodes.map(() => [])
    for (const [i, j] of edges) { neighbours[i].push(j); neighbours[j].push(i) }
    const queue = [...reach]
    while (queue.length) for (const next of neighbours[queue.pop()]) if (!reach.has(next)) { reach.add(next); queue.push(next) }
    const placed = out.filter((room) => room.node !== undefined)

    const entry = {
      entrances: entrances.map(({ p, node, link }) => ({ p, n: node, ...(link ? { k: 1 } : {}) })),
      nodes: nodes.map((node) => centreOf(grid, node.col, node.row).map(round)),
      rooms: placed.map(({ code, c, d, w, est, node }) => ({ code, c, d, w, est, n: node, ok: reach.has(node) ? 1 : 0 })),
      edges,
      stairs: stairs.map(({ c, box, node }) => ({ c: c.map(round), b: box.map(round), n: node })),
      lifts: lifts.map(({ c, node }) => ({ c: c.map(round), n: node })),
      unit: vertical[level]?.unit === undefined ? null : round(vertical[level].unit * 100) / 100,
      shapes: { rooms: spaces, halls, shell },
    }
    const summary = { building: id, level, rooms: rooms.length, withDoor: placed.length, notched: placed.filter((r) => !r.est).length,
      routable: placed.filter((r) => reach.has(r.node)).length, entrances: entrances.length, stairs: stairs.length, lifts: lifts.length,
      enclosedHalls: !!enclosed, unplaced: out.filter((r) => r.node === undefined).map((r) => `${r.code} (${r.why})`) }
    return { entry, row: summary, guessed: guessedDoors(entry.rooms) }
  }
  for (const floor of plan.floors) {
    let built = processFloor(floor, false)
    // A plan that only outlines its halls leaves rooms with no corridor to open onto; try deriving the
    // halls from the outline and keep that reading only if it gives rooms better doors.
    if (built.guessed > 0) {
      const retry = processFloor(floor, true)
      if (process.env.DEBUG) console.log(`${id}${floor.level}: guessed ${built.guessed} -> ${retry.guessed}, routable ${built.row.routable} -> ${retry.row.routable}`)
      if (retry.guessed < built.guessed && retry.row.routable >= built.row.routable) built = retry
    }
    output[id][floor.level] = built.entry
    report.push(built.row)
  }
}
if (!process.env.ONLY) await writeFile(`${root}src/campus/interiors/campusIndoor.json`, JSON.stringify(output))
if (process.env.ARROWS) await writeFile(process.env.ARROWS, JSON.stringify([...new Map((globalThis.arrowDump ?? []).map((a) => [`${a.b}${a.level}${a.p}`, a])).values()]))
console.table(report.map(({ unplaced: _unplaced, ...row }) => row))
await writeFile(fileURLToPath(new URL('../indoor-report.json', import.meta.url)), JSON.stringify(report, null, 1))
