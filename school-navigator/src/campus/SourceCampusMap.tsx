import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { campusSource, type CampusFeatureId, type CampusBuilding, type CampusLandmark } from './barrieCampus'
import { loadCampusSource } from './campusSourceRaster'

interface SourceMapProps {
  buildings: CampusBuilding[]
  landmarks: CampusLandmark[]
  selected: CampusFeatureId | null
  focus: CampusFeatureId | null
  zoom: number
  onSelect: (id: CampusFeatureId) => void
}

export function SourceCampusMap(props: SourceMapProps) {
  const { focus, zoom } = props
  const [image, setImage] = useState<{ url: string; width: number; height: number } | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [fullPage, setFullPage] = useState(false)
  useEffect(() => {
    let active = true
    let url: string | undefined
    loadCampusSource().then((raster) => {
      if (!active) return
      url = URL.createObjectURL(new Blob([raster.pngBytes], { type: 'image/png' }))
      setImage({ url, width: raster.width, height: raster.height })
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : 'The source map could not be rendered.')
    })
    return () => { active = false; if (url) URL.revokeObjectURL(url) }
  }, [attempt])
  if (error) return <div className="campus-map-error" role="alert">
    <p>{error}</p>
    <button type="button" onClick={() => { setError(''); setAttempt((value) => value + 1) }}>Retry source map</button>
    <a href={campusSource.url} target="_blank" rel="noreferrer">Open original PDF</a>
  </div>
  if (!image) return <div className="campus-map-error" role="status">Loading the original campus map...</div>
  return <div className="source-campus-map">
    <SourceImage key={`${focus}-${fullPage}-${zoom}`} {...props} image={image} fullPage={fullPage} />
    <button type="button" className="source-page-toggle" aria-pressed={fullPage} onClick={() => setFullPage((value) => !value)}>
      {fullPage ? 'Campus area' : 'Full page & legend'}
    </button>
  </div>
}

function SourceImage({ image, buildings, landmarks, selected, focus, zoom, fullPage, onSelect }: SourceMapProps & {
  image: { url: string; width: number; height: number }
  fullPage: boolean
}) {
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const suppressClick = useRef(false)
  const building = [...buildings, ...landmarks].find((item) => item.id === focus)
  const origin = { x: -campusSource.crop.x / 2, y: -campusSource.crop.y / 2 }
  const page = { width: image.width / 2, height: image.height / 2 }
  const center = fullPage ? [origin.x + page.width / 2, origin.y + page.height / 2] : building?.label ?? [700, 400]
  const width = (fullPage ? page.width : building ? 500 : 1460) / zoom
  const height = (fullPage ? page.height : building ? 400 : 850) / zoom

  function point(event: PointerEvent<SVGSVGElement>) {
    const matrix = event.currentTarget.getScreenCTM()
    return matrix ? new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse()) : null
  }
  return <svg className="campus-source-image" aria-label="Original Barrie campus map with building highlights"
    viewBox={`${center[0] - width / 2 + pan.x} ${center[1] - height / 2 + pan.y} ${width} ${height}`}
    onPointerDown={(event) => {
      if (event.button !== 0) return
      const p = point(event)
      if (!p) return
      drag.current = { x: p.x, y: p.y, moved: false }
      suppressClick.current = false
    }}
    onPointerMove={(event) => {
      const start = drag.current
      const p = point(event)
      if (!start || !p) return
      const dx = p.x - start.x
      const dy = p.y - start.y
      if (!start.moved && Math.hypot(dx, dy) < 3) return
      start.moved = true
      suppressClick.current = true
      event.currentTarget.setPointerCapture(event.pointerId)
      setPan({ x: pan.x - dx, y: pan.y - dy })
    }}
    onPointerUp={() => { drag.current = null }}
    onPointerCancel={() => { drag.current = null }}
    onClickCapture={(event) => { if (suppressClick.current) { event.stopPropagation(); suppressClick.current = false } }}>
    <image href={image.url} x={origin.x} y={origin.y} width={page.width} height={page.height} />
    {buildings.map((item) => <polygon key={item.id} role="button" tabIndex={0}
      aria-label={`Building ${item.id}: ${item.shortName}`}
      points={item.polygon.map((p) => p.join(',')).join(' ')}
      fill={selected === item.id ? '#ffcf332b' : 'transparent'}
      stroke={selected === item.id ? '#ffcd24' : 'transparent'} strokeWidth="5" vectorEffect="non-scaling-stroke"
      onClick={() => onSelect(item.id)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(item.id) }
      }}>
      <title>{item.id}: {item.name}</title>
    </polygon>)}
    {landmarks.map((item) => <g key={item.id} role="button" tabIndex={0} aria-label={item.name} aria-pressed={selected === item.id}
      onClick={() => onSelect(item.id)} onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(item.id) }
      }}>
      <title>{item.name}</title>
      {item.polygon && <polygon points={item.polygon.map((p) => p.join(',')).join(' ')}
        fill={selected === item.id ? '#ffcf3344' : 'transparent'} stroke={selected === item.id ? '#ffcd24' : 'transparent'} strokeWidth="3" vectorEffect="non-scaling-stroke" />}
      <circle cx={item.label[0]} cy={item.label[1]} r={selected === item.id ? 22 : 17}
        fill={item.kind === 'Parking' ? '#235b87' : '#276a59'} stroke={selected === item.id ? '#ffcd24' : '#ffffff'} strokeWidth="2" vectorEffect="non-scaling-stroke" />
      <text x={item.label[0]} y={item.label[1]} textAnchor="middle" dominantBaseline="central" fill="white" fontSize="10" fontWeight="700">{item.shortLabel}</text>
    </g>)}
  </svg>
}
