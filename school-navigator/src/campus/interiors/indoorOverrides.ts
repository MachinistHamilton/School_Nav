import type { Point2 } from '../../types/school'

// The generated indoor data (scripts/buildCampusIndoor.mjs) is a best guess from the plan drawings.
// Overrides are a small, hand-made layer on top of it, saved separately so regenerating never loses
// a correction. Everything is in each floor's plan coordinates (PDF points).
export interface IndoorEntrance { p: Point2; n: number; g?: number; a?: number; ov?: 1; v?: 1; k?: 1 }
export interface IndoorStair { c: Point2; b: [number, number, number, number]; n: number; g?: number; a?: number; ov?: 1; v?: 1 }
export interface IndoorLift { c: Point2; n: number; g?: number; a?: number; ov?: 1; v?: 1 }
export interface IndoorRoom { code: string; c: Point2; d: Point2; w: number; est: number; n: number; ok: number; ov?: 1; v?: 1 }
export interface IndoorFloor {
  entrances: IndoorEntrance[]
  nodes: Point2[]
  rooms: IndoorRoom[]
  edges: [number, number, number[]][]
  stairs: IndoorStair[]
  lifts: IndoorLift[]
  unit: number | null
  shapes: { rooms: { k: string[]; r: number[] }[]; halls: number[][]; shell: number[][] }
  // Hallway paths an admin drew (flat x,y pairs), joined to the nearest corridor when the graph is built.
  paths?: number[][]
}
export type IndoorData = Record<string, Record<string, IndoorFloor>>

export interface KindOverride {
  move?: Record<string, Point2>
  verify?: number[]
  remove?: number[]
  add?: { p: Point2; verified?: boolean }[]
}
export interface FloorOverride {
  doors?: Record<string, { d?: Point2; verified?: boolean }>
  entrances?: KindOverride
  stairs?: KindOverride
  lifts?: KindOverride
  paths?: number[][]
}
export type Overrides = Record<string, Record<string, FloorOverride>>
export interface DirectoryRoom { code: string; buildingId: string; level: number; point: Point2 }

export type ItemKind = 'door' | 'entrance' | 'stair' | 'lift'
export interface ReviewItem {
  id: string
  kind: ItemKind
  label: string
  p: Point2
  verified: boolean
  edited: boolean
  // A door found by a weaker rule than a notch in the wall (see est in campusIndoor.json).
  guessed: boolean
}

const kindKey = { entrance: 'entrances', stair: 'stairs', lift: 'lifts' } as const
const round = (p: Point2): Point2 => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]

type Located = { n: number; g?: number; a?: number; ov?: 1; v?: 1 }
function applyList<T extends Located>(list: T[], ko: KindOverride | undefined, place: (item: T, p: Point2) => T, make: (p: Point2) => T): T[] {
  const removed = new Set(ko?.remove ?? []), verified = new Set(ko?.verify ?? [])
  const kept = list.flatMap((item, g) => {
    if (removed.has(g)) return []
    const to = ko?.move?.[String(g)]
    const next: T = to ? { ...place(item, to), n: -1, ov: 1 as const } : { ...item }
    next.g = g
    if (verified.has(g)) next.v = 1
    return [next]
  })
  ;(ko?.add ?? []).forEach((added, a) => {
    kept.push({ ...make(added.p), a, n: -1, ov: 1 as const, ...(added.verified ? { v: 1 as const } : {}) })
  })
  return kept
}

export function applyOverrides(base: IndoorData, overrides: Overrides, directory: DirectoryRoom[]): IndoorData {
  const out: IndoorData = {}
  for (const [building, levels] of Object.entries(base)) {
    out[building] = {}
    for (const [level, floor] of Object.entries(levels)) {
      const o = overrides[building]?.[level]
      out[building][level] = o ? applyFloor(floor, o, directory.filter((room) => room.buildingId === building && String(room.level) === level)) : floor
    }
  }
  return out
}

