import { useId, useRef, type KeyboardEvent, type MouseEvent } from 'react'
import type { NavigationNode, Point2, School } from '../types/school'
import { solidWallIntervals } from '../viewer/wallOpenings'
import { along, distance } from './geometry'
import type { Feature } from './manualMap'
import { nodeLabel } from './routing'

interface Props {
  school: School
  editing?: boolean
  selected?: Feature | null
  pending?: Point2 | null
  connectionStart?: string | null
  route?: NavigationNode[]
  destinationId?: string
  onPoint?: (point: Point2) => void
  onFeature?: (feature: Feature) => void
  onNode?: (id: string) => void
}

const polygonPoints = (points: readonly Point2[]) => points.map(([x, z]) => `${x},${-z}`).join(' ')

export function MapCanvas({ school, editing, selected, pending, connectionStart, route, destinationId, onPoint, onFeature, onNode }: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  const gridId = useId()
  const floor = school.buildings[0].floors[0]
  const points = new Map(school.navigation.nodes.map((node) => [node.id, node]))
  function canvasClick(event: MouseEvent<SVGSVGElement>) {
    const svg = svgRef.current
    const matrix = svg?.getScreenCTM()
    if (!svg || !matrix || !onPoint) return
    const point = svg.createSVGPoint()
    point.x = event.clientX
    point.y = event.clientY
    const local = point.matrixTransform(matrix.inverse())
    onPoint([Math.round(local.x * 2) / 2, -Math.round(local.y * 2) / 2])
  }
  function activate(event: KeyboardEvent<SVGElement>, action: () => void) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      event.stopPropagation()
      action()
    }
  }
  const selectedClass = (id: string) => selected?.id === id ? ' is-picked' : ''

  return (
    <svg ref={svgRef} className={`builder-canvas${editing ? ' is-editing' : ''}`}
      viewBox={`${-floor.width / 2 - 1} ${-floor.depth / 2 - 1} ${floor.width + 2} ${floor.depth + 2}`}
      aria-label={editing ? 'Map drawing canvas' : 'Navigation map'} onClick={canvasClick}>
      <defs>
        <pattern id={gridId} width="1" height="1" patternUnits="userSpaceOnUse">
          <path d="M 1 0 L 0 0 0 1" fill="none" stroke="#dae4ee" strokeWidth=".025" />
        </pattern>
      </defs>
      <rect x={-floor.width / 2} y={-floor.depth / 2} width={floor.width} height={floor.depth}
        fill={editing ? `url(#${gridId})` : '#f8fafc'} stroke="#b6c6d8" strokeWidth=".08" />
      {floor.walkableSpaces.map((space) => (
        <polygon key={space.id} points={polygonPoints(space.boundary)} className={`plan-corridor${selectedClass(space.id)}`}
          onClick={(event) => { if (onFeature) { event.stopPropagation(); onFeature({ kind: 'corridor', id: space.id }) } }}>
          <title>{space.name}</title>
        </polygon>
      ))}
      {floor.rooms.map((room) => (
        <g key={room.id} role="button" tabIndex={0} aria-label={`Room ${room.number}: ${room.name}`}
          onKeyDown={(event) => activate(event, () => onFeature?.({ kind: 'room', id: room.id }))}
          onClick={(event) => { if (onFeature) { event.stopPropagation(); onFeature({ kind: 'room', id: room.id }) } }}>
          <polygon points={polygonPoints(room.boundary.points)}
            className={`plan-room${selectedClass(room.id)}${destinationId === room.id ? ' is-destination' : ''}`} />
          <text className="plan-label" x={room.position[0]} y={-room.position[1] - 0.2}>{room.number}</text>
          <text className="plan-sublabel" x={room.position[0]} y={-room.position[1] + 0.5}>
            {room.name.length > Math.floor(room.width * 2) ? `${room.name.slice(0, Math.max(3, Math.floor(room.width * 2) - 1))}...` : room.name}
          </text>
        </g>
      ))}
      <g pointerEvents="none">
        {floor.walls.flatMap((wall) => solidWallIntervals(wall, floor.doors, 1).map(([start, end], index) => {
          const length = distance(wall.start, wall.end)
          const a = along(wall.start, wall.end, start / length)
          const b = along(wall.start, wall.end, end / length)
          return <line key={`${wall.id}-${index}`} x1={a[0]} y1={-a[1]} x2={b[0]} y2={-b[1]} stroke="#526579" strokeWidth=".13" />
        }))}
      </g>
      {floor.doors.filter((door) => door.kind === 'room').map((door) => (
        <circle key={door.id} cx={door.position[0]} cy={-door.position[1]} r=".24" className={`plan-door${selectedClass(door.id)}`}
          onClick={(event) => { if (onFeature) { event.stopPropagation(); onFeature({ kind: 'door', id: door.id }) } }}>
          <title>Room door</title>
        </circle>
      ))}
      {floor.entrances.map((entrance) => (
        <g key={entrance.id} role="button" tabIndex={0} aria-label={entrance.name}
          onKeyDown={(event) => activate(event, () => onFeature?.({ kind: 'entrance', id: entrance.id }))}
          onClick={(event) => { if (onFeature) { event.stopPropagation(); onFeature({ kind: 'entrance', id: entrance.id }) } }}>
          <circle cx={entrance.position[0]} cy={-entrance.position[1]} r=".45" className={`plan-entrance${selectedClass(entrance.id)}`} />
          <text x={entrance.position[0]} y={-entrance.position[1] - 0.8} className="plan-sublabel">{entrance.name}</text>
        </g>
      ))}
      {editing && school.navigation.edges.map((edge) => {
        const a = points.get(edge.fromNodeId)
        const b = points.get(edge.toNodeId)
        if (!a || !b) return null
        return <g key={edge.id} onClick={(event) => { if (onFeature) { event.stopPropagation(); onFeature({ kind: 'edge', id: edge.id }) } }}>
          <line x1={a.position[0]} y1={-a.position[1]} x2={b.position[0]} y2={-b.position[1]} stroke="transparent" strokeWidth=".6" />
          <line x1={a.position[0]} y1={-a.position[1]} x2={b.position[0]} y2={-b.position[1]}
            className={`plan-connection${selectedClass(edge.id)}`} pointerEvents="none" />
        </g>
      })}
      {route && <polyline className="plan-route" points={polygonPoints(route.map((node) => node.position))} pointerEvents="none" />}
      {editing && school.navigation.nodes.map((node, index) => (
        <circle key={node.id} role="button" tabIndex={0}
          aria-label={`Route point ${index + 1}: ${nodeLabel(school, node)}`}
          cx={node.position[0]} cy={-node.position[1]} r={node.kind === 'corridor' ? '.32' : '.23'}
          className={`plan-node${selectedClass(node.id)}${connectionStart === node.id ? ' is-picked' : ''}`}
          onKeyDown={(event) => activate(event, () => onNode?.(node.id))}
          onClick={(event) => { if (onNode) { event.stopPropagation(); onNode(node.id) } }}>
          <title>{nodeLabel(school, node)}</title>
        </circle>
      ))}
      {route?.[0] && <circle className="route-start" cx={route[0].position[0]} cy={-route[0].position[1]} r=".4" pointerEvents="none" />}
      {pending && <circle cx={pending[0]} cy={-pending[1]} r=".25" fill="#d87015" pointerEvents="none" />}
    </svg>
  )
}
