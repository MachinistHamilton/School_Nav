import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent } from 'react'
import {
  addDoor,
  addEntrance,
  addRoom,
  addStaircase,
  addWalkable,
  addWall,
  constrainToAxis,
  hitTest,
  moveAnnotation,
  planVertices,
  resizeRoom,
  resizeWall,
  snapPlanPoint,
  type AnnotationRef,
} from './planAnnotations'
import { isCalibrated, planToPixel, pixelToPlan, type ImagePoint } from './planCoordinates'
import { hitTestReviewProposal, type ReviewProposal } from './detection/proposalReview'
import type { Point2 } from '../types/school'
import { createStableId, type FloorPlanSheet } from './planDraft'

export type EditorTool = 'select' | 'pan' | 'calibrate' | 'origin' | 'wall' | 'room' | 'door' | 'entrance' | 'stairs' | 'corridor'

interface PlanCanvasProps {
  imageUrl: string | null
  opacity: number
  floor: FloorPlanSheet
  tool: EditorTool
  selection: AnnotationRef | null
  calibrationClicks: ImagePoint[]
  onCalibrationClick: (point: ImagePoint) => void
  onOrigin: (point: ImagePoint) => void
  onSelect: (selection: AnnotationRef | null) => void
  onFloorChange: (floor: FloorPlanSheet, selection: AnnotationRef | null) => void
  onMessage: (message: string | null) => void
    proposals?: readonly ReviewProposal[]
    checkedProposalIds?: readonly string[]
    onToggleProposal?: (id: string) => void
}

interface ViewState {
  zoom: number
  panX: number
  panY: number
}

