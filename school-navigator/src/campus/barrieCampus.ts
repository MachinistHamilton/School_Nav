import type { Point2 } from '../types/school'
import sourceUrl from '../../images/barrie _campus.pdf?url'

export type BuildingCode = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'H' | 'J' | 'K' | 'M' | 'N'
export type CampusCategory = 'All places' | 'Student support' | 'Food & drink' | 'Study' | 'Facilities'
export interface CampusBuilding {
  id: BuildingCode
  name: string
  shortName: string
  polygon: Point2[]
  label: Point2
  color: string
}
export interface CampusPlace {
  id: string
  name: string
  buildings: BuildingCode[]
  category: Exclude<CampusCategory, 'All places'>
  aliases?: string[]
}

export type LandmarkId = 'residence' | 'childcare'
  | `entrance-${'bell-farm' | 'governors' | 'cook' | 'nelson'}`
  | `parking-${'M' | 'K' | 'BK' | 'B' | 'BB' | 'J' | 'JJ' | 'A' | 'F' | 'G' | 'D' | 'EH' | 'N' | 'residence'}`
export type CampusFeatureId = BuildingCode | LandmarkId
export interface CampusLandmark {
  id: LandmarkId
  name: string
  kind: 'Parking' | 'Campus entrance' | 'Campus landmark'
  shortLabel: string
  label: Point2
  polygon?: Point2[]
  description: string
}

export const campusSource = {
  url: sourceUrl,
  title: 'Supplied Barrie campus map',
  description: 'Building names and service locations transcribed from the supplied PDF. Outlines are simplified source-guided interpretations, not surveyed geometry. The source date and current service locations have not been verified.',
  crop: { x: 140, y: 750, width: 2800, height: 1500 },
  rasterSize: { width: 2967, height: 4096 },
}

// Coordinates refer to a 1400 x 750 half-size crop of the supplied PDF raster.
// Connected sections are interpreted individually; these are not detector outputs.
export const barrieBuildings: CampusBuilding[] = [
  { id: 'A', name: 'Centre for Engineering Technologies / Centre for Sustainable Technologies', shortName: 'Engineering & sustainability',
    polygon: [[679,508],[774,508],[774,523],[798,523],[798,598],[746,598],[746,665],[698,665],[698,555],[679,555]],
    label: [722,575], color: '#83b9c5' },
  { id: 'B', name: 'Founders Building', shortName: 'Founders Building',
    polygon: [[482,552],[536,552],[536,657],[507,657],[507,672],[496,672],[496,678],[397,678],[397,636],[482,636]],
    label: [455,654], color: '#a2b6d3' },
  { id: 'C', name: 'Student Services Centre', shortName: 'Student Services',
    polygon: [[535,430],[561,449],[576,449],[597,433],[633,465],[594,502],[606,520],[567,560],[527,524],[547,504],[500,465]],
    label: [563,492], color: '#e4b287' },
  { id: 'D', name: 'Helen and Arch Brown Centre for Design and Visual Arts', shortName: 'Design & visual arts',
    polygon: [[715,369],[827,369],[827,420],[803,420],[803,453],[747,453],[747,420],[715,420]],
    label: [772,405], color: '#b3a7d2' },
  { id: 'E', name: 'Centre for Hospitality, Tourism and Recreation / Henry Bernick Entrepreneurship Centre', shortName: 'Hospitality & entrepreneurship',
    polygon: [[638,355],[700,355],[700,443],[661,443],[609,389]],
    label: [668,393], color: '#99c4b0' },
  { id: 'F', name: 'Centre for Skilled Trades', shortName: 'Skilled Trades',
    polygon: [[881,477],[930,477],[930,634],[851,634],[851,548],[897,548],[897,535],[881,535]],
    label: [897,587], color: '#c9b994' },
  { id: 'H', name: 'Automotive Business School of Canada', shortName: 'Automotive Business',
    polygon: [[637,266],[700,266],[700,353],[639,353],[639,342],[629,342],[629,325],[635,325],[635,290],[625,290],[625,281]],
    label: [669,310], color: '#a8c4cd' },
  { id: 'J', name: 'Student Life Centre', shortName: 'Student Life',
    polygon: [[573,564],[628,510],[678,510],[678,652],[573,630]],
    label: [631,585], color: '#b6cba4' },
  { id: 'K', name: 'University Partnership Centre', shortName: 'University Partnership',
    polygon: [[381,497],[396,497],[396,491],[482,491],[482,511],[527,511],[545,528],[530,548],[535,554],[397,554],[397,512]],
    label: [452,527], color: '#92bcb6' },
  { id: 'M', name: 'Sadlon Centre for Health, Wellness and Sciences', shortName: 'Health & wellness',
    polygon: [[418,188],[500,188],[500,253],[497,253],[497,362],[501,362],[501,415],[418,415]],
    label: [460,310], color: '#a6bddb' },
  { id: 'N', name: 'Peter B. Moore Advanced Technology Centre', shortName: 'Advanced Technology',
    polygon: [[625,188],[657,188],[657,168],[710,168],[710,187],[750,187],[750,236],[691,236],[691,266],[683,266],[683,244],[635,244],[635,225],[629,225],[629,196],[625,196]],
    label: [687,209], color: '#89b9b9' },
]

