import { lazy, Suspense, useMemo, useState, type ReactNode } from 'react'
import { MapLibraryDialog } from './components/MapLibraryDialog'
import type { Building, Floor, Room, School } from './types/school'
import { SchoolViewer } from './viewer/SchoolViewer'
import { initialViewerSelection } from './viewer/selection'
import { useSchoolLibrary } from './state/useSchoolLibrary'
import './App.css'

const FloorPlanEditor = lazy(() => import('./editor/FloorPlanEditor').then((module) => ({ default: module.FloorPlanEditor })))
const CampusWorkspace = lazy(() => import('./campus/CampusWorkspace').then((module) => ({ default: module.CampusWorkspace })))

function App() {
  const library = useSchoolLibrary()
  const [mapsOpen, setMapsOpen] = useState(false)
  const [campusOpen, setCampusOpen] = useState(false)
    const [plansOpen, setPlansOpen] = useState(false)

  if (campusOpen) {
    return <Suspense fallback={<p role="status">Loading campus experiment...</p>}>
      <CampusWorkspace onClose={() => setCampusOpen(false)} />
    </Suspense>
  }

    if (plansOpen) {
      return (
        <Suspense fallback={<p className="library-status" role="status">Loading floor-plan editor…</p>}>
          <FloorPlanEditor onClose={() => setPlansOpen(false)} onPublished={() => library.retry()} />
        </Suspense>
      )
    }

  return (
    <div className="app-shell">
      {library.status === 'loading' && (
          <LibraryFrame statusText="Loading saved maps" onManageMaps={() => setMapsOpen(true)} onOpenPlans={() => setPlansOpen(true)} onOpenCampus={() => setCampusOpen(true)} mapsDisabled>
          <p className="library-status" role="status">Loading saved maps…</p>
        </LibraryFrame>
      )}
      {library.status === 'empty' && (
        <LibraryFrame statusText="No saved school" onManageMaps={() => setMapsOpen(true)} onOpenPlans={() => setPlansOpen(true)} onOpenCampus={() => setCampusOpen(true)}>
          <section className="library-status">
            <h2>No saved school</h2>
            <p>Import a school map JSON file. Deleted maps, including the demo, are not recreated automatically.</p>
            {library.storageMessage && <p role="alert">{library.storageMessage}</p>}
            <button className="maps-button" type="button" onClick={() => setMapsOpen(true)}>Manage maps</button>
          </section>
        </LibraryFrame>
      )}
      {library.status === 'ready' && library.school && (
        <SchoolDashboard
          key={`${library.school.id}:${library.activeUpdatedAt ?? 'session'}`}
          school={library.school}
          storageMessage={library.usingSessionDemo ? library.storageMessage : null}
          onRetry={library.retry}
          onManageMaps={() => setMapsOpen(true)}
                    onOpenPlans={() => setPlansOpen(true)}
          onOpenCampus={() => setCampusOpen(true)}
        />
      )}
      {mapsOpen && <MapLibraryDialog library={library} onClose={() => setMapsOpen(false)} />}
    </div>
  )
}

function LibraryFrame({
  statusText,
  onManageMaps,
  onOpenPlans,
  onOpenCampus,
  mapsDisabled = false,
  children,
}: {
  statusText: string
  onManageMaps: () => void
  onOpenPlans: () => void
  onOpenCampus: () => void
  mapsDisabled?: boolean
  children: ReactNode
}) {
  return (
    <>
      <Topbar statusText={statusText} onManageMaps={onManageMaps} onOpenPlans={onOpenPlans} onOpenCampus={onOpenCampus} mapsDisabled={mapsDisabled} showDirectory={false} />
      <div className="dashboard">{children}</div>
    </>
  )
}

