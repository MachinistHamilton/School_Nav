import { useMemo } from 'react'
import { Canvas } from '@react-three/fiber'
import { OrbitControls, OrthographicCamera } from '@react-three/drei'
import type { Building, Floor, Room, School, Wall } from '../types/school'

interface SchoolViewerProps {
  school: School
  building: Building
  floor: Floor
  selectedRoomId: string
  cameraZoom: number
  onRoomSelect: (roomId: string) => void
}

interface SchoolSceneProps {
  building: Building
  floor: Floor
  selectedRoomId: string
  onRoomSelect: (roomId: string) => void
}

interface WallSegment {
  id: string
  position: [number, number, number]
  length: number
  angle: number
}

function wallSegments(wall: Wall, doorWidth: number): WallSegment[] {
  const dx = wall.end[0] - wall.start[0]
  const dz = wall.end[1] - wall.start[1]
  const length = Math.hypot(dx, dz)
  const angle = Math.atan2(-dz, dx)
  const gapCenter = length / 2
  const gapStart = Math.max(0, gapCenter - doorWidth / 2)
  const gapEnd = Math.min(length, gapCenter + doorWidth / 2)
  const segments = doorWidth > 0
    ? [[0, gapStart], [gapEnd, length]]
    : [[0, length]]

  return segments
    .filter(([start, end]) => end - start > 0.02)
    .map(([start, end], index) => {
      const midpoint = (start + end) / 2
      return {
        id: `${wall.id}-${index}`,
        position: [
          wall.start[0] + (dx / length) * midpoint,
          wall.height / 2,
          wall.start[1] + (dz / length) * midpoint,
        ],
        length: end - start,
        angle,
      }
    })
}

function WallMesh({ wall, floor }: { wall: Wall; floor: Floor }) {
  const door = floor.doors.find((entry) => entry.wallId === wall.id)
  const segments = useMemo(
    () => wallSegments(wall, door?.width ?? 0),
    [door?.width, wall],
  )
  const color = wall.kind === 'exterior' ? '#d9e1e9' : '#c9d3dc'
  const opacity = wall.kind === 'exterior' ? 0.33 : 0.84

  return (
    <group>
      {segments.map((segment) => (
        <mesh
          key={segment.id}
          castShadow
          receiveShadow
          position={segment.position}
          rotation={[0, segment.angle, 0]}
        >
          <boxGeometry args={[segment.length, wall.height, wall.thickness]} />
          <meshStandardMaterial
            color={color}
            transparent
            opacity={opacity}
            roughness={0.82}
            depthWrite={wall.kind !== 'exterior'}
          />
        </mesh>
      ))}
    </group>
  )
}

function RoomSurface({
  room,
  selected,
  onSelect,
}: {
  room: Room
  selected: boolean
  onSelect: () => void
}) {
  return (
    <mesh
      position={[room.position[0], 0.055, room.position[1]]}
      receiveShadow
      onClick={(event) => {
        event.stopPropagation()
        onSelect()
      }}
    >
      <boxGeometry args={[room.width - 0.1, 0.08, room.depth - 0.1]} />
      <meshStandardMaterial
        color={selected ? '#cfe5fb' : '#e8edf2'}
        roughness={0.9}
      />
    </mesh>
  )
}

function Stairs({ floor }: { floor: Floor }) {
  return (
    <group>
      {floor.staircases.map((staircase) => {
        const treadDepth = staircase.depth / staircase.steps
        const stepRise = 0.22
        return (
          <group key={staircase.id}>
            {Array.from({ length: staircase.steps }, (_, index) => (
              <mesh
                key={`${staircase.id}-step-${index}`}
                castShadow
                receiveShadow
                position={[
                  staircase.position[0],
                  0.12 + (index + 0.5) * stepRise,
                  staircase.position[1] - staircase.depth / 2 + (index + 0.5) * treadDepth,
                ]}
              >
                <boxGeometry args={[staircase.width, stepRise, treadDepth - 0.035]} />
                <meshStandardMaterial color={index % 2 === 0 ? '#829fb8' : '#718fa9'} roughness={0.83} />
              </mesh>
            ))}
            <mesh position={[staircase.position[0], 0.035, staircase.position[1]]}>
              <boxGeometry args={[staircase.width + 0.18, 0.04, staircase.depth + 0.18]} />
              <meshStandardMaterial color="#dce5ec" roughness={0.9} />
            </mesh>
          </group>
        )
      })}
    </group>
  )
}

