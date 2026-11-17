import { Component, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { Line, OrbitControls, OrthographicCamera } from '@react-three/drei'
import { Object3D, SRGBColorSpace, Texture, type InstancedMesh } from 'three'
import type { CampusBuilding } from '../barrieCampus'
import type { Point2 } from '../../types/school'
import { buildingPlanLevels, classroomApproach, fEntrances, findPlanRoom, parseInteriorBuilding, planRooms,
  type InteriorBuilding, type InteriorFloor, type PlanRoom } from './interiorPlans'
import './InteriorExplorer.css'
import SimpleFloorView from './SimpleFloorView'
import { floorLabel } from './interiorPlans'

interface Props { building: CampusBuilding; initialRoom: string | null; initialLevel?: number; onClose: () => void }

function floorPoint(floor: InteriorFloor, point: Point2, elevation = 0): [number, number, number] {
  const [x, y, width, height] = floor.crop
  const scale = 100 / Math.max(width, height)
  return [(point[0] - x - width / 2) * scale, elevation, (point[1] - y - height / 2) * scale]
}

function SourceWalls({ floor }: { floor: InteriorFloor }) {
  const mesh = useRef<InstancedMesh>(null)
  const segments = useMemo(() => floor.walls.flatMap((path) => path.slice(1).map((point, index) =>
    [floorPoint(floor, path[index]), floorPoint(floor, point)] as const))
    .filter(([a, b]) => Math.hypot(b[0] - a[0], b[2] - a[2]) > .03), [floor])
  useLayoutEffect(() => {
    if (!mesh.current) return
    const transform = new Object3D()
    segments.forEach(([a, b], index) => {
      transform.position.set((a[0] + b[0]) / 2, .8, (a[2] + b[2]) / 2)
      transform.rotation.set(0, -Math.atan2(b[2] - a[2], b[0] - a[0]), 0)
      transform.scale.set(Math.hypot(b[0] - a[0], b[2] - a[2]), 1.6, .13)
      transform.updateMatrix()
      mesh.current!.setMatrixAt(index, transform.matrix)
    })
    mesh.current.instanceMatrix.needsUpdate = true
    mesh.current.computeBoundingSphere()
  }, [segments])
  return <instancedMesh ref={mesh} args={[undefined, undefined, segments.length]}>
    <boxGeometry args={[1, 1, 1]} /><meshStandardMaterial color="#577e8b" roughness={.9} />
  </instancedMesh>
}

function FloorScene({ floor, texture, rooms, selected, route, onSelect }: {
  floor: InteriorFloor; texture: Texture; rooms: PlanRoom[]; selected?: PlanRoom; route: Point2[]; onSelect: (code: string) => void
}) {
  const size = useThree((state) => state.size)
  const scale = 100 / Math.max(floor.crop[2], floor.crop[3])
  const width = floor.crop[2] * scale, depth = floor.crop[3] * scale
  const zoom = Math.min(size.width / (width + 10), size.height / (depth * .85 + 20))
  return <>
    <color attach="background" args={['#e9efec']} />
    <ambientLight intensity={2} /><directionalLight position={[20, 60, 20]} intensity={2} />
    <OrthographicCamera makeDefault position={[0, 85, 60]} near={.1} far={500} zoom={zoom} />
    <mesh rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[width, depth]} /><meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
    <SourceWalls floor={floor} />
    {rooms.map((room) => <mesh key={room.code} position={floorPoint(floor, room.point, .1)} rotation={[-Math.PI / 2, 0, 0]}
      onClick={(event) => { event.stopPropagation(); onSelect(room.code) }}>
      <circleGeometry args={[2, 24]} /><meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>)}
    {selected && <mesh position={floorPoint(floor, selected.point, 1.8)} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[1.2, 1.8, 40]} /><meshBasicMaterial color="#cf8a0a" depthTest={false} />
    </mesh>}
    {route.length > 1 && <><Line points={route.map((point) => floorPoint(floor, point, 2))} color="#12694d" lineWidth={5} depthTest={false} />
      <mesh position={floorPoint(floor, route[0], 2)} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[.8, 24]} /><meshBasicMaterial color="#12694d" depthTest={false} />
      </mesh></>}
    <OrbitControls makeDefault target={[0, 0, 0]} minZoom={1} maxZoom={80} maxPolarAngle={Math.PI / 2.1} />
  </>
}

class SceneBoundary extends Component<{ children: ReactNode; onFlat: () => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (this.state.failed) return <div role="alert" className="interior-error"><p>The 3D display could not start.</p>
      <button type="button" onClick={this.props.onFlat}>Use original floor view</button></div>
    return this.props.children
  }
}

