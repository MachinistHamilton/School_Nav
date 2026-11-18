import type { Feature, FeatureCollection, Polygon } from 'geojson'
import type { Point2 } from '../../types/school'
import type { CampusFeatureId, BuildingCode } from '../barrieCampus'
import type { CampusReferenceData } from '../campusReference'
import { buildingPlanLevels, type InteriorBuilding } from './interiorPlans'
import { campusFloorPoint } from './campusGuidance'
import { fSimpleFloor, fThresholds } from './fSimpleFloor'
import { distance, project } from '../../builder/geometry'

export type BuildingFloorView = 'all' | 'exterior' | number
interface BuildingProperties {
  campusId: CampusFeatureId
  kind: 'shell' | 'band' | 'surface' | 'room' | 'wall' | 'threshold'
  level: number
  base: number
  height: number
  elevation: number
  roomCode?: string
}
export type BuildingGeometry = FeatureCollection<Polygon, BuildingProperties>
export const floorHeight = 4.2
export const floorElevation = (level: number): number => (level - 1) * floorHeight

function cleanOutline(ring: Point2[]): Point2[] {
  const points = ring.filter((point, index) => !index || distance(point, ring[index - 1]) > .01)
  if (points.length > 1 && distance(points[0], points[points.length - 1]) < .01) points.pop()
  let changed = true
  while (changed && points.length > 3) {
    changed = false
    for (let i = 0; i < points.length && points.length > 3; i++) {
      if (distance(points[i], project(points[(i + points.length - 1) % points.length], points[(i + 1) % points.length], points[i])) <= .75) {
        points.splice(i--, 1)
        changed = true
      }
    }
  }
  return points
}

export function campusBuildingShells(reference: CampusReferenceData): BuildingGeometry {
  const features: Feature<Polygon, BuildingProperties>[] = []
  for (const footprint of reference.footprints.features) {
    const { campusId, height } = footprint.properties
    // An overview height is not evidence of a floor count.
    const levels = buildingPlanLevels[campusId as BuildingCode]?.filter((level) => level > 0)
    for (const level of levels ?? [-1]) {
      const base = levels ? floorElevation(level) : 0
      const top = levels ? base + floorHeight : height
      features.push({ type: 'Feature', geometry: footprint.geometry,
        properties: { campusId, kind: 'shell', level, base, height: top - (levels ? .18 : 0), elevation: base } })
      if (levels) features.push({ type: 'Feature', geometry: footprint.geometry,
        properties: { campusId, kind: 'band', level, base: top - .18, height: top, elevation: base } })
    }
  }
  return { type: 'FeatureCollection', features }
}

export function campusBuildingInterior(model: InteriorBuilding, view: Exclude<BuildingFloorView, 'exterior'>): BuildingGeometry {
  const id = model.buildingId as BuildingCode
  const levels = buildingPlanLevels[id]
  if (!levels || view !== 'all' && !levels.includes(view)) throw new Error(`Building ${id}: floor ${view} is not supplied.`)
  const features: Feature<Polygon, BuildingProperties>[] = []
  for (const floor of model.floors) {
    if (view === 'all' && floor.level <= 0) continue
    if (view !== 'all' && floor.level !== view) continue
    const elevation = floorElevation(floor.level)
    // MapLibre extrusions cannot go below ground. An explicitly selected basement
    // is lifted as a cutaway, never counted in the above-ground overview.
    const base = Math.max(0, elevation) + .24
    const polygon = (ring: Point2[], kind: 'surface' | 'room' | 'wall' | 'threshold', thickness: number, roomCode?: string) => {
      if (ring.length < 3) return
      const coordinates = ring.map((point) => campusFloorPoint(id, floor.level, point))
      features.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[...coordinates, coordinates[0]]] },
        properties: { campusId: id, level: floor.level, kind, base, height: base + thickness, elevation, ...(roomCode ? { roomCode } : {}) } })
    }
    const wallSegments = new Set<string>()
    const wall = (a: Point2, b: Point2, roomCode?: string) => {
      const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy)
      if (length < 1) return
      const key = [a.join(','), b.join(',')].sort().join(':')
      if (wallSegments.has(key)) return
      wallSegments.add(key)
      const ox = -dy / length * 1.2, oy = dx / length * 1.2
      polygon([[a[0] + ox, a[1] + oy], [b[0] + ox, b[1] + oy], [b[0] - ox, b[1] - oy], [a[0] - ox, a[1] - oy]], 'wall', floorHeight * .55, roomCode)
    }
    const roomWalls = (ring: Point2[], roomCode?: string) => {
      const threshold = id === 'F' ? fThresholds.find((entry) => entry.code === roomCode) : undefined
      for (let i = 0; i < ring.length; i++) {
        const [a, b] = [ring[i], ring[(i + 1) % ring.length]]
        if (threshold && a[1] === 835 && b[1] === 835 && a[0] < threshold.left && b[0] > threshold.right) {
          wall(a, [threshold.left, 835], roomCode)
          wall([threshold.right, 835], b, roomCode)
          polygon([[threshold.left, 831], [threshold.right, 831], [threshold.right, 835], [threshold.left, 835]], 'threshold', .16)
        } else wall(a, b, roomCode)
      }
    }
    if (id === 'F') {
      for (const corridor of fSimpleFloor.corridors) polygon(corridor, 'surface', .16)
      for (const room of fSimpleFloor.rooms) {
        polygon(room.outline, 'room', .16, room.code)
        roomWalls(room.outline, room.code)
      }
      continue
    }
    for (const shape of floor.shapes) {
      for (const source of shape.rings) {
        const ring = cleanOutline(source)
        const corridor = shape.color === '#ffffff'
        polygon(ring, corridor ? 'surface' : 'room', corridor ? .08 : .16)
        // Cutaway room boundaries, not extruded PDF lettering, stair treads or symbols.
        if (!corridor) roomWalls(ring)
      }
    }
    for (const path of floor.walls) {
      const xs = path.map(([x]) => x), ys = path.map(([, y]) => y)
      if (Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) < 60) continue
      // Retain long source partitions, not the short strokes inside plan symbols.
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1], b = path[i]
        if (distance(a, b) < 6) continue
        wall(a, b)
      }
    }
  }
  return { type: 'FeatureCollection', features }
}
