import { useState } from 'react'
import type { NavigationNode, School } from '../types/school'
import { distance } from './geometry'
import { findRoute, instructionSegments, nodeLabel, type RouteResult } from './routing'

function routeStops(school: School): NavigationNode[] {
  return school.navigation.nodes.filter((node) => node.kind === 'entrance' || node.kind === 'room')
    .sort((a, b) => (a.kind === b.kind ? nodeLabel(school, a).localeCompare(nodeLabel(school, b), undefined, { numeric: true }) : a.kind === 'entrance' ? -1 : 1))
}

export function RoutePanel({ school, start, destination, onStart, onDestination, preview = false }: {
  school: School
  start: string
  destination: string
  onStart: (id: string) => void
  onDestination: (id: string) => void
  preview?: boolean
}) {
  const [query, setQuery] = useState('')
  const stops = routeStops(school)
  const result = findRoute(school, start, destination)
  const matching = stops.filter((node) => nodeLabel(school, node).toLocaleLowerCase().includes(query.toLocaleLowerCase().trim()))
  const missingRooms = school.buildings.flatMap((building) => building.floors).flatMap((floor) => floor.rooms)
    .filter((room) => !stops.some((stop) => stop.refId === room.id))
  return (
    <section className="route-panel">
      <h2>{preview ? 'Test your route' : 'Where are you going?'}</h2>
      <label>Starting point
        <select value={start} onChange={(event) => onStart(event.target.value)}>
          <option value="">Choose your room or entrance</option>
          {stops.map((node) => <option key={node.id} value={node.id}>{nodeLabel(school, node)}</option>)}
        </select>
      </label>
      <label>Destination
        <select value={destination} onChange={(event) => onDestination(event.target.value)}>
          <option value="">Choose a destination</option>
          {stops.map((node) => <option key={node.id} value={node.id}>{nodeLabel(school, node)}</option>)}
        </select>
      </label>
      {!preview && <>
        <label>Find a room or entrance
          <input type="search" value={query} placeholder="Name or room number" onChange={(event) => setQuery(event.target.value)} />
        </label>
        <div className="destination-list">
          {matching.map((node) => <button key={node.id} type="button" aria-pressed={destination === node.id}
            onClick={() => onDestination(node.id)}>{nodeLabel(school, node)}</button>)}
          {!matching.length && <p>No matching destinations.</p>}
        </div>
      </>}
      {missingRooms.length > 0 && <p className="builder-warning">{missingRooms.length} room(s) have no route point and cannot be selected yet. Add them in the admin builder.</p>}
      <RouteInstructions school={school} result={result} />
      <p className="builder-note">Schematic directions, not live positioning. The admin must check the map and routes on site. Distances depend on entered dimensions.</p>
    </section>
  )
}

function RouteInstructions({ school, result }: { school: School; result: RouteResult }) {
  if (result.status !== 'found') return <p role="status" className={`route-status ${result.status}`}>{result.message}</p>
  return (
    <div className="route-instructions" aria-live="polite">
      <h3>Route ready</h3>
      <p>About {Math.round(result.distance)} m on this map</p>
      <ol>
        <li>Start at {nodeLabel(school, result.nodes[0])}.</li>
        {instructionSegments(result.nodes).map(({ from: previous, to: node }) => {
          const metres = Math.round(distance(previous.position, node.position) * school.coordinateSystem.scale * 10) / 10
          const dx = node.position[0] - previous.position[0]
          const dz = node.position[1] - previous.position[1]
          const direction = Math.abs(dx) > Math.abs(dz) ? dx > 0 ? 'right' : 'left' : dz > 0 ? 'up' : 'down'
          return <li key={node.id}>
            {node.kind === 'room' ? 'Go through the door into' : 'Follow the route to'} {nodeLabel(school, node)}
            {' '}({metres} m, {direction} on the map).
          </li>
        })}
        <li>Arrive at {nodeLabel(school, result.nodes[result.nodes.length - 1])}.</li>
      </ol>
    </div>
  )
}
