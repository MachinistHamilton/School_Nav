import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { openPlanFile } from '../editor/openPlanFile'
import { inspectPlanFile, type DecodedPlanImage } from '../editor/planUpload'
import { rasterizePlanImage } from '../editor/rasterizePlanImage'
import { calibrateScale, type ImagePoint, type PlanCalibration } from '../editor/planCoordinates'
import { CampusPreview } from './CampusPreview'
import { polygonProblem, type CampusExperiment, type CampusFootprint, type CampusRegion } from './campusGeometry'
import { runCampusDetector } from './runCampusDetector'
import './CampusWorkspace.css'

type Tool = 'select' | 'draw' | 'crop' | 'measure'

export function CampusWorkspace({ onClose }: { onClose: () => void }) {
  const [image, setImage] = useState<DecodedPlanImage | null>(null)
  const [url, setUrl] = useState('')
  const [footprints, setFootprints] = useState<CampusFootprint[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [region, setRegion] = useState<CampusRegion | null>(null)
  const [tool, setTool] = useState<Tool>('select')
  const [points, setPoints] = useState<ImagePoint[]>([])
  const [measurement, setMeasurement] = useState('')
  const [calibration, setCalibration] = useState<PlanCalibration | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [warnings, setWarnings] = useState<string[]>([])
  const [detectionSummary, setDetectionSummary] = useState('')
  const [lastRegionKey, setLastRegionKey] = useState('')
  const [dirty, setDirty] = useState(false)
  const controller = useRef<AbortController | null>(null)
  const nextId = useRef(1)
  const drag = useRef<{ vertex: number; footprintId: string } | null>(null)

  useEffect(() => () => { controller.current?.abort() }, [])
  useEffect(() => {
    if (!url) return
    return () => URL.revokeObjectURL(url)
  }, [url])
  useEffect(() => {
    if (!dirty && points.length === 0) return
    const prevent = (event: BeforeUnloadEvent) => { event.preventDefault() }
    window.addEventListener('beforeunload', prevent)
    return () => window.removeEventListener('beforeunload', prevent)
  }, [dirty, points.length])

  const selected = footprints.find((footprint) => footprint.id === selectedId)
  const fullRegion = image ? { x: 0, y: 0, width: image.width, height: image.height } : null
  const view = region ?? fullRegion
  const regionKey = JSON.stringify(region)
  const problem = selected ? polygonProblem(selected.polygon) : null
  const experiment: CampusExperiment | null = image ? {
    format: 'school-navigator-campus-experiment', formatVersion: 1, coordinateSpace: 'image-pixels',
    image: { width: image.width, height: image.height, fileName: image.fileName }, footprints, calibration,
  } : null

  function confirmDiscard() {
    return (!dirty && points.length === 0) || window.confirm('Campus corrections are not saved. Export them first, or discard them?')
  }

  async function upload(file: File) {
    const inspection = inspectPlanFile(file)
    if (!inspection.ok) { setError(inspection.message); return }
    if (!confirmDiscard()) return
    controller.current?.abort()
    const job = new AbortController()
    controller.current = job
    setBusy(true)
    setError('')
    try {
      const result = await openPlanFile(file)
      if (job.signal.aborted) return
      if (!result.ok) { setError(result.message); return }
      if (result.image.width * result.image.height > 16_777_216) {
        setError('The campus image exceeds 16 megapixels. Resize it before running this experiment.')
        return
      }
      setImage(result.image)
      setUrl(URL.createObjectURL(new Blob([result.image.bytes], { type: result.image.mediaType })))
      setFootprints([])
      setRegion(null)
      setCalibration(null)
      setPoints([])
      setSelectedId('')
      setTool('select')
      setDirty(false)
      setWarnings([])
      setDetectionSummary('')
      setLastRegionKey('')
    } catch (cause) {
      if (!job.signal.aborted) setError(cause instanceof Error ? cause.message : 'The campus file could not be opened.')
    } finally {
      if (!job.signal.aborted) setBusy(false)
    }
  }

  async function detect() {
    if (!image || busy) return
    if (footprints.length && !window.confirm('Replace all current campus outlines with new suggestions? Export corrections first.')) return
    const job = new AbortController()
    controller.current?.abort()
    controller.current = job
    setBusy(true)
    setError('')
    try {
      const source = await rasterizePlanImage(image.bytes, image.mediaType)
      if (job.signal.aborted) return
      const result = await runCampusDetector(source, region ?? undefined, job.signal)
      if (job.signal.aborted) return
      setFootprints(result.footprints)
      setSelectedId(result.footprints[0]?.id ?? '')
      setWarnings(result.warnings)
      setDetectionSummary(`${result.footprints.length} candidate footprints; ${result.filteredComponents} small, thin or invalid components filtered.`)
      setLastRegionKey(regionKey)
      setDirty(true)
    } catch (cause) {
      if (!job.signal.aborted) setError(cause instanceof Error ? cause.message : 'Campus detection failed.')
    } finally {
      if (!job.signal.aborted) setBusy(false)
    }
  }

  function updateSelected(patch: Partial<CampusFootprint>) {
    setFootprints((all) => all.map((footprint) => footprint.id === selectedId ? { ...footprint, ...patch } : footprint))
    setDirty(true)
    setError('')
  }

  function startTool(next: Tool) {
    setTool(next)
    setPoints([])
    setError('')
  }

  function imagePoint(event: PointerEvent<SVGSVGElement>): ImagePoint {
    const svg = event.currentTarget
    const matrix = svg.getScreenCTM()
    if (!matrix) throw new Error('The source image coordinate transform is unavailable.')
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
    return { x: Math.max(0, Math.min(image?.width ?? 0, point.x)), y: Math.max(0, Math.min(image?.height ?? 0, point.y)) }
  }

  function pointerDown(event: PointerEvent<SVGSVGElement>) {
    if (!image || busy || !view) return
    if (tool === 'select') return
    const point = imagePoint(event)
    if (tool === 'crop' && points.length === 1) {
      const start = points[0]
      const next = { x: Math.min(start.x, point.x), y: Math.min(start.y, point.y),
        width: Math.abs(point.x - start.x), height: Math.abs(point.y - start.y) }
      if (next.width < 10 || next.height < 10) { setError('Choose a region at least 10 image pixels on each side.'); return }
      setRegion(next)
      setPoints([])
      setTool('select')
      return
    }
    if (tool === 'measure' && points.length === 2) { setPoints([point]); return }
    setPoints((all) => [...all, point])
  }

  function finishPolygon() {
    const message = polygonProblem(points)
    if (message) { setError(message); return }
    const footprint: CampusFootprint = { id: `campus-manual-${nextId.current++}`, label: '', polygon: points, approved: false }
    setFootprints((all) => [...all, footprint])
    setSelectedId(footprint.id)
    setPoints([])
    setTool('select')
    setDirty(true)
    setError('')
  }

  function setScale() {
    if (points.length !== 2 || !image) { setError('Select two reference points on the source image first.'); return }
    const result = calibrateScale(points[0], points[1], Number(measurement))
    if ('error' in result) { setError(result.error); return }
    setCalibration({ ...result, origin: { x: image.width / 2, y: image.height / 2 }, rotationRadians: 0 })
    setDirty(true)
    setTool('select')
    setPoints([])
    setError('')
  }

  function exportExperiment() {
    if (!experiment) return
    const invalid = footprints.find((footprint) => polygonProblem(footprint.polygon) || (footprint.approved && !footprint.label.trim()))
    if (invalid) { setError('Correct invalid outlines and label approved footprints before exporting.'); return }
    const link = document.createElement('a')
    const objectUrl = URL.createObjectURL(new Blob([JSON.stringify(experiment, null, 2)], { type: 'application/json' }))
    link.href = objectUrl
    link.download = 'campus-experiment.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
    setDirty(false)
  }

  return (
    <main className="campus-workspace">
      <header className="campus-header">
        <div><h1>Campus overview experiment</h1><p>Outdoor building footprints, not interior walls or rooms.</p></div>
        <button type="button" onClick={() => { if (confirmDiscard()) onClose() }}>Return to school viewer</button>
      </header>
      <p className="campus-notice">
        {calibration ? 'Measured reference recorded; image-up is the reference axis, not verified geographic north.' : 'Unscaled image-relative preview. Pixels and PDF dimensions are NOT metres.'}
        {' '}Every extrusion uses the same illustrative height (2 display units), not a real building height.
        No campus data is saved to the published Maps library.
      </p>
      <div className="campus-toolbar">
        <label>Upload campus PDF / PNG / JPG <input type="file" accept=".pdf,.png,.jpg,.jpeg" disabled={busy}
          onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void upload(file) }} /></label>
        <button type="button" disabled={!image || busy || lastRegionKey === regionKey} onClick={() => void detect()}>Detect blue footprints</button>
        <button type="button" disabled={!image || busy} onClick={() => startTool('crop')}>Set detection region</button>
        <button type="button" disabled={!region || busy} onClick={() => { setRegion(null); setPoints([]) }}>Show full source</button>
        <button type="button" disabled={!image || busy} onClick={() => startTool('draw')}>Draw polygon</button>
        <button type="button" onClick={() => startTool('select')}>Select / move vertex</button>
        <button type="button" disabled={!image || busy} onClick={() => startTool('measure')}>Measure reference</button>
        <button type="button" disabled={!image || busy} onClick={exportExperiment}>Export experiment JSON</button>
      </div>
      {busy && <p role="status">Opening or detecting campus map locally...</p>}
      {error && <p role="alert" className="campus-error">{error}</p>}
      {detectionSummary && <p role="status">{detectionSummary} {footprints.filter((footprint) => footprint.approved).length} approved.</p>}
      {region && <p>Detection region (source pixels): x {Math.round(region.x)}, y {Math.round(region.y)}, width {Math.round(region.width)}, height {Math.round(region.height)}.</p>}
      {warnings.length > 0 && <details><summary>Detection limitations</summary><ul>{warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></details>}
      {tool !== 'select' && (
        <div className="campus-tool-help">
          {tool === 'crop' && <p>Click two opposite corners of the actual map to exclude titles, legends and branding. Then run detection.</p>}
          {tool === 'draw' && <><p>Click each outline vertex. To split a merged candidate, reject it and draw each section separately.</p>
            <button type="button" onClick={finishPolygon}>Finish polygon ({points.length} vertices)</button></>}
          {tool === 'measure' && <><p>Click two reference points with a known real-world distance. No scale is inferred.</p>
            <label>Measured distance (metres) <input type="number" min="0.001" step="any" value={measurement} onChange={(event) => setMeasurement(event.target.value)} /></label>
            <button type="button" onClick={setScale}>Record measured scale</button></>}
          <button type="button" onClick={() => setPoints((all) => all.slice(0, -1))}>Undo point</button>
          <button type="button" onClick={() => startTool('select')}>Cancel tool</button>
        </div>
      )}
      {image && url && view && experiment ? (
        <>
          <div className="campus-comparison">
            <section><h2>Original campus map</h2>
              <svg className="campus-source" viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`} aria-label="Original campus source">
                <image href={url} width={image.width} height={image.height} />
              </svg>
            </section>
            <section><h2>Detected outlines and corrections</h2>
              <svg className={`campus-source tool-${tool}`} viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`}
                aria-label="Campus outline editor" onPointerDown={pointerDown}
                onPointerMove={(event) => {
                  if (!drag.current) return
                  const point = imagePoint(event)
                  const { vertex, footprintId } = drag.current
                  setFootprints((all) => all.map((footprint) => footprint.id === footprintId
                    ? { ...footprint, approved: false, polygon: footprint.polygon.map((item, index) => index === vertex ? point : item) } : footprint))
                  setDirty(true)
                }}
                onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}>
                <image href={url} width={image.width} height={image.height} />
                {footprints.map((footprint) => (
                  <g key={footprint.id}>
                    <polygon data-footprint-id={footprint.id} points={footprint.polygon.map((point) => `${point.x},${point.y}`).join(' ')}
                      className={`${footprint.approved ? 'approved' : 'suggested'}${selectedId === footprint.id ? ' selected' : ''}`}
                      vectorEffect="non-scaling-stroke" onPointerDown={(event) => {
                        if (tool !== 'select' || busy) return
                        event.stopPropagation(); setSelectedId(footprint.id)
                      }} />
                    <text x={footprint.polygon[0].x} y={footprint.polygon[0].y - view.width * 0.005} fontSize={view.width * 0.018}>
                      {footprint.label || footprint.id.replace('campus-region-', '#')}
                    </text>
                    {selectedId === footprint.id && tool === 'select' && footprint.polygon.map((point, index) => (
                      <circle key={index} cx={point.x} cy={point.y} r={view.width * 0.006} className="campus-handle"
                        onPointerDown={(event) => {
                          if (busy) return
                          event.stopPropagation()
                          drag.current = { vertex: index, footprintId: footprint.id }
                          event.currentTarget.ownerSVGElement?.setPointerCapture(event.pointerId)
                        }} />
                    ))}
                  </g>
                ))}
                {points.length > 0 && <>
                  <polyline points={points.map((point) => `${point.x},${point.y}`).join(' ')} fill="none" stroke="#ee6611" strokeWidth="3" vectorEffect="non-scaling-stroke" />
                  {points.map((point, index) => <circle key={index} cx={point.x} cy={point.y} r={view.width * 0.006} fill="#ee6611" />)}
                </>}
              </svg>
            </section>
            <section><h2>Approved 3D preview</h2><CampusPreview experiment={experiment} selectedId={selectedId} onSelect={setSelectedId} region={view} />
              <p>Drag to rotate / pan; scroll to zoom. Only approved polygons appear.</p>
            </section>
          </div>
          <fieldset className="campus-review" disabled={busy}>
            <section><h2>Footprint candidates</h2><p>Dashed orange = suggestion; green = approved. Names are assigned manually, not recognized automatically.</p>
              <div className="campus-candidates">{footprints.map((footprint) => <button type="button" key={footprint.id}
                aria-pressed={selectedId === footprint.id} onClick={() => { setSelectedId(footprint.id); startTool('select') }}>
                {footprint.label || footprint.id.replace('campus-region-', 'Candidate ')} {footprint.approved ? '(approved)' : '(review)'}
              </button>)}</div>
            </section>
            {selected && <section><h2>Correct selected footprint</h2>
              <label>Building letter or name <input maxLength={80} value={selected.label} onChange={(event) => updateSelected({ label: event.target.value, approved: false })} /></label>
              {problem && <p role="alert">{problem}</p>}
              <button type="button" disabled={!!problem || !selected.label.trim() || busy}
                onClick={() => updateSelected({ approved: !selected.approved })}>{selected.approved ? 'Unapprove' : 'Approve building'}</button>
              <button type="button" disabled={busy} onClick={() => { setFootprints((all) => all.filter((footprint) => footprint.id !== selectedId)); setSelectedId(''); setDirty(true) }}>Reject / delete footprint</button>
              <p>Drag vertices in the outline editor, or use the fields below. Any correction requires reapproval.</p>
              <details><summary>Edit polygon vertices ({selected.polygon.length})</summary>
                {selected.polygon.map((point, index) => <div className="campus-vertex" key={index}>
                  <span>{index + 1}</span>
                  {(['x', 'y'] as const).map((axis) => <label key={axis}>{axis}
                    <input type="number" step="any" min={0} max={axis === 'x' ? image.width : image.height} value={point[axis]}
                      onChange={(event) => {
                        const value = Number(event.target.value)
                        if (!Number.isFinite(value) || value < 0 || value > (axis === 'x' ? image.width : image.height)) {
                          setError('The vertex must lie inside the source image.')
                          return
                        }
                        updateSelected({ approved: false, polygon: selected.polygon.map((item, i) => i === index ? { ...item, [axis]: value } : item) })
                      }} />
                  </label>)}
                  <button type="button" disabled={selected.polygon.length <= 3} onClick={() => updateSelected({ approved: false, polygon: selected.polygon.filter((_, i) => i !== index) })}>Remove</button>
                  <button type="button" onClick={() => {
                    const next = selected.polygon[(index + 1) % selected.polygon.length]
                    updateSelected({ approved: false, polygon: [...selected.polygon.slice(0, index + 1),
                      { x: (point.x + next.x) / 2, y: (point.y + next.y) / 2 }, ...selected.polygon.slice(index + 1)] })
                  }}>Insert after</button>
                </div>)}
              </details>
            </section>}
          </fieldset>
        </>
      ) : <p>Upload a colourful campus overview. This experiment is separate from Plans and does not fabricate interiors.</p>}
    </main>
  )
}
