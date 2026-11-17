import { Component, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls, OrthographicCamera } from '@react-three/drei'
import { Shape, SRGBColorSpace, Texture, Vector3 } from 'three'
import { campusPoint, campusSourcePlane, type CampusFeatureId, type CampusBuilding, type CampusLandmark } from './barrieCampus'
import { SourceCampusMap } from './SourceCampusMap'
import { loadCampusSource } from './campusSourceRaster'

interface Props {
  buildings: CampusBuilding[]
  landmarks: CampusLandmark[]
  selected: CampusFeatureId | null
  onSelect: (id: CampusFeatureId) => void
  focus: CampusFeatureId | null
  zoom: number
  flat: boolean
  onFallback: () => void
}

type LabelElements = RefObject<Partial<Record<CampusFeatureId, HTMLButtonElement | null>>>

function BuildingMesh({ building, selected, onSelect }: { building: Pick<CampusBuilding, 'polygon' | 'color'>; selected: boolean; onSelect: () => void }) {
  const shape = useMemo(() => {
    const result = new Shape()
    building.polygon.forEach((point, index) => {
      const [x, , z] = campusPoint(point)
      if (index === 0) result.moveTo(x, -z)
      else result.lineTo(x, -z)
    })
    result.closePath()
    return result
  }, [building])
  return <group>
    <mesh rotation={[-Math.PI / 2, 0, 0]} castShadow receiveShadow
      onClick={(event) => { event.stopPropagation(); onSelect() }}>
      <extrudeGeometry args={[shape, { depth: 2.4, bevelEnabled: true, bevelSize: .07, bevelThickness: .07, bevelSegments: 1, steps: 1 }]} />
      <meshStandardMaterial color={selected ? '#267c68' : building.color} roughness={.78} />
    </mesh>
  </group>
}

function ProjectLabels({ elements, buildings, landmarks, selected }: Pick<Props, 'buildings' | 'landmarks' | 'selected'> & { elements: LabelElements }) {
  const vector = useRef(new Vector3())
  useFrame(({ camera, size }) => {
    for (const feature of [...buildings, ...landmarks]) {
      const element = elements.current[feature.id]
      if (!element) continue
      vector.current.set(...campusPoint(feature.label, feature.polygon ? 3 : .2)).project(camera)
      const { x, y, z } = vector.current
      const parkingHidden = 'kind' in feature && feature.kind === 'Parking' && camera.zoom < 5 && selected !== feature.id
      element.style.setProperty('visibility', !parkingHidden && Math.abs(x) <= 1 && Math.abs(y) <= 1 && z >= -1 && z <= 1 ? 'visible' : 'hidden')
      element.style.setProperty('transform', `translate(${(x + 1) * size.width / 2}px, ${(1 - y) * size.height / 2}px) translate(-50%, -50%)`)
    }
  })
  return null
}

type SourceGround = { texture: Texture; width: number; height: number }

function Scene({ buildings, landmarks, selected, onSelect, focus, zoom, labels, ground }: Omit<Props, 'flat' | 'onFallback'> & { labels: LabelElements; ground: SourceGround }) {
  const size = useThree((state) => state.size)
  const building = [...buildings, ...landmarks].find((item) => item.id === focus)
  const [cx, , cz] = campusPoint(building?.label ?? [700, 400])
  const fit = Math.min(size.width / 155, size.height / 110) * zoom * (focus ? 2.6 : 1)
  const plane = campusSourcePlane(ground.width, ground.height)
  return <>
    <color attach="background" args={['#e9eeeb']} />
    <ambientLight intensity={1.8} />
    <directionalLight position={[-30, 70, -30]} intensity={2.2} castShadow
      shadow-mapSize={[2048, 2048]} shadow-camera-left={-80} shadow-camera-right={80}
      shadow-camera-top={80} shadow-camera-bottom={-80} shadow-bias={-.0005} />
    <OrthographicCamera makeDefault position={[cx, 90, cz + 70]} zoom={fit} near={.1} far={500} />
    <mesh name="original-campus-image-floor" position={plane.position} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[plane.width, plane.depth]} />
      <meshBasicMaterial map={ground.texture} toneMapped={false} />
    </mesh>
    {buildings.map((item) => <BuildingMesh key={item.id} building={item} selected={selected === item.id} onSelect={() => onSelect(item.id)} />)}
    {landmarks.map((item) => item.polygon && <BuildingMesh key={item.id} building={{ polygon: item.polygon, color: '#91afc3' }}
      selected={selected === item.id} onSelect={() => onSelect(item.id)} />)}
    {landmarks.filter((item) => !item.polygon && item.id === selected).map((item) =>
      <mesh key={item.id} position={campusPoint(item.label, .02)} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.8, 2.2, 48]} /><meshBasicMaterial color="#ffcc24" toneMapped={false} />
      </mesh>)}
    <ProjectLabels elements={labels} buildings={buildings} landmarks={landmarks} selected={selected} />
    <OrbitControls makeDefault target={[cx, 0, cz]} enableDamping minZoom={.5} maxZoom={60}
      minPolarAngle={.1} maxPolarAngle={Math.PI / 2.6} />
  </>
}

