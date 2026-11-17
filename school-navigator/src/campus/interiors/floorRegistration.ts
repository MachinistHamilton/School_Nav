import type { BuildingCode } from '../barrieCampus'
import type { Point2 } from '../../types/school'

export interface FloorRegistration {
  source: [Point2, Point2]
  campus: [Point2, Point2]
}

interface BuildingRegistration {
  pdfPerPixel: number
  campus: [Point2, Point2]
  floors: Record<number, [Point2, Point2]>
  anchors: string
}

// Control points read from the full-sheet review renders (2000px tall, except D/F/J).
// Campus positions are schematic. Similarity transforms preserve shape, never warp
// a floor to its bounding box. Shared cores align floors even when crops differ.
const registrations: Partial<Record<BuildingCode, BuildingRegistration>> = {
  A: { pdfPerPixel: 2556 / 2000, campus: [[680, 545], [798, 535]],
    floors: { 1: [[183, 1080], [705, 1018]], 2: [[183, 551], [762, 474]] }, anchors: 'West and east stair cores' },
  C: { pdfPerPixel: 3491.93 / 2000, campus: [[599, 521], [534, 455]],
    floors: { 1: [[320, 1315], [356, 1710]], 2: [[343, 777], [374, 1172]], 3: [[316, 243], [356, 643]] }, anchors: 'South and north stair cores' },
  D: { pdfPerPixel: 1, campus: [[715, 369], [827, 369]],
    floors: { 1: [[170, 426], [1096, 426]] }, anchors: 'West/east extent along the north facade' },
  E: { pdfPerPixel: 3456 / 2000, campus: [[696, 384], [690, 435]],
    floors: { 0: [[409, 1335], [366, 1628]], 1: [[464, 857], [431, 1120]], 2: [[461, 325], [415, 586]] }, anchors: 'North-east and south-east stair cores' },
  F: { pdfPerPixel: 1, campus: [[930, 477], [930, 626]],
    floors: { 1: [[97.046, 431.154], [1090.87, 431.154]] }, anchors: 'Ends of the long workshop facade' },
  H: { pdfPerPixel: 2520 / 2000, campus: [[700, 266], [700, 328]],
    floors: { 1: [[665, 1124], [665, 1451]], 2: [[670, 323], [670, 690]] }, anchors: 'East classroom-wing facade' },
  J: { pdfPerPixel: 1, campus: [[585, 646], [631, 646]],
    floors: { 1: [[295, 936], [295, 1177]], 2: [[253, 330], [253, 585]] }, anchors: 'West gymnasium facade' },
  K: { pdfPerPixel: 3456 / 2000, campus: [[524, 520], [503, 520]],
    floors: { 1: [[430, 1227], [423, 1324]], 2: [[311, 682], [309, 761]], 3: [[282, 314], [267, 448]] }, anchors: 'C-link stair and central lift core' },
  M: { pdfPerPixel: 2520 / 2000, campus: [[485, 415], [485, 188]],
    floors: { 1: [[112, 1322], [797, 1322]], 2: [[131, 871], [807, 871]], 3: [[111, 386], [795, 386]] }, anchors: 'South and north ends of the main corridor' },
  N: { pdfPerPixel: 3528 / 2000, campus: [[625, 218], [750, 218]],
    floors: { 1: [[90, 1444], [649, 1444]], 2: [[93, 894], [670, 894]], 3: [[90, 405], [675, 405]] }, anchors: 'West and east ends of the main corridor' },
}

export function floorRegistration(buildingId: BuildingCode, level: number): FloorRegistration {
  const building = registrations[buildingId]
  const anchors = building?.floors[level]
  if (!building || !anchors) throw new Error(`Building ${buildingId}, Level ${level} has no reviewed display alignment.`)
  return {
    source: [
      [anchors[0][0] * building.pdfPerPixel, anchors[0][1] * building.pdfPerPixel],
      [anchors[1][0] * building.pdfPerPixel, anchors[1][1] * building.pdfPerPixel],
    ],
    campus: building.campus,
  }
}

export function registerFloorPoint(registration: FloorRegistration, point: Point2): Point2 {
  const [a, b] = registration.source, [c, d] = registration.campus
  const sx = b[0] - a[0], sy = b[1] - a[1]
  const tx = d[0] - c[0], ty = d[1] - c[1]
  const length = sx * sx + sy * sy
  if (!Number.isFinite(length) || length <= 0 || !Number.isFinite(tx * tx + ty * ty) || tx * tx + ty * ty <= 0) {
    throw new Error('Floor alignment needs two distinct source and campus anchors.')
  }
  const real = (tx * sx + ty * sy) / length
  const imaginary = (ty * sx - tx * sy) / length
  const x = point[0] - a[0], y = point[1] - a[1]
  return [c[0] + real * x - imaginary * y, c[1] + imaginary * x + real * y]
}
