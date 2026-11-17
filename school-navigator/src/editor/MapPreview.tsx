import { useState } from 'react'
import type { SchoolMapDocument } from '../types/school'
import { SchoolViewer } from '../viewer/SchoolViewer'
import { initialViewerSelection } from '../viewer/selection'

interface MapPreviewProps {
  document: SchoolMapDocument
  warnings: string[]
  schoolName: string
  buildingName: string
  busy: boolean
  onSchoolName: (value: string) => void
  onBuildingName: (value: string) => void
  onBack: () => void
  onPublish: () => void
}

/** Temporary 3D view of a generated map. It does not save anything. */
export function MapPreview({
  document,
  warnings,
  schoolName,
  buildingName,
  busy,
  onSchoolName,
  onBuildingName,
  onBack,
  onPublish,
}: MapPreviewProps) {
  const school = document.school
  const opening = initialViewerSelection(school)
  const [floorId, setFloorId] = useState(opening?.floorId ?? '')
  const [selectedRoomId, setSelectedRoomId] = useState(opening?.roomId ?? '')
  const building = school.buildings[0]
  const floor = building?.floors.find((item) => item.id === floorId) ?? building?.floors[0]

  if (!building || !floor) {
    return (
      <div className="plan-editor">
        <p className="plan-message" role="alert">The preview has no building to show.</p>
        <button type="button" onClick={onBack}>Back to editor</button>
      </div>
    )
  }

  return (
    <div className="plan-editor">
      <header className="plan-topbar">
        <div>
          <p className="eyebrow">Preview only</p>
          <h2>{school.name}</h2>
        </div>
        <p className="plan-purpose">This 3D view is not saved. Publishing requires an explicit confirmation.</p>
        <div className="plan-top-actions">
          <button type="button" onClick={onBack}>Back to editor</button>
          <button type="button" onClick={onPublish} disabled={busy}>Publish map</button>
        </div>
      </header>
      <div className="plan-workspace">
        <aside className="plan-tools">
          <label className="field-label" htmlFor="publish-school">School name</label>
          <input id="publish-school" value={schoolName} onChange={(event) => onSchoolName(event.target.value)} />
          <label className="field-label" htmlFor="publish-building">Building name</label>
          <input id="publish-building" value={buildingName} onChange={(event) => onBuildingName(event.target.value)} />
          <h2>Floors</h2>
          <div className="plan-tool-list" role="group" aria-label="Preview floor">
            {building.floors.map((item) => (
              <button
                key={item.id}
                type="button"
                className={item.id === floor.id ? 'is-active' : undefined}
                onClick={() => {
                  setFloorId(item.id)
                  setSelectedRoomId(item.rooms[0]?.id ?? '')
                }}
              >
                {item.name}
              </button>
            ))}
          </div>
          <h2>Rooms</h2>
          <ul>
            {floor.rooms.map((room) => (
              <li key={room.id}>
                <button type="button" onClick={() => setSelectedRoomId(room.id)}>{room.number} {room.name}</button>
              </li>
            ))}
            {floor.rooms.length === 0 && <li>No rooms on this floor.</li>}
          </ul>
          {warnings.length > 0 && (
            <ul className="plan-review">
              {warnings.slice(0, 6).map((warning) => <li key={warning}>{warning}</li>)}
            </ul>
          )}
        </aside>
        <div className="viewer-stage plan-preview-stage">
          <SchoolViewer
            school={school}
            building={building}
            floor={floor}
            selectedRoomId={selectedRoomId}
            cameraZoom={34}
            onRoomSelect={setSelectedRoomId}
          />
        </div>
        <aside className="plan-properties">
          <h2>Publish</h2>
          <p>Only accepted annotations are included. The floor-plan draft stays editable and is not overwritten.</p>
          <p>Navigation is not configured. This preview is not a route.</p>
          <button type="button" onClick={onPublish} disabled={busy}>{busy ? 'Publishing…' : 'Save to Maps'}</button>
        </aside>
      </div>
    </div>
  )
}
