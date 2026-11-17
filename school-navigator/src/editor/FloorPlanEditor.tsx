import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ChangeEvent } from 'react'
import { createIndexedDbPlanDraftRepository, planImageId, type PlanDraftRepository, type PlanImageRecord } from '../persistence/planDraftRepository'
import { createIndexedDbMapLibrary } from '../persistence/indexedDbMapRepository'
import { MapStorageError, type MapLibrary } from '../persistence/mapRepository'
import { formatMapIssues } from '../persistence/importExport'
import { calibrateScale, imageCenterOrigin, pixelDistance, type ImagePoint } from './planCoordinates'
import {
  activeFloor,
  createFloorPlanDraft,
  createFloorSheet,
  createStableId,
  replaceFloor,
  reviewPlanDraft,
  serializePlanDraft,
  type FloorPlanDraft,
  type FloorPlanSheet,
} from './planDraft'
import { deleteAnnotation, updateDoor, updateEntrance, updateRoom, updateStaircase, updateWalkable, updateWall, type AnnotationRef } from './planAnnotations'
import { openPlanFile } from './openPlanFile'
import { PlanCanvas, type EditorTool } from './PlanCanvas'
import { createDraftListStore } from './draftListStore'
import { rasterizePlanImage } from './rasterizePlanImage'
import { localImageDetector } from './detection/localImageDetector'
import { runFloorPlanDetector } from './detection/runLocalDetector'
import { acceptReviewProposals, convertDetectionProposals, rejectReviewProposals, type ReviewProposal } from './detection/proposalReview'
import type { FloorPlanDetector } from './detection/types'
import { MapPreview } from './MapPreview'
import { convertDraftToSchoolMap } from './publishDraft'
import './FloorPlanEditor.css'

const TOOLS: { id: EditorTool; label: string }[] = [
  { id: 'select', label: 'Select' },
  { id: 'pan', label: 'Pan' },
  { id: 'calibrate', label: 'Set scale' },
  { id: 'origin', label: 'Set origin' },
  { id: 'wall', label: 'Wall' },
  { id: 'room', label: 'Room' },
  { id: 'door', label: 'Door' },
  { id: 'entrance', label: 'Entrance' },
  { id: 'stairs', label: 'Stairs' },
  { id: 'corridor', label: 'Corridor' },
]

interface FloorPlanEditorProps {
  onClose: () => void
  repository?: PlanDraftRepository
  maps?: MapLibrary
  detector?: FloorPlanDetector
  onPublished?: () => void
}

