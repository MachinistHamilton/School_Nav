import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { barrieBuildings, campusLandmarks, campusPlaces, campusSource, searchCampus, type BuildingCode, type CampusFeatureId, type CampusCategory, type CampusPlace } from './barrieCampus'
import { geographicFootprints, geographicPlaces, parkingArea, campusBuildingPoiNames } from './campusGeography'
import { campusGeographicReference } from './interiors/campusGeographicReference'
import { buildingPlanLevels, findPlanRoom, findPlanRooms, floorLabel } from './interiors/interiorPlans'
import { geographicGuidanceSteps, type CampusCamera, type CampusGuidance } from './interiors/campusGuidance'
import { useCampusBuilding } from './interiors/useCampusBuilding'
import { useIndoorReview } from './interiors/useIndoorReview'
import { useSidewalkReview } from './useSidewalkReview'
import CampusReviewPanel from './CampusReviewPanel'
import FloorPlanView from './FloorPlanView'
import { splitRouteByFloor } from './interiors/planRoute'
import { planScene } from './interiors/planScene'
import type { ProviderPlace } from './campusMapPresentation'
import { campusDestinationUrl, readCampusDestination } from './campusLinks'
import CampusLocationPicker from './CampusLocationPicker'
import { destinationLocation, planCampusJourney, campusLocationChoices, type CampusLocationChoice } from './campusLocations'
import { routeDirections } from './campusDirections'
import './CampusExplorer.css'
import './CampusCharacter.css'

const MapWorkspace = lazy(() => import('../builder/NavigatorWorkspace'))
const GeographicCampusMap = lazy(() => import('./GeographicCampusMap'))
const categories: CampusCategory[] = ['All places', 'Student support', 'Food & drink', 'Study', 'Facilities']
const bookmarkKey = 'school-navigator-campus-bookmarks-v1'
const stepFreeKey = 'school-navigator-step-free-v1'
function readStepFree(): boolean {
  try { return localStorage.getItem(stepFreeKey) === '1' } catch { return false }
}

function greeting(date = new Date()): string {
  const hour = date.getHours()
  return hour < 5 ? 'Burning the midnight oil?' : hour < 12 ? 'Good morning!' : hour < 17 ? 'Good afternoon!' : hour < 21 ? 'Good evening!' : 'Working late?'
}

function readBookmarks(): { ids: string[]; error: string } {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(bookmarkKey) ?? '[]')
    if (!Array.isArray(stored) || !stored.every((id) => typeof id === 'string')) throw new Error('Saved places data is invalid.')
    return { ids: stored.filter((id) => campusPlaces.some((place) => place.id === id)), error: '' }
  } catch (error) {
    return { ids: [], error: error instanceof Error ? `Saved places unavailable: ${error.message}` : 'Saved places could not be loaded.' }
  }
}

