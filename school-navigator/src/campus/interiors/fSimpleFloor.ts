import type { Point2 } from '../../types/school'

interface SimpleRoom { code: string; outline: Point2[] }
interface SimpleLandmark { id: string; kind: 'entrance' | 'washroom'; name: string; point: Point2 }

// Recesses visible on the corridor side of the supplied sheet (F110, F112, F114), and an assumed
// opening in the middle of the corridor-side wall of every other room that borders the corridor.
// These are display-only openings; current door use and access have not been checked.
// `edge` is the y of the room wall that faces the corridor.
export const fThresholds: { code: string; left: number; right: number; edge: 796 | 835; assumed?: true }[] = [
  { code: 'F110', left: 581, right: 591, edge: 835 },
  { code: 'F112', left: 744, right: 756, edge: 835 },
  { code: 'F114', left: 823, right: 835, edge: 835 },
  { code: 'F115', left: 906.5, right: 918.5, edge: 835, assumed: true },
  { code: 'F116A', left: 987.5, right: 999.5, edge: 835, assumed: true },
  { code: 'F116B', left: 1069.5, right: 1081.5, edge: 835, assumed: true },
  { code: 'F121', left: 714.5, right: 726.5, edge: 796, assumed: true },
  { code: 'F120B', left: 815.5, right: 827.5, edge: 796, assumed: true },
  { code: 'F120A', left: 884, right: 896, edge: 796, assumed: true },
  { code: 'F119', left: 970.5, right: 982.5, edge: 796, assumed: true },
  { code: 'F118', left: 1067, right: 1079, edge: 796, assumed: true },
]

const rectangle = (x: number, y: number, right: number, bottom: number): Point2[] =>
  [[x, y], [right, y], [right, bottom], [x, bottom]]

// Manually simplified from F.pdf in its PDF-point frame. These are room areas,
// not surveyed boundaries or evidence of internal door openings.
export const fSimpleFloor: {
  bounds: [number, number, number, number]
  rooms: SimpleRoom[]
  corridors: Point2[][]
  landmarks: SimpleLandmark[]
} = {
  bounds: [80, 410, 1070, 570],
  rooms: [
    { code: 'F125A', outline: [[97, 431], [489, 431], [489, 659], [516, 659], [516, 697], [414, 697], [414, 747], [97, 747]] },
    { code: 'F127', outline: rectangle(489, 431, 572, 503) },
    { code: 'F128', outline: rectangle(516, 503, 572, 553) },
    { code: 'F129', outline: rectangle(489, 553, 572, 603) },
    { code: 'F130', outline: rectangle(489, 603, 572, 659) },
    { code: 'F126B', outline: rectangle(572, 431, 924, 553) },
    { code: 'F126A', outline: [[572, 553], [924, 553], [924, 697], [516, 697], [516, 659], [572, 659]] },
    { code: 'F117', outline: rectangle(924, 431, 1091, 697) },
    { code: 'F121', outline: rectangle(653, 697, 788, 796) },
    { code: 'F120B', outline: rectangle(788, 697, 855, 796) },
    { code: 'F120A', outline: rectangle(855, 697, 925, 796) },
    { code: 'F119', outline: rectangle(925, 697, 1028, 796) },
    { code: 'F118', outline: rectangle(1028, 697, 1118, 796) },
    { code: 'F110', outline: rectangle(545, 835, 708, 958) },
    { code: 'F112', outline: rectangle(708, 835, 790, 958) },
    { code: 'F114', outline: rectangle(790, 835, 871, 958) },
    { code: 'F115', outline: rectangle(871, 835, 954, 958) },
    { code: 'F116A', outline: rectangle(954, 835, 1033, 958) },
    { code: 'F116B', outline: rectangle(1033, 835, 1118, 958) },
  ],
  corridors: [[[510, 697], [545, 697], [545, 796], [1118, 796], [1118, 831], [510, 831]]],
  landmarks: [
    { id: 'washrooms', kind: 'washroom', name: 'Washrooms', point: [568, 760] },
    { id: 'lower', kind: 'entrance', name: 'Entrance by washrooms (source-marked)', point: [526, 845] },
    { id: 'right', kind: 'entrance', name: 'Main corridor entrance (source-marked)', point: [1130, 811] },
    { id: 'workshop', kind: 'entrance', name: 'F117 entrance (source-marked; no reviewed approach)', point: [1105, 655] },
  ],
}