function SchoolDashboard({
  school,
  storageMessage,
  onRetry,
  onManageMaps,
    onOpenPlans,
  onOpenCampus,
}: {
  school: School
  storageMessage: string | null
  onRetry: () => void
  onManageMaps: () => void
    onOpenPlans: () => void
  onOpenCampus: () => void
}) {
  const opening = initialViewerSelection(school)
  const [buildingId, setBuildingId] = useState(opening?.buildingId ?? '')
  const [activeFloorId, setActiveFloorId] = useState(opening?.floorId ?? '')
  const [selectedRoomId, setSelectedRoomId] = useState(opening?.roomId ?? '')
  const [search, setSearch] = useState('')
  const [mobileDirectoryOpen, setMobileDirectoryOpen] = useState(false)
  const [cameraZoom, setCameraZoom] = useState(34)
  const [cameraResetKey, setCameraResetKey] = useState(0)

  const building = school.buildings.find((item) => item.id === buildingId) ?? school.buildings[0]
    const activeFloor = building?.floors.find((floor) => floor.id === activeFloorId) ?? building?.floors[0]
    const selectedRoom = building?.floors
      .flatMap((floor) => floor.rooms)
      .find((room) => room.id === selectedRoomId) ?? activeFloor?.rooms[0]

    const filteredRooms = useMemo(() => {
      const query = search.trim().toLocaleLowerCase()
      return (activeFloor?.rooms ?? []).filter((room) =>
        `${room.name} ${room.number} ${room.category}`.toLocaleLowerCase().includes(query),
      )
    }, [activeFloor, search])

  if (!building) {
    return (
      <LibraryFrame statusText="Map unavailable" onManageMaps={onManageMaps} onOpenPlans={onOpenPlans} onOpenCampus={onOpenCampus}>
        <section className="library-status">
          <h2>This map has no buildings</h2>
          <p>Choose another saved school or import a valid map.</p>
        </section>
      </LibraryFrame>
    )
  }

  function chooseBuilding(nextBuilding: Building) {
    const nextFloor = nextBuilding.floors[0]
    setBuildingId(nextBuilding.id)
    setActiveFloorId(nextFloor?.id ?? '')
    setSelectedRoomId(nextFloor?.rooms[0]?.id ?? '')
    setSearch('')
  }

  function chooseFloor(floor: Floor) {
    setActiveFloorId(floor.id)
    if (!floor.rooms.some((room) => room.id === selectedRoomId)) {
      setSelectedRoomId(floor.rooms[0]?.id ?? '')
    }
  }

  function chooseRoom(room: Room) {
    setSelectedRoomId(room.id)
    setMobileDirectoryOpen(false)
  }

  function resetCamera() {
    setCameraZoom(34)
    setCameraResetKey((current) => current + 1)
  }

  return (
    <>
      <Topbar
        statusText="Interactive campus map"
        onManageMaps={onManageMaps}
              onOpenPlans={onOpenPlans}
        onOpenCampus={onOpenCampus}
        showDirectory
        onOpenDirectory={() => setMobileDirectoryOpen(true)}
      />
      {storageMessage && (
        <p className="storage-banner" role="alert">
          {storageMessage}
          <button type="button" onClick={onRetry}>Try again</button>
        </p>
      )}
      <div className="dashboard">
        {mobileDirectoryOpen && (
          <button
            className="sidebar-backdrop"
            type="button"
            aria-label="Close room directory"
            onClick={() => setMobileDirectoryOpen(false)}
          />
        )}
        <aside className={`sidebar${mobileDirectoryOpen ? ' is-open' : ''}`}>
          <div className="school-summary">
            <div className="school-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none">
                <path d="M3.5 20.5h17M5.5 20V8l6.5-4 6.5 4v12M9 10h1m4 0h1m-6 4h1m4 0h1m-4 6v-4h2v4" />
              </svg>
            </div>
            <div>
              <p className="eyebrow">YOUR SCHOOL</p>
              <h2>{school.name}</h2>
              <p className="campus-caption">Main campus · {building.name}</p>
            </div>
            <button
              className="mobile-close"
              type="button"
              aria-label="Close room directory"
              onClick={() => setMobileDirectoryOpen(false)}
            >
              ×
            </button>
          </div>

          <div className="sidebar-section">
            <label className="field-label" htmlFor="room-search">Find a room</label>
            <div className="search-field">
              <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <circle cx="8.75" cy="8.75" r="5.75" />
                <path d="m13 13 4 4" />
              </svg>
              <input
                id="room-search"
                type="search"
                placeholder="Room name or number"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              {search && (
                <button type="button" aria-label="Clear search" onClick={() => setSearch('')}>
                  ×
                </button>
              )}
            </div>
          </div>

          {school.buildings.length > 1 && (
            <div className="sidebar-section floor-section">
              <div className="section-heading">
                <span className="field-label">Building</span>
              </div>
              <div className="floor-options" role="group" aria-label="Choose a building">
                {school.buildings.map((item) => (
                  <button
                    className={`floor-option${item.id === building.id ? ' is-active' : ''}`}
                    key={item.id}
                    type="button"
                    aria-pressed={item.id === building.id}
                    onClick={() => chooseBuilding(item)}
                  >
                    <span>{item.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="sidebar-section floor-section">
            <div className="section-heading">
              <span className="field-label">Floor</span>
              <span className="floor-count">{building.floors.length} levels</span>
            </div>
            <div className="floor-options" role="group" aria-label="Choose a floor">
              {building.floors.map((floor) => (
                <button
                  className={`floor-option${floor.id === activeFloor?.id ? ' is-active' : ''}`}
                  key={floor.id}
                  type="button"
                  aria-pressed={floor.id === activeFloor?.id}
                  onClick={() => chooseFloor(floor)}
                >
                  <span className="floor-number">{floor.level}</span>
                  <span>{floor.name}</span>
                  {floor.id === activeFloor?.id && <span className="floor-check">✓</span>}
                </button>
              ))}
            </div>
          </div>

          <div className="room-list-heading">
            <span className="field-label">Rooms</span>
            <span className="room-count">{filteredRooms.length}</span>
          </div>
          <div className="room-list" aria-live="polite">
            {filteredRooms.map((room) => (
              <button
                className={`room-option${room.id === selectedRoom?.id ? ' is-selected' : ''}`}
                key={room.id}
                type="button"
                aria-pressed={room.id === selectedRoom?.id}
                onClick={() => chooseRoom(room)}
              >
                <span className="room-number">{room.number}</span>
                <span className="room-copy">
                  <span className="room-name">{room.name}</span>
                  <span className="room-category">{room.category}</span>
                </span>
                {room.id === selectedRoom?.id && <span className="room-arrow">↗</span>}
              </button>
            ))}
            {filteredRooms.length === 0 && (
              <p className="empty-search">No rooms match “{search}”. Try a name or number.</p>
            )}
          </div>

          <div className="sidebar-footer">
            <span className="floor-indicator" />
            <span>Showing {activeFloor ? activeFloor.name.toLowerCase() : 'campus'} plan</span>
          </div>
        </aside>

        <main className="viewer-panel">
          {activeFloor && selectedRoom ? (
            <>
              <div className="viewer-toolbar">
                <div className="map-location">
                  <span className="location-kicker">CAMPUS MAP</span>
                  <span className="location-divider">/</span>
                  <span>{building.name}</span>
                  <span className="location-divider">/</span>
                  <strong>{activeFloor.name}</strong>
                </div>
                <div className="viewer-tools" aria-label="Map controls">
                  <div className="zoom-control" aria-label="Zoom controls">
                    <button
                      type="button"
                      aria-label="Zoom out"
                      disabled={cameraZoom <= 24}
                      onClick={() => setCameraZoom((zoom) => Math.max(24, zoom - 4))}
                    >
                      −
                    </button>
                    <span>{Math.round((cameraZoom / 34) * 100)}%</span>
                    <button
                      type="button"
                      aria-label="Zoom in"
                      disabled={cameraZoom >= 48}
                      onClick={() => setCameraZoom((zoom) => Math.min(48, zoom + 4))}
                    >
                      +
                    </button>
                  </div>
                  <button className="reset-button" type="button" onClick={resetCamera}>
                    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                      <path d="M3.5 8a6.5 6.5 0 1 1-.2 3M3.5 3.5V8h4.5" />
                    </svg>
                    <span>Reset view</span>
                  </button>
                </div>
              </div>

              <div className="viewer-stage">
                <SchoolViewer
                  key={cameraResetKey}
                  school={school}
                  building={building}
                  floor={activeFloor}
                  selectedRoomId={selectedRoom.id}
                  cameraZoom={cameraZoom}
                  onRoomSelect={(roomId) => setSelectedRoomId(roomId)}
                />
                <div className="selection-card" aria-live="polite">
                  <div className="selection-icon">
                    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path d="M4 20V7l8-4 8 4v13M8 20v-6h8v6M8 9h.01M16 9h.01" />
                    </svg>
                  </div>
                  <div className="selection-copy">
                    <span className="eyebrow">SELECTED ROOM</span>
                    <strong>{selectedRoom.name}</strong>
                    <span>Room {selectedRoom.number} · {activeFloor.name}</span>
                  </div>
                  <span className="selection-dot" />
                </div>
                <div className="map-legend" aria-label="Map legend">
                  <span><i className="legend-room" /> Rooms</span>
                  <span><i className="legend-stairs" /> Stairs</span>
                  <span><i className="legend-entrance" /> Entrance</span>
                </div>
                <div className="viewer-hint">
                  <span className="hint-mouse" aria-hidden="true">↻</span>
                  <span>Drag to rotate <b>·</b> Scroll to zoom <b>·</b> Click a room to select</span>
                </div>
              </div>
            </>
          ) : (
            <section className="library-status">
              <h2>This floor has no rooms</h2>
              <p>Choose another floor or import a complete school map.</p>
            </section>
          )}
        </main>
      </div>
    </>
  )
}

function Topbar({
  statusText,
  onManageMaps,
  onOpenPlans,
  onOpenCampus,
  mapsDisabled = false,
  showDirectory,
  onOpenDirectory,
}: {
  statusText: string
  onManageMaps: () => void
  onOpenPlans: () => void
  onOpenCampus: () => void
  mapsDisabled?: boolean
  showDirectory: boolean
  onOpenDirectory?: () => void
}) {
  return (
    <header className="topbar">
      <div className="brand-lockup">
        <div className="brand-mark" aria-hidden="true">S</div>
        <div>
          <h1>School Navigator</h1>
          <p>Find your way around campus</p>
        </div>
      </div>
      <div className="topbar-tools">
              <div className="topbar-status">
                <span className="status-dot" />
                <span>{statusText}</span>
              </div>
        <button className="maps-button" type="button" onClick={onOpenPlans}>Plans</button>
        <button className="maps-button" type="button" onClick={onOpenCampus}>Campus experiment</button>
        <button className="maps-button" type="button" onClick={onManageMaps} disabled={mapsDisabled}>Maps</button>
        {showDirectory && (
          <button
            className="mobile-directory-toggle"
            type="button"
            onClick={onOpenDirectory}
          >
            Browse rooms
          </button>
        )}
      </div>
    </header>
  )
}

export default App