function FloorView({ floor, rooms, selected, route, flat, onFlat, onSelect }: {
  floor: InteriorFloor; rooms: PlanRoom[]; selected?: PlanRoom; route: Point2[]; flat: boolean; onFlat: () => void; onSelect: (code: string) => void
}) {
  const [texture, setTexture] = useState<Texture | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    let loaded: Texture | undefined
    const image = new Image()
    image.src = `${import.meta.env.BASE_URL}${floor.imageUrl.slice(1)}`
    image.decode().then(() => {
      if (!active) return
      loaded = new Texture(image)
      loaded.colorSpace = SRGBColorSpace
      loaded.anisotropy = 4
      loaded.needsUpdate = true
      setTexture(loaded); setError('')
    }, () => { if (active) setError('The source floor image could not load. Retry or open the complete PDF.') })
    return () => { active = false; loaded?.dispose() }
  }, [floor.imageUrl, attempt])
  if (error) return <div className="interior-error" role="alert"><p>{error}</p><button type="button" onClick={() => { setError(''); setAttempt((value) => value + 1) }}>Retry floor image</button></div>
  if (!texture) return <p className="interior-error" role="status">Loading the source floor...</p>
  if (flat) return <div className="interior-original">
    <svg viewBox={floor.crop.join(' ')} aria-label={`Original ${floorLabel(floor.level).toLowerCase()}, with selected room and corridor approach`}>
      <image href={`${import.meta.env.BASE_URL}${floor.imageUrl.slice(1)}`} x={floor.crop[0]} y={floor.crop[1]} width={floor.crop[2]} height={floor.crop[3]} />
      {route.length > 1 && <polyline points={route.map((point) => point.join(',')).join(' ')} fill="none" stroke="#12694d" strokeWidth={6} />}
      {rooms.map((room) => <circle key={room.code} cx={room.point[0]} cy={room.point[1]} r={18}
        className="interior-room-hit" fill={selected?.code === room.code ? '#edb44066' : 'transparent'}
        stroke={selected?.code === room.code ? '#9a6400' : 'none'} strokeWidth={3}
        role="button" tabIndex={0} aria-label={`Select ${room.code}`} onClick={() => onSelect(room.code)}
        onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(room.code) } }} />)}
    </svg>
  </div>
  return <SceneBoundary onFlat={onFlat}><Canvas dpr={[1, 1.5]}
    fallback={<div className="interior-error" role="alert">WebGL is unavailable. <button type="button" onClick={onFlat}>Use original floor view</button></div>}>
    <FloorScene floor={floor} texture={texture} rooms={rooms} selected={selected} route={route} onSelect={onSelect} />
  </Canvas></SceneBoundary>
}