export function PlanCanvas({
  imageUrl,
  opacity,
  floor,
  tool,
  selection,
  calibrationClicks,
  onCalibrationClick,
  onOrigin,
  onSelect,
  onFloorChange,
  onMessage,
    proposals = [],
    checkedProposalIds = [],
    onToggleProposal,
}: PlanCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<ViewState>({ zoom: 1, panX: 0, panY: 0 })
  const [readout, setReadout] = useState('Scale not set. Dimensions are not inferred from the image.')
  const [wallStart, setWallStart] = useState<ImagePoint | null>(null)
  const [previewPoint, setPreviewPoint] = useState<ImagePoint | null>(null)
  const [draftFloor, setDraftFloor] = useState<FloorPlanSheet | null>(null)
  const gesture = useRef<Gesture | null>(null)
    const previewRef = useRef<FloorPlanSheet | null>(null)
  const fittedImage = useRef('')

  const image = floor.image
  const shown = draftFloor ?? floor

  useEffect(() => {
    const node = containerRef.current
    if (!node || !image) return
    const key = `${floor.id}:${image.width}x${image.height}:${imageUrl ?? ''}`
    if (fittedImage.current === key) return
    const rect = node.getBoundingClientRect()
    if (rect.width < 20 || rect.height < 20) return
    fittedImage.current = key
    setView(fitView(rect.width, rect.height, image.width, image.height))
  }, [floor.id, image, imageUrl])

  function fit() {
    const node = containerRef.current
    if (!node || !image) return
    const rect = node.getBoundingClientRect()
    setView(fitView(rect.width, rect.height, image.width, image.height))
  }

  function toPixel(event: { clientX: number; clientY: number }): ImagePoint | null {
    const node = containerRef.current
    if (!node) return null
    const rect = node.getBoundingClientRect()
    return {
      x: (event.clientX - rect.left - view.panX) / view.zoom,
      y: (event.clientY - rect.top - view.panY) / view.zoom,
    }
  }

  function toPlan(pixel: ImagePoint, shift: boolean, anchor?: ImagePoint) {
    const raw = pixelToPlan(pixel, floor.calibration)
    if (!raw) return null
    const snapped = snapPlanPoint(raw, planVertices(shown))
    if (shift && anchor) {
      const anchorPlan = pixelToPlan(anchor, floor.calibration)
      if (anchorPlan) return constrainToAxis(anchorPlan, snapped)
    }
    return snapped
  }

  function onWheel(event: WheelEvent<HTMLDivElement>) {
    if (!image) return
    event.preventDefault()
    const node = containerRef.current
    if (!node) return
    const rect = node.getBoundingClientRect()
    const sx = event.clientX - rect.left
    const sy = event.clientY - rect.top
    const next = Math.min(12, Math.max(0.05, view.zoom * (event.deltaY < 0 ? 1.1 : 0.9)))
    const px = (sx - view.panX) / view.zoom
    const py = (sy - view.panY) / view.zoom
    setView({ zoom: next, panX: sx - px * next, panY: sy - py * next })
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    const pixel = toPixel(event)
    if (!pixel) return
    event.currentTarget.setPointerCapture(event.pointerId)
    if (event.button === 1 || tool === 'pan' || event.altKey) {
      gesture.current = { type: 'pan', startX: event.clientX, startY: event.clientY, panX: view.panX, panY: view.panY }
      return
    }
    if (event.button !== 0) return
    if (tool === 'calibrate') {
      onCalibrationClick(pixel)
      return
    }
    if (tool === 'origin') {
      onOrigin(pixel)
      onMessage('Plan origin set. [0, 0] is that image point, not a guessed building center.')
      return
    }
    if (!isCalibrated(floor.calibration)) {
      onMessage('Set the scale with two reference points and a real distance before drawing. The image size is not a measurement.')
      return
    }
    const plan = toPlan(pixel, event.shiftKey)
    if (!plan) return
    if (tool === 'select') {
      const handle = selection ? hitHandle(shown, selection, pixel, floor.calibration, view.zoom) : null
      if (handle?.kind === 'wall') {
        gesture.current = { type: 'resize-wall', id: handle.id, endpoint: handle.endpoint, snapshot: shown }
        return
      }
      if (handle?.kind === 'room') {
        gesture.current = { type: 'resize-room', id: handle.id, corner: handle.corner, snapshot: shown }
        return
      }
      const suggestion = hitTestReviewProposal(proposals, plan)
            if (suggestion && onToggleProposal) {
              onToggleProposal(suggestion.id)
              onSelect(null)
              return
            }
            const hit = hitTest(shown, plan)
      onSelect(hit)
      if (hit) gesture.current = { type: 'move', selection: hit, origin: plan, snapshot: shown }
      return
    }
    if (tool === 'wall') {
      if (!wallStart) {
        setWallStart(pixel)
        onMessage(null)
        return
      }
      const start = toPlan(wallStart, false)
      const end = toPlan(pixel, event.shiftKey, wallStart)
      if (!start || !end) return
      const next = addWall(shown, start, end, createStableId('wall'))
      setWallStart(null)
      setPreviewPoint(null)
      if ('error' in next) onMessage(next.error)
      else {
        onFloorChange(next, { kind: 'wall', id: next.walls[next.walls.length - 1].id })
        onMessage(null)
      }
      return
    }
    if (tool === 'door' || tool === 'entrance') {
      const next = tool === 'door'
        ? addDoor(shown, plan, createStableId('door'))
        : addEntrance(shown, plan, { entrance: createStableId('entrance'), entranceDoor: createStableId('door') })
      if ('error' in next) onMessage(next.error)
      else {
        const created = tool === 'door' ? next.doors[next.doors.length - 1] : next.entrances[next.entrances.length - 1]
        onFloorChange(next, { kind: tool === 'door' ? 'door' : 'entrance', id: created.id })
        onMessage(null)
      }
      return
    }
    gesture.current = {
      type: 'rect',
      kind: tool === 'stairs' ? 'stairs' : tool === 'corridor' ? 'corridor' : 'room',
      anchor: plan,
      snapshot: shown,
    }
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const pixel = toPixel(event)
    if (pixel) {
      const plan = pixelToPlan(pixel, floor.calibration)
      setReadout(plan
        ? `E ${plan[0].toFixed(2)} m · N ${plan[1].toFixed(2)} m`
        : 'Scale not set. Dimensions are not inferred from the image.')
      setPreviewPoint(pixel)
    }
    const current = gesture.current
    if (!current) return
    if (current.type === 'pan') {
      setView((existing) => ({
        ...existing,
        panX: current.panX + event.clientX - current.startX,
        panY: current.panY + event.clientY - current.startY,
      }))
      return
    }
    if (!pixel) return
    const plan = toPlan(pixel, event.shiftKey)
    if (!plan) return
    if (current.type === 'move') {
          setPreview(moveAnnotation(current.snapshot, current.selection, plan[0] - current.origin[0], plan[1] - current.origin[1]))
    } else if (current.type === 'resize-wall') {
          setPreview(resizeWall(current.snapshot, current.id, current.endpoint, plan))
    } else if (current.type === 'resize-room') {
          setPreview(resizeRoom(current.snapshot, current.id, current.corner, plan))
    } else if (current.type === 'rect') {
          setPreview(previewRectangle(current.snapshot, current.kind, current.anchor, plan))
    }
  }

      function setPreview(next: FloorPlanSheet | null) {
        previewRef.current = next
        setDraftFloor(next)
      }

      function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    const current = gesture.current
    gesture.current = null
        const pixel = toPixel(event)
        if (current?.type === 'rect' && pixel) {
          const plan = toPlan(pixel, event.shiftKey)
          if (plan) commitRectangle(current.snapshot, current.kind, current.anchor, plan)
        } else if (current && current.type !== 'pan' && current.type !== 'rect' && previewRef.current) {
      const nextSelection = current.type === 'move' ? current.selection : selection
          onFloorChange(previewRef.current, nextSelection)
        }
        setPreview(null)
      }

      function commitRectangle(snapshot: FloorPlanSheet, kind: 'room' | 'stairs' | 'corridor', anchor: Point2, point: Point2) {
        if (kind === 'stairs') {
          const id = createStableId('stair')
          const next = addStaircase(snapshot, anchor, point, id)
          if ('error' in next) onMessage(next.error)
          else onFloorChange(next, { kind: 'staircase', id })
          return
        }
        if (kind === 'corridor') {
          const id = createStableId('corridor')
          const next = addWalkable(snapshot, anchor, point, id)
          if ('error' in next) onMessage(next.error)
          else onFloorChange(next, { kind: 'walkable', id })
          return
    }
        const id = createStableId('room')
        const next = addRoom(snapshot, anchor, point, { room: id, boundary: createStableId('boundary') })
        if ('error' in next) onMessage(next.error)
        else onFloorChange(next, { kind: 'room', id })
  }

  const width = image?.width ?? 1
  const height = image?.height ?? 1

  return (
    <div className="plan-stage">
      <div className="plan-stage-toolbar">
        <button type="button" onClick={() => setView((current) => ({ ...current, zoom: Math.min(12, current.zoom * 1.15) }))}>Zoom in</button>
        <button type="button" onClick={() => setView((current) => ({ ...current, zoom: Math.max(0.05, current.zoom / 1.15) }))}>Zoom out</button>
        <button type="button" onClick={fit} disabled={!image}>Fit</button>
        <button type="button" onClick={fit} disabled={!image}>Reset view</button>
        <span>{Math.round(view.zoom * 100)}%</span>
      </div>
      <div
        ref={containerRef}
        className={`plan-canvas tool-${tool}`}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={() => setReadout(isCalibrated(floor.calibration) ? readout : 'Scale not set. Dimensions are not inferred from the image.')}
      >
        {imageUrl && image ? (
          <div className="plan-world" style={{ transform: `translate(${view.panX}px, ${view.panY}px) scale(${view.zoom})`, transformOrigin: '0 0' }}>
            <img src={imageUrl} alt="" width={width} height={height} draggable={false} style={{ opacity }} />
            <svg className="plan-overlay" width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
              {isCalibrated(floor.calibration) && shown.walkableSpaces.map((space) => (
                <polygon key={space.id} points={polygon(space.boundary, floor.calibration)} className={classFor(selection, 'walkable', space.id, 'walkable')} />
              ))}
              {isCalibrated(floor.calibration) && shown.rooms.map((room) => (
                <polygon key={room.id} points={polygon(room.boundary.points, floor.calibration)} className={classFor(selection, 'room', room.id, 'room')} />
              ))}
              {isCalibrated(floor.calibration) && shown.staircases.map((staircase) => (
                <polygon key={staircase.id} points={boxPoints(staircase.position, staircase.width, staircase.depth, floor.calibration)} className={classFor(selection, 'staircase', staircase.id, 'stairs')} />
              ))}
              {isCalibrated(floor.calibration) && proposals.map((proposal) => suggestionShape(proposal, floor.calibration, checkedProposalIds.includes(proposal.id)))}
              {isCalibrated(floor.calibration) && shown.walls.map((wall) => {
                const start = planToPixel(wall.start, floor.calibration)
                const end = planToPixel(wall.end, floor.calibration)
                if (!start || !end) return null
                return <line key={wall.id} x1={start.x} y1={start.y} x2={end.x} y2={end.y} className={classFor(selection, 'wall', wall.id, 'wall')} />
              })}
              {isCalibrated(floor.calibration) && shown.doors.map((door) => {
                const pixel = planToPixel(door.position, floor.calibration)
                if (!pixel) return null
                return <circle key={door.id} cx={pixel.x} cy={pixel.y} r={5 / view.zoom} className={classFor(selection, 'door', door.id, 'door')} />
              })}
              {isCalibrated(floor.calibration) && shown.entrances.map((entrance) => {
                const pixel = planToPixel(entrance.position, floor.calibration)
                if (!pixel) return null
                return <rect key={entrance.id} x={pixel.x - 6 / view.zoom} y={pixel.y - 6 / view.zoom} width={12 / view.zoom} height={12 / view.zoom} className={classFor(selection, 'entrance', entrance.id, 'entrance')} />
              })}
              {wallStart && previewPoint && <line x1={wallStart.x} y1={wallStart.y} x2={previewPoint.x} y2={previewPoint.y} className="plan-preview" />}
              {calibrationClicks.map((point, index) => <circle key={`${point.x}-${point.y}-${index}`} cx={point.x} cy={point.y} r={5 / view.zoom} className="plan-reference" />)}
              {calibrationClicks.length === 2 && <line x1={calibrationClicks[0].x} y1={calibrationClicks[0].y} x2={calibrationClicks[1].x} y2={calibrationClicks[1].y} className="plan-reference-line" />}
              <line x1={floor.calibration.origin.x - 8 / view.zoom} y1={floor.calibration.origin.y} x2={floor.calibration.origin.x + 8 / view.zoom} y2={floor.calibration.origin.y} className="plan-origin" />
              <line x1={floor.calibration.origin.x} y1={floor.calibration.origin.y - 8 / view.zoom} x2={floor.calibration.origin.x} y2={floor.calibration.origin.y + 8 / view.zoom} className="plan-origin" />
            </svg>
          </div>
        ) : (
          <p className="plan-empty">Upload a PNG, JPG, or PDF plan for this floor.</p>
        )}
        <p className="plan-readout">{readout}</p>
      </div>
    </div>
  )
}

