import { useState } from 'react'
import type { Point2, School } from '../types/school'
import { addArea, addMapDoor, addWaypoint, connectNodes, deleteFeature, renameFeature, type EditResult, type Feature } from './manualMap'
import { MapCanvas } from './MapCanvas'
import { RoutePanel } from './RoutePanel'
import { findRoute, nodeLabel } from './routing'

type Tool = 'select' | 'room' | 'corridor' | 'door' | 'entrance' | 'waypoint' | 'connect'
const tools: Array<{ id: Tool; label: string; hint: string }> = [
  { id: 'select', label: 'Select', hint: 'Select a room, corridor, door, entrance, route point or connection to edit it.' },
  { id: 'corridor', label: 'Corridor', hint: 'Click two opposite corners. Grid snapping is 0.5 m. Corridors may meet or overlap.' },
  { id: 'room', label: 'Room', hint: 'Click two opposite corners. Place rooms alongside a corridor with a shared edge.' },
  { id: 'door', label: 'Door', hint: 'Click a room edge beside a corridor, away from corners. The room connects to its door automatically.' },
  { id: 'entrance', label: 'Entrance', hint: 'Click an outside edge of a corridor to place the building entrance.' },
  { id: 'waypoint', label: 'Route point', hint: 'Click inside a corridor. Add points at bends and near doors.' },
  { id: 'connect', label: 'Connect', hint: 'Select two route points. Connect entrance to corridor points, and corridor points to doors. Crossing lines do not create a junction.' },
]

