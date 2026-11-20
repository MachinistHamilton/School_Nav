import { useEffect, useMemo, useRef, useState } from 'react'
import type { Point2 } from '../types/school'
import type { PlanScene } from './interiors/planScene'
import type { PlanMove } from './interiors/planRoute'
import './FloorPlanView.css'

interface Props {
  scene: PlanScene
  levels: readonly number[]
  routeLevels: number[]
  onLevel: (level: number) => void
  runs: Point2[][]
  moves: PlanMove[]
  start?: Point2
  end?: Point2
  roomCode?: string
  title: string
  mode: 'split' | 'full'
  onMode: (mode: 'split' | 'full' | 'hidden') => void
  // Buildings the route passes through, so each can be viewed.
  buildings: string[]
  onBuilding: (id: string) => void
}

interface View { x: number; y: number; w: number; h: number }
// Soft room tints, picked by room code so a room keeps its colour.
const tints = ['#dcebe2', '#e1ebf4', '#f6e8d3', '#ece1f0', '#e6efd6', '#f5dfd9', '#dceeee']
const tintOf = (code: string) => tints[[...code].reduce((sum, ch) => sum * 31 + ch.charCodeAt(0), 7) % tints.length]
const pointsOf = (ring: Point2[]) => ring.map(([x, y]) => `${x},${y}`).join(' ')
const levelName = (level: number) => level === 0 ? 'B' : `L${level}`
const levelLabel = (level: number) => level === 0 ? 'Basement' : `Level ${level}`

function fitTo(points: Point2[], pad: number, minSpan: number): View {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const [x, y] of points) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
  const w = Math.max(x1 - x0 + 2 * pad, minSpan), h = Math.max(y1 - y0 + 2 * pad, minSpan)
  return { x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - h / 2, w, h }
}

