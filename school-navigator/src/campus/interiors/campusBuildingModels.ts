import type { Feature, FeatureCollection, Polygon } from 'geojson'
import type { Point2 } from '../../types/school'
import type { CampusFeatureId, BuildingCode } from '../barrieCampus'
import { referencePoint, type CampusReferenceData } from '../campusReference'
import { buildingPlanLevels, type InteriorBuilding } from './interiorPlans'
import { floorRegistration, registerFloorPoint } from './floorRegistration'
import { fSimpleFloor } from './fSimpleFloor'

export type BuildingFloorView = 'all' | 'exterior' | number
interface BuildingProperties {
  campusId: CampusFeatureId
  kind: 'shell' | 'band' | 'surface' | 'room' | 'wall'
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
    const registration = floorRegistration(id, floor.level)
    const elevation = floorElevation(floor.level)
    // MapLibre extrusions cannot go below ground. An explicitly selected basement
    // is lifted as a cutaway, never counted in the above-ground overview.
    const base = Math.max(0, elevation) + .24
    const polygon = (ring: Point2[], kind: 'surface' | 'room' | 'wall', thickness: number, roomCode?: string) => {
      if (ring.length < 3) return
      const coordinates = ring.map((point) => referencePoint(registerFloorPoint(registration, point)))
      features.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[...coordinates, coordinates[0]]] },
        properties: { campusId: id, level: floor.level, kind, base, height: base + thickness, elevation, ...(roomCode ? { roomCode } : {}) } })
    }
    if (id === 'F') {
      for (const corridor of fSimpleFloor.corridors) polygon(corridor, 'surface', .16)
      for (const room of fSimpleFloor.rooms) {
        polygon(room.outline, 'room', .16, room.code)
        for (let i = 0; i < room.outline.length; i++) {
          const a = room.outline[i], b = room.outline[(i + 1) % room.outline.length]
          const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy)
          const ox = -dy / length * 1.2, oy = dx / length * 1.2
          polygon([[a[0] + ox, a[1] + oy], [b[0] + ox, b[1] + oy], [b[0] - ox, b[1] - oy], [a[0] - ox, a[1] - oy]], 'wall', floorHeight * .55, room.code)
        }
      }
      continue
    }
    for (const shape of floor.shapes) {
      for (const ring of shape.rings) polygon(ring, shape.color === '#ffffff' ? 'surface' : 'room', .16)
    }
    for (const path of floor.walls) {
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1], b = path[i]
        const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy)
        if (length < 1) continue
        // A thin source-coordinate strip, transformed with the floor itself.
        const ox = -dy / length * 1.2, oy = dx / length * 1.2
        polygon([[a[0] + ox, a[1] + oy], [b[0] + ox, b[1] + oy], [b[0] - ox, b[1] - oy], [a[0] - ox, a[1] - oy]], 'wall', floorHeight * .7)
      }
    }
  }
  return { type: 'FeatureCollection', features }
}