type Gesture =
  | { type: 'pan'; startX: number; startY: number; panX: number; panY: number }
  | { type: 'move'; selection: AnnotationRef; origin: Point2; snapshot: FloorPlanSheet }
  | { type: 'resize-wall'; id: string; endpoint: 'start' | 'end'; snapshot: FloorPlanSheet }
  | { type: 'resize-room'; id: string; corner: number; snapshot: FloorPlanSheet }
  | { type: 'rect'; kind: 'room' | 'stairs' | 'corridor'; anchor: Point2; snapshot: FloorPlanSheet }

function fitView(width: number, height: number, imageWidth: number, imageHeight: number): ViewState {
  const zoom = Math.min(width / imageWidth, height / imageHeight) * 0.92
  return {
    zoom,
    panX: (width - imageWidth * zoom) / 2,
    panY: (height - imageHeight * zoom) / 2,
  }
}

function previewRectangle(floor: FloorPlanSheet, kind: 'room' | 'stairs' | 'corridor', anchor: Point2, point: Point2): FloorPlanSheet {
  const withoutPreview = {
    ...floor,
    rooms: floor.rooms.filter((room) => room.id !== 'preview'),
    staircases: floor.staircases.filter((item) => item.id !== 'preview'),
    walkableSpaces: floor.walkableSpaces.filter((item) => item.id !== 'preview'),
  }
  const next = kind === 'stairs'
    ? addStaircase(withoutPreview, anchor, point, 'preview')
    : kind === 'corridor'
      ? addWalkable(withoutPreview, anchor, point, 'preview')
      : addRoom(withoutPreview, anchor, point, { room: 'preview', boundary: 'preview-boundary' })
  return 'error' in next ? floor : next
}