const parkingNote = 'Parking area marked on the supplied map. Permit rules, availability and accessible spaces have not been verified. Check posted signs or the Parking Office in Building B.'
const entranceNote = 'Campus road entrance marked on the supplied map, not a building doorway. Current access and safe pedestrian connections have not been verified.'

export const campusLandmarks: CampusLandmark[] = [
  { id: 'residence', name: 'Student Residence', kind: 'Campus landmark', shortLabel: 'Res',
    label: [1020, 139],
    polygon: [[941,152],[968,125],[976,133],[976,125],[1078,125],[1078,153],[981,153],[981,165],[969,165],[969,246],[941,246],[941,160],[949,160]],
    description: 'Student Residence is labelled beside Residence Road on the supplied map. Its footprint is source-traced; the displayed height is illustrative.' },
  { id: 'childcare', name: 'YMCA Child Care Centre', kind: 'Campus landmark', shortLabel: 'YMCA',
    label: [895, 719], polygon: [[871,701],[923,701],[923,739],[891,739],[891,750],[871,750]],
    description: 'YMCA Child Care Centre is labelled beside the Cook Street entrance. Its footprint is source-traced; the displayed height is illustrative.' },
  // Preserve the existing link ID while correcting the road name against the geographic map.
  { id: 'entrance-bell-farm', name: 'Duckworth Street campus entrance', kind: 'Campus entrance', shortLabel: 'IN', label: [38, 690], description: entranceNote },
  { id: 'entrance-governors', name: "Governor's Drive campus entrance", kind: 'Campus entrance', shortLabel: 'IN', label: [560, 18], description: entranceNote },
  { id: 'entrance-cook', name: 'Cook Street campus entrance', kind: 'Campus entrance', shortLabel: 'IN', label: [750, 731], description: entranceNote },
  { id: 'entrance-nelson', name: 'Nelson Street campus entrance', kind: 'Campus entrance', shortLabel: 'IN', label: [1168, 731], description: entranceNote },
  { id: 'parking-M', name: 'Parking M', kind: 'Parking', shortLabel: 'P M', label: [300, 347], description: parkingNote },
  { id: 'parking-K', name: 'Parking K', kind: 'Parking', shortLabel: 'P K', label: [300, 505], description: parkingNote },
  { id: 'parking-BK', name: 'Parking B/K', kind: 'Parking', shortLabel: 'P B/K', label: [114, 570], description: parkingNote },
  { id: 'parking-B', name: 'Parking B', kind: 'Parking', shortLabel: 'P B', label: [300, 626], description: parkingNote },
  { id: 'parking-BB', name: 'Parking BB', kind: 'Parking', shortLabel: 'P BB', label: [300, 705], description: parkingNote },
  { id: 'parking-J', name: 'Parking J', kind: 'Parking', shortLabel: 'P J', label: [615, 659], description: parkingNote },
  { id: 'parking-JJ', name: 'Parking JJ', kind: 'Parking', shortLabel: 'P JJ', label: [615, 712], description: parkingNote },
  { id: 'parking-A', name: 'Parking A', kind: 'Parking', shortLabel: 'P A', label: [805, 637], description: parkingNote },
  { id: 'parking-F', name: 'Parking F', kind: 'Parking', shortLabel: 'P F', label: [999, 593], description: parkingNote },
  { id: 'parking-G', name: 'Parking G', kind: 'Parking', shortLabel: 'P G', label: [1134, 684], description: parkingNote },
  { id: 'parking-D', name: 'Parking D', kind: 'Parking', shortLabel: 'P D', label: [910, 317], description: parkingNote },
  { id: 'parking-EH', name: 'Parking E/H', kind: 'Parking', shortLabel: 'P E/H', label: [782, 302], description: parkingNote },
  { id: 'parking-N', name: 'Parking N', kind: 'Parking', shortLabel: 'P N', label: [782, 204], description: parkingNote },
  { id: 'parking-residence', name: 'Residence Parking', kind: 'Parking', shortLabel: 'P Res', label: [978, 80], description: parkingNote },
]