export default function InteriorExplorer({ building, initialRoom, initialLevel, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const stage = useRef<HTMLElement>(null)
  const [model, setModel] = useState<InteriorBuilding | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [level, setLevel] = useState(findPlanRoom(initialRoom ?? '')?.level ?? initialLevel ?? buildingPlanLevels[building.id]?.[0] ?? 1)
  const [code, setCode] = useState(initialRoom ?? '')
  const [query, setQuery] = useState('')
  const [start, setStart] = useState('')
  const [flat, setFlat] = useState(false)
  const [simple, setSimple] = useState(building.id === 'F')
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onClose() }
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [onClose])
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch(`${import.meta.env.BASE_URL}campus-plans/${building.id}.json`, { signal: controller.signal })
        if (!response.ok) throw new Error(`Building ${building.id} model could not load (${response.status}).`)
        const result = parseInteriorBuilding(await response.json(), building.id)
        if (!controller.signal.aborted) { setModel(result); setError('') }
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'The source building model could not load.')
      }
    }
    void load()
    return () => controller.abort()
  }, [building.id, attempt])
  const floor = model?.floors.find((item) => item.level === level)
  const rooms = planRooms.filter((room) => room.buildingId === building.id && room.level === level)
  const selected = rooms.find((room) => room.code === code)
  const result = classroomApproach(building.id, level, start, code)
  const route = result.status === 'found' ? result.points : []
  return <dialog ref={dialog} className="interior-explorer" aria-labelledby="interior-title" onCancel={(event) => { event.preventDefault(); onClose() }}>
    <header className="interior-header"><button type="button" onClick={onClose}>Back to campus</button>
      <div><span className="small-heading">EXPLORE INSIDE</span><h1 id="interior-title">Building {building.id} <span>{building.shortName}</span></h1></div>
      <a href={`${import.meta.env.BASE_URL}campus-plans/${building.id}.pdf`} target="_blank" rel="noreferrer">Complete source PDF</a>
    </header>
    <p className="interior-provenance">{simple ? 'Simplified F pilot. Choose a room, then your actual inside-corridor starting position. ' : 'Source-plan preview. Wall heights are illustrative. '}Doors, connections and current access need on-site checks. No live indoor positioning.</p>
    {error ? <div className="interior-error" role="alert"><p>{error}</p><button type="button" onClick={() => { setError(''); setAttempt((value) => value + 1) }}>Retry building</button></div>
      : !floor ? <p className="interior-error" role="status">Loading Building {building.id}...</p>
        : <div className="interior-layout"><aside className="interior-directory">
          <div className="interior-floors" role="group" aria-label="Building floor">{model?.floors.map((item) =>
            <button type="button" key={item.id} aria-pressed={item.level === level} onClick={() => { setLevel(item.level); setCode(''); setStart(''); setQuery('') }}>{floorLabel(item.level)}</button>)}</div>
          <h2>{rooms.length ? 'Find a room' : 'Explore this floor'}</h2>
          {rooms.length ? <>
            <label className="interior-search">Room or service<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Try F114 or CAD Lab" /></label>
            <div className="interior-rooms">{rooms.filter((room) => `${room.code} ${room.name}`.toLowerCase().includes(query.toLowerCase())).map((room) =>
              <button type="button" key={room.code} aria-pressed={code === room.code} onClick={() => setCode(room.code)}><strong>{room.code}</strong><span>{room.name}</span></button>)}
              {rooms.every((room) => !`${room.code} ${room.name}`.toLowerCase().includes(query.toLowerCase())) && <p role="status">No indexed room matches. Check the complete source plan.</p>}
            </div>
          </> : <p>The floor layout is available in 3D. Room hotspots and corridor approaches for this building have not been reviewed yet; use its source labels.</p>}
          {selected && <section className="interior-destination" aria-label="Indoor destination">
            <h2>{selected.code} <small>{selected.name}</small></h2><p>Building {building.id} / {floorLabel(level)} / Shown in supplied plan</p>
            <button type="button" onClick={() => stage.current?.parentElement?.scrollTo({ top: 0, behavior: 'smooth' })}>Show {selected.code} on floor</button>
            {selected.corridorX !== undefined && <label>Where are you starting?<select value={start} onChange={(event) => setStart(event.target.value)}>
              <option value="">Choose where you are standing</option>{fEntrances.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select></label>}
            {result.status === 'found' ? <><strong className="interior-route-label">Plan-based corridor approach</strong><ol>{result.instructions.map((instruction) => <li key={instruction}>{instruction}</li>)}</ol>
              <p>Check signs and access on site. No distance, travel time, accessible-route or emergency-route guarantee.</p></> : <p role="status">{result.message}</p>}
          </section>}
        </aside><main ref={stage} className={`interior-stage${simple ? ' simple-stage' : ''}`} aria-label={`Building ${building.id} ${floorLabel(level)} floor view`}>
          <div className="interior-view-controls" role="group" aria-label="Floor presentation">
            {building.id === 'F' && <button type="button" aria-pressed={simple} onClick={() => setSimple(true)}>Simple floor</button>}
            <button type="button" aria-pressed={!simple && !flat} onClick={() => { setSimple(false); setFlat(false) }}>3D cutaway</button>
            <button type="button" aria-pressed={!simple && flat} onClick={() => { setSimple(false); setFlat(true) }}>Original floor</button>
            <span>{floorLabel(level)}{selected ? ` / ${selected.code}` : ''}</span>
          </div>
          <div className="interior-scene">{simple ? <SimpleFloorView key={code} rooms={rooms} selected={selected} route={route} onSelect={setCode} />
            : <FloorView key={floor.id} floor={floor} rooms={rooms} selected={selected} route={route}
              flat={flat} onFlat={() => setFlat(true)} onSelect={setCode} />}</div>
          <footer>{simple ? 'Rooms are selectable. Green approaches stop in the corridor, not at an invented doorway.'
            : flat ? 'Source drawing with selected room and reviewed corridor approach.' : 'Drag to orbit; scroll or pinch to zoom. Blue source linework is raised into a cutaway; it is not a surveyed architectural model.'}</footer>
        </main></div>}
  </dialog>
}