function applyFloor(floor: IndoorFloor, o: FloorOverride, directory: DirectoryRoom[]): IndoorFloor {
  const half = 1.2 * (floor.unit ?? 3) / .28
  const rooms = floor.rooms.map((room): IndoorRoom => {
    const ov = o.doors?.[room.code]
    if (!ov) return room
    return { ...room, ...(ov.d ? { d: ov.d, est: 0, n: -1, ok: 1, ov: 1 as const } : {}), ...(ov.verified ? { v: 1 as const } : {}) }
  })
  for (const [code, ov] of Object.entries(o.doors ?? {})) {
    const listed = directory.find((room) => room.code === code)
    if (ov.d && listed && !floor.rooms.some((room) => room.code === code)) {
      rooms.push({ code, c: listed.point, d: ov.d, w: 10, est: 0, n: -1, ok: 1, ov: 1, ...(ov.verified ? { v: 1 as const } : {}) })
    }
  }
  const box = (c: Point2): IndoorStair['b'] => [c[0] - half, c[1] - half, c[0] + half, c[1] + half]
  return {
    ...floor,
    rooms,
    ...(o.paths?.length ? { paths: o.paths.filter((line) => line.length >= 4 && line.every(Number.isFinite)) } : {}),
    entrances: applyList(floor.entrances, o.entrances, (e, p) => ({ ...e, p }), (p) => ({ p, n: -1 })),
    stairs: applyList(floor.stairs, o.stairs,
      (s, p) => ({ ...s, c: p, b: [s.b[0] + p[0] - s.c[0], s.b[1] + p[1] - s.c[1], s.b[2] + p[0] - s.c[0], s.b[3] + p[1] - s.c[1]] }),
      (p) => ({ c: p, b: box(p), n: -1 })),
    lifts: applyList(floor.lifts, o.lifts, (l, p) => ({ ...l, c: p }), (p) => ({ c: p, n: -1 })),
  }
}

// Everything on one floor an admin can review, in the order it is listed.
export function reviewItems(floor: IndoorFloor): ReviewItem[] {
  const tag = (item: Located, index: number) => item.a !== undefined ? `a${item.a}` : `g${item.g ?? index}`
  return [
    ...floor.rooms.filter((room) => room.w > 0).map((room): ReviewItem => ({ id: `door:${room.code}`, kind: 'door', label: room.code, p: room.d,
      verified: !!room.v, edited: !!room.ov, guessed: room.est > 0 && !room.ov })),
    ...floor.entrances.map((item, i): ReviewItem => ({ id: `entrance:${tag(item, i)}`, kind: 'entrance', label: `Entrance ${i + 1}`, p: item.p, verified: !!item.v, edited: !!item.ov, guessed: false })),
    ...floor.stairs.map((item, i): ReviewItem => ({ id: `stair:${tag(item, i)}`, kind: 'stair', label: `Stairs ${i + 1}`, p: item.c, verified: !!item.v, edited: !!item.ov, guessed: false })),
    ...floor.lifts.map((item, i): ReviewItem => ({ id: `lift:${tag(item, i)}`, kind: 'lift', label: `Lift ${i + 1}`, p: item.c, verified: !!item.v, edited: !!item.ov, guessed: false })),
  ]
}

type Parsed = { kind: 'door'; code: string } | { kind: Exclude<ItemKind, 'door'>; source: 'g' | 'a'; index: number }
function parse(id: string): Parsed {
  const [kind, rest] = id.split(':')
  if (kind === 'door') return { kind, code: rest }
  if ((kind === 'entrance' || kind === 'stair' || kind === 'lift') && /^[ga]\d+$/.test(rest)) return { kind, source: rest[0] as 'g' | 'a', index: Number(rest.slice(1)) }
  throw new Error(`Unknown review item ${id}`)
}

function prune(o: Overrides): Overrides {
  for (const [building, levels] of Object.entries(o)) {
    for (const [level, floor] of Object.entries(levels)) {
      for (const key of ['entrances', 'stairs', 'lifts'] as const) {
        const ko = floor[key]
        if (!ko) continue
        if (ko.move && !Object.keys(ko.move).length) delete ko.move
        for (const list of ['verify', 'remove', 'add'] as const) if (ko[list] && !ko[list]!.length) delete ko[list]
        if (!Object.keys(ko).length) delete floor[key]
      }
      if (floor.doors && !Object.keys(floor.doors).length) delete floor.doors
      if (floor.paths && !floor.paths.length) delete floor.paths
      if (!Object.keys(floor).length) delete levels[level]
    }
    if (!Object.keys(levels).length) delete o[building]
  }
  return o
}

