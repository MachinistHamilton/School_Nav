import type { Point2 } from '../../types/school'
import type { BuildingCode } from '../barrieCampus'
import { fSimpleFloor } from './fSimpleFloor'
import { indoor } from './indoorData'
import { planToMetres } from './geographicRegistration'
import { planRooms } from './interiorPlans'

// A floor as flat shapes in its own plan coordinates (PDF points), ready to draw. Because it never
// touches the map, floors cannot be misaligned and nothing depends on the street-map registration.
export interface PlanSceneRoom { code: string; ring: Point2[]; label: Point2 }
export interface PlanScene {
  buildingId: string
  level: number
  bounds: [number, number, number, number]
  // Plan points per metre on this floor, so sizes can be set in real-world terms.
  perMetre: number
  shell: Point2[][]
  halls: Point2[][]
  rooms: PlanSceneRoom[]
  doors: Point2[]
  stairs: { c: Point2; box: [number, number, number, number] }[]
  lifts: Point2[]
  entrances: Point2[]
}

const ringOf = (flat: number[]): Point2[] => Array.from({ length: Math.floor(flat.length / 2) }, (_, i) => [flat[i * 2], flat[i * 2 + 1]])

function boundsOf(rings: Point2[][]): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const ring of rings) for (const [x, y] of ring) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
  return [x0, y0, x1, y1]
}

export function planScene(buildingId: string, level: number): PlanScene | undefined {
  const origin = planToMetres(buildingId as BuildingCode, level, [0, 0]), unit = planToMetres(buildingId as BuildingCode, level, [1, 0])
  const perMetre = 1 / (Math.hypot(unit[0] - origin[0], unit[1] - origin[1]) || 1)
  if (buildingId === 'F') {
    if (level !== 1) return undefined
    const halls = fSimpleFloor.corridors
    const rooms = fSimpleFloor.rooms.map((room) => ({ code: room.code, ring: room.outline,
      label: planRooms.find((entry) => entry.code === room.code)?.point ?? room.outline[0] }))
    const shell = [...halls, ...fSimpleFloor.rooms.map((room) => room.outline)]
    return { buildingId, level, bounds: boundsOf(shell), perMetre, shell: [], halls, rooms, doors: [], stairs: [], lifts: [],
      entrances: fSimpleFloor.landmarks.filter((item) => item.kind === 'entrance').map((item) => item.point) }
  }
  const floor = indoor[buildingId]?.[String(level)]
  if (!floor) return undefined
  const shell = floor.shapes.shell.map(ringOf)
  const labelOf = new Map(floor.rooms.map((room) => [room.code, room.c]))
  const rooms = floor.shapes.rooms.map((room): PlanSceneRoom => {
    const ring = ringOf(room.r)
    const code = room.k.find((key) => labelOf.has(key)) ?? room.k[0]
    const [x0, y0, x1, y1] = boundsOf([ring])
    return { code: code ?? '', ring, label: (code && labelOf.get(code)) || [(x0 + x1) / 2, (y0 + y1) / 2] }
  })
  return {
    buildingId, level, bounds: boundsOf(shell.length ? shell : rooms.map((room) => room.ring)), perMetre, shell,
    halls: floor.shapes.halls.map(ringOf), rooms,
    doors: floor.rooms.filter((room) => room.ok && room.w > 0).map((room) => room.d),
    stairs: floor.stairs.map((stair) => ({ c: stair.c, box: stair.b })),
    lifts: floor.lifts.map((lift) => lift.c),
    entrances: floor.entrances.map((entrance) => entrance.p),
  }
}
