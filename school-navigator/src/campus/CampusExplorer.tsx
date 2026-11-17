import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { barrieBuildings, campusLandmarks, campusPlaces, campusSource, searchCampus, type CampusFeatureId, type CampusCategory, type CampusPlace } from './barrieCampus'
import { campusLocationZone, geographicFootprints, geographicPlaces, parkingArea, campusBuildingPoiNames } from './campusGeography'
import { useCampusLocation } from './useCampusLocation'
import { campusReference } from './campusReference'
import { buildingPlanLevels, classroomApproach, fEntrances, findPlanRoom, floorLabel, planRooms } from './interiors/interiorPlans'
import { campusFloorPoint, guidanceSteps, type CampusCamera, type CampusGuidance } from './interiors/campusGuidance'
import { useCampusBuilding } from './interiors/useCampusBuilding'
import type { CampusViewMode, ProviderPlace } from './campusMapPresentation'
import { campusDestinationUrl, readCampusDestination } from './campusLinks'
import './CampusExplorer.css'

const MapWorkspace = lazy(() => import('../builder/NavigatorWorkspace'))
const GeographicCampusMap = lazy(() => import('./GeographicCampusMap'))
const categories: CampusCategory[] = ['All places', 'Student support', 'Food & drink', 'Study', 'Facilities']
const bookmarkKey = 'school-navigator-campus-bookmarks-v1'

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
  const [query, setQuery] = useState(initialDestination.roomCode ?? '')
  const [category, setCategory] = useState<CampusCategory>('All places')
  const [section, setSection] = useState<'explore' | 'saved' | 'about'>('explore')
  const [selected, setSelected] = useState<CampusFeatureId | null>(initialDestination.selected)
  const [placeId, setPlaceId] = useState<string | null>(initialDestination.placeId)
  const [roomCode, setRoomCode] = useState<string | null>(initialDestination.roomCode)
  const [focus, setFocus] = useState<CampusFeatureId | null>(selected)
  const [viewPreference, setViewPreference] = useState<'automatic' | CampusViewMode>('automatic')
  const locationState = useCampusLocation()
  const travelMode: CampusViewMode = viewPreference === 'automatic'
    ? locationState.zone === 'off-campus' ? 'driving' : 'walking' : viewPreference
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
  const [startId, setStartId] = useState('')
  const [stepIndex, setStepIndex] = useState(0)
  const building = barrieBuildings.find((item) => item.id === selected)
  const landmark = campusLandmarks.find((item) => item.id === selected)
  const geographicLocation = geographicPlaces.find((item) => item.id === selected)
  const place = campusPlaces.find((item) => item.id === placeId)
  const found = searchCampus(query, category)
  const foundPlanRoom = findPlanRoom(found.room?.code ?? '')
  const selectedPlanRoom = findPlanRoom(roomCode ?? '')
  const buildingModel = useCampusBuilding(!workspace && travelMode === 'walking' ? building?.id ?? null : null, selectedPlanRoom?.level)
  const floorRooms = planRooms.filter((room) => room.buildingId === building?.id && room.level === buildingModel.view)
  const approach = useMemo(() => selectedPlanRoom && typeof buildingModel.view === 'number'
    ? classroomApproach(selectedPlanRoom.buildingId, buildingModel.view, startId, selectedPlanRoom.code) : null,
  [selectedPlanRoom, buildingModel.view, startId])
  const guidance = useMemo<CampusGuidance | null>(() => approach?.status === 'found' && selectedPlanRoom
    ? { roomCode: selectedPlanRoom.code, points: approach.points.map((point) => campusFloorPoint(selectedPlanRoom.buildingId, selectedPlanRoom.level, point)),
      steps: guidanceSteps(approach), index: stepIndex } : null, [approach, selectedPlanRoom, stepIndex])
  const drivingBrowse = travelMode === 'driving' && !query && category === 'All places' && section === 'explore'
  const campusBrowse = travelMode === 'walking' && !query && category === 'All places' && section === 'explore'
  const places = found.places.filter((item) => (section !== 'saved' || bookmarks.includes(item.id)) && (!drivingBrowse || item.id === 'parking'))
  const buildingResults = section === 'saved' ? [] : found.buildings
  const landmarkResults = drivingBrowse ? found.landmarks.filter((item) => item.kind === 'Parking')
    : section === 'saved' ? [] : !query ? (campusBrowse || category === 'Facilities'
      ? found.landmarks.filter((item) => item.kind === 'Campus landmark') : []) : found.landmarks
  const buildingPlaces = building ? campusPlaces.filter((item) => item.buildings.includes(building.id)) : []
  const viewName = travelMode === 'driving' ? 'Street View' : 'Campus View'
  const uncertainLocation = locationState.fix && !campusLocationZone(locationState.fix)
  const journeyTitle = viewPreference !== 'automatic' ? `Browsing ${viewName}`
    : locationState.fix && !uncertainLocation ? `${locationState.zone === 'off-campus' ? 'Off campus' : 'On campus'} / ${viewName}`
      : `${viewName} / ${locationState.status === 'locating' ? 'Finding your location' : 'Location not confirmed'}`
  const journeyMessage = locationState.error ? `${locationState.error} Keeping ${viewName}.`
    : viewPreference !== 'automatic' ? 'Automatic switching is paused while you browse.'
      : locationState.status === 'locating' ? 'Waiting for a reliable location before choosing your view.'
        : !locationState.fix ? 'Enable location to switch views automatically, or browse using Map options.'
          : uncertainLocation ? `${locationState.fix.accuracy > 50 ? 'GPS is too imprecise' : 'Near the campus boundary'}. Keeping ${viewName} until your location is clearer.`
            : travelMode === 'driving' ? 'Road directions open in Google Maps. Campus View takes over when you arrive.'
              : 'Campus View selected automatically. GPS cannot identify your room or floor.'
  const journeySummary = `${travelMode === 'driving' ? 'Street' : 'Campus'} / ${viewPreference !== 'automatic' ? 'Browsing'
    : locationState.error ? 'Location unavailable' : locationState.status === 'locating' ? 'Locating...'
      : !locationState.fix ? 'Location off' : uncertainLocation ? 'GPS uncertain' : locationState.zone === 'off-campus' ? 'Off campus' : 'On campus'}`

  useEffect(() => {
    const stage = mapStage.current
    if (!stage) return
    const journey = stage.querySelector('.journey-status')
    const card = stage.querySelector('.campus-detail')
    const search = stage.closest('.campus-app')?.querySelector('.campus-search')
    const measure = () => {
      const bounds = stage.getBoundingClientRect()
      const phone = window.matchMedia('(max-width: 680px)').matches
      const top = Math.max(25, ...[journey, phone ? search : null].flatMap((element) =>
        element ? [element.getBoundingClientRect().bottom - bounds.top + 12] : []))
      const next = { top, bottom: phone && card ? bounds.bottom - card.getBoundingClientRect().top + 16 : 75,
        left: 25, right: !phone && card ? Math.min(card.getBoundingClientRect().width + 40, bounds.width * .45) : 55 }
      setMapInsets((previous) => Object.keys(next).every((key) => previous[key as keyof typeof next] === next[key as keyof typeof next]) ? previous : next)
    }
    const observer = new ResizeObserver(measure)
    for (const element of [stage, journey, card, search]) if (element) observer.observe(element)
    measure()
    return () => observer.disconnect()
  }, [workspace, selected, roomCode, placeId, providerPlace, travelMode])

  function selectFeature(id: CampusFeatureId, nextPlace: string | null = null, nextRoom: string | null = null) {
    buildingModel.resetView()
    setProviderPlace(null)
    setSelected(id)
    setPlaceId(nextPlace)
    setRoomCode(nextRoom)
    setCopyStatus('')
    setResultsOpen(false)
    setFocus(id)
    setCameraKey((value) => value + 1)
    setStartId('')
    setStepIndex(0)
    if (campusCamera !== 'top') setCampusCamera('3d')
  }
  function selectPlace(item: CampusPlace) {
    selectFeature(item.buildings[0], item.id)
  }
  function changeView(mode: CampusViewMode) {
    setViewPreference(mode)
    if (campusCamera === 'follow') setCampusCamera('top')
    if (!query) setCategory('All places')
  }
  function snapCamera(camera: CampusCamera) {
    setCampusCamera(camera)
    setCameraSnap((value) => value + 1)
  }
  function chooseRoom(code: string) {
    setRoomCode(code || null)
    const room = findPlanRoom(code)
    if (room) buildingModel.setView(room.level)
    setPlaceId(null)
    setStepIndex(0)
    setCampusCamera(startId && room?.corridorX !== undefined ? 'follow' : 'top')
    setCameraSnap((value) => value + 1)
    setResultsOpen(false)
  }
  function chooseFloor(view: typeof buildingModel.view) {
    buildingModel.setView(view)
    setStartId('')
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
      const url = campusDestinationUrl(location.href, { selected, placeId, roomCode })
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

  return <><div className={`campus-app geographic-experience${drivingBrowse ? ' arrival-browse' : ''}${resultsOpen || section === 'about' ? ' directory-open' : ''}`}>
    <nav className="campus-rail" aria-label="Main navigation">
      <a className="campus-monogram" href="#" onClick={(event) => { event.preventDefault(); setSection('explore'); setQuery(''); setCategory('All places') }} aria-label="Campus home">n<span>.</span></a>
      <div className="rail-links">
        <button type="button" aria-label="Explore campus" aria-pressed={section === 'explore'} onClick={() => { setSection('explore'); setResultsOpen(true) }}><Icon name="compass" /><span>Explore</span></button>
        <button type="button" aria-label="Saved places" aria-pressed={section === 'saved'} onClick={() => { setSection('saved'); setResultsOpen(true); setQuery(''); setCategory('All places') }}><Icon name="bookmark" /><span>Saved</span>{bookmarks.length > 0 && <b>{bookmarks.length}</b>}</button>
      </div>
      <button type="button" className="rail-about" aria-label="About this map" aria-pressed={section === 'about'} onClick={() => setSection('about')}><Icon name="info" /><span>About</span></button>
    </nav>
    <aside className="campus-directory" aria-label="Campus directory">
      <header className="directory-header">
        <h1>{section === 'saved' ? 'Saved places' : section === 'about' ? 'Map information' : travelMode === 'driving' ? 'Parking & arrival' : 'Explore buildings'}</h1>
      </header>
      {storageError && <p className="campus-notice error" role="alert">{storageError}</p>}
      {section === 'about' ? <div className="campus-about">
        <span className="small-heading">ABOUT THIS EXPERIENCE</span>
        <h2>Barrie, made easier to explore.</h2>
        <p>With location enabled, the app selects Street View off campus and Campus View on campus. It uses the approximate mapped campus extent, your GPS accuracy and a boundary buffer; unclear readings keep the previous view. Road directions open in Google Maps rather than claiming an in-app road route. Browse either view without location through Map options.</p>
        <p>Campus View keeps one 3D scene. Top-down and 3D building cameras inspect the same floors; Follow route moves a chosen marker through the reviewed F corridor using Back/Next controls. This is a route preview, not live indoor positioning. Internal doors and stair/lift connections are not confirmed. Other interiors retain source-based previews. Ten supplied sheets contain 23 floor layouts; Building B has no supplied plan. Level 0 means Basement: it is excluded from above-ground models and shown separately as a raised cutaway when selected. Position, scale and heights are approximations, not a surveyed reconstruction.</p>
        <p>GPS is shown in Street View only. The original campus drawing is schematic, not geographically aligned. Tracking can continue while you explore Campus View or an interior, but no GPS dot is placed on these drawings.</p>
        <h3>What you can rely on here</h3>
        <p>Building letters and service-to-building assignments follow the supplied directory. Its date and current accuracy have not been confirmed.</p>
        <h3>What is not ready yet</h3>
        <p>Building F has 19 source-transcribed rooms and a pilot corridor approach to 11 rooms from two selected positions inside the main corridor near source-marked entrances. These approaches stop in the corridor, not at a surveyed door. Other rooms still need indexing, doorway review and checked connections. Unindexed room codes suggest a building only. No cross-floor, accessible or emergency routes are claimed.</p>
        <p>Phone location requires HTTPS and browser permission. An existing grant resumes location automatically; otherwise use Enable location. Stop location in Map options. Coordinates are not saved or submitted by this app; the online map provider receives requests for the area in view. Opening road directions shares a campus destination, not this app's GPS readings. In-app road turn-by-turn guidance and offline navigation are not available yet.</p>
        <h3>Where AI fits</h3>
        <p>This initial model was source-interpreted during development. There is no live AI extraction service connected. Future generation should propose structured geometry for review, not invent a campus.</p>
        <a className="source-link" href={campusSource.url} target="_blank" rel="noreferrer">Open original campus PDF <Icon name="arrow" /></a>
        <h3>Build a map</h3>
        <p>The existing builder can create a schematic map without a floor-plan upload. It is a separate, browser-local workspace, not a way to publish changes to this campus. Rooms and connections still need checking in the real building.</p>
        <button type="button" className="quiet-tool" onClick={() => { locationState.stop(); setWorkspace(true) }}>Open map builder</button>
      </div> : <>
        <div className="campus-search">
          <Icon name="search" /><input type="search" aria-label="Search campus" placeholder={travelMode === 'driving' ? 'Search parking or a destination' : 'Room code, building or service'} value={query}
            onFocus={() => setResultsOpen(true)} onChange={(event) => {
              setQuery(event.target.value); setResultsOpen(true)
              if (searchCampus(event.target.value).room) { setCategory('All places'); setSection('explore') }
            }} />
          {query && <button type="button" aria-label="Clear search" onClick={() => setQuery('')}><Icon name="close" /></button>}
          {resultsOpen && <button type="button" className="mobile-search-close" onClick={() => setResultsOpen(false)}>Map</button>}
        </div>
        {!drivingBrowse && <div className="campus-filters" aria-label="Filter destinations">{categories.map((item) => <button type="button" key={item}
          aria-pressed={category === item} onClick={() => { setCategory(item); setResultsOpen(true) }}>{item}</button>)}</div>}
        <div className="directory-results">
          <div className="results-heading"><span className="small-heading">{query ? 'SEARCH RESULTS' : section === 'saved' ? 'SAVED FOR LATER' : drivingBrowse ? 'CAMPUS PARKING' : campusBrowse ? 'BUILDINGS & LANDMARKS' : 'CAMPUS SERVICES'}</span><span>{places.length + landmarkResults.length + (query || campusBrowse ? buildingResults.length : 0)}</span></div>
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
          {landmarkResults.map((item) => <button type="button" key={item.id} className="place-result" onClick={() => selectFeature(item.id)}>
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
            <p>Try a building letter or service name. Room codes can suggest a building only; individual rooms are not mapped yet.</p><button type="button" onClick={() => { setQuery(''); setCategory('All places') }}>Clear filters</button></div>}
        </div>
      </>}
      <footer className="directory-footer"><Icon name="info" /><span>{viewPreference === 'automatic' ? 'Location-led journey' : 'Browsing the map'}<br /><strong>{travelMode === 'driving' ? 'Road directions via Google Maps' : 'Indoor guidance is a source-based pilot'}</strong></span></footer>
    </aside>
    <main className="campus-stage">
      <header className="map-topbar">
        <div><span className="small-heading">YOUR CAMPUS, AT A GLANCE</span><h2>Barrie campus <span>Ontario, Canada</span></h2></div>
      </header>
      <div className="map-stage-inner" ref={mapStage}>
        <div className="campus-map-canvas" aria-label="Barrie campus map">
          <Suspense fallback={<div className="campus-map-error" role="status">Loading campus map...</div>}>
            <GeographicCampusMap footprints={geographicFootprints} places={geographicPlaces} selected={selected} focus={focus} resetKey={cameraKey}
              parkingArea={parkingArea} buildingPoiNames={campusBuildingPoiNames} services={campusPlaces} providerPlace={providerPlace} onProviderSelect={selectProviderPlace} location={locationState}
              reference={campusReference} travelMode={travelMode} sourceUrl={campusSource.url} onSelect={(id, serviceId) => selectFeature(id, serviceId)}
              interior={buildingModel.geometry} floorView={buildingModel.view}
              floorLabels={buildingModel.labels} insets={mapInsets}
              campusCamera={campusCamera} cameraSnap={cameraSnap} onCameraChange={snapCamera}
              room={selectedPlanRoom} guidance={guidance} onRoomSelect={chooseRoom} selectedService={place} />
          </Suspense>
        </div>
        <details className="journey-status" aria-label="Your journey">
          <summary><span role={locationState.error ? 'alert' : 'status'}>{journeySummary}</span></summary>
          <div className="journey-expanded"><strong>{journeyTitle}</strong><p>{journeyMessage}</p>
          {(locationState.status === 'idle' || locationState.status === 'error') &&
            <button type="button" className="journey-primary" onClick={() => { setViewPreference('automatic'); locationState.start() }}>Enable location</button>}
          {travelMode === 'driving' && <a className="journey-primary" href="https://www.google.com/maps/dir/?api=1&destination=Georgian+College%2C+Barrie%2C+Ontario&travelmode=driving" target="_blank" rel="noreferrer">Road directions <span>(Google Maps)</span></a>}
          </div>
        </details>
        <details className="journey-options">
          <summary>Map options</summary>
          <div className="journey-options-panel">
          <label>Map display<select aria-label="Map display" value={viewPreference} onChange={(event) => {
            const value = event.target.value
            if (value === 'automatic' || value === 'driving' || value === 'walking') setViewPreference(value)
          }}><option value="automatic">Automatic (use location)</option><option value="driving">Browse Street View</option><option value="walking">Browse Campus View</option></select></label>
          {travelMode === 'walking' && <label>Camera<select aria-label="Campus camera" value={campusCamera} onChange={(event) => {
            const value = event.target.value
            if (value === 'top' || value === '3d' || value === 'overview' || value === 'follow') snapCamera(value)
          }}><option value="3d">3D buildings</option><option value="top">Top-down</option><option value="overview">Campus overview</option>
            <option value="follow" disabled={!guidance}>Follow route preview</option></select></label>}
          {locationState.fix && <p>GPS accuracy: +/- {Math.round(locationState.fix.accuracy)} m. Campus boundary is approximate.</p>}
          <p>Source-based interiors, approximate alignment and heights. GPS cannot locate a room or floor. Room labels reproduce the supplied sheets; current use and access need checking.</p>
          {(locationState.status === 'locating' || locationState.status === 'tracking') && <button type="button" onClick={locationState.stop}>Stop location</button>}
          <a href={campusSource.url} target="_blank" rel="noreferrer">Original campus PDF &amp; legend</a>
          </div>
        </details>
        {building && <section key={`${building.id}:${placeId ?? roomCode ?? ''}:${travelMode}`} className="campus-detail" aria-label="Selected destination">
          <button type="button" className="close-detail" aria-label="Close destination" onClick={() => { setSelected(null); setPlaceId(null); setRoomCode(null); setFocus(null); setStartId(''); setStepIndex(0); if (campusCamera === 'follow') setCampusCamera('top') }}><Icon name="close" /></button>
          <div className="destination-heading">
          <div className="detail-kicker"><span className="detail-building">{building.id}</span><span>{roomCode ?? place?.name ?? `Building ${building.id}`}<small>{place ? `Building ${building.id}` : building.shortName}</small></span></div>
          {travelMode === 'walking' && buildingModel.levels && <div className="building-model-controls">
            <label className="building-floor-choice">Floor<select aria-label={`Building ${building.id} floor`} value={buildingModel.view} onChange={(event) => {
              const value = event.target.value
              chooseFloor(value === 'exterior' || value === 'all' ? value : Number(value))
            }}><option value="exterior">Exterior</option><option value="all">{buildingModel.levels.includes(0) ? 'Above ground' : 'All floors'}</option>
              {buildingModel.levels.map((level) => <option key={level} value={level}>{floorLabel(level)}</option>)}</select></label>
          </div>}
          </div>
          {buildingModel.loading ? <p className="interior-plan-status" role="status">Loading Building {building.id} interior...</p>
            : buildingModel.error && <div role="alert"><p>{buildingModel.error}</p><button type="button" onClick={buildingModel.retry}>Retry building interior</button></div>}
          {travelMode === 'walking' && selectedPlanRoom && floorRooms.includes(selectedPlanRoom) && selectedPlanRoom.corridorX !== undefined && !guidance &&
            <label className="guidance-start">Preview from<select aria-label="Starting position" value={startId} onChange={(event) => {
              setStartId(event.target.value); setStepIndex(0)
              setCampusCamera(event.target.value ? 'follow' : 'top')
            }}><option value="">Choose your inside-corridor position</option>{fEntrances.map((start) => <option key={start.id} value={start.id}>{start.name}</option>)}</select></label>}
          {guidance && travelMode === 'walking' && <section className="campus-guidance" aria-label="Guided route preview">
            <p role="status">{stepIndex === guidance.steps.length - 1 ? `Alongside ${guidance.roomCode}. Check the posted number for the final door.`
              : stepIndex === 0 ? 'Start at your chosen inside-corridor position.' : 'Continue along the highlighted corridor.'}</p>
            <div className="guidance-actions">
              <button type="button" disabled={stepIndex === 0} onClick={() => setStepIndex((value) => value - 1)}>Back</button>
              <span>{stepIndex + 1} / {guidance.steps.length}</span>
              <button type="button" disabled={stepIndex === guidance.steps.length - 1} onClick={() => setStepIndex((value) => value + 1)}>Next</button>
            </div>
            <small>Manual preview, not live indoor location.</small>
          </section>}
          <details className="destination-details" key={guidance ? 'guiding' : 'details'}>
          <summary>Details &amp; directions</summary>
          {travelMode === 'walking' && <p className="interior-plan-status">{buildingModel.view === 'exterior' ? 'Exterior only' : buildingModel.view === 'all'
            ? 'Above-ground floors stacked; select one floor to see its room numbers.'
            : `${floorLabel(Number(buildingModel.view))}${buildingModel.view === 0 ? ' cutaway (raised for viewing)' : ''} / ${buildingModel.labels.length} source room labels. Approximate alignment & heights.`}</p>}
          {roomCode && !guidance && <p className="room-search-note">{selectedPlanRoom
            ? `${roomCode} is shown on ${floorLabel(selectedPlanRoom.level)} of the supplied plan. Current access and the final doorway are not field-verified.`
            : `Building only. Room ${roomCode}, its floor and its entrance are not verified. Check the room code on your timetable or ask campus staff.`}</p>}
          {travelMode === 'walking' && <>
            {building.id === 'F' && <div className="campus-indoor-controls">
              <details className="guidance-setup" open={guidance ? undefined : true}>
              <summary>{guidance ? `${guidance.roomCode} / change room or start` : 'Room and starting position'}</summary>
              <label>Room in Building F<select aria-label="Room in Building F" value={roomCode ?? ''} onChange={(event) => {
                chooseRoom(event.target.value)
              }}><option value="">Choose a room</option>{planRooms.filter((room) => room.buildingId === 'F').map((room) =>
                <option key={room.code} value={room.code}>{room.code} / {room.name}</option>)}</select></label>
              {guidance && selectedPlanRoom &&
                <label>Starting position<select aria-label="Starting position" value={startId} onChange={(event) => {
                  setStartId(event.target.value); setStepIndex(0)
                  setCampusCamera(event.target.value && selectedPlanRoom.corridorX !== undefined ? 'follow' : 'top')
                }}><option value="">Choose where you are standing</option>{fEntrances.map((start) => <option key={start.id} value={start.id}>{start.name}</option>)}</select></label>}
              </details>
              {selectedPlanRoom && floorRooms.includes(selectedPlanRoom) && approach?.status === 'unavailable' && <p role="status">{approach.message}</p>}
            </div>}
            {place && <div className="selected-campus-service"><strong>{place.name}</strong>
              <p>Building {building.id} / Floor and exact position not mapped.</p>
              {place.buildings.length > 1 && <div className="multiple-locations">{place.buildings.map((id) =>
                <button type="button" key={id} aria-pressed={selected === id} onClick={() => selectFeature(id, place.id)}>Building {id}</button>)}</div>}
            </div>}
            {buildingPlanLevels[building.id]
              ? <a className="campus-plan-reference" href={`${import.meta.env.BASE_URL}campus-plans/${building.id}.pdf`} target="_blank" rel="noreferrer">Source floor plans (PDF reference)</a>
              : <p className="interior-plan-status">Building B floor plan not supplied. Interior mapping is unavailable.</p>}
          </>}
          <details className="building-information">
          <summary>{roomCode ? `Looking for ${roomCode}` : place?.name ?? building.shortName} / information</summary>
          <h2>{roomCode ? `Looking for ${roomCode}` : place?.name ?? building.shortName}</h2><p className="detail-building-name">{building.name}</p>
          {place && place.buildings.length > 1 && <div className="multiple-locations"><span>Available in two buildings</span>{place.buildings.map((id) => <button type="button" key={id} aria-pressed={selected === id} onClick={() => selectFeature(id, place.id)}>Building {id}</button>)}</div>}
          <div className="detail-actions"><button type="button" className="campus-primary" onClick={() => {
            if (travelMode === 'driving') changeView('walking')
            setFocus(building.id); setCameraKey((value) => value + 1)
          }}><Icon name="pin" /> {travelMode === 'driving' ? 'View building in Campus View' : 'Show on map'}</button>
            <button type="button" className="campus-secondary" onClick={() => void shareLocation()}>Copy link</button></div>
          {copyStatus && <p role="status" className="campus-notice">{copyStatus}</p>}
          {travelMode === 'walking' && <div className="building-services"><h3>In this building</h3><div>
            {buildingPlaces.filter((item) => item.id !== placeId).map((item) => <button type="button" key={item.id} onClick={() => selectFeature(building.id, item.id)}>{item.name}<Icon name="arrow" /></button>)}
            {buildingPlaces.filter((item) => item.id !== placeId).length === 0 && <p>No other services are listed in the source directory.</p>}
          </div></div>}
          {travelMode === 'driving' && <button type="button" className="parking-browse-action" onClick={() => { setQuery(''); setCategory('All places'); setSection('explore'); setResultsOpen(true) }}>Browse campus parking</button>}
          <p className="route-availability-note">{travelMode === 'driving'
            ? 'Use Road directions for Google Maps navigation to the campus. Check posted signs for final vehicle access and parking.'
            : 'Campus-wide walking and cross-floor routes are not verified. The F pilot stops in the corridor, not at a confirmed door.'}</p>
          </details>
          </details>
        </section>}
        {landmark && <section key={`${landmark.id}:${travelMode}`} className="campus-detail" aria-label="Selected destination">
          <button type="button" className="close-detail" aria-label="Close destination" onClick={() => { setSelected(null); setFocus(null) }}><Icon name="close" /></button>
          <div className="detail-kicker">{landmark.kind} / Source-marked</div>
          <h2>{landmark.name}</h2>
          <p className="detail-building-name">{landmark.description}</p>
          {!geographicLocation && <p className="route-availability-note">Source-only marker: its geographic location and access have not been verified. Do not use it as a GPS destination.</p>}
          <div className="detail-actions">{geographicLocation
            ? <button type="button" className="campus-primary" onClick={() => {
              if (landmark.kind === 'Parking') changeView(travelMode === 'walking' ? 'driving' : 'walking')
              setFocus(landmark.id); setCameraKey((value) => value + 1)
            }}><Icon name="pin" /> {landmark.kind === 'Parking' ? travelMode === 'walking' ? 'View parking in Street View' : 'Explore in Campus View' : 'Show on map'}</button>
            : <a className="campus-primary" href={campusSource.url} target="_blank" rel="noreferrer">View original map &amp; legend</a>}
            <button type="button" className="campus-secondary" onClick={() => void shareLocation()}>Copy link</button></div>
          {copyStatus && <p role="status" className="campus-notice">{copyStatus}</p>}
        </section>}
        {providerPlace && <section key={`${providerPlace.name}:${providerPlace.position.join(',')}:${travelMode}`} className="campus-detail" aria-label="Selected destination">
          <button type="button" className="close-detail" aria-label="Close destination" onClick={() => setProviderPlace(null)}><Icon name="close" /></button>
          <div className="detail-kicker">OpenStreetMap place</div>
          <h2>{providerPlace.name}</h2>
          <p className="detail-building-name">Provider map information. This place is not linked to a verified campus service record. Current opening hours and access are not verified.</p>
          {travelMode === 'walking' && <p className="room-search-note">This provider position is not registered to the original campus drawing. Use Street View to see its geographic location.</p>}
          <button type="button" className="campus-primary" onClick={() => {
            changeView('driving')
            setCameraKey((value) => value + 1)
          }}><Icon name="pin" /> {travelMode === 'walking' ? 'Show in Street View' : 'Show on map'}</button>
        </section>}
      </div>
    </main>
  </div></>
}