function edit(o: Overrides, building: string, level: number, change: (floor: FloorOverride) => void): Overrides {
  const next = structuredClone(o)
  change(((next[building] ??= {})[String(level)] ??= {}))
  return prune(next)
}

export function setItemPosition(o: Overrides, building: string, level: number, id: string, to: Point2): Overrides {
  const p = round(to), item = parse(id)
  return edit(o, building, level, (floor) => {
    if (item.kind === 'door') { floor.doors ??= {}; floor.doors[item.code] = { ...floor.doors[item.code], d: p }; return }
    const ko = (floor[kindKey[item.kind]] ??= {})
    if (item.source === 'a') ko.add![item.index].p = p
    else { ko.move ??= {}; ko.move[String(item.index)] = p }
  })
}

export function setItemVerified(o: Overrides, building: string, level: number, id: string, verified: boolean): Overrides {
  const item = parse(id)
  return edit(o, building, level, (floor) => {
    if (item.kind === 'door') {
      floor.doors ??= {}
      const current = floor.doors[item.code] ?? {}
      if (verified) floor.doors[item.code] = { ...current, verified: true }
      else if (current.d) floor.doors[item.code] = { d: current.d }
      else delete floor.doors[item.code]
      return
    }
    const ko = (floor[kindKey[item.kind]] ??= {})
    if (item.source === 'a') { ko.add![item.index].verified = verified || undefined; return }
    const set = new Set(ko.verify ?? [])
    if (verified) set.add(item.index); else set.delete(item.index)
    ko.verify = [...set].sort((a, b) => a - b)
  })
}

// A door goes back to its generated position; a generated entrance, stair or lift is hidden; one
// you added is deleted.
export function removeItem(o: Overrides, building: string, level: number, id: string): Overrides {
  const item = parse(id)
  return edit(o, building, level, (floor) => {
    if (item.kind === 'door') { delete floor.doors?.[item.code]; return }
    const ko = (floor[kindKey[item.kind]] ??= {})
    if (item.source === 'a') { ko.add!.splice(item.index, 1); return }
    ko.remove = [...new Set([...ko.remove ?? [], item.index])].sort((a, b) => a - b)
    delete ko.move?.[String(item.index)]
    ko.verify = ko.verify?.filter((index) => index !== item.index)
  })
}

export function addItem(o: Overrides, building: string, level: number, kind: Exclude<ItemKind, 'door'>, at: Point2): Overrides {
  return edit(o, building, level, (floor) => {
    const ko = (floor[kindKey[kind]] ??= {})
    ;(ko.add ??= []).push({ p: round(at) })
  })
}

export function addHallPath(o: Overrides, building: string, level: number, points: Point2[]): Overrides {
  return edit(o, building, level, (floor) => { (floor.paths ??= []).push(points.flatMap((p) => round(p))) })
}

export function removeHallPath(o: Overrides, building: string, level: number, index: number): Overrides {
  return edit(o, building, level, (floor) => { floor.paths?.splice(index, 1) })
}

export function restoreRemoved(o: Overrides, building: string, level: number): Overrides {
  return edit(o, building, level, (floor) => {
    for (const key of ['entrances', 'stairs', 'lifts'] as const) if (floor[key]) delete floor[key]!.remove
  })
}

export function countOverrides(o: Overrides): number {
  let total = 0
  for (const levels of Object.values(o)) {
    for (const floor of Object.values(levels)) {
      total += Object.keys(floor.doors ?? {}).length + (floor.paths?.length ?? 0)
      for (const key of ['entrances', 'stairs', 'lifts'] as const) {
        const ko = floor[key]
        if (ko) total += Object.keys(ko.move ?? {}).length + (ko.verify?.length ?? 0) + (ko.remove?.length ?? 0) + (ko.add?.length ?? 0)
      }
    }
  }
  return total
}