export function FloorPlanEditor({ onClose, repository, maps, detector = localImageDetector, onPublished }: FloorPlanEditorProps) {
  const storage = useState(() => repository ?? createBrowserRepository())[0]
  const mapLibrary = useState(() => maps ?? createBrowserMaps())[0]
  const draftStore = useState(() => createDraftListStore(storage))[0]
  const draftList = useSyncExternalStore(draftStore.subscribe, draftStore.getSnapshot, draftStore.getSnapshot)
    const initial = useState(() => {
      const created = createFloorPlanDraft(createStableId('draft'))
      return { draft: created, key: snapshotKey(created, {}) }
    })[0]
  const fileInput = useRef<HTMLInputElement>(null)
    const [draft, setDraft] = useState<FloorPlanDraft>(initial.draft)
  const [images, setImages] = useState<Record<string, ArrayBuffer>>({})
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({})
    const imageUrlsRef = useRef<Record<string, string>>({})
    const [savedKey, setSavedKey] = useState(initial.key)
  const [tool, setTool] = useState<EditorTool>('calibrate')
  const [selection, setSelection] = useState<AnnotationRef | null>(null)
  const [clicks, setClicks] = useState<ImagePoint[]>([])
  const [distance, setDistance] = useState('5')
  const [opacity, setOpacity] = useState(0.75)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
      const [detecting, setDetecting] = useState(false)
      const [proposals, setProposals] = useState<ReviewProposal[]>([])
      const [checkedProposalIds, setCheckedProposalIds] = useState<string[]>([])
  const [previewOpen, setPreviewOpen] = useState(false)
  const [schoolName, setSchoolName] = useState(initial.draft.name)
  const [buildingName, setBuildingName] = useState('Main building')
  const [publishing, setPublishing] = useState(false)
      const detectionJob = useRef({ token: 0, controller: null as AbortController | null })
      const detectedPixels = useRef(new Map<string, Awaited<ReturnType<FloorPlanDetector['detect']>>>())

  const floor = activeFloor(draft)
  const currentKey = snapshotKey(draft, images)
    const dirty = currentKey !== savedKey
  const review = useMemo(() => reviewPlanDraft(draft), [draft])

  useEffect(() => () => {
      Object.values(imageUrlsRef.current).forEach((url) => URL.revokeObjectURL(url))
      detectionJob.current.controller?.abort()
    }, [])

  useEffect(() => {
    if (!dirty) return undefined
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Delete' && event.key !== 'Backspace') return
      if (!floor || !selection || event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
      event.preventDefault()
      updateFloor(deleteAnnotation(floor, selection), null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
      }, [floor, selection])

  function confirmDiscard(): boolean {
    return !dirty || window.confirm('Discard unsaved floor-plan edits?')
  }

  function updateFloor(next: FloorPlanSheet, nextSelection: AnnotationRef | null = selection) {
    setDraft((current) => replaceFloor(current, next))
    setSelection(nextSelection)
  }

    function clearSuggestions() {
      detectionJob.current.token += 1
      detectionJob.current.controller?.abort()
      detectionJob.current.controller = null
      setDetecting(false)
      setProposals([])
      setCheckedProposalIds([])
    }

    async function detectFeatures() {
      if (!floor?.image || !images[floor.id]) {
        setMessage('Upload a floor plan before detecting features.')
        return
      }
      if (!floor.calibration.metresPerPixel) {
        setMessage('Set a measured scale before detection can be placed on the map. Image resolution is not a scale.')
        return
      }
      const bytes = images[floor.id]
      const imageKey = `${floor.id}:${fingerprint(bytes)}`
      const token = detectionJob.current.token + 1
      detectionJob.current.token = token
      detectionJob.current.controller?.abort()
      const controller = new AbortController()
      detectionJob.current.controller = controller
      setDetecting(true)
      setMessage('Detecting walls and rectangular rooms…')
      try {
        let detected = detectedPixels.current.get(imageKey)
        if (!detected) {
          const source = await rasterizePlanImage(bytes, floor.image.mediaType)
          if (token !== detectionJob.current.token) return
          detected = await runFloorPlanDetector(detector, source, controller.signal)
          if (token !== detectionJob.current.token) return
          detectedPixels.current.set(imageKey, detected)
        }
        const converted = convertDetectionProposals(detected.proposals, floor.calibration)
        if (token !== detectionJob.current.token) return
        if ('error' in converted) {
          setProposals([])
          setMessage(converted.error)
          return
        }
        setProposals(converted.proposals)
        setCheckedProposalIds([])
        const note = [...detected.warnings, ...converted.warnings].find((warning) => warning.length > 0)
        setMessage(converted.proposals.length
          ? `Suggested ${converted.proposals.length} features. They stay temporary until you accept them. ${note ?? ''}`
          : note ?? 'No confident walls or rooms were suggested.')
      } catch (error) {
        if (token !== detectionJob.current.token) return
        setMessage(error instanceof Error ? error.message : 'Floor-plan detection failed.')
      } finally {
        if (token === detectionJob.current.token) setDetecting(false)
      }
    }

    function acceptChecked() {
      if (!floor || checkedProposalIds.length === 0) {
        setMessage('Select one or more suggestions before accepting them.')
        return
      }
      const result = acceptReviewProposals(floor, proposals, new Set(checkedProposalIds))
      updateFloor(result.floor, null)
      setProposals((current) => current.filter((proposal) => !result.acceptedIds.includes(proposal.id)))
      setCheckedProposalIds([])
      setMessage(result.skipped[0] ?? `Accepted ${result.acceptedIds.length} suggestion${result.acceptedIds.length === 1 ? '' : 's'}. Manual annotations were left in place.`)
    }

    function rejectChecked() {
      if (checkedProposalIds.length === 0) {
        setMessage('Select one or more suggestions before rejecting them.')
        return
      }
      setProposals((current) => rejectReviewProposals(current, new Set(checkedProposalIds)))
      setCheckedProposalIds([])
      setMessage('Rejected suggestions were removed. They are not saved.')
    }

  function applyImageUrl(floorId: string, bytes: ArrayBuffer, mediaType: string) {
    const url = URL.createObjectURL(new Blob([bytes], { type: mediaType }))
    setImageUrls((current) => {
      if (current[floorId]) URL.revokeObjectURL(current[floorId])
          const next = { ...current, [floorId]: url }
          imageUrlsRef.current = next
          return next
    })
  }

  async function onUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !floor) return
    setBusy(true)
    const opened = await openPlanFile(file)
    setBusy(false)
    if (!opened.ok) {
      setMessage(opened.message)
      return
    }
    setImages((current) => ({ ...current, [floor.id]: opened.image.bytes }))
    applyImageUrl(floor.id, opened.image.bytes, opened.image.mediaType)
    updateFloor({
      ...floor,
      image: {
        fileName: opened.image.fileName,
        mediaType: opened.image.mediaType,
        width: opened.image.width,
        height: opened.image.height,
      },
      calibration: {
        ...floor.calibration,
        origin: floor.calibration.reference ? floor.calibration.origin : imageCenterOrigin(opened.image.width, opened.image.height),
      },
    })
    setClicks([])
        clearSuggestions()
    setMessage('Plan image loaded. Set two reference points and the real distance before drawing. Pixel size is not a measurement.')
  }

  function applyScale() {
    if (!floor || clicks.length < 2) {
      setMessage('Click two points on the image, then enter the real distance between them.')
      return
    }
    const measured = calibrateScale(clicks[0], clicks[1], Number(distance))
    if ('error' in measured) {
      setMessage(measured.error)
      return
    }
    updateFloor({
      ...floor,
      calibration: { ...floor.calibration, metresPerPixel: measured.metresPerPixel, reference: measured.reference },
    })
    setMessage(`Scale set: 1 pixel = ${measured.metresPerPixel.toFixed(4)} m. Existing annotations stay in metres and are not rescaled.`)
    setTool('select')
  }

  async function save() {
    if (!storage) {
      setMessage('Floor-plan drafts could not be saved because this browser does not allow site data. Your edits are still in this session.')
      return
    }
    if (!floor) return
    setBusy(true)
    try {
      const records: PlanImageRecord[] = draft.floors.flatMap((item) => {
        const bytes = images[item.id]
        if (!item.image || !bytes) return []
        return [{
          id: planImageId(draft.id, item.id),
          draftId: draft.id,
          floorId: item.id,
          fileName: item.image.fileName,
          mediaType: item.image.mediaType,
          width: item.image.width,
          height: item.image.height,
          bytes,
        }]
      })
      const result = await storage.save(draft, records)
      if (result.status === 'invalid') {
        setMessage(result.issues[0]?.message ?? 'The draft is not valid and was not saved.')
        return
      }
      setSavedKey(snapshotKey(draft, images))
      setMessage('Draft saved. This does not publish a 3D school map.')
            await draftStore.reload()
    } catch (error) {
      setMessage(error instanceof MapStorageError ? error.message : 'The floor-plan draft could not be saved.')
    } finally {
      setBusy(false)
    }
  }

        function openPreview() {
          const result = convertDraftToSchoolMap(draft, { schoolName: draft.name, buildingName })
          if (!result.ok) {
            setMessage(result.issues[0]?.message ?? 'This draft cannot be previewed.')
            return
          }
          setSchoolName(draft.name)
          setPreviewOpen(true)
          setMessage(null)
        }

        async function publishMap() {
          if (!mapLibrary) {
            setMessage('Maps could not be saved because this browser does not allow site data.')
            return
          }
          const snapshot = serializePlanDraft(draft)
          const result = convertDraftToSchoolMap(draft, { schoolName, buildingName })
          if (serializePlanDraft(draft) !== snapshot) {
            setMessage('Publishing stopped because the draft changed.')
            return
          }
          if (!result.ok) {
            setMessage(formatMapIssues(result.issues).join(' '))
            return
          }
          setPublishing(true)
          try {
            let saved = await mapLibrary.save(result.document)
            if (saved.status === 'duplicate') {
              const replace = window.confirm(`Replace the saved map "${schoolName}"? The floor-plan draft will stay unchanged.`)
              if (!replace) {
                setMessage('The existing map was kept. The draft was not changed.')
                return
              }
              saved = await mapLibrary.save(result.document, { overwrite: true })
            }
            if (saved.status === 'invalid') {
              setMessage(formatMapIssues(saved.issues).join(' '))
              return
            }
            if (saved.status !== 'saved') {
              setMessage('The map was not saved.')
              return
            }
            setMessage(`Published ${schoolName}. Open it from Maps. The draft was not changed, and Willow Creek was not replaced.`)
            onPublished?.()
          } catch (error) {
            setMessage(error instanceof MapStorageError ? error.message : 'The map could not be published.')
          } finally {
            setPublishing(false)
          }
        }

  async function reopen(id: string) {
    if (!storage || !confirmDiscard()) return
    setBusy(true)
    try {
      const stored = await storage.load(id)
      if (!stored) {
        setMessage('That draft could not be found.')
        return
      }
      const nextImages: Record<string, ArrayBuffer> = {}
      for (const image of stored.images) {
        nextImages[image.floorId] = image.bytes
        applyImageUrl(image.floorId, image.bytes, image.mediaType)
      }
      setImages(nextImages)
      setDraft(stored.document)
      setSelection(null)
      setClicks([])
      setSavedKey(snapshotKey(stored.document, nextImages))
            clearSuggestions()
      setMessage(`Reopened ${stored.document.name}.`)
    } catch (error) {
      setMessage(error instanceof MapStorageError ? error.message : 'The floor-plan draft could not be opened.')
    } finally {
      setBusy(false)
    }
  }

  function newDraft() {
    if (!confirmDiscard()) return
    const created = createFloorPlanDraft(createStableId('draft'))
      Object.values(imageUrlsRef.current).forEach((url) => URL.revokeObjectURL(url))
      imageUrlsRef.current = {}
      setImageUrls({})
    setDraft(created)
    setImages({})
    setSelection(null)
    setClicks([])
      setSavedKey(snapshotKey(created, {}))
          clearSuggestions()
    setMessage(null)
  }

  function addFloor() {
    const level = Math.max(...draft.floors.map((item) => item.level)) + 1
    const created = createFloorSheet(createStableId('floor'), `Floor ${level}`, level)
    setDraft({ ...draft, activeFloorId: created.id, floors: [...draft.floors, created] })
    setSelection(null)
    setClicks([])
        clearSuggestions()
  }

  function close() {
    if (confirmDiscard()) onClose()
  }

  const selectedRoom = floor?.rooms.find((room) => selection?.kind === 'room' && room.id === selection.id)
  const selectedWall = floor?.walls.find((wall) => selection?.kind === 'wall' && wall.id === selection.id)
  const selectedDoor = floor?.doors.find((door) => selection?.kind === 'door' && door.id === selection.id)
  const selectedEntrance = floor?.entrances.find((entrance) => selection?.kind === 'entrance' && entrance.id === selection.id)
  const selectedStairs = floor?.staircases.find((staircase) => selection?.kind === 'staircase' && staircase.id === selection.id)
  const selectedWalkable = floor?.walkableSpaces.find((space) => selection?.kind === 'walkable' && space.id === selection.id)
  const drawingLocked = !floor?.calibration.metresPerPixel
    const preview = previewOpen ? convertDraftToSchoolMap(draft, { schoolName, buildingName }) : null
    if (preview?.ok) {
      return (
        <MapPreview
          document={preview.document}
          warnings={preview.warnings}
          schoolName={schoolName}
          buildingName={buildingName}
          busy={publishing}
          onSchoolName={setSchoolName}
          onBuildingName={setBuildingName}
          onBack={() => setPreviewOpen(false)}
          onPublish={() => void publishMap()}
        />
      )
    }

  return (
    <div className="plan-editor">
      <header className="plan-topbar">
        <div>
          <p className="eyebrow">Floor-plan workspace</p>
          <input aria-label="Draft name" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
        </div>
        <p className="plan-purpose">Correction layer only. Saving a draft does not generate or publish a 3D map.</p>
        <div className="plan-top-actions">
                  <button type="button" onClick={openPreview} disabled={busy || detecting}>Preview in 3D</button>
          <button type="button" onClick={() => void save()} disabled={busy}>Save draft</button>
          <button type="button" onClick={close}>Cancel</button>
        </div>
      </header>
      {message && <p className="plan-message" role="status">{message}</p>}
      <div className="plan-workspace">
        <aside className="plan-tools">
          <label className="field-label" htmlFor="plan-floor">Floor</label>
          <select id="plan-floor" value={draft.activeFloorId} onChange={(event) => { setDraft({ ...draft, activeFloorId: event.target.value }); setSelection(null); setClicks([]); clearSuggestions() }}>
            {draft.floors.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <button type="button" onClick={addFloor}>Add floor</button>
          <button type="button" onClick={() => fileInput.current?.click()} disabled={busy || detecting}>Upload plan</button>
          <button type="button" title={floor?.calibration.metresPerPixel ? 'Suggest walls and rooms for review' : 'Set a measured scale before detecting features'} onClick={() => void detectFeatures()} disabled={busy || detecting || !floor?.image || !floor.calibration.metresPerPixel}>
            {detecting ? 'Detecting…' : 'Detect features'}
          </button>
          <input ref={fileInput} type="file" accept=".png,.jpg,.jpeg,.pdf,image/png,image/jpeg,application/pdf" hidden onChange={(event) => void onUpload(event)} />
          <div className="plan-tool-list" role="toolbar" aria-label="Annotation tools">
            {TOOLS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={tool === item.id ? 'is-active' : undefined}
                disabled={drawingLocked && !['select', 'pan', 'calibrate', 'origin'].includes(item.id)}
                onClick={() => { setTool(item.id); setClicks(item.id === 'calibrate' ? [] : clicks) }}
              >
                {item.label}
              </button>
            ))}
          </div>
          <label className="field-label" htmlFor="plan-opacity">Background opacity</label>
          <input id="plan-opacity" type="range" min={0.2} max={1} step={0.05} value={opacity} onChange={(event) => setOpacity(Number(event.target.value))} />
          <h2>Saved drafts</h2>
          <button type="button" onClick={newDraft}>New draft</button>
          {draftList.error && <p className="plan-message">{draftList.error}</p>}
                    <ul>
                      {draftList.summaries.map((item) => (
              <li key={item.id}>
                <button type="button" onClick={() => void reopen(item.id)}>{item.name}</button>
              </li>
            ))}
                      {draftList.summaries.length === 0 && <li>No saved drafts yet.</li>}
          </ul>
        </aside>
        {floor && (
          <PlanCanvas
            imageUrl={imageUrls[floor.id] ?? null}
            opacity={opacity}
            floor={floor}
            tool={tool}
            selection={selection}
            calibrationClicks={clicks}
            onCalibrationClick={(point) => setClicks((current) => current.length >= 2 ? [point] : [...current, point])}
            onOrigin={(point) => updateFloor({ ...floor, calibration: { ...floor.calibration, origin: point } })}
            onSelect={setSelection}
            onFloorChange={(next, nextSelection) => updateFloor(next, nextSelection)}
            onMessage={setMessage}
                        proposals={proposals}
                        checkedProposalIds={checkedProposalIds}
                        onToggleProposal={(id) => setCheckedProposalIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])}
          />
        )}
        <aside className="plan-properties">
          <h2>Properties</h2>
          {floor && (
            <>
              <label htmlFor="floor-name">Floor name</label>
              <input id="floor-name" value={floor.name} onChange={(event) => updateFloor({ ...floor, name: event.target.value })} />
              <label htmlFor="floor-level">Level</label>
              <input id="floor-level" type="number" value={floor.level} onChange={(event) => updateFloor({ ...floor, level: Number(event.target.value) })} />
              <label htmlFor="floor-elevation">Elevation (m, optional)</label>
              <input id="floor-elevation" type="number" value={floor.elevation ?? ''} onChange={(event) => updateFloor({ ...floor, elevation: event.target.value === '' ? null : Number(event.target.value) })} />
              <h3>Scale</h3>
              <p>{floor.calibration.metresPerPixel ? `1 px = ${floor.calibration.metresPerPixel.toFixed(4)} m` : 'Not measured'}</p>
              <p>{clicks.length === 2 ? `${pixelDistance(clicks[0], clicks[1]).toFixed(1)} px between reference points` : 'Choose two image points.'}</p>
              <label htmlFor="real-distance">Real distance (m)</label>
              <input id="real-distance" type="number" min="0.01" step="0.01" value={distance} onChange={(event) => setDistance(event.target.value)} />
              <button type="button" onClick={applyScale}>Apply measured scale</button>
              <label htmlFor="plan-rotation">Image-right to east (degrees)</label>
              <input id="plan-rotation" type="number" step="1" value={Math.round(floor.calibration.rotationRadians * 180 / Math.PI)} onChange={(event) => updateFloor({ ...floor, calibration: { ...floor.calibration, rotationRadians: Number(event.target.value) * Math.PI / 180 } })} />
            </>
          )}
          {selectedWall && floor && (
            <>
              <h3>Wall</h3>
              <label htmlFor="wall-kind">Kind</label>
              <select id="wall-kind" value={selectedWall.kind} onChange={(event) => updateFloor(updateWall(floor, selectedWall.id, { kind: event.target.value === 'exterior' ? 'exterior' : 'partition' }))}>
                <option value="partition">Partition</option>
                <option value="exterior">Exterior</option>
              </select>
            </>
          )}
          {selectedRoom && floor && (
            <>
              <h3>Room</h3>
              <label htmlFor="room-name">Name</label>
              <input id="room-name" value={selectedRoom.name} onChange={(event) => updateFloor(updateRoom(floor, selectedRoom.id, { name: event.target.value }))} />
              <label htmlFor="room-number">Number</label>
              <input id="room-number" value={selectedRoom.number} onChange={(event) => updateFloor(updateRoom(floor, selectedRoom.id, { number: event.target.value }))} />
              <p>{selectedRoom.width.toFixed(2)} m × {selectedRoom.depth.toFixed(2)} m</p>
            </>
          )}
          {selectedDoor && floor && (
            <>
              <h3>Door</h3>
              <label htmlFor="door-width">Width (m)</label>
              <input id="door-width" type="number" min="0.2" step="0.1" value={selectedDoor.width} onChange={(event) => updateFloor(updateDoor(floor, selectedDoor.id, Number(event.target.value)))} />
            </>
          )}
          {selectedEntrance && floor && (
            <>
              <h3>Entrance</h3>
              <label htmlFor="entrance-name">Name</label>
              <input id="entrance-name" value={selectedEntrance.name} onChange={(event) => updateFloor(updateEntrance(floor, selectedEntrance.id, { name: event.target.value }))} />
              <label htmlFor="entrance-facing">Facing</label>
              <select id="entrance-facing" value={selectedEntrance.facing} onChange={(event) => updateFloor(updateEntrance(floor, selectedEntrance.id, { facing: event.target.value as typeof selectedEntrance.facing }))}>
                <option value="north">North</option>
                <option value="south">South</option>
                <option value="east">East</option>
                <option value="west">West</option>
              </select>
            </>
          )}
          {selectedStairs && floor && (
            <>
              <h3>Stairs</h3>
              <label htmlFor="stair-floor">Connects to floor</label>
              <select id="stair-floor" value={selectedStairs.connectsToFloorId} onChange={(event) => updateFloor(updateStaircase(floor, selectedStairs.id, { connectsToFloorId: event.target.value }))}>
                <option value="">Not linked</option>
                {draft.floors.filter((item) => item.id !== floor.id).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </>
          )}
          {selectedWalkable && floor && (
            <>
              <h3>Corridor</h3>
              <label htmlFor="corridor-name">Name</label>
              <input id="corridor-name" value={selectedWalkable.name} onChange={(event) => updateFloor(updateWalkable(floor, selectedWalkable.id, event.target.value))} />
            </>
          )}
          {selection && floor && <button type="button" onClick={() => updateFloor(deleteAnnotation(floor, selection), null)}>Delete</button>}
          {(proposals.length > 0 || detecting) && (
            <section className="plan-suggestions">
              <h3>Suggestions</h3>
              <p>Dashed marks are not annotations until you accept them.</p>
              <ul>
                {proposals.map((proposal) => (
                  <li key={proposal.id}>
                    <label>
                      <input
                        type="checkbox"
                        checked={checkedProposalIds.includes(proposal.id)}
                        onChange={() => setCheckedProposalIds((current) => current.includes(proposal.id) ? current.filter((item) => item !== proposal.id) : [...current, proposal.id])}
                      />
                      {proposal.kind} · {Math.round(proposal.confidence * 100)}%
                    </label>
                  </li>
                ))}
              </ul>
              <button type="button" onClick={acceptChecked} disabled={checkedProposalIds.length === 0}>Accept selected</button>
              <button type="button" onClick={rejectChecked} disabled={checkedProposalIds.length === 0}>Reject selected</button>
              <button type="button" onClick={clearSuggestions} disabled={proposals.length === 0}>Clear suggestions</button>
            </section>
          )}
          {review.length > 0 && (
            <ul className="plan-review">
              {review.slice(0, 6).map((item) => <li key={`${item.path}:${item.message}`}>{item.message}</li>)}
            </ul>
          )}
        </aside>
      </div>
    </div>
  )
}

function createBrowserRepository(): PlanDraftRepository | null {
  try {
    return createIndexedDbPlanDraftRepository()
  } catch {
    return null
  }
}

function createBrowserMaps(): MapLibrary | null {
  try {
    return createIndexedDbMapLibrary()
  } catch {
    return null
  }
}

function fingerprint(bytes: ArrayBuffer): string {
  const view = new Uint8Array(bytes)
  let hash = 2166136261
  const step = Math.max(1, Math.floor(view.length / 64))
  for (let index = 0; index < view.length; index += step) hash = Math.imul(hash ^ view[index], 16777619)
  return `${view.length}:${hash >>> 0}`
}

function snapshotKey(draft: FloorPlanDraft, images: Record<string, ArrayBuffer>): string {
  const size = Object.values(images).reduce((sum, bytes) => sum + bytes.byteLength, 0)
  return `${serializePlanDraft(draft)}:${Object.keys(images).sort().join(',')}:${size}`
}
