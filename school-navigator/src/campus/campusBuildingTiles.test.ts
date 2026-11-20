import { describe, expect, it, vi } from 'vitest'
import { VectorTile } from '@mapbox/vector-tile'
import { GeoJSONWrapper, fromVectorTileJs, type Feature } from '@maplibre/vt-pbf'
import { PbfReader } from 'pbf'
import { campusTileRequest, loadCampusBuildingTile, removeRegisteredBuildings, vectorTileAddress } from './campusBuildingTiles'
import { geographicFootprints, type LngLat } from './campusGeography'

const address = { z: 14, x: 4566, y: 5931 }
function point([longitude, latitude]: LngLat): [number, number] {
  const y = Math.log(Math.tan(Math.PI / 4 + latitude * Math.PI / 360))
  return [Math.round(((longitude + 180) / 360 * 2 ** address.z - address.x) * 4096),
    Math.round(((1 - y / Math.PI) / 2 * 2 ** address.z - address.y) * 4096)]
}
const f = geographicFootprints.features.find((feature) => feature.properties.campusId === 'F')!
const ring = f.geometry.coordinates[0].map(([x, y]) => point([x, y]))
const neighbour = f.geometry.coordinates[0].map(([x, y]) => point([x - .002, y]))
function encode(buildings: Feature[]) {
  const building = new GeoJSONWrapper(buildings)
  building.name = 'building'
  const roads = new GeoJSONWrapper([{ id: 8, type: 2, tags: { class: 'service' }, geometry: [[[10, 10], [50, 50]]] }])
  roads.name = 'transportation'
  const encoded = fromVectorTileJs({ layers: {
    building,
    transportation: roads,
  } })
  const data = new ArrayBuffer(encoded.byteLength)
  new Uint8Array(data).set(encoded)
  return data
}
const decode = (data: ArrayBuffer) => new VectorTile(new PbfReader(data))

describe('F provider building replacement', () => {
  it('removes only F from a merged multipolygon, retaining same-ID neighbours and all road data', () => {
    const hole: LngLat[] = [
      [-79.66862, 44.41088], [-79.66862, 44.41092], [-79.66858, 44.41092],
      [-79.66858, 44.41088], [-79.66862, 44.41088],
    ]
    const data = encode([{ id: 42, type: 3, tags: { render_height: 5 }, geometry: [ring, neighbour, hole.map(point)] }])
    const before = decode(data), after = decode(removeRegisteredBuildings(data, address))
    expect(before.layers.building.feature(0).toGeoJSON(address.x, address.y, address.z).geometry.type).toBe('MultiPolygon')
    const remaining = after.layers.building.feature(0)
    expect(remaining.id).toBe(42)
    expect(remaining.properties).toEqual({ render_height: 5 })
    expect(remaining.loadGeometry().map((points) => points.map(({ x, y }) => [x, y]))).toEqual([neighbour, hole.map(point)])
    expect(after.layers.transportation.feature(0).toGeoJSON(address.x, address.y, address.z))
      .toEqual(before.layers.transportation.feature(0).toGeoJSON(address.x, address.y, address.z))
  })

  it('removes a quantised tile-clipped F part but returns unrelated tiles unchanged', () => {
    const clipped: LngLat[] = [
      [-79.6667156741, 44.4111907559], [-79.6666821465, 44.4113976834],
      [-79.6662744507, 44.4113631955], [-79.6663049608, 44.4111907559],
      [-79.6667156741, 44.4111907559],
    ]
    const data = encode([{ id: 42, type: 3, tags: {}, geometry: [clipped.map(point)] }])
    expect(decode(removeRegisteredBuildings(data, address)).layers.building?.length ?? 0).toBe(0)
    const untouched = encode([{ id: 42, type: 3, tags: {}, geometry: [neighbour] }])
    expect(removeRegisteredBuildings(untouched, address)).toBe(untouched)
  })

  it('removes every registered building, and only those', () => {
    const outline = (id: string) => geographicFootprints.features.find((feature) => feature.properties.campusId === id)!
      .geometry.coordinates[0].map(([x, y]) => point([x, y]))
    const buildings = ['K', 'C', 'N', 'M', 'A'].map((id, index) => ({ id: index + 1, type: 3 as const, tags: { id }, geometry: [outline(id)] }))
    // Building B has no supplied plan, so the provider's shape must stay.
    const kept = { id: 99, type: 3 as const, tags: { id: 'B' }, geometry: [outline('B')] }
    const after = decode(removeRegisteredBuildings(encode([...buildings, kept]), address))
    expect(after.layers.building.length).toBe(1)
    expect(after.layers.building.feature(0).properties).toEqual({ id: 'B' })
  })

  it('intercepts only relevant provider tiles, not other hosts, map assets or distant tiles', () => {
    const url = `https://tiles.openfreemap.org/planet/example/${address.z}/${address.x}/${address.y}.pbf`
    expect(vectorTileAddress(url)).toEqual(address)
    expect(campusTileRequest(url)).toBe(`campus-buildings://${url}`)
    for (const other of [url.replace('tiles.openfreemap.org', 'example.com'), url.replace('/5931.pbf', '/100.pbf'),
      url.replace('.pbf', '.png'), 'https://tiles.openfreemap.org/styles/liberty', url.replace('/14/', '/13/')]) {
      expect(campusTileRequest(other)).toBe(other)
    }
  })

  it('propagates HTTP failures and cancellation instead of returning a blank or unmodified successful tile', async () => {
    const signal = new AbortController().signal
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 503 }))
    try {
      const url = `https://tiles.openfreemap.org/planet/example/${address.z}/${address.x}/${address.y}.pbf`
      await expect(loadCampusBuildingTile(`campus-buildings://${url}`, signal)).rejects.toThrow('(503)')
      expect(fetch).toHaveBeenCalledWith(url, expect.objectContaining({ signal }))
      fetch.mockRejectedValue(new DOMException('Aborted', 'AbortError'))
      await expect(loadCampusBuildingTile(`campus-buildings://${url}`, signal)).rejects.toThrow('Aborted')
    } finally { fetch.mockRestore() }
  })
})
