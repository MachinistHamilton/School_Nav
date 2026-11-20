import { readFile, writeFile } from 'node:fs/promises'
// Finds covered walkways ("catwalks") in the OSM footprints: thin strips that stick out of a building toward
// another one. Method: rasterise every building, open each one with a radius a wall is thicker than but a
// walkway is thinner than; what the opening removes and that touches a different building is a walkway.
const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')
const geo = JSON.parse(await readFile(`${root}src/campus/barrieGeography.json`, 'utf8'))
const mpd = Math.PI / 180 * 6371008.8
const o = [-79.668, 44.411]
const toM = ([lon, lat]) => [(lon - o[0]) * mpd * Math.cos(o[1] * Math.PI / 180), -(lat - o[1]) * mpd]
const CELL = .5
const buildings = geo.features.filter((f) => /^[A-N]$/.test(f.campusId)).map((f) => ({ id: f.campusId, ring: f.ring.map(toM) }))
const all = buildings.flatMap((b) => b.ring)
const minX = Math.min(...all.map((p) => p[0])) - 5, minY = Math.min(...all.map((p) => p[1])) - 5
const W = Math.ceil((Math.max(...all.map((p) => p[0])) + 5 - minX) / CELL), H = Math.ceil((Math.max(...all.map((p) => p[1])) + 5 - minY) / CELL)
const owner = new Int16Array(W * H).fill(-1)
const inside = (x, y, ring) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c } return c }
buildings.forEach((b, k) => {
  const xs = b.ring.map((p) => p[0]), ys = b.ring.map((p) => p[1])
  for (let r = Math.floor((Math.min(...ys) - minY) / CELL); r <= Math.ceil((Math.max(...ys) - minY) / CELL); r++) for (let c = Math.floor((Math.min(...xs) - minX) / CELL); c <= Math.ceil((Math.max(...xs) - minX) / CELL); c++) {
    if (inside(minX + (c + .5) * CELL, minY + (r + .5) * CELL, b.ring)) owner[r * W + c] = k
  }
})
function disc(r) { const d = []; for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r) d.push([x, y]); return d }
const R = Math.round(2.6 / CELL)
const offs = disc(R)
// opening per building: erode then dilate with the disc
const kept = new Int16Array(W * H).fill(-1)
const eroded = new Int16Array(W * H).fill(-1)
for (let r = R; r < H - R; r++) for (let c = R; c < W - R; c++) {
  const k = owner[r * W + c]
  if (k < 0) continue
  let ok = true
  for (const [dx, dy] of offs) if (owner[(r + dy) * W + c + dx] !== k) { ok = false; break }
  if (ok) eroded[r * W + c] = k
}
for (let r = R; r < H - R; r++) for (let c = R; c < W - R; c++) {
  const k = eroded[r * W + c]
  if (k < 0) continue
  for (const [dx, dy] of offs) kept[(r + dy) * W + c + dx] = k
}
// thin = owned but not kept
const seen = new Uint8Array(W * H)
const strips = []
for (let s = 0; s < W * H; s++) {
  if (owner[s] < 0 || kept[s] === owner[s] || seen[s]) continue
  const k = owner[s], stack = [s], cells = []
  seen[s] = 1
  while (stack.length) {
    const a = stack.pop(); cells.push(a)
    const c = a % W, r = (a - c) / W
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = (r + dr) * W + c + dc
      if (c + dc < 0 || r + dr < 0 || c + dc >= W || r + dr >= H) continue
      if (owner[n] === k && kept[n] !== k && !seen[n]) { seen[n] = 1; stack.push(n) }
    }
  }
  if (cells.length * CELL * CELL < 10) continue
  // principal axis
  const pts = cells.map((a) => { const c = a % W; return [minX + (c + .5) * CELL, minY + (Math.floor(a / W) + .5) * CELL] })
  const mx = pts.reduce((t, p) => t + p[0], 0) / pts.length, my = pts.reduce((t, p) => t + p[1], 0) / pts.length
  let sxx = 0, syy = 0, sxy = 0
  for (const p of pts) { sxx += (p[0] - mx) ** 2; syy += (p[1] - my) ** 2; sxy += (p[0] - mx) * (p[1] - my) }
  const th = .5 * Math.atan2(2 * sxy, sxx - syy), ax = [Math.cos(th), Math.sin(th)]
  const t = pts.map((p) => (p[0] - mx) * ax[0] + (p[1] - my) * ax[1])
  const t0 = Math.min(...t), t1 = Math.max(...t)
  const width = cells.length * CELL * CELL / Math.max(.1, t1 - t0)
  if (t1 - t0 < 5) continue
  // which other building is near each end?
  const end = (tt) => [mx + ax[0] * tt, my + ax[1] * tt]
  const near = (p) => {
    let best = null
    buildings.forEach((b, j) => {
      if (j === k) return
      for (let i = 0; i < b.ring.length; i++) {
        const a = b.ring[i], c = b.ring[(i + 1) % b.ring.length], dx = c[0] - a[0], dy = c[1] - a[1], l = dx * dx + dy * dy
        const u = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0
        const d = Math.hypot(a[0] + dx * u - p[0], a[1] + dy * u - p[1])
        if (!best || d < best.d) best = { id: b.id, d }
      }
    })
    return best
  }
  const [e0, e1] = [end(t0), end(t1)]
  const [n0, n1] = [near(e0), near(e1)]
  const tip = n0.d < n1.d ? { from: e1, to: e0, hit: n0 } : { from: e0, to: e1, hit: n1 }
  strips.push({ building: buildings[k].id, length: +(t1 - t0).toFixed(1), width: +width.toFixed(1), from: tip.from, to: tip.to, reaches: tip.hit.id, gap: +tip.hit.d.toFixed(1) })
}
const good = strips.filter((s) => s.width <= 5.5 && s.gap <= 6)
for (const s of strips) console.log(`${s.building} -> ${s.reaches} len ${s.length} w ${s.width} gap ${s.gap} ${good.includes(s) ? 'CATWALK' : ''}`)
const back = (p) => [o[0] + p[0] / (mpd * Math.cos(o[1] * Math.PI / 180)), o[1] - p[1] / mpd]
if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(good.map((s) => ({ ...s, from: back(s.from), to: back(s.to) })), null, 1))
