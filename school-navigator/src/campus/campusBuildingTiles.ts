import { classifyRings, VectorTile } from '@mapbox/vector-tile'
import { fromVectorTileJs, type VectorTileFeatureLike } from '@maplibre/vt-pbf'
import { PbfReader } from 'pbf'
import { contains, distance, project, sides } from '../builder/geometry'
import { geographicMetres } from './interiors/fGeographicPilot'
import { registeredOutlines } from './interiors/campusGeographicReference'
import { campusBounds, type LngLat } from './campusGeography'

export interface VectorTileAddress { z: number; x: number; y: number }
const prefix = 'campus-buildings://'

export function vectorTileAddress(url: string): VectorTileAddress | null {
  const match = /^https:\/\/tiles\.openfreemap\.org\/.+\/(\d+)\/(\d+)\/(\d+)\.pbf(?:\?.*)?$/.exec(url)
  if (!match) return null
  const [z, x, y] = match.slice(1).map(Number)
  return z >= 14 && z <= 24 && x < 2 ** z && y < 2 ** z ? { z, x, y } : null
}

function tilePosition(x: number, y: number, tile: VectorTileAddress, extent: number): LngLat {
  const count = 2 ** tile.z
  return [(tile.x + x / extent) / count * 360 - 180,
    Math.atan(Math.sinh(Math.PI * (1 - 2 * (tile.y + y / extent) / count))) * 180 / Math.PI]
}

export function campusTileRequest(url: string): string {
  const tile = vectorTileAddress(url)
  if (!tile) return url
  const [west, north] = tilePosition(-128, -128, tile, 4096)
  const [east, south] = tilePosition(4224, 4224, tile, 4096)
  const [[campusWest, campusSouth], [campusEast, campusNorth]] = campusBounds
  return east >= campusWest && west <= campusEast && north >= campusSouth && south <= campusNorth ? prefix + url : url
}

const insideAnyOutline = (point: [number, number]) => registeredOutlines.some((outline) => contains(point, outline)
  || sides(outline).some(([a, b]) => distance(point, project(a, b, point)) <= 2))

export function removeRegisteredBuildings(data: ArrayBuffer, tileAddress: VectorTileAddress): ArrayBuffer {
  const tile = new VectorTile(new PbfReader(data))
  const buildings = tile.layers.building
  if (!buildings) return data
  const features: VectorTileFeatureLike[] = []
  let changed = false
  for (let i = 0; i < buildings.length; i++) {
    const feature = buildings.feature(i)
    if (feature.type !== 3) { features.push(feature); continue }
    const polygons = classifyRings(feature.loadGeometry())
    const remaining = polygons.filter(([outer]) => !outer.every(({ x, y }) => {
      // Tile quantisation differs slightly from the OSM outline. Remove only complete
      // polygon parts within one of our outlines, keeping neighbours even with shared IDs.
      const point = geographicMetres(tilePosition(x, y, tileAddress, feature.extent))
      return insideAnyOutline([point[0], point[1]])
    }))
    if (remaining.length === polygons.length) features.push(feature)
    else {
      changed = true
      if (remaining.length) features.push({
        type: feature.type, id: feature.id, extent: feature.extent, properties: feature.properties,
        loadGeometry: () => remaining.flat(),
      })
    }
  }
  if (!changed) return data
  const encoded = fromVectorTileJs({ layers: { ...tile.layers, building: {
    name: buildings.name, version: buildings.version, extent: buildings.extent,
    length: features.length, feature: (i) => features[i],
  } } })
  const result = new ArrayBuffer(encoded.byteLength)
  new Uint8Array(result).set(encoded)
  return result
}

export async function loadCampusBuildingTile(url: string, signal: AbortSignal, headers?: HeadersInit, credentials?: RequestCredentials) {
  const original = url.slice(prefix.length)
  const address = vectorTileAddress(original)
  if (!url.startsWith(prefix) || !address) throw new Error('Invalid campus overlay tile request.')
  const response = await fetch(original, { signal, headers, credentials })
  if (!response.ok) throw new Error(`The campus overlay map tile could not load (${response.status}).`)
  return {
    data: removeRegisteredBuildings(await response.arrayBuffer(), address),
    cacheControl: response.headers.get('cache-control') ?? undefined,
    expires: response.headers.get('expires') ?? undefined,
  }
}