export default function FloorPlanView({ scene, levels, routeLevels, onLevel, runs, moves, start, end, roomCode, title, mode, onMode, buildings, onBuilding }: Props) {
  const pm = scene.perMetre
  const svg = useRef<SVGSVGElement>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<{ distance: number } | null>(null)
  const floorBox = useMemo(() => fitTo([[scene.bounds[0], scene.bounds[1]], [scene.bounds[2], scene.bounds[3]]], 4 * pm, 20 * pm), [scene, pm])
  const routeBox = useMemo(() => runs.length ? fitTo(runs.flat(), 22 * pm, 70 * pm) : undefined, [runs, pm])
  const home = routeBox ?? floorBox
  const [view, setView] = useState<View>(home)
  const homeKey = `${scene.buildingId}:${scene.level}:${runs.length}:${runs[0]?.[0]?.join(',') ?? ''}`

  const labels = useMemo(() => scene.rooms.filter((room) => room.code).map((room) => {
    const xs = room.ring.map(([x]) => x), ys = room.ring.map(([, y]) => y)
    const width = Math.max(...xs) - Math.min(...xs), height = Math.max(...ys) - Math.min(...ys)
    const size = Math.min(1.7 * pm, width * .9 / (room.code.length * .62), height * .5)
    return { code: room.code, at: room.label, size, show: size >= .8 * pm }
  }), [scene, pm])

  // Pointer position in plan coordinates, which stays right however the SVG is letterboxed.
  const toPlan = (clientX: number, clientY: number): Point2 => {
    const ctm = svg.current!.getScreenCTM()!.inverse()
    return [ctm.a * clientX + ctm.c * clientY + ctm.e, ctm.b * clientX + ctm.d * clientY + ctm.f]
  }
  const zoom = (factor: number, about: Point2) => setView((current) => {
    const w = Math.min(Math.max(current.w / factor, 8 * pm), Math.max(floorBox.w, floorBox.h) * 2.5)
    const k = current.w / w
    return { x: about[0] - (about[0] - current.x) / k, y: about[1] - (about[1] - current.y) / k, w, h: current.h / k }
  })
  const centre = (): Point2 => [view.x + view.w / 2, view.y + view.h / 2]
  const spread = () => { const [a, b] = [...pointers.current.values()]; return Math.hypot(a.x - b.x, a.y - b.y) }

  const down = (event: React.PointerEvent) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    gesture.current = pointers.current.size === 2 ? { distance: spread() } : null
  }
  const move = (event: React.PointerEvent) => {
    const before = pointers.current.get(event.pointerId)
    if (!before) return
    const next = { x: event.clientX, y: event.clientY }
    pointers.current.set(event.pointerId, next)
    const scale = svg.current!.getScreenCTM()!.a
    if (pointers.current.size === 1) setView((current) => ({ ...current, x: current.x - (next.x - before.x) / scale, y: current.y - (next.y - before.y) / scale }))
    else if (pointers.current.size === 2 && gesture.current) {
      const [a, b] = [...pointers.current.values()]
      const distance = spread()
      if (gesture.current.distance > 0) zoom(distance / gesture.current.distance, toPlan((a.x + b.x) / 2, (a.y + b.y) / 2))
      gesture.current = { distance }
    }
  }
  const up = (event: React.PointerEvent) => { pointers.current.delete(event.pointerId); gesture.current = null }
  useEffect(() => {
    const element = svg.current
    if (!element) return
    const wheel = (event: WheelEvent) => { event.preventDefault(); zoom(Math.exp(-event.deltaY * .0016), toPlan(event.clientX, event.clientY)) }
    element.addEventListener('wheel', wheel, { passive: false })
    return () => element.removeEventListener('wheel', wheel)
  })

  const routeKey = runs.map((run) => run.length).join('-') + homeKey
  const cased = pm * 1.5, line = pm * .85
  return <section className={`floor-plan ${mode}`} aria-label={`${title}, ${levelLabel(scene.level)} floor plan`}>
    <svg ref={svg} className="floor-plan-svg" viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} role="img"
      aria-label={`Floor plan of ${title}, ${levelLabel(scene.level)}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <defs>
        <filter id="plan-shadow" x="-5%" y="-5%" width="110%" height="115%">
          <feDropShadow dx="0" dy={.5 * pm} stdDeviation={1.1 * pm} floodColor="#1b4a3a" floodOpacity=".2" />
        </filter>
      </defs>
      <g className="plan-shell" filter="url(#plan-shadow)">
        {scene.shell.map((ring, i) => <polygon key={i} points={pointsOf(ring)} fill="#fffdf8" stroke="#fffdf8" strokeWidth={.8 * pm} strokeLinejoin="round" />)}
        {scene.shell.length === 0 && scene.halls.map((ring, i) => <polygon key={i} points={pointsOf(ring)} fill="#fffdf8" stroke="#fffdf8" strokeWidth={1.6 * pm} strokeLinejoin="round" />)}
      </g>
      {scene.halls.map((ring, i) => <polygon key={i} points={pointsOf(ring)} fill="#fffdf8" />)}
      <g className="plan-rooms">
        {scene.rooms.map((room, i) => <polygon key={`${room.code}${i}`} className={room.code === roomCode ? 'plan-room chosen' : 'plan-room'} points={pointsOf(room.ring)}
          fill={room.code === roomCode ? '#f6c24d' : tintOf(room.code || String(i))} stroke="#fffdf8" strokeWidth={.55 * pm} strokeLinejoin="round" />)}
      </g>
      <g className="plan-doors">{scene.doors.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={.5 * pm} fill="#fffdf8" stroke="#c8d3cb" strokeWidth={.18 * pm} />)}</g>
      <g className="plan-lifts">{scene.lifts.map(([x, y], i) => <g key={i} transform={`translate(${x} ${y}) scale(${pm})`}>
        <rect x="-1.3" y="-1.3" width="2.6" height="2.6" rx=".6" fill="#e1eef0" stroke="#8fb4bb" strokeWidth=".25" />
        <path d="M-.55 -.1 0 -.75 .55 -.1M-.55 .1 0 .75 .55 .1" fill="none" stroke="#2d6f7a" strokeWidth=".22" strokeLinecap="round" strokeLinejoin="round" /></g>)}</g>
      <g className="plan-stairs">{scene.stairs.map((stair, i) => <g key={i} transform={`translate(${stair.c[0]} ${stair.c[1]}) scale(${pm})`}>
        <rect x="-1.5" y="-1.5" width="3" height="3" rx=".7" fill="#efe7fb" stroke="#b69be0" strokeWidth=".25" />
        <path d="M-.9 .9h.6v-.6h.6v-.6h.6v-.6h.6" fill="none" stroke="#6d4fb0" strokeWidth=".24" strokeLinecap="round" strokeLinejoin="round" /></g>)}</g>
      <g className="plan-entrances">{scene.entrances.map(([x, y], i) => <g key={i} transform={`translate(${x} ${y}) scale(${pm})`}>
        <circle r="1.25" fill="#168251" stroke="#fff" strokeWidth=".3" />
        <path d="M-.5 0h1m-.45-.5.5.5-.5.5" fill="none" stroke="#fff" strokeWidth=".24" strokeLinecap="round" strokeLinejoin="round" /></g>)}</g>
      <g key={routeKey} className="plan-route">
        {runs.map((run, i) => <g key={i}>
          <polyline points={pointsOf(run)} fill="none" stroke="#fff" strokeWidth={cased} strokeLinecap="round" strokeLinejoin="round" />
          <polyline className="plan-route-line" points={pointsOf(run)} pathLength={1} fill="none" stroke="#168251" strokeWidth={line} strokeLinecap="round" strokeLinejoin="round" />
        </g>)}
        {start && <g transform={`translate(${start[0]} ${start[1]}) scale(${pm})`}><g className="plan-start"><circle r="1.5" fill="#16825155" /><circle r=".95" fill="#fff" stroke="#168251" strokeWidth=".45" /></g></g>}
        {end && <g transform={`translate(${end[0]} ${end[1]}) scale(${pm})`}><g className="plan-pin">
          <path d="M0 0C-.4-.8-2.1-2-2.1-3.6a2.1 2.1 0 1 1 4.2 0C2.1-2 .4-.8 0 0Z" fill="#f0a92c" stroke="#fff" strokeWidth=".3" /><circle cy="-3.6" r=".8" fill="#fff" /></g></g>}
        {moves.map((item, i) => <g key={i} transform={`translate(${item.p[0]} ${item.p[1]}) scale(${pm})`} className="plan-move">
          <rect x="-5.2" y="-4.6" width="10.4" height="2.6" rx="1.3" fill="#1b4a3a" />
          <text y="-3.3" fontSize="1.3" textAnchor="middle" fill="#fff">{item.text}</text></g>)}
      </g>
      <g className="plan-labels">{labels.filter((item) => item.show).map((item) => <text key={item.code + item.at.join()} x={item.at[0]} y={item.at[1]}
        fontSize={item.size} className={item.code === roomCode ? 'plan-label chosen' : 'plan-label'}>{item.code}</text>)}</g>
    </svg>
    <header className="plan-title">
      {buildings.length > 1 ? <span className="plan-buildings" role="group" aria-label="Buildings on your route">{buildings.map((id) =>
        <button type="button" key={id} aria-pressed={`Building ${id}` === title} onClick={() => onBuilding(id)}>{id}</button>)}</span> : null}
      <strong>{title}</strong><span>{levelLabel(scene.level)}</span>
    </header>
    <div className="plan-zoom" role="group" aria-label="Zoom">
      <button type="button" aria-label="Zoom in" onClick={() => zoom(1.4, centre())}>+</button>
      <button type="button" aria-label="Zoom out" onClick={() => zoom(1 / 1.4, centre())}>&minus;</button>
      <button type="button" aria-label="Fit floor" onClick={() => setView(floorBox)}>Fit</button>
    </div>
    <nav className="plan-floors" aria-label="Floors">
      {[...levels].sort((a, b) => b - a).map((item) => <button type="button" key={item} aria-pressed={item === scene.level} aria-label={levelLabel(item)}
        className={routeLevels.includes(item) ? 'on-route' : ''} onClick={() => onLevel(item)}>{levelName(item)}</button>)}
    </nav>
    <div className="plan-window" role="group" aria-label="Floor plan size">
      <button type="button" onClick={() => onMode(mode === 'split' ? 'full' : 'split')}>{mode === 'split' ? 'Expand' : 'Shrink'}</button>
      <button type="button" aria-label="Hide floor plan" onClick={() => onMode('hidden')}>Hide</button>
    </div>
  </section>
}
