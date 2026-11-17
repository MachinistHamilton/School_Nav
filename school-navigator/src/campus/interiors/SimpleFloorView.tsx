import { useEffect, useRef, useState } from 'react'
import type { Point2 } from '../../types/school'
import type { PlanRoom } from './interiorPlans'
import { fSimpleFloor } from './fSimpleFloor'
import './SimpleFloorView.css'

interface Props {
  rooms: PlanRoom[]
  selected?: PlanRoom
  route: Point2[]
  onSelect: (code: string) => void
}

export default function SimpleFloorView({ rooms, selected, route, onSelect }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: number; point: Point2; center: Point2 } | null>(null)
  const [size, setSize] = useState({ width: 900, height: 600 })
  const home: Point2 = [615, 695]
  const focusPoints = [...(fSimpleFloor.rooms.find((room) => room.code === selected?.code)?.outline ?? [[80, 410], [1150, 980]]), ...route]
  const left = Math.min(...focusPoints.map((point) => point[0])) - 30
  const top = Math.min(...focusPoints.map((point) => point[1])) - 30
  const focusWidth = Math.max(...focusPoints.map((point) => point[0])) + 30 - left
  const focusHeight = Math.max(...focusPoints.map((point) => point[1])) + 30 - top
  const focus: Point2 = selected ? [left + focusWidth / 2, top + focusHeight / 2] : home
  const [camera, setCamera] = useState<{ center: Point2; zoom: number; mode: 'focus' | 'manual' }>({ center: home, zoom: 1, mode: selected ? 'focus' : 'manual' })
  const fitScale = Math.max(.05, Math.min((size.width - 36) / fSimpleFloor.bounds[2], (size.height - 36) / fSimpleFloor.bounds[3]))
  const focusZoom = selected ? Math.min(8, Math.max(1, Math.min((size.width - 36) / focusWidth, (size.height - 36) / focusHeight) / fitScale)) : 1
  const currentZoom = camera.mode === 'focus' ? focusZoom : camera.zoom
  const center = camera.mode === 'focus' ? focus : camera.center
  const scale = fitScale * currentZoom
  const width = size.width / scale, height = size.height / scale
  const viewBox = [center[0] - width / 2, center[1] - height / 2, width, height]
  useEffect(() => {
    const element = container.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const zoom = (factor: number) => setCamera({ center, zoom: Math.min(8, Math.max(1, currentZoom * factor)), mode: 'manual' })
  const points = (ring: Point2[]) => ring.map((point) => point.join(',')).join(' ')
  return <div className="simple-floor">
    <div className="simple-floor-tools" role="group" aria-label="Simple floor controls">
      <button type="button" onClick={() => setCamera({ center: home, zoom: 1, mode: 'manual' })}>Fit floor</button>
      <button type="button" aria-label="Zoom in floor" disabled={currentZoom >= 8} onClick={() => zoom(1.5)}>+</button>
      <button type="button" aria-label="Zoom out floor" disabled={currentZoom <= 1} onClick={() => zoom(1 / 1.5)}>-</button>
      {selected && <button type="button" onClick={() => setCamera({ center: focus, zoom: focusZoom, mode: 'focus' })}>Focus {selected.code}</button>}
    </div>
    <div ref={container} className="simple-floor-viewport">
      <svg viewBox={viewBox.join(' ')} role="group" aria-label="Simplified Building F floor"
        onPointerDown={(event) => {
          if (event.button !== 0 || (event.target instanceof Element && event.target.closest('[role="button"]'))) return
          drag.current = { id: event.pointerId, point: [event.clientX, event.clientY], center }
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={(event) => {
          const current = drag.current
          if (current?.id !== event.pointerId) return
          setCamera({ zoom: currentZoom, mode: 'manual', center: [
            Math.max(80, Math.min(1150, current.center[0] - (event.clientX - current.point[0]) / scale)),
            Math.max(410, Math.min(980, current.center[1] - (event.clientY - current.point[1]) / scale)),
          ] })
        }}
        onPointerUp={() => { drag.current = null }}
        onPointerCancel={() => { drag.current = null }}>
        <rect x="510" y="697" width="143" height="138" className="simple-floor-core" />
        {fSimpleFloor.corridors.map((ring, index) => <polygon key={index} points={points(ring)} className="simple-floor-corridor" />)}
        {fSimpleFloor.rooms.map((shape) => {
          const room = rooms.find((item) => item.code === shape.code)
          if (!room) return null
          return <g key={room.code} role="button" tabIndex={0} aria-label={`${room.code} ${room.name}`} aria-pressed={selected?.code === room.code}
            className={`simple-floor-room${selected?.code === room.code ? ' selected' : ''}`}
            onClick={() => onSelect(room.code)} onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(room.code) }
            }}>
            <title>{room.code}: {room.name}</title>
            <polygon points={points(shape.outline)} />
            <text x={room.point[0]} y={room.point[1]}>{room.code}</text>
          </g>
        })}
        {fSimpleFloor.landmarks.map((landmark) => <g key={landmark.id} className={`simple-floor-landmark ${landmark.kind}`} aria-label={landmark.name}>
          <title>{landmark.name}</title>
          {landmark.kind === 'washroom' ? <><rect x={landmark.point[0] - 18} y={landmark.point[1] - 22} width="36" height="36" rx="8" /><text x={landmark.point[0]} y={landmark.point[1]}>WC</text></>
            : <circle cx={landmark.point[0]} cy={landmark.point[1]} r="8" />}
        </g>)}
        {route.length > 0 && <g className="simple-floor-guidance">
          <polyline points={points(route)} aria-label="Reviewed corridor approach" />
          <circle cx={route[0][0]} cy={route[0][1]} r="6" className="simple-floor-start" aria-label="Chosen starting position" />
          <circle cx={route[route.length - 1][0]} cy={route[route.length - 1][1]} r="4" />
        </g>}
      </svg>
    </div>
    <div className="simple-floor-key"><span><i className="room-key" />Rooms</span><span><i className="corridor-key" />Corridor</span><span><i className="entrance-key" />Source-marked entrance</span></div>
    <p className="simple-floor-note">Drag empty space to pan; use + to read labels. Simplified room areas, not exact walls. Internal doors and stair/lift connections are not confirmed on this pilot.</p>
  </div>
}
