import type { BuildingCode } from './barrieCampus'
import { buildingPlanLevels, floorLabel } from './interiors/interiorPlans'
import { usingDraft } from './interiors/indoorData'
import type { IndoorReview } from './interiors/useIndoorReview'
import type { ItemKind } from './interiors/indoorOverrides'
import './CampusReview.css'

interface Props {
  review: IndoorReview
  building: BuildingCode | null
  level: number | null
  onBuilding: (id: BuildingCode) => void
  onLevel: (level: number) => void
  onClose: () => void
}

const reviewable: BuildingCode[] = (Object.keys(buildingPlanLevels) as BuildingCode[]).filter((id) => id !== 'F').sort()
const kindName: Record<ItemKind, string> = { door: 'Door', entrance: 'Entrance', stair: 'Stairs', lift: 'Lift' }

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const link = Object.assign(document.createElement('a'), { href: url, download: name })
  link.click()
  URL.revokeObjectURL(url)
}

// For the map admin: check each derived door, entrance, stair and lift against the building, move or
// add what is wrong, and mark what you have seen. Nothing here reaches students until the saved
// campusOverrides.json is committed.
export default function CampusReviewPanel({ review, building, level, onBuilding, onLevel, onClose }: Props) {
  const { selected, floor, kindCounts } = review
  const levels = building ? buildingPlanLevels[building] ?? [] : []
  const placing = review.tool !== 'select'
  const hint = review.tool === 'move' ? 'Click the map where it belongs.' : review.tool.startsWith('add-') ? 'Click the map to place it.'
    : 'Click a dot on the map or in the list.'
  return <div className="campus-review" aria-label="Review indoor data">
    <div className="review-head">
      <h2>Review doors and stairs</h2>
      <button type="button" className="quiet-tool" onClick={onClose}>Done</button>
    </div>
    <p className="review-note">For the map admin. Dots come from the floor plans, so check them in the building. Your edits stay in this browser until you save the file.</p>
    <div className="review-pickers">
      <label>Building<select value={building && reviewable.includes(building) ? building : ''} onChange={(event) => { if (event.target.value) onBuilding(event.target.value as BuildingCode) }}>
        <option value="">Choose...</option>{reviewable.map((id) => <option key={id} value={id}>Building {id}</option>)}</select></label>
      <label>Floor<select value={level ?? ''} disabled={!levels.length} onChange={(event) => onLevel(Number(event.target.value))}>
        {levels.map((item) => <option key={item} value={item}>{floorLabel(item)}</option>)}</select></label>
    </div>
    {building === 'F' && <p className="review-note">Building F was built by hand and has no derived data to review.</p>}
    {!floor && building !== 'F' && <p className="review-note" role="status">Choose a building and floor to see its doors, entrances, stairs and lifts.</p>}
    {floor && <>
      <div className="review-legend" aria-label="Legend">
        {(['door', 'entrance', 'stair', 'lift'] as const).map((kind) => <span key={kind} className={`review-dot ${kind}`}>
          {kindName[kind]} {kindCounts[kind].verified}/{kindCounts[kind].total}</span>)}
        <span className="review-key verified">checked</span><span className="review-key guessed">guessed</span>
      </div>
      <div className="review-tools" role="group" aria-label="Tools">
        <button type="button" aria-pressed={review.tool === 'select'} onClick={() => review.setTool('select')}>Select</button>
        <button type="button" aria-pressed={review.tool === 'add-entrance'} onClick={() => review.setTool('add-entrance')}>+ Entrance</button>
        <button type="button" aria-pressed={review.tool === 'add-stair'} onClick={() => review.setTool('add-stair')}>+ Stairs</button>
        <button type="button" aria-pressed={review.tool === 'add-lift'} onClick={() => review.setTool('add-lift')}>+ Lift</button>
      </div>
      <p className={`review-hint${placing ? ' placing' : ''}`} role="status">{hint}</p>
      {selected && <div className="review-selected">
        <strong>{kindName[selected.kind]} {selected.label.replace(/^(Entrance|Stairs|Lift) /, '')}</strong>
        <small>{selected.verified ? 'Checked on site' : selected.guessed ? 'Guessed from wall shape' : selected.edited ? 'Edited, not checked' : 'Read from the plan'}</small>
        <label className="review-check"><input type="checkbox" checked={selected.verified} onChange={(event) => review.verify(selected.id, event.target.checked)} />I checked this on site</label>
        <div className="review-actions">
          <button type="button" aria-pressed={review.tool === 'move'} onClick={() => review.select(selected.id, 'move')}>Move</button>
          <button type="button" onClick={() => review.remove(selected.id)}>{selected.kind === 'door' ? 'Reset to plan' : selected.id.includes(':a') ? 'Delete' : 'Hide'}</button>
        </div>
      </div>}
      <details className="review-list" open>
        <summary>On this floor <small>{review.items.length}</small></summary>
        <ul>{review.items.map((item) => <li key={item.id}><button type="button" aria-pressed={item.id === review.selectedId}
          onClick={() => review.select(item.id)}><span className={`review-dot ${item.kind}`} />{item.label}
          <small>{item.verified ? 'checked' : item.guessed ? 'guessed' : item.edited ? 'edited' : ''}</small></button></li>)}</ul>
        <button type="button" className="quiet-tool" onClick={review.restore}>Show hidden items again</button>
      </details>
      {review.unrouted.length > 0 && <details className="review-list">
        <summary>Rooms with no route <small>{review.unrouted.length}</small></summary>
        <p className="review-note">Pick one, then click the map where its door is.</p>
        <ul>{review.unrouted.map((room) => <li key={room.code}><button type="button" aria-pressed={review.selectedId === `door:${room.code}`}
          onClick={() => review.select(`door:${room.code}`, 'move')}>{room.code}<small>{room.name}</small></button></li>)}</ul>
      </details>}
    </>}
    <div className="review-save">
      <strong>{review.changes} {review.changes === 1 ? 'correction' : 'corrections'}{usingDraft ? ' (draft in use)' : ''}</strong>
      <p className="review-note">{review.applied ? 'Routes and walls use these now.' : 'Reload to route with your edits. Dots update right away.'}</p>
      <div className="review-actions">
        <button type="button" onClick={() => void navigator.clipboard?.writeText(review.json())}>Copy JSON</button>
        <button type="button" onClick={() => download('campusOverrides.json', review.json())}>Download</button>
        <button type="button" onClick={() => location.reload()}>Reload</button>
        <button type="button" disabled={!review.changes && !usingDraft} onClick={() => { review.discard(); location.reload() }}>Discard draft</button>
      </div>
      <p className="review-note">To share: replace <code>src/campus/interiors/campusOverrides.json</code> with the downloaded file.</p>
    </div>
  </div>
}