function Icon({ name }: { name: 'search' | 'arrow' | 'pin' | 'bookmark' | 'grid' | 'info' | 'close' | 'compass' }) {
  const paths = {
    search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" /></>,
    arrow: <path d="M4 12h15m-6-6 6 6-6 6" />,
    pin: <><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 0 1 14 0Z" /><circle cx="12" cy="10" r="2" /></>,
    bookmark: <path d="M6 3h12v18l-6-4-6 4V3Z" />,
    grid: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
    info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6m0-11v2" /></>,
    close: <path d="m6 6 12 12M6 18 18 6" />,
    compass: <><circle cx="12" cy="12" r="9" /><path d="m15 9-2 4-4 2 2-4 4-2Z" /></>,
  }
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

export default function CampusExplorer() {
  const [initialDestination] = useState(() => readCampusDestination(new URLSearchParams(location.search)))
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<CampusCategory>('All places')
  const [section, setSection] = useState<'explore' | 'saved' | 'about'>('explore')
  const [selected, setSelected] = useState<CampusFeatureId | null>(initialDestination.selected)
  const [placeId, setPlaceId] = useState<string | null>(initialDestination.placeId)
  const [roomCode, setRoomCode] = useState<string | null>(initialDestination.roomCode)
  const [roomLevel, setRoomLevel] = useState<number | undefined>(initialDestination.roomLevel)
  const [origin, setOrigin] = useState<CampusLocationChoice | null>(null)
  const [focus, setFocus] = useState<CampusFeatureId | null>(initialDestination.selected)
  const [providerPlace, setProviderPlace] = useState<ProviderPlace | null>(null)
  const [resultsOpen, setResultsOpen] = useState(false)
  const [cameraKey, setCameraKey] = useState(0)
  const [initialBookmarks] = useState(readBookmarks)
  const [bookmarks, setBookmarks] = useState(initialBookmarks.ids)
  const [storageError, setStorageError] = useState(initialBookmarks.error)
  const [workspace, setWorkspace] = useState(false)
  const [copyStatus, setCopyStatus] = useState('')
  const [campusCamera, setCampusCamera] = useState<CampusCamera>('top')
  const mapStage = useRef<HTMLDivElement>(null)
  const [mapInsets, setMapInsets] = useState({ top: 125, bottom: 160, left: 25, right: 55 })
  const [cameraSnap, setCameraSnap] = useState(0)
  const [stepIndex, setStepIndex] = useState(0)
  const building = barrieBuildings.find((item) => item.id === selected)
  const landmark = campusLandmarks.find((item) => item.id === selected)
  const geographicLocation = geographicPlaces.find((item) => item.id === selected)
  const place = campusPlaces.find((item) => item.id === placeId)
  const found = searchCampus(query, category)
  const foundPlanRoom = findPlanRoom(found.room?.code ?? '')
  const selectedPlanRoom = findPlanRoom(roomCode ?? '', roomLevel)
  const destination = useMemo(() => destinationLocation(selected, placeId, roomCode, roomLevel), [selected, placeId, roomCode, roomLevel])
  const [stepFree, setStepFree] = useState(readStepFree)
  const journey = useMemo(() => planCampusJourney(origin, destination, stepFree), [origin, destination, stepFree])
  const routeFloor = journey.status === 'ready' ? journey.floor : undefined
  const interiorBuilding = building?.id ?? routeFloor?.buildingId ?? null
  const showInterior = !!interiorBuilding
  const buildingModel = useCampusBuilding(!workspace && showInterior ? interiorBuilding : null, routeFloor?.level ?? selectedPlanRoom?.level)
  const [reviewing, setReviewing] = useState(false)
  const review = useIndoorReview(building?.id ?? null, typeof buildingModel.view === 'number' ? buildingModel.view : null)
  const sidewalks = useSidewalkReview()
  const guidance = useMemo<CampusGuidance | null>(() => journey.status === 'ready'
    ? { roomCode: journey.to, points: journey.points, levels: journey.levels,
      steps: geographicGuidanceSteps(journey.points), index: stepIndex } : null, [journey, stepIndex])
  // The floor plan opens by itself whenever a room is involved, beside the map (below it on a phone);
  // a choice to hide or expand it lasts for that route only.
  const journeyKey = `${origin?.id ?? ''}>${destination?.id ?? ''}`
  const [planChoice, setPlanChoice] = useState<{ key: string; mode: 'split' | 'full' | 'hidden' } | null>(null)
  const [planPick, setPlanPick] = useState<{ key: string; building?: string; level?: number } | null>(null)
  const routeBuildings = journey.status === 'ready' ? [...new Set(journey.plan.flatMap((place) => place ? [place.buildingId] : []))] : []
  const defaultPlanBuilding = (journey.status === 'ready' ? journey.floor?.buildingId : undefined) ?? (building && buildingPlanLevels[building.id] ? building.id : undefined)
  const pickedBuilding = planPick?.key === journeyKey && planPick.building && routeBuildings.includes(planPick.building) ? planPick.building : undefined
  const planBuilding = pickedBuilding ?? defaultPlanBuilding
  const planLevels = planBuilding ? buildingPlanLevels[planBuilding as BuildingCode] ?? [] : []
  // Where the route is in this building: its last floor for the destination building, its first otherwise.
  const routeFloors = journey.status === 'ready' ? journey.plan.flatMap((place) => place && place.buildingId === planBuilding ? [place.level] : []) : []
  const routeFloor0 = planBuilding === defaultPlanBuilding ? routeFloors.at(-1) : routeFloors[0]
  const pickedLevel = planPick?.key === journeyKey && planPick.building === planBuilding ? planPick.level : undefined
  const planFloor = pickedLevel !== undefined && planLevels.includes(pickedLevel) ? pickedLevel
    : routeFloor0 !== undefined && planLevels.includes(routeFloor0) ? routeFloor0
      : typeof buildingModel.view === 'number' && planLevels.includes(buildingModel.view) ? buildingModel.view : planLevels.find((level) => level > 0) ?? planLevels[0]
  const autoPlan = !!planBuilding && (!!destination?.room || !!origin?.room)
  const planMode = reviewing || !planBuilding ? 'hidden' : planChoice?.key === journeyKey ? planChoice.mode : autoPlan ? 'split' : 'hidden'
  const scene = planMode !== 'hidden' && planBuilding && planFloor !== undefined ? planScene(planBuilding, planFloor) : undefined
  const planRoute = journey.status === 'ready' && planBuilding ? splitRouteByFloor(journey.plan, journey.ways, planBuilding) : { runs: {}, moves: {} }
  const planEnds = journey.status === 'ready' ? { first: journey.plan[0], last: journey.plan[journey.plan.length - 1] } : undefined
  const campusBrowse = !query && category === 'All places' && section === 'explore'
  const places = found.places.filter((item) => section !== 'saved' || bookmarks.includes(item.id))
  const buildingResults = section === 'saved' ? [] : found.buildings
  const landmarkResults = section === 'saved' ? [] : !query ? (campusBrowse || category === 'Facilities'
      ? found.landmarks.filter((item) => item.kind === 'Campus landmark' || item.kind === 'Parking') : []) : found.landmarks
  const buildingPlaces = building ? campusPlaces.filter((item) => item.buildings.includes(building.id)) : []
  const distanceText = (metres: number) => `${metres < 1000 ? `${Math.round(metres / 10) * 10} m` : `${(metres / 1000).toFixed(1)} km`}, about ${Math.max(1, Math.round(metres / 80))} min`
  const following = !!guidance && campusCamera === 'follow'
  const routeHeadline = providerPlace ? providerPlace.name
    : !origin ? 'Choose where you are starting in From, for example the parking lot you are in.'
      : !destination ? 'Now choose where you are going in To.'
        : journey.status !== 'ready' ? journey.message
          : following && guidance ? stepIndex === guidance.steps.length - 1 ? `You made it to ${guidance.roomCode}!`
            : stepIndex === 0 ? `Start at: ${journey.from}.` : 'Continue along the highlighted route.'
            : `Walk ${distanceText(journey.metres)}`
  const renderDestinationInfo = () => building ? <>
    <div className="detail-kicker"><span className="detail-building">{building.id}</span><span>{roomCode ?? place?.name ?? `Building ${building.id}`}<small>{place ? `Building ${building.id}` : building.shortName}</small></span></div>
    <p className="detail-building-name">{building.name}</p>
    <p className="interior-plan-status">{buildingModel.view === 'exterior' ? 'Exterior only' : buildingModel.view === 'all'
      ? 'Above-ground floors stacked; select one floor to see its room numbers.'
      : `${floorLabel(Number(buildingModel.view))}${buildingModel.view === 0 ? ' cutaway (raised for viewing)' : ''} / ${buildingModel.labels.length} source room labels. Approximate alignment & heights.`}</p>
    {roomCode && !guidance && <p className="room-search-note">{selectedPlanRoom
      ? `${roomCode} is shown on ${floorLabel(selectedPlanRoom.level)} of the supplied plan. Current access and the final doorway are not field-verified.`
      : `Building only. Room ${roomCode}, its floor and its entrance are not verified. Check the room code on your timetable or ask campus staff.`}</p>}
    {place && <div className="selected-campus-service"><strong>{place.name}</strong>
      <p>Building {building.id} / Floor and exact position not mapped.</p>
      {place.buildings.length > 1 && <div className="multiple-locations">{place.buildings.map((id) =>
        <button type="button" key={id} aria-pressed={selected === id} onClick={() => selectFeature(id, place.id)}>Building {id}</button>)}</div>}
    </div>}
    <div className="detail-actions"><button type="button" className="campus-primary" onClick={() => {
      setFocus(building.id); setCameraKey((value) => value + 1)
    }}><Icon name="pin" /> Show on map</button>
      <button type="button" className="campus-secondary" onClick={() => void shareLocation()}>Copy link</button></div>
    {copyStatus && <p role="status" className="campus-notice">{copyStatus}</p>}
    {buildingPlanLevels[building.id]
      ? <a className="campus-plan-reference" href={`${import.meta.env.BASE_URL}campus-plans/${building.id}.pdf`} target="_blank" rel="noreferrer">Source floor plans (PDF reference)</a>
      : <p className="interior-plan-status">Building B floor plan not supplied. Interior mapping is unavailable.</p>}
    <div className="building-services"><h3>In this building</h3><div>
      {buildingPlaces.filter((item) => item.id !== placeId).map((item) => <button type="button" key={item.id} onClick={() => selectFeature(building.id, item.id)}>{item.name}<Icon name="arrow" /></button>)}
      {buildingPlaces.filter((item) => item.id !== placeId).length === 0 && <p>No other services are listed in the source directory.</p>}
    </div></div>
    <p className="route-availability-note">Walking routes use mapped sidewalks and parking aisles outdoors. Doors outside Building F are derived from the floor plans, and access is not field-verified.</p>
  </> : landmark ? <>
    <div className="detail-kicker">{landmark.kind} / Source-marked</div>
    <p className="detail-building-name">{landmark.description}</p>
    {!geographicLocation && <p className="route-availability-note">Source-only marker: its geographic location and access have not been verified. Do not use it as a GPS destination.</p>}
    <div className="detail-actions">{geographicLocation
      ? <button type="button" className="campus-primary" onClick={() => {
        setFocus(landmark.id); setCameraKey((value) => value + 1)
      }}><Icon name="pin" /> Show on map</button>
      : <a className="campus-primary" href={campusSource.url} target="_blank" rel="noreferrer">View original map &amp; legend</a>}
      <button type="button" className="campus-secondary" onClick={() => void shareLocation()}>Copy link</button></div>
    {copyStatus && <p role="status" className="campus-notice">{copyStatus}</p>}
  </> : providerPlace ? <>
    <div className="detail-kicker">OpenStreetMap place</div>
    <p className="detail-building-name">Provider map information. This place is not linked to a verified campus service record. Current opening hours and access are not verified.</p>
    <button type="button" className="campus-primary" onClick={() => setCameraKey((value) => value + 1)}><Icon name="pin" /> Show on map</button>
  </> : null
  const directions = useMemo(() => journey.status === 'ready' ? routeDirections(journey.points, journey.from, journey.to, journey.levels, journey.ways, journey.plan) : [], [journey])
  const arrived = following && !!guidance && stepIndex === guidance.steps.length - 1
  const quickDestinations = ['room:F114:1', 'service:library:K', 'service:tim-hortons:C']
    .flatMap((id) => campusLocationChoices.find((item) => item.id === id) ?? [])
  const quickStarts = campusLocationChoices.filter((item) => item.featureId.startsWith('parking-'))
  const renderQuickPicks = () => section === 'explore' && (!destination || !origin) && (!destination
    ? <div className="quick-picks" aria-label="Quick destinations"><span>Try</span>{quickDestinations.map((item) =>
      <button type="button" key={item.id} onClick={() => selectDestination(item)}>{item.room?.code ?? item.label.split(' / ')[0]}</button>)}</div>
    : <div className="quick-picks" aria-label="Quick starting points"><span>Start from lot</span>{quickStarts.map((item) =>
      <button type="button" key={item.id} aria-label={item.label} onClick={() => selectOrigin(item)}>{item.label.replace(/^Parking\s+/, '')}</button>)}</div>)
  const renderRoutePanel = () => (destination || providerPlace || origin) && <section className={`route-summary${arrived ? ' arrived' : ''}`} aria-label="Route">
    <p className="route-headline" role="status">{routeHeadline}</p>
    {journey.status === 'ready' && origin && destination && journey.note && <p className="route-note">{journey.note}</p>}
    {journey.status === 'ready' && origin && destination && directions.length > 1 && <details className="route-steps" key={`${origin.id}:${destination.id}`}>
      <summary>Step-by-step <small>{directions.length - 1} {directions.length === 2 ? 'step' : 'steps'}</small></summary>
      <ol>{directions.map((step, index) => <li key={index}>{step.text}</li>)}</ol>
    </details>}
    {building && buildingModel.loading && <p className="route-note" role="status">Loading Building {building.id} interior...</p>}
    {building && buildingModel.error && <div role="alert" className="route-note"><p>{buildingModel.error}</p><button type="button" onClick={buildingModel.retry}>Retry building interior</button></div>}
    {roomCode && !selectedPlanRoom && <p className="route-note" role="status">{findPlanRooms(roomCode).length
      ? `${roomCode} appears on more than one floor. Choose the correct floor in To.`
      : `${roomCode} is not listed on the supplied plans. Choose a known room or building in To.`}</p>}
    {renderDestinationInfo() && <details className="route-more" key={`${selected}:${placeId}:${roomCode}:${providerPlace?.name}`}>
      <summary>Destination details</summary>{renderDestinationInfo()}</details>}
  </section>

  useEffect(() => {
    const stage = mapStage.current
    if (!stage) return
    const app = stage.closest('.campus-app')
    const search = app?.querySelector('.campus-route-inputs')
    const chips = app?.querySelector('.directory-toggle')
    const measure = () => {
      const bounds = stage.getBoundingClientRect()
      const phone = window.matchMedia('(max-width: 680px)').matches
      const planOpen = planMode === 'split'
      // The phone's From/To panel flows above the map; map controls sit just under it.
      stage.style.setProperty('--top-stack', `${phone && search ? search.getBoundingClientRect().bottom - bounds.top + 6 : 16}px`)
      const top = Math.max(25, ...[phone ? search : null, phone ? chips : null].flatMap((element) =>
        element ? [element.getBoundingClientRect().bottom - bounds.top + 12] : []))
      // The canvas already shrinks to the room beside the plan, so only the controls need clearing.
      const base = phone ? { top, bottom: planOpen ? 24 : 80, left: 50, right: 60 }
        : planOpen ? { top: 70, bottom: 70, left: 70, right: 70 } : { top: Math.max(top, 80), bottom: 100, left: 80, right: 90 }
      const next = base
      setMapInsets((previous) => Object.keys(next).every((key) => previous[key as keyof typeof next] === next[key as keyof typeof next]) ? previous : next)
    }
    const observer = new ResizeObserver(measure)
    for (const element of [stage, search, chips]) if (element) observer.observe(element)
    measure()
    return () => observer.disconnect()
  }, [workspace, selected, roomCode, placeId, providerPlace, origin, journey.status, planMode])

  function selectFeature(id: CampusFeatureId, nextPlace: string | null = null, nextRoom: string | null = null, nextLevel?: number) {
    buildingModel.resetView()
    setProviderPlace(null)
    setSelected(id)
    setPlaceId(nextPlace)
    setRoomCode(nextRoom)
    setRoomLevel(nextLevel)
    setCopyStatus('')
    setResultsOpen(false)
    setFocus(id)
    setCameraKey((value) => value + 1)
    setStepIndex(0)
    if (campusCamera !== 'top') setCampusCamera('3d')
  }
  function selectPlace(item: CampusPlace) {
    selectFeature(item.buildings[0], item.id)
  }
  function selectOrigin(location: CampusLocationChoice) {
    setOrigin(location); setStepIndex(0)
    setCampusCamera('top')
    if (selectedPlanRoom) buildingModel.setView(selectedPlanRoom.level)
    setResultsOpen(false)
  }
  function selectDestination(location: CampusLocationChoice) {
    selectFeature(location.featureId, location.placeId ?? null, location.room?.code ?? null, location.room?.level)
    setCampusCamera('top')
  }
  function chooseMapPlace(id: CampusFeatureId, serviceId?: string) {
    if (id.startsWith('parking-')) {
      const parking = destinationLocation(id, null, null)
      if (parking) {
        selectOrigin(parking)
        if (!selected) {
          setFocus(id)
          setCameraKey((value) => value + 1)
        }
        return
      }
    }
    selectFeature(id, serviceId)
  }
  function clearDestination() {
    setSelected(null); setPlaceId(null); setRoomCode(null); setRoomLevel(undefined); setFocus(null)
    setStepIndex(0); setCampusCamera('top')
  }
  function snapCamera(camera: CampusCamera) {
    setCampusCamera(camera)
    setCameraSnap((value) => value + 1)
  }
  function chooseRoom(code: string) {
    setRoomCode(code || null)
    const room = findPlanRoom(code, typeof buildingModel.view === 'number' ? buildingModel.view : undefined)
    setRoomLevel(room?.level)
    if (room) buildingModel.setView(room.level)
    setPlaceId(null)
    setStepIndex(0)
    setCampusCamera('top')
    setCameraSnap((value) => value + 1)
    setResultsOpen(false)
  }
  function chooseFloor(view: typeof buildingModel.view) {
    buildingModel.setView(view)
    setStepIndex(0)
    if (campusCamera === 'follow') setCampusCamera('top')
  }
  function selectProviderPlace(item: ProviderPlace) {
    setProviderPlace(item)
    setSelected(null)
    setFocus(null)
    setPlaceId(null)
    setRoomCode(null)
    setResultsOpen(false)
    setCopyStatus('')
    setCameraKey((value) => value + 1)
  }
  function toggleBookmark(id: string) {
    const next = bookmarks.includes(id) ? bookmarks.filter((item) => item !== id) : [...bookmarks, id]
    try {
      localStorage.setItem(bookmarkKey, JSON.stringify(next))
      setBookmarks(next)
      setStorageError('')
    } catch (error) {
      setStorageError(error instanceof Error ? `Place not saved: ${error.message}` : 'This browser could not save the place.')
    }
  }
  async function shareLocation() {
    if (!selected) return
    try {
      const url = campusDestinationUrl(location.href, { selected, placeId, roomCode, roomLevel })
      await navigator.clipboard.writeText(url)
      setCopyStatus(selectedPlanRoom ? 'Source-plan room link copied. Current access still needs campus verification.' : roomCode ? 'Building link copied, including the unverified room search. The room is not confirmed.'
        : 'Destination link copied. It works for people who can access this app.')
    } catch {
      setCopyStatus('The browser could not copy the link. Open the source map to share the original campus information instead.')
    }
  }

  if (workspace) return <div className="campus-workspace-access">
    <div className="workspace-return"><button type="button" onClick={() => setWorkspace(false)}>Back to campus</button><span>Map tools - separate from the student experience</span></div>
    <Suspense fallback={<p role="status">Loading map tools...</p>}><MapWorkspace /></Suspense>
  </div>

  return <><div className={`campus-app geographic-experience${resultsOpen || section === 'about' || reviewing ? ' directory-open' : ''}${reviewing ? ' reviewing' : ''}${planMode === 'split' ? ' plan-open' : ''}`}>
    <nav className="campus-rail" aria-label="Main navigation">
      <a className="campus-monogram" href="#" onClick={(event) => { event.preventDefault(); setSection('explore'); setQuery(''); setCategory('All places') }} aria-label="Campus home">n<span>.</span></a>
      <div className="rail-links">
        <button type="button" aria-label="Explore campus" aria-pressed={section === 'explore'} onClick={() => { setSection('explore'); setResultsOpen(true); setQuery('') }}><Icon name="compass" /><span>Explore</span></button>
        <button type="button" aria-label="Saved places" aria-pressed={section === 'saved'} onClick={() => { setSection('saved'); setResultsOpen(true); setQuery(''); setCategory('All places') }}><Icon name="bookmark" /><span>Saved</span>{bookmarks.length > 0 && <b>{bookmarks.length}</b>}</button>
      </div>
      <button type="button" className="rail-about" aria-label="About this map" aria-pressed={section === 'about'} onClick={() => setSection('about')}><Icon name="info" /><span>About</span></button>
    </nav>
    <aside className="campus-directory" aria-label="Campus directory">
      <header className="directory-header">
        {section === 'explore' ? <><span className="greeting-kicker">Georgian College · Barrie</span>
          <h1>{greeting()}</h1><p>Where are we headed?</p></>
          : <h1>{section === 'saved' ? 'Saved places' : 'Map information'}</h1>}
      </header>
      {storageError && <p className="campus-notice error" role="alert">{storageError}</p>}
      {reviewing ? <CampusReviewPanel review={review} paths={sidewalks} building={building?.id ?? null} level={typeof buildingModel.view === 'number' ? buildingModel.view : null}
        onBuilding={(id) => selectFeature(id)} onLevel={(next) => buildingModel.setView(next)} onClose={() => { setReviewing(false); review.select(null) }} />
      : section === 'about' ? <div className="campus-about">
        <span className="small-heading">ABOUT THIS EXPERIENCE</span>
        <h2>Barrie, made easier to explore.</h2>
        <p>Choose where you are starting in From and where you are going in To, using parking lots, buildings, services or source-plan rooms. The app shows the walking route, its distance and an approximate time. It does not use GPS or phone location, and it does not give driving directions; the map is limited to the campus area.</p>
        <p>Campus View keeps one 3D scene. Top-down and 3D building cameras inspect the same floors; Follow route moves a chosen marker along the calculated route using Back/Next controls. This is a route preview, not live indoor positioning. Doors, stairs and lifts are derived from the plan drawings and are not confirmed on site. Ten supplied sheets contain 23 floor layouts; Building B has no supplied plan. Level 0 means Basement: it is excluded from above-ground models and shown separately as a raised cutaway when selected. Position, scale and heights are approximations, not a surveyed reconstruction.</p>
        <p>Every building with a supplied plan is aligned to its OpenStreetMap footprint by an automatic fit (rotation, scale and position that maximise overlap); Building F keeps its hand-reviewed alignment. Streets, parking and surrounding provider buildings remain visible; only the provider polygons of replaced buildings are removed. Alignment and heights are approximate, not surveyed.</p>
        <h3>What you can rely on here</h3>
        <p>Building letters and service-to-building assignments follow the supplied directory. Its date and current accuracy have not been confirmed.</p>
        <h3>What is not ready yet</h3>
        <p>All supplied floors have searchable room labels. Walking routes follow mapped OpenStreetMap sidewalks, paths and parking aisles from any of the 14 campus lots to every campus building. For the nine buildings with plans plus Building F, doors, entrances, corridors, stairs and lifts are read from the plan drawings and joined to the outdoor paths, so almost every room (about 370 of 380) is routable, including rooms upstairs: the route goes in, takes the stairs or lift the plan shows, and tells you which. F&apos;s corridor rooms have assumed openings. A room with no way in on the plan (part of K&apos;s second floor, some of F&apos;s north-west rooms) is reached at the building&apos;s entrance and says so. Turn on Step-free route to avoid stairs and outdoor steps; it uses the lifts the plans show, and says so when no step-free way exists. Lift and path widths, door widths, slopes and automatic doors are not known. The paths come from community map data. Doors, stairs, entrances and corridors are derived, not field-verified. No emergency routes are claimed.</p>
        <p>Your starting point is whatever you choose in From; it is not saved or sent anywhere. The online map provider receives requests for the area in view. Live location, driving directions and offline navigation are outside this app's scope.</p>
        <h3>Where AI fits</h3>
        <p>This initial model was source-interpreted during development. There is no live AI extraction service connected. Future generation should propose structured geometry for review, not invent a campus.</p>
        <a className="source-link" href={campusSource.url} target="_blank" rel="noreferrer">Open original campus PDF <Icon name="arrow" /></a>
        <h3>Build a map</h3>
        <p>The existing builder can create a schematic map without a floor-plan upload. It is a separate, browser-local workspace, not a way to publish changes to this campus. Rooms and connections still need checking in the real building.</p>
        <button type="button" className="quiet-tool" onClick={() => setWorkspace(true)}>Open map builder</button>
        <h3>Check the indoor data</h3>
        <p>For the map admin: check each derived door, entrance, stair and lift against the real building, correct them, and mark what you have seen. Corrections are saved in this browser until you export them.</p>
        <button type="button" className="quiet-tool" onClick={() => { setReviewing(true); setSection('explore') }}>Review doors and stairs</button>
      </div> : <>
        <div className="campus-route-inputs">
          <CampusLocationPicker label="From" value={origin} onSelect={selectOrigin} onClear={() => {
            setOrigin(null); setStepIndex(0); setCampusCamera('top')
          }} onOpen={() => setResultsOpen(false)} />
          <CampusLocationPicker label="To" value={destination} onSelect={selectDestination} onClear={clearDestination}
            onOpen={() => setResultsOpen(false)} />
          <label className="step-free-toggle"><input type="checkbox" checked={stepFree} onChange={(event) => {
            setStepFree(event.target.checked); setStepIndex(0)
            try { localStorage.setItem(stepFreeKey, event.target.checked ? '1' : '0') } catch { /* the choice just is not remembered */ }
          }} /><span>Step-free route <small>avoids stairs and steps</small></span></label>
          {renderQuickPicks()}
          {renderRoutePanel()}
        </div>
        <button type="button" className="directory-toggle" aria-expanded={resultsOpen} aria-controls="campus-directory-results"
          aria-label={section === 'saved' ? 'Saved places' : 'Buildings & landmarks'}
          onClick={() => setResultsOpen(!resultsOpen)}><span className="label-long">{section === 'saved' ? 'Saved places' : 'Buildings & landmarks'}</span>
          <span className="label-short">{section === 'saved' ? 'Saved' : 'Places'}</span></button>
        <div className="directory-results" id="campus-directory-results" hidden={!resultsOpen}>
        <div className="campus-filters" aria-label="Filter destinations">{categories.map((item) => <button type="button" key={item}
          aria-pressed={category === item} onClick={() => setCategory(item)}>{item}</button>)}</div>
          {found.room && <div className="room-search-note" role="status">
            <strong>{foundPlanRoom ? `${foundPlanRoom.code} is shown on the supplied plan` : `Room ${found.room.code} is not mapped`}</strong>
            <p>{foundPlanRoom ? `Building ${foundPlanRoom.buildingId}, ${floorLabel(foundPlanRoom.level)}. Open its floor view. Current room use and access are not field-verified.` : found.room.buildingId
              ? `The letter suggests Building ${found.room.buildingId}. You can view that building, but the room, floor and entrance are not confirmed.`
              : 'Its building letter is not in this directory. Check the campus and room code on your timetable.'}</p>
          </div>}
          {section === 'saved' && !bookmarks.length && <div className="empty-campus"><Icon name="bookmark" /><h2>Keep your essentials close.</h2><p>Save a place with the bookmark button. It will stay here on this browser.</p><button type="button" onClick={() => setSection('explore')}>Explore places</button></div>}
          {(query || campusBrowse) && buildingResults.map((item) => <button type="button" key={item.id} className="place-result" onClick={() => {
            selectFeature(item.id, null, found.room?.code ?? null)
            if (foundPlanRoom) { setCampusCamera('top'); setCameraSnap((value) => value + 1) }
          }}>
            <span className="building-chip" style={{ background: item.color }}>{item.id}</span><span><strong>{foundPlanRoom ? `Open ${foundPlanRoom.code} / Level ${foundPlanRoom.level}` : found.room ? `View Building ${item.id} only` : geographicPlaces.find((place) => place.id === item.id)?.subtitle ?? item.shortName}</strong><small>{foundPlanRoom ? foundPlanRoom.name : found.room ? 'Room location not verified' : `Building ${item.id}`}</small></span><Icon name="arrow" />
          </button>)}
          {landmarkResults.map((item) => <button type="button" key={item.id} className="place-result" onClick={() => chooseMapPlace(item.id)}>
            <span className="place-symbol"><Icon name="pin" /></span><span><strong>{item.name}</strong><small>{item.kind} / Source-marked</small></span>
          </button>)}
          {places.map((item) => <div key={item.id} className={`place-row${placeId === item.id ? ' chosen' : ''}`}>
            <button type="button" className="place-result" onClick={() => selectPlace(item)}>
              <span className="place-symbol"><Icon name={item.category === 'Study' ? 'grid' : 'pin'} /></span>
              <span><strong>{item.name}</strong><small>{item.category} <span className="text-dot">/</span> {item.buildings.length > 1 ? 'Buildings' : 'Building'} {item.buildings.join(' & ')}</small></span>
            </button>
            <button type="button" className="save-place" aria-label={`${bookmarks.includes(item.id) ? 'Unsave' : 'Save'} ${item.name}`} aria-pressed={bookmarks.includes(item.id)}
              onClick={() => toggleBookmark(item.id)}><Icon name="bookmark" /></button>
          </div>)}
          {!places.length && !buildingResults.length && !landmarkResults.length && !found.room && (query || category !== 'All places') && <div className="empty-campus"><h2>No matching places</h2>
            {found.suggestion && <button type="button" className="search-suggestion" onClick={() => setQuery(found.suggestion ?? '')}>Did you mean {found.suggestion}?</button>}
            <p>Try a building letter or service name, or use To to find a source-plan room.</p><button type="button" onClick={() => { setQuery(''); setCategory('All places') }}>Clear filters</button></div>}
        </div>
      </>}
      <footer className="directory-footer"><Icon name="info" /><span>Indoor guidance is a source-based pilot</span></footer>
    </aside>
    <main className="campus-stage">
      <header className="map-topbar">
        <div><span className="small-heading">YOUR CAMPUS, AT A GLANCE</span><h2>Barrie campus <span>Ontario, Canada</span></h2></div>
      </header>
      <div className="map-stage-inner" ref={mapStage}>
        <div className="campus-map-canvas" aria-label="Barrie campus map">
          <Suspense fallback={<div className="campus-map-error" role="status">Loading campus map...</div>}>
            <GeographicCampusMap footprints={geographicFootprints} places={geographicPlaces} selected={selected} focus={focus} resetKey={cameraKey}
              parkingArea={parkingArea} buildingPoiNames={campusBuildingPoiNames} services={campusPlaces} providerPlace={providerPlace} onProviderSelect={selectProviderPlace}
              reference={campusGeographicReference} sourceUrl={campusSource.url} onSelect={chooseMapPlace}
              interior={reviewing ? buildingModel.geometry : null} floorView={reviewing ? buildingModel.view : 'exterior'}
              floorLabels={reviewing ? buildingModel.labels : []} insets={mapInsets}
              campusCamera={campusCamera} cameraSnap={cameraSnap}
              room={selectedPlanRoom} guidance={guidance} review={reviewing ? { points: review.points, lines: [...sidewalks.lines, ...review.hallLines], onClick: (position) => { if (!sidewalks.onMapClick(position)) review.onMapClick(position) } } : undefined}               onRoomSelect={(code) => {
                if (building) chooseRoom(code)
                else {
                  const target = findPlanRoom(code, 1)
                  if (target) selectFeature(target.buildingId, null, target.code, target.level)
                }
              }} selectedService={place} />
          </Suspense>
        </div>
        {planMode === 'hidden' && planBuilding && !reviewing && <button type="button" className="plan-reopen" onClick={() => setPlanChoice({ key: journeyKey, mode: 'split' })}>See inside Building {planBuilding}</button>}
        {scene && planBuilding && planMode !== 'hidden' && <FloorPlanView key={`${planBuilding}:${scene.level}:${journey.status === 'ready' ? Math.round(journey.metres) : 0}`} scene={scene} levels={planLevels} routeLevels={Object.keys(planRoute.runs).map(Number)}
          onLevel={(level) => setPlanPick({ key: journeyKey, building: planBuilding, level })}
          runs={planRoute.runs[scene.level] ?? []} moves={planRoute.moves[scene.level] ?? []}
          start={planEnds?.first?.buildingId === planBuilding && planEnds.first.level === scene.level ? planEnds.first.p : undefined}
          end={planEnds?.last?.buildingId === planBuilding && planEnds.last.level === scene.level ? planEnds.last.p : undefined}
          roomCode={destination?.room?.code} title={`Building ${planBuilding}`} mode={planMode}
          onMode={(mode) => setPlanChoice({ key: journeyKey, mode })} buildings={routeBuildings.filter((id) => buildingPlanLevels[id as BuildingCode])}
          onBuilding={(id) => setPlanPick({ key: journeyKey, building: id })} />}
        <div className="journey-options compact-map-tools">
          <select aria-label="Campus camera" value={campusCamera} onChange={(event) => {
            const value = event.target.value
            if (value === 'top' || value === '3d' || value === 'overview' || value === 'follow') snapCamera(value)
          }}><option value="3d">3D buildings</option><option value="top">Top-down</option><option value="overview">Campus overview</option>
            <option value="follow" disabled={!guidance || !building}>Follow preview</option></select>
          {reviewing && building && buildingModel.levels && <select aria-label={`Building ${building.id} floor`} value={buildingModel.view} onChange={(event) => {
            const value = event.target.value
            chooseFloor(value === 'exterior' || value === 'all' ? value : Number(value))
          }}><option value="exterior">Exterior</option><option value="all">{buildingModel.levels.includes(0) ? 'Above ground' : 'All floors'}</option>
            {buildingModel.levels.map((level) => <option key={level} value={level}>{floorLabel(level)}</option>)}</select>}
          {guidance && campusCamera === 'follow' && <div className="guidance-actions" role="group" aria-label="Route preview steps">
            <button type="button" disabled={stepIndex === 0} onClick={() => setStepIndex((value) => value - 1)}>Back</button>
            <span>{stepIndex + 1} / {guidance.steps.length}</span>
            <button type="button" disabled={stepIndex === guidance.steps.length - 1} onClick={() => setStepIndex((value) => value + 1)}>Next</button>
          </div>}
        </div>
      </div>
    </main>
  </div></>
}