function Entrances({ floor }: { floor: Floor }) {
  return (
    <group>
      {floor.entrances.map((entrance) => {
        const rotation = entrance.facing === 'north' || entrance.facing === 'south'
          ? 0
          : Math.PI / 2
        return (
          <group key={entrance.id}>
            <mesh
              position={[entrance.position[0], 0.045, entrance.position[1]]}
              rotation={[0, rotation, 0]}
              receiveShadow
            >
              <boxGeometry args={[entrance.width, 0.07, entrance.depth]} />
              <meshStandardMaterial color="#77a6d8" roughness={0.86} />
            </mesh>
            <mesh
              position={[entrance.position[0], 0.086, entrance.position[1]]}
              rotation={[0, rotation, 0]}
            >
              <boxGeometry args={[entrance.width * 0.58, 0.014, entrance.depth * 0.38]} />
              <meshStandardMaterial color="#e8f3ff" roughness={0.8} />
            </mesh>
          </group>
        )
      })}
    </group>
  )
}

function RoomDoors({ floor }: { floor: Floor }) {
  return (
    <group>
      {floor.doors.filter((door) => door.kind === 'room').map((door) => {
        const wall = floor.walls.find((entry) => entry.id === door.wallId)
        if (!wall) return null
        const isHorizontal = Math.abs(wall.end[0] - wall.start[0]) >= Math.abs(wall.end[1] - wall.start[1])
        return (
          <mesh
            key={door.id}
            position={[door.position[0], 0.11, door.position[1]]}
            rotation={[0, isHorizontal ? 0 : Math.PI / 2, 0]}
          >
            <boxGeometry args={[door.width, 0.025, 0.12]} />
            <meshStandardMaterial color="#f9fbfd" roughness={0.75} />
          </mesh>
        )
      })}
    </group>
  )
}

function SchoolScene({ building, floor, selectedRoomId, onRoomSelect }: SchoolSceneProps) {
  return (
    <>
      <color attach="background" args={['#f7f9fb']} />
      <ambientLight intensity={1.35} />
      <directionalLight
        castShadow
        position={[-10, 18, 12]}
        intensity={1.55}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />
      <mesh
        position={[0, -0.18, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[80, 80]} />
        <shadowMaterial transparent opacity={0.12} />
      </mesh>
      <mesh position={[0, -0.025, 0]} receiveShadow>
        <boxGeometry args={[building.width, 0.12, building.depth]} />
        <meshStandardMaterial color="#f1f4f7" roughness={0.95} />
      </mesh>
      {floor.rooms.map((room) => (
        <RoomSurface
          key={room.id}
          room={room}
          selected={room.id === selectedRoomId}
          onSelect={() => onRoomSelect(room.id)}
        />
      ))}
      {floor.walls.map((wall) => <WallMesh key={wall.id} wall={wall} floor={floor} />)}
      <RoomDoors floor={floor} />
      <Stairs floor={floor} />
      <Entrances floor={floor} />
      <OrbitControls
        makeDefault
        enableDamping
        dampingFactor={0.08}
        enablePan
        enableRotate
        enableZoom
        minPolarAngle={Math.PI / 5.5}
        maxPolarAngle={Math.PI / 2.05}
        minZoom={22}
        maxZoom={50}
        rotateSpeed={0.65}
        zoomSpeed={0.75}
        screenSpacePanning
      />
    </>
  )
}

export function SchoolViewer({
  school,
  building,
  floor,
  selectedRoomId,
  cameraZoom,
  onRoomSelect,
}: SchoolViewerProps) {
  return (
    <div className="school-viewer" aria-label={`${school.name}, ${floor.name} 3D map`}>
      <Canvas shadows dpr={[1, 1.5]}>
        <OrthographicCamera
          makeDefault
          position={[23, 24, 27]}
          zoom={cameraZoom}
          near={0.1}
          far={150}
        />
        <SchoolScene
          building={building}
          floor={floor}
          selectedRoomId={selectedRoomId}
          onRoomSelect={onRoomSelect}
        />
      </Canvas>
    </div>
  )
}
