import { useEffect, useMemo } from 'react'
import { Canvas } from '@react-three/fiber'
import { Bounds, OrbitControls } from '@react-three/drei'
import { CanvasTexture, Shape } from 'three'
import { campusScenePoint, type CampusExperiment, type CampusFootprint } from './campusGeometry'

function BuildingLabel({ label, position }: { label: string; position: [number, number, number] }) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    if (!context) throw new Error('The campus building label could not be drawn.')
    context.font = 'bold 28px sans-serif'
    canvas.width = Math.ceil(context.measureText(label).width) + 24
    canvas.height = 48
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.font = 'bold 28px sans-serif'
    context.fillStyle = '#224a6a'
    context.textBaseline = 'middle'
    context.fillText(label, 12, 24)
    return new CanvasTexture(canvas)
  }, [label])
  useEffect(() => () => texture.dispose(), [texture])
  return (
    <sprite position={position} scale={[texture.image.width / 48 * 1.8, 1.8, 1]} renderOrder={10}>
      <spriteMaterial map={texture} transparent depthTest={false} depthWrite={false} />
    </sprite>
  )
}

function FootprintMesh({ footprint, image, selected, onSelect }: {
  footprint: CampusFootprint
  image: CampusExperiment['image']
  selected: boolean
  onSelect: () => void
}) {
  const shape = useMemo(() => {
    const result = new Shape()
    footprint.polygon.forEach((point, index) => {
      const [x, z] = campusScenePoint(point, image)
      // Extrusion is rotated into X/Z: shape Y must be -scene Z.
      if (index === 0) result.moveTo(x, -z)
      else result.lineTo(x, -z)
    })
    result.closePath()
    return result
  }, [footprint.polygon, image])
  const points = footprint.polygon.map((point) => campusScenePoint(point, image))
  const x = (Math.min(...points.map((point) => point[0])) + Math.max(...points.map((point) => point[0]))) / 2
  const z = (Math.min(...points.map((point) => point[1])) + Math.max(...points.map((point) => point[1]))) / 2
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} onClick={(event) => { event.stopPropagation(); onSelect() }}>
        <extrudeGeometry args={[shape, { depth: 2, bevelEnabled: false, steps: 1 }]} />
        <meshStandardMaterial color={selected ? '#3993dd' : '#cbd2d9'} transparent opacity={0.72} roughness={1} />
      </mesh>
      <BuildingLabel position={[x, 3, z]} label={footprint.label} />
    </group>
  )
}

export function CampusPreview({ experiment, selectedId, onSelect, region }: {
  experiment: CampusExperiment
  selectedId: string
  onSelect: (id: string) => void
  region: { x: number; y: number; width: number; height: number }
}) {
  const approved = experiment.footprints.filter((footprint) => footprint.approved)
  const [cx, cz] = campusScenePoint({ x: region.x + region.width / 2, y: region.y + region.height / 2 }, experiment.image)
  const extent = Math.max(region.width, region.height) * 100 / Math.max(experiment.image.width, experiment.image.height)
  return (
    <div className="campus-preview" aria-label="Experimental 3D campus preview">
      {approved.length === 0 ? <p>Approve and label at least one outline to preview it. Suggestions are not extruded.</p> : (
        <Canvas key={`${cx}:${cz}:${extent}`} orthographic camera={{ position: [cx, extent, cz + extent], zoom: 8, near: 0.1, far: 1000 }}>
          <color attach="background" args={['#f4f6f8']} />
          <ambientLight intensity={1.6} />
          <directionalLight position={[40, 80, -30]} intensity={1.8} />
          <Bounds fit clip observe margin={1.3}>
            {approved.map((footprint) => (
              <FootprintMesh key={footprint.id} footprint={footprint} image={experiment.image}
                selected={footprint.id === selectedId} onSelect={() => onSelect(footprint.id)} />
            ))}
          </Bounds>
          <OrbitControls target={[cx, 0, cz]} makeDefault enableDamping minZoom={2} maxZoom={100} />
        </Canvas>
      )}
    </div>
  )
}