export function AdminBuilder({ school, onChange, onSave, busy, dirty }: {
  school: School
  onChange: (school: School) => void
  onSave: (navigate: boolean) => void
  busy: boolean
  dirty: boolean
}) {
  const [tool, setTool] = useState<Tool>('corridor')
  const [pending, setPending] = useState<Point2 | null>(null)
  const [selected, setSelected] = useState<Feature | null>(null)
  const [connectionStart, setConnectionStart] = useState<string | null>(null)
  const [undo, setUndo] = useState<School[]>([])
  const [redo, setRedo] = useState<School[]>([])
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)
  const [start, setStart] = useState('')
  const [destination, setDestination] = useState('')
  const floor = school.buildings[0].floors[0]
  const route = findRoute(school, start, destination)

  function edit(result: EditResult, text = 'Map updated. Save to make this version available in user mode.') {
    if (busy) return
    if (!result.ok) { setMessage({ text: result.message, error: true }); return }
    setUndo((items) => [...items.slice(-49), school])
    setRedo([])
    onChange(result.school)
    setMessage({ text, error: false })
  }

  function pickTool(next: Tool) {
    setTool(next)
    setPending(null)
    setConnectionStart(null)
    setSelected(null)
    setMessage(null)
  }

  function draw(point: Point2) {
    if (tool === 'room' || tool === 'corridor') {
      if (!pending) { setPending(point); return }
      edit(addArea(school, tool, pending, point))
      setPending(null)
    } else if (tool === 'door' || tool === 'entrance') edit(addMapDoor(school, point, tool))
    else if (tool === 'waypoint') edit(addWaypoint(school, point))
    else if (tool === 'select') setSelected(null)
  }

  function pickNode(id: string) {
    if (tool === 'connect') {
      if (!connectionStart) { setConnectionStart(id); return }
      edit(connectNodes(school, connectionStart, id), 'Connection added. Test the route below.')
      setConnectionStart(null)
      return
    }
    const node = school.navigation.nodes.find((item) => item.id === id)
    if (!node) return
    if (node.kind === 'corridor') setSelected({ kind: 'node', id })
    else if (node.kind === 'room' || node.kind === 'entrance' || node.kind === 'door') setSelected({ kind: node.kind, id: node.refId })
  }

  function travelHistory(direction: 'undo' | 'redo') {
    const stack = direction === 'undo' ? undo : redo
    const previous = stack[stack.length - 1]
    if (!previous) return
    if (direction === 'undo') { setUndo(stack.slice(0, -1)); setRedo((items) => [...items, school]) }
    else { setRedo(stack.slice(0, -1)); setUndo((items) => [...items, school]) }
    onChange(previous)
    setSelected(null)
    setPending(null)
    setConnectionStart(null)
    setMessage(null)
  }

  return (
    <fieldset className="builder-editor" disabled={busy}>
      <div className="builder-commandbar">
        <div><strong>{school.name}</strong><span className="save-state">{dirty ? 'Unsaved edits' : 'Saved in this browser'}</span></div>
        <div className="builder-actions">
          <button type="button" disabled={!undo.length} onClick={() => travelHistory('undo')}>Undo</button>
          <button type="button" disabled={!redo.length} onClick={() => travelHistory('redo')}>Redo</button>
          <button type="button" className="primary" onClick={() => onSave(false)}>Save map</button>
          <button type="button" onClick={() => onSave(true)}>Save &amp; open navigation</button>
        </div>
      </div>
      <div className="builder-layout">
        <aside className="builder-side">
          <h2>Build your map</h2>
          <p className="builder-note">1. Draw areas &nbsp; 2. Add doors &nbsp; 3. Connect points &nbsp; 4. Test and save</p>
          <label>School name
            <input value={school.name} onChange={(event) => edit({ ok: true, school: { ...school, name: event.target.value } })} />
          </label>
          <div className="drawing-tools" role="group" aria-label="Drawing tools">
            {tools.map((item) => <button key={item.id} type="button" aria-pressed={tool === item.id}
              onClick={() => pickTool(item.id)}>{item.label}</button>)}
          </div>
          <p className="tool-help">{tools.find((item) => item.id === tool)?.hint}</p>
          {pending && <p role="status">First corner: {pending.join(', ')}. Choose the opposite corner.</p>}
          {connectionStart && <p role="status">First point selected. Choose the second point.</p>}
          {(pending || connectionStart) && <button type="button" onClick={() => { setPending(null); setConnectionStart(null) }}>Cancel current action</button>}
          {tool !== 'select' && tool !== 'connect' && <CoordinateEntry key={tool} tool={tool} onAdd={(a, b) => {
            if (tool === 'room' || tool === 'corridor') edit(addArea(school, tool, a, b))
            else if (tool === 'door' || tool === 'entrance') edit(addMapDoor(school, a, tool))
            else edit(addWaypoint(school, a))
            setPending(null)
          }} />}
          {tool === 'connect' && <ConnectionEntry school={school} onConnect={(a, b) => edit(connectNodes(school, a, b))} />}
          {message && <p role={message.error ? 'alert' : 'status'} className={message.error ? 'builder-error' : 'builder-success'}>{message.text}</p>}
          {selected && <FeatureEditor key={`${selected.kind}-${selected.id}`} school={school} feature={selected}
            onEdit={edit} onDelete={() => {
              edit(deleteFeature(school, selected), 'Deleted the selection and its dependent connections. Undo can restore it.')
              setSelected(null)
            }} />}
          <details className="feature-list">
            <summary>Map objects ({floor.rooms.length} rooms)</summary>
            {floor.rooms.map((room) => <button key={room.id} type="button"
              onClick={() => { pickTool('select'); setSelected({ kind: 'room', id: room.id }) }}>{room.number} - {room.name}</button>)}
            {floor.walkableSpaces.map((space) => <button key={space.id} type="button"
              onClick={() => { pickTool('select'); setSelected({ kind: 'corridor', id: space.id }) }}>{space.name}</button>)}
            {floor.entrances.map((entrance) => <button key={entrance.id} type="button"
              onClick={() => { pickTool('select'); setSelected({ kind: 'entrance', id: entrance.id }) }}>{entrance.name}</button>)}
          </details>
          <RoutePanel school={school} start={start} destination={destination} onStart={setStart} onDestination={setDestination} preview />
        </aside>
        <main className="builder-map-panel">
          <div className="builder-map-heading">
            <span>{school.buildings[0].name} / {floor.name}</span>
            <span>{floor.width} x {floor.depth} m canvas</span>
          </div>
          <MapCanvas school={school} editing selected={selected} pending={pending} connectionStart={connectionStart}
            route={route.status === 'found' ? route.nodes : undefined}
            onPoint={draw} onFeature={tool === 'select' ? setSelected : undefined}
            onNode={tool === 'select' || tool === 'connect' ? pickNode : undefined} />
          <div className="builder-map-footer">
            <span>Blue: rooms | Pale: corridors | Green: entrances | Dots: route points</span>
            <span>Grid: 1 m. Placement snaps to 0.5 m. Drawn dimensions are not surveyed measurements.</span>
          </div>
        </main>
      </div>
    </fieldset>
  )
}

