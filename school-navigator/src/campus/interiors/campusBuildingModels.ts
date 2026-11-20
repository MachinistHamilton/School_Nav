import type { Feature, FeatureCollection, Polygon } from 'geojson'
import type { Point2 } from '../../types/school'
import type { CampusFeatureId, BuildingCode } from '../barrieCampus'
import type { CampusReferenceData } from '../campusReference'
import { buildingPlanLevels, type InteriorBuilding } from './interiorPlans'
import { campusFloorPoint } from './campusGuidance'
import { fSimpleFloor, fThresholds } from './fSimpleFloor'
import { indoor } from './indoorData'
import { planToMetres } from './geographicRegistration'

export type BuildingFloorView = 'all' | 'exterior' | number
interface BuildingProperties {
  campusId: CampusFeatureId
  kind: 'shell' | 'band' | 'surface' | 'room' | 'wall' | 'threshold' | 'stair' | 'lift'
  level: number
  base: number
  height: number
  elevation: number
  roomCode?: string
}
export type BuildingGeometry = FeatureCollection<Polygon, BuildingProperties>
export const floorHeight = 4.2
export const floorElevation = (level: number): number => (level - 1) * floorHeight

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
    const polygon = (ring: Point2[], kind: BuildingProperties['kind'], thickness: number, roomCode?: string) => {
      if (ring.length < 3) return
      const coordinates = ring.map((point) => campusFloorPoint(id, floor.level, point))
      features.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[...coordinates, coordinates[0]]] },
        properties: { campusId: id, level: floor.level, kind, base, height: base + thickness, elevation, ...(roomCode ? { roomCode } : {}) } })
    }
    const wallSegments = new Set<string>()
    // Plans are drawn at different scales, so wall thickness and door width are set in metres.
    const origin = planToMetres(id, floor.level, [0, 0]), unit = planToMetres(id, floor.level, [1, 0])
    const metresPerPoint = Math.hypot(unit[0] - origin[0], unit[1] - origin[1]) || 1
    const derived = id === 'F' ? undefined : indoor[id]?.[floor.level]
    const wallHalf = derived ? Math.min(2.6, Math.max(.5, .17 / metresPerPoint)) : 1.2
    // Derived doors and entrances (see scripts/buildCampusIndoor.mjs) open a gap where a wall passes them.
    const doorways = !derived ? [] : [
      ...derived.rooms.filter((room) => room.ok && room.w > 0).map((room) => ({ d: room.d, reach: 1.6 })),
      ...derived.entrances.map((entrance) => ({ d: entrance.p, reach: 4 })),
    ]
    const doorHalf = .55 / metresPerPoint
    const slab = (a: Point2, b: Point2, roomCode?: string) => {
      const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy)
      if (length < 1) return
      const ox = -dy / length * wallHalf, oy = dx / length * wallHalf
      polygon([[a[0] + ox, a[1] + oy], [b[0] + ox, b[1] + oy], [b[0] - ox, b[1] - oy], [a[0] - ox, a[1] - oy]], 'wall', floorHeight * .55, roomCode)
    }
    const wall = (a: Point2, b: Point2, roomCode?: string) => {
      const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy)
      if (length < 1) return
      const key = [a.join(','), b.join(',')].sort().join(':')
      if (wallSegments.has(key)) return
      wallSegments.add(key)
      const gaps = doorways.flatMap(({ d, reach }) => {
        const t = ((d[0] - a[0]) * dx + (d[1] - a[1]) * dy) / (length * length)
        const off = Math.hypot(a[0] + dx * t - d[0], a[1] + dy * t - d[1])
        return t > 0 && t < 1 && off * metresPerPoint <= reach ? [{ t, half: doorHalf / length }] : []
      }).sort((p, q) => p.t - q.t)
      let start = 0
      for (const { t, half } of gaps) {
        const from = Math.max(start, t - half), to = Math.min(1, t + half)
        if (from > start) slab([a[0] + dx * start, a[1] + dy * start], [a[0] + dx * from, a[1] + dy * from], roomCode)
        const nx = -dy / length * wallHalf * 1.6, ny = dx / length * wallHalf * 1.6
        const [p, q]: Point2[] = [[a[0] + dx * from, a[1] + dy * from], [a[0] + dx * to, a[1] + dy * to]]
        polygon([[p[0] + nx, p[1] + ny], [q[0] + nx, q[1] + ny], [q[0] - nx, q[1] - ny], [p[0] - nx, p[1] - ny]], 'threshold', .16)
        start = Math.max(start, to)
      }
      slab([a[0] + dx * start, a[1] + dy * start], b, roomCode)
    }
    const roomWalls = (ring: Point2[], roomCode?: string) => {
      const threshold = id === 'F' ? fThresholds.find((entry) => entry.code === roomCode) : undefined
      for (let i = 0; i < ring.length; i++) {
        const [a, b] = [ring[i], ring[(i + 1) % ring.length]]
        if (threshold && a[1] === threshold.edge && b[1] === threshold.edge && Math.min(a[0], b[0]) < threshold.left && Math.max(a[0], b[0]) > threshold.right) {
          const [first, second] = a[0] < b[0] ? [a, b] : [b, a]
          wall(first, [threshold.left, threshold.edge], roomCode)
          wall([threshold.right, threshold.edge], second, roomCode)
          // The doorstep reaches 4 drawing units into the corridor, which lies below the north rooms and above the south ones.
          const step = threshold.edge === 835 ? -4 : 4
          polygon([[threshold.left, threshold.edge + step], [threshold.right, threshold.edge + step], [threshold.right, threshold.edge], [threshold.left, threshold.edge]], 'threshold', .16)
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
    if (derived) {
      const ringOf = (flat: number[]): Point2[] => Array.from({ length: Math.floor(flat.length / 2) }, (_, i) => [flat[i * 2], flat[i * 2 + 1]])
      // A floor under everything, so seams between rooms read as floor rather than as holes.
      for (const flat of derived.shapes.shell) polygon(ringOf(flat), 'surface', .04)
      for (const flat of derived.shapes.halls) polygon(ringOf(flat), 'surface', .08)
      for (const room of derived.shapes.rooms) {
        const ring = ringOf(room.r)
        polygon(ring, 'room', .16, room.k[0])
        roomWalls(ring, room.k[0])
      }
      for (const flat of derived.shapes.shell) {
        const ring = ringOf(flat)
        for (let i = 0; i < ring.length; i++) wall(ring[i], ring[(i + 1) % ring.length])
      }
      // Stairs: a stepped ramp along the longer side of the stairwell; lifts: a dark shaft.
      for (const stair of derived.stairs) {
        const [x0, y0, x1, y1] = stair.b
        const alongX = x1 - x0 >= y1 - y0, steps = 8, rise = floorHeight * .55
        for (let k = 0; k < steps; k++) {
          const a = k / steps, b = (k + 1) / steps
          const strip: Point2[] = alongX
            ? [[x0 + (x1 - x0) * a, y0], [x0 + (x1 - x0) * b, y0], [x0 + (x1 - x0) * b, y1], [x0 + (x1 - x0) * a, y1]]
            : [[x0, y0 + (y1 - y0) * a], [x1, y0 + (y1 - y0) * a], [x1, y0 + (y1 - y0) * b], [x0, y0 + (y1 - y0) * b]]
          polygon(strip, 'stair', .2 + rise * b)
        }
      }
      for (const lift of derived.lifts) {
        const r = 1.1 / metresPerPoint
        polygon([[lift.c[0] - r, lift.c[1] - r], [lift.c[0] + r, lift.c[1] - r], [lift.c[0] + r, lift.c[1] + r], [lift.c[0] - r, lift.c[1] + r]], 'lift', floorHeight * .7)
      }
      continue
    }
  }
  return { type: 'FeatureCollection', features }
}