class MapBoundary extends Component<{ children: ReactNode; onFallback: () => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (this.state.failed) return <div className="campus-map-error" role="alert">
      <h2>3D could not be displayed</h2><p>You can still find every building on the 2D map.</p>
      <button type="button" onClick={this.props.onFallback}>Use 2D map</button>
    </div>
    return this.props.children
  }
}

export function CampusMap(props: Props) {
  if (props.flat) return <SourceCampusMap {...props} />
  return <TexturedCampusMap {...props} />
}

function TexturedCampusMap(props: Props) {
  const labels = useRef<Partial<Record<CampusFeatureId, HTMLButtonElement | null>>>({})
  const [ground, setGround] = useState<SourceGround | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    let texture: Texture | undefined
    let url: string | undefined
    async function prepareGround() {
      try {
        const raster = await loadCampusSource()
        if (!active) return
        url = URL.createObjectURL(new Blob([raster.pngBytes], { type: 'image/png' }))
        const image = new Image()
        image.src = url
        await image.decode()
        if (!active) return
        texture = new Texture(image)
        texture.colorSpace = SRGBColorSpace
        texture.anisotropy = 4
        texture.needsUpdate = true
        setGround({ texture, width: raster.width, height: raster.height })
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'The original map could not be loaded as the 3D floor.')
      } finally {
        if (url) URL.revokeObjectURL(url)
      }
    }
    void prepareGround()
    return () => { active = false; texture?.dispose(); if (url) URL.revokeObjectURL(url) }
  }, [])
  if (error) return <div className="campus-map-error" role="alert"><p>{error}</p>
    <button type="button" onClick={props.onFallback}>Open original 2D map</button></div>
  if (!ground) return <div className="campus-map-error" role="status">Loading the original map beneath the 3D buildings...</div>
  return <div className="campus-3d-map"><MapBoundary onFallback={props.onFallback}>
      <Canvas key={props.focus ?? 'campus'} shadows dpr={[1, 1.5]}
        fallback={<div className="campus-map-error" role="alert"><p>WebGL is unavailable.</p><button type="button" onClick={props.onFallback}>Use 2D map</button></div>}>
        <Scene {...props} labels={labels} ground={ground} />
      </Canvas>
    </MapBoundary>
    <div className="campus-projected-labels">
      {props.buildings.map((building) => <button key={building.id} ref={(element) => { labels.current[building.id] = element }}
        style={{ visibility: 'hidden' }} className={`campus-letter${props.selected === building.id ? ' active' : ''}`} type="button"
        onClick={() => props.onSelect(building.id)} aria-label={`Building ${building.id}: ${building.shortName}`}>{building.id}</button>)}
      {props.landmarks.map((item) => <button key={item.id} ref={(element) => { labels.current[item.id] = element }}
        style={{ visibility: 'hidden' }} className={`campus-letter campus-landmark ${item.kind === 'Parking' ? 'parking' : 'landmark'}${props.selected === item.id ? ' active' : ''}`}
        type="button" title={item.name} aria-label={item.name} aria-pressed={props.selected === item.id}
        onClick={() => props.onSelect(item.id)}>{item.shortLabel}</button>)}
    </div>
  </div>
}