function CoordinateEntry({ tool, onAdd }: { tool: Tool; onAdd: (a: Point2, b: Point2) => void }) {
  const [values, setValues] = useState(['-5', '-2', '5', '2'])
  const rectangle = tool === 'room' || tool === 'corridor'
  return <details className="coordinate-entry">
    <summary>Place using coordinates</summary>
    <p className="builder-note">X increases right, Z increases up. The floor center is 0, 0.</p>
    <div className="coordinate-grid">{['X', 'Z', 'Opposite X', 'Opposite Z'].slice(0, rectangle ? 4 : 2).map((label, index) =>
      <label key={label}>{label}<input type="number" step=".5" value={values[index]}
        onChange={(event) => setValues((current) => current.map((value, i) => i === index ? event.target.value : value))} /></label>)}</div>
    <button type="button" onClick={() => onAdd(
      [values[0].trim() ? Number(values[0]) : NaN, values[1].trim() ? Number(values[1]) : NaN],
      [values[2].trim() ? Number(values[2]) : NaN, values[3].trim() ? Number(values[3]) : NaN],
    )}>Place {tools.find((item) => item.id === tool)?.label.toLowerCase()}</button>
  </details>
}

function ConnectionEntry({ school, onConnect }: { school: School; onConnect: (a: string, b: string) => void }) {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  return <details className="coordinate-entry">
    <summary>Connect using a list</summary>
    <label>From route point<select value={from} onChange={(event) => setFrom(event.target.value)}>
      <option value="">Choose point</option>
      {school.navigation.nodes.map((node, index) => <option key={node.id} value={node.id}>{index + 1}: {nodeLabel(school, node)} ({node.position.join(', ')})</option>)}
    </select></label>
    <label>To route point<select value={to} onChange={(event) => setTo(event.target.value)}>
      <option value="">Choose point</option>
      {school.navigation.nodes.map((node, index) => <option key={node.id} value={node.id}>{index + 1}: {nodeLabel(school, node)} ({node.position.join(', ')})</option>)}
    </select></label>
    <button type="button" onClick={() => onConnect(from, to)}>Add connection</button>
  </details>
}

function FeatureEditor({ school, feature, onEdit, onDelete }: {
  school: School; feature: Feature; onEdit: (result: EditResult) => void; onDelete: () => void
}) {
  const floor = school.buildings[0].floors[0]
  const room = floor.rooms.find((item) => item.id === feature.id)
  const named = room ?? floor.entrances.find((item) => item.id === feature.id) ?? floor.walkableSpaces.find((item) => item.id === feature.id)
  const [name, setName] = useState(named?.name ?? '')
  const [number, setNumber] = useState(room?.number ?? '')
  const selectedNode = school.navigation.nodes.find((node) => node.id === feature.id || node.refId === feature.id)
  const connections = school.navigation.edges.filter((edge) => edge.fromNodeId === selectedNode?.id || edge.toNodeId === selectedNode?.id)
  return <section className="feature-editor">
    <h3>Selected {feature.kind === 'edge' ? 'connection' : feature.kind}</h3>
    {named && <>
      <label>Name<input value={name} onChange={(event) => setName(event.target.value)} /></label>
      {room && <label>Room number<input value={number} onChange={(event) => setNumber(event.target.value)} /></label>}
      <button type="button" onClick={() => onEdit(renameFeature(school, feature, name, number))}>Apply name</button>
    </>}
    <button type="button" className="danger" onClick={onDelete}>Delete selected {feature.kind === 'edge' ? 'connection' : feature.kind}</button>
    {(feature.kind === 'room' || feature.kind === 'corridor') && <p className="builder-note">To change the shape, delete and redraw it. Deleting a room also removes its doors and routes. Undo restores the previous state.</p>}
    {connections.length > 0 && <details>
      <summary>Connections ({connections.length})</summary>
      {connections.map((edge) => {
        const other = school.navigation.nodes.find((node) => node.id === (edge.fromNodeId === selectedNode?.id ? edge.toNodeId : edge.fromNodeId))
        return <button type="button" key={edge.id} onClick={() => onEdit(deleteFeature(school, { kind: 'edge', id: edge.id }))}>
          Disconnect {other ? nodeLabel(school, other) : 'point'}
        </button>
      })}
    </details>}
  </section>
}
