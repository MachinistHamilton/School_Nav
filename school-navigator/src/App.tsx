import { useMemo, useState } from 'react'
import { fictionalSchool } from './data/fictionalSchool'
import type { Floor, Room } from './types/school'
import { SchoolViewer } from './viewer/SchoolViewer'
import './App.css'

function App() {
  const building = fictionalSchool.buildings[0]
  const [activeFloorId, setActiveFloorId] = useState(building.floors[0].id)
  const [selectedRoomId, setSelectedRoomId] = useState(building.floors[0].rooms[0].id)
  const [search, setSearch] = useState('')
  const [mobileDirectoryOpen, setMobileDirectoryOpen] = useState(false)
  const [cameraZoom, setCameraZoom] = useState(34)
  const [cameraResetKey, setCameraResetKey] = useState(0)

  const activeFloor =
    building.floors.find((floor) => floor.id === activeFloorId) ?? building.floors[0]
  const selectedRoom =
    building.floors.flatMap((floor) => floor.rooms).find((room) => room.id === selectedRoomId) ??
    activeFloor.rooms[0]

  const filteredRooms = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    return activeFloor.rooms.filter((room) =>
      `${room.name} ${room.number} ${room.category}`.toLocaleLowerCase().includes(query),
    )
  }, [activeFloor.rooms, search])

  function chooseFloor(floor: Floor) {
    setActiveFloorId(floor.id)
    if (!floor.rooms.some((room) => room.id === selectedRoomId)) {
      setSelectedRoomId(floor.rooms[0].id)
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
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true">S</div>
          <div>
            <h1>School Navigator</h1>
            <p>Find your way around campus</p>
          </div>
        </div>
        <div className="topbar-status">
          <span className="status-dot" />
          <span>Interactive campus map</span>
        </div>
        <button
          className="mobile-directory-toggle"
          type="button"
          onClick={() => setMobileDirectoryOpen(true)}
        >
          Browse rooms
        </button>
      </header>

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
              <h2>{fictionalSchool.name}</h2>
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

          <div className="sidebar-section floor-section">
            <div className="section-heading">
              <span className="field-label">Floor</span>
              <span className="floor-count">{building.floors.length} levels</span>
            </div>
            <div className="floor-options" role="group" aria-label="Choose a floor">
              {building.floors.map((floor) => (
                <button
                  className={`floor-option${floor.id === activeFloor.id ? ' is-active' : ''}`}
                  key={floor.id}
                  type="button"
                  aria-pressed={floor.id === activeFloor.id}
                  onClick={() => chooseFloor(floor)}
                >
                  <span className="floor-number">{floor.level}</span>
                  <span>{floor.name}</span>
                  {floor.id === activeFloor.id && <span className="floor-check">✓</span>}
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
                className={`room-option${room.id === selectedRoom.id ? ' is-selected' : ''}`}
                key={room.id}
                type="button"
                aria-pressed={room.id === selectedRoom.id}
                onClick={() => chooseRoom(room)}
              >
                <span className="room-number">{room.number}</span>
                <span className="room-copy">
                  <span className="room-name">{room.name}</span>
                  <span className="room-category">{room.category}</span>
                </span>
                {room.id === selectedRoom.id && <span className="room-arrow">↗</span>}
              </button>
            ))}
            {filteredRooms.length === 0 && (
              <p className="empty-search">No rooms match “{search}”. Try a name or number.</p>
            )}
          </div>

          <div className="sidebar-footer">
            <span className="floor-indicator" />
            <span>Showing {activeFloor.name.toLowerCase()} plan</span>
          </div>
        </aside>

        <main className="viewer-panel">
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
              school={fictionalSchool}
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
        </main>
      </div>
    </div>
  )
}

export default App