export const campusPlaces: CampusPlace[] = [
  { id: 'welcome', name: 'Welcome Centre', buildings: ['C'], category: 'Student support' },
  { id: 'library', name: 'Library', buildings: ['K'], category: 'Study' },
  { id: 'registrar', name: 'Office of the Registrar', buildings: ['C'], category: 'Student support' },
  { id: 'financial-aid', name: 'Financial Aid', buildings: ['C'], category: 'Student support' },
  { id: 'bookstore', name: 'Bear Essentials Bookstore', buildings: ['K'], category: 'Facilities' },
  { id: 'cafeteria', name: 'Marketplace Cafeteria', buildings: ['C', 'F'], category: 'Food & drink' },
  { id: 'fitness', name: 'Athletics and Fitness Centre', buildings: ['J'], category: 'Facilities' },
  { id: 'security', name: 'Campus Security', buildings: ['E'], category: 'Student support' },
  { id: 'academic', name: 'Academic Success', buildings: ['K'], category: 'Study' },
  { id: 'alumni', name: 'Alumni Hall', buildings: ['K'], category: 'Facilities' },
  { id: 'first-aid', name: 'First Aid', buildings: ['B'], category: 'Student support' },
  { id: 'gallery', name: 'Gallery', buildings: ['D'], category: 'Facilities' },
  { id: 'gcsa-office', name: 'GCSA Office', buildings: ['A'], category: 'Student support' },
  { id: 'gcsa-lounge', name: 'GCSA Lounge', buildings: ['C'], category: 'Facilities' },
  { id: 'theatre', name: 'Georgian Theatre', buildings: ['C'], category: 'Facilities' },
  { id: 'dining', name: 'Georgian Dining Room', buildings: ['E'], category: 'Food & drink' },
  { id: 'indigenous', name: 'Indigenous Resource Centre', buildings: ['M'], category: 'Student support' },
  { id: 'lost-found', name: 'Lost and Found', buildings: ['E'], category: 'Student support' },
  { id: 'math', name: 'Math Centre', buildings: ['K'], category: 'Study' },
  { id: 'media', name: 'Media Services', buildings: ['E'], category: 'Facilities' },
  { id: 'parking', name: 'Parking Office', buildings: ['B'], category: 'Facilities' },
  { id: 'prayer', name: 'Prayer Room', buildings: ['B'], category: 'Facilities' },
  { id: 'clinic', name: 'Rotary Community Clinic', buildings: ['M'], category: 'Student support' },
  { id: 'rowntree', name: 'Rowntree Theatre', buildings: ['H'], category: 'Facilities' },
  { id: 'international', name: 'Segal International Centre', buildings: ['C'], category: 'Student support' },
  { id: 'success', name: 'Student Success', buildings: ['B'], category: 'Student support' },
  { id: 'testing', name: 'Testing Centre', buildings: ['B'], category: 'Study' },
  { id: 'first-class', name: 'The First Class Cafe', buildings: ['J'], category: 'Food & drink' },
  { id: 'last-class', name: 'The Last Class Restaurant and Pub', aliases: ['The Last Class'], buildings: ['J'], category: 'Food & drink' },
  { id: 'tim-hortons', name: 'Tim Hortons', buildings: ['C', 'M'], category: 'Food & drink' },
  { id: 'writing', name: 'Writing Centre', buildings: ['K'], category: 'Study' },
]