function suggestionShape(proposal: ReviewProposal, calibration: FloorPlanSheet['calibration'], checked: boolean) {
  const className = `plan-suggestion${checked ? ' is-checked' : ''}`
  if (proposal.kind === 'wall' && proposal.start && proposal.end) {
    const start = planToPixel(proposal.start, calibration)
    const end = planToPixel(proposal.end, calibration)
    if (!start || !end) return null
    return <line key={proposal.id} x1={start.x} y1={start.y} x2={end.x} y2={end.y} className={className} />
  }
  if (!proposal.corners) return null
  return <polygon key={proposal.id} points={polygon(proposal.corners, calibration)} className={className} />
}

function classFor(selection: AnnotationRef | null, kind: AnnotationRef['kind'], id: string, className: string): string {
  return `plan-shape plan-${className}${selection?.kind === kind && selection.id === id ? ' is-selected' : ''}${id === 'preview' ? ' is-preview' : ''}`
}

function polygon(points: readonly Point2[], calibration: FloorPlanSheet['calibration']): string {
  return points.map((point) => {
    const pixel = planToPixel(point, calibration)
    return pixel ? `${pixel.x},${pixel.y}` : ''
  }).join(' ')
}

function boxPoints(position: Point2, width: number, depth: number, calibration: FloorPlanSheet['calibration']): string {
  return polygon([
    [position[0] - width / 2, position[1] - depth / 2],
    [position[0] + width / 2, position[1] - depth / 2],
    [position[0] + width / 2, position[1] + depth / 2],
    [position[0] - width / 2, position[1] + depth / 2],
  ], calibration)
}

