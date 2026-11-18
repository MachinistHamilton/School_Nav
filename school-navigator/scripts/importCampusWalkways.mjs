// Refreshes src/campus/campusWalkways.json from OpenStreetMap (ODbL).
// Usage: node scripts/importCampusWalkways.mjs [saved-overpass-response.json]
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const bounds = '44.4085,-79.6750,44.4160,-79.6610'
const query = `[out:json][timeout:60];(way["highway"~"footway|path|pedestrian|steps|cycleway|living_street|service|track"](${bounds}););out body geom;`
const mirrors = [
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
]
const target = fileURLToPath(new URL('../src/campus/campusWalkways.json', import.meta.url))

async function fetchElements() {
  if (process.argv[2]) return JSON.parse(await readFile(process.argv[2], 'utf8')).elements
  for (const mirror of mirrors) {
    try {
      const response = await fetch(mirror, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json', 'user-agent': 'school-navigator-import/1.0' },
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(90_000),
      })
      if (response.ok) return (await response.json()).elements
      console.warn(`${mirror}: HTTP ${response.status}`)
    } catch (error) {
      console.warn(`${mirror}: ${error.message}`)
    }
  }
  throw new Error('No Overpass mirror returned walkway data.')
}

function wayKind(tags) {
  if (tags.access === 'private' || tags.access === 'no' || tags.foot === 'no') return null
  if (tags.highway === 'steps') return 'steps'
  if (['footway', 'path', 'pedestrian', 'cycleway'].includes(tags.highway)) return 'path'
  // Parking aisles and service roads let people cross lots where no sidewalk is mapped.
  if (['drive_through', 'emergency_access'].includes(tags.service)) return null
  return 'road'
}

const ways = (await fetchElements()).flatMap((element) => {
  const kind = wayKind(element.tags ?? {})
  return kind && element.nodes?.length > 1 ? [{ kind, ids: element.nodes, geometry: element.geometry }] : []
})

// Keep the one connected network so unreachable fragments never become route targets.
const neighbours = new Map()
for (const { ids } of ways) {
  ids.forEach((id, i) => {
    const list = neighbours.get(id) ?? neighbours.set(id, []).get(id)
    if (i) list.push(ids[i - 1])
    if (i < ids.length - 1) list.push(ids[i + 1])
  })
}
const component = new Map()
const sizes = []
for (const start of neighbours.keys()) {
  if (component.has(start)) continue
  const stack = [start]
  component.set(start, sizes.length)
  let size = 0
  while (stack.length) {
    size++
    for (const next of neighbours.get(stack.pop())) {
      if (!component.has(next)) { component.set(next, sizes.length); stack.push(next) }
    }
  }
  sizes.push(size)
}
const main = sizes.indexOf(Math.max(...sizes))
const round = (value) => Math.round(value * 1e7) / 1e7
const nodes = {}
const kept = ways.filter(({ ids }) => component.get(ids[0]) === main)
for (const { ids, geometry } of kept) ids.forEach((id, i) => { nodes[id] = [round(geometry[i].lon), round(geometry[i].lat)] })

await writeFile(target, `${JSON.stringify({
  source: 'OpenStreetMap contributors (ODbL), via Overpass',
  retrieved: new Date().toISOString().slice(0, 10),
  nodes,
  ways: kept.map(({ kind, ids }) => [kind, ids]),
})}\n`)
console.log(`Wrote ${kept.length} ways and ${Object.keys(nodes).length} nodes (dropped ${ways.length - kept.length} disconnected ways).`)