// Context lines reproduce broad road placement only; they are NOT a routing graph.
export const campusRoads: Array<{ name: string; points: Point2[] }> = [
  { name: 'Grizzlies Way', points: [[365,175],[365,690],[810,690],[835,670],[835,155],[565,155],[365,155],[355,175]] },
  { name: "Governor's Drive", points: [[560,0],[560,337]] },
  { name: 'Residence Road', points: [[835,155],[865,100],[1080,100]] },
  { name: 'Georgian Drive', points: [[0,419],[150,419],[206,400],[231,370],[280,200],[330,135],[565,0]] },
  { name: "President's Drive", points: [[180,685],[180,480],[215,446],[365,425],[463,425]] },
  { name: 'Grizzlies Way south', points: [[40,690],[365,690],[835,690]] },
]

function nameDistance(left: string, right: string): number {
  const rows = Array.from({ length: left.length + 1 }, (_, i) =>
    Array.from({ length: right.length + 1 }, (_, j) => i === 0 ? j : j === 0 ? i : 0))
  for (let i = 1; i <= left.length; i++) for (let j = 1; j <= right.length; j++) {
    rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1,
      rows[i - 1][j - 1] + (left[i - 1] === right[j - 1] ? 0 : 1))
    if (i > 1 && j > 1 && left[i - 1] === right[j - 2] && left[i - 2] === right[j - 1]) {
      rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1)
    }
  }
  return rows[left.length][right.length]
}

export function searchCampus(query: string, category: CampusCategory = 'All places') {
  const normalized = query.trim().toLocaleLowerCase().replace(/\s+/g, ' ')
  const roomMatch = normalized.match(/^(?:room\s+)?([a-z])[\s-]*(\d{1,4}[a-z]?)$/)
  if (roomMatch) {
    const building = barrieBuildings.find((item) => item.id === roomMatch[1].toUpperCase())
    return {
      room: { code: `${roomMatch[1]}${roomMatch[2]}`.toUpperCase(), buildingId: building?.id ?? null },
      buildings: building ? [building] : [], places: [], landmarks: [], suggestion: null,
    }
  }
  const code = normalized.replace(/^(?:building|bldg\.?)\s+/, '').toUpperCase()
  const places = campusPlaces.filter((place) => (category === 'All places' || category === place.category) &&
    (!normalized || [place.name, ...place.aliases ?? []].some((name) => name.toLocaleLowerCase().includes(normalized)) || place.buildings.some((building) => building === code)))
  const buildings = category === 'All places' ? barrieBuildings.filter((building) =>
    !normalized || building.id === code || `${building.name} ${building.shortName}`.toLocaleLowerCase().includes(normalized)) : []
  const landmarks = category === 'All places' || category === 'Facilities' ? campusLandmarks.filter((landmark) =>
    !normalized || `${landmark.name} ${landmark.kind}`.toLocaleLowerCase().includes(normalized)) : []
  let suggestion: string | null = null
  if (!places.length && !buildings.length && !landmarks.length && normalized.length >= 4 && normalized.length <= 80) {
    const names = [
      ...campusPlaces.filter((place) => category === 'All places' || category === place.category).map((place) => place.name),
      ...category === 'All places' ? barrieBuildings.map((building) => building.shortName) : [],
      ...category === 'All places' || category === 'Facilities' ? campusLandmarks.map((landmark) => landmark.name) : [],
    ]
    const threshold = normalized.length < 8 ? 1 : 2
    const matches = names.map((name) => {
      const lower = name.toLocaleLowerCase()
      const distance = Math.min(...[lower, ...lower.split(/\s+/)].filter((text) =>
        Math.abs(text.length - normalized.length) <= threshold).map((text) => nameDistance(normalized, text)))
      return { name, distance }
    }).filter((match) => match.distance <= threshold).sort((a, b) => a.distance - b.distance || a.name.localeCompare(b.name))
    suggestion = matches[0]?.name ?? null
  }
  return { places, buildings, landmarks, room: null, suggestion }
}

export function campusPoint(point: Point2, height = 0): [number, number, number] {
  return [(point[0] - 660) / 10, height, (point[1] - 420) / 10]
}

export function campusSourcePlane(pixelWidth: number, pixelHeight: number) {
  return {
    width: pixelWidth / 20,
    depth: pixelHeight / 20,
    position: campusPoint([
      pixelWidth / 4 - campusSource.crop.x / 2,
      pixelHeight / 4 - campusSource.crop.y / 2,
    ], -0.1),
  }
}