function hitHandle(
  floor: FloorPlanSheet,
  selection: AnnotationRef,
  pixel: ImagePoint,
  calibration: FloorPlanSheet['calibration'],
  zoom: number,
): { kind: 'wall'; id: string; endpoint: 'start' | 'end' } | { kind: 'room'; id: string; corner: number } | null {
  const tolerance = 10 / zoom
  if (selection.kind === 'wall') {
    const wall = floor.walls.find((item) => item.id === selection.id)
    if (!wall) return null
    const start = planToPixel(wall.start, calibration)
    const end = planToPixel(wall.end, calibration)
    if (start && Math.hypot(start.x - pixel.x, start.y - pixel.y) <= tolerance) return { kind: 'wall', id: wall.id, endpoint: 'start' }
    if (end && Math.hypot(end.x - pixel.x, end.y - pixel.y) <= tolerance) return { kind: 'wall', id: wall.id, endpoint: 'end' }
  }
  if (selection.kind === 'room') {
    const room = floor.rooms.find((item) => item.id === selection.id)
    if (!room) return null
    for (let index = 0; index < room.boundary.points.length; index += 1) {
      const corner = planToPixel(room.boundary.points[index], calibration)
      if (corner && Math.hypot(corner.x - pixel.x, corner.y - pixel.y) <= tolerance) return { kind: 'room', id: room.id, corner: index }
    }
  }
  return null
}
