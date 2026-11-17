import { useEffect, useRef, useState } from 'react'
import { Map, Marker, NavigationControl, LngLatBounds, LngLat as MapLngLat, setWorkerUrl, type GeoJSONSource, type LayerSpecification, type FilterSpecification } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { convertFilter } from '@maplibre/maplibre-gl-style-spec'
import type { FeatureCollection, MultiPolygon } from 'geojson'
import { accuracyRing, campusArea, campusBounds, clampToBounds, outsideCampus, type MapPlace } from './campusGeography'
import type { CampusFeatureId, CampusPlace } from './barrieCampus'
import { resolveCampusService, visibleMapPlaces, type CampusViewMode, type ProviderPlace } from './campusMapPresentation'
import { useCampusLocation } from './useCampusLocation'
import type { CampusReferenceData } from './campusReference'
import { loadCampusFloor } from './campusSourceRaster'
import { campusBuildingShells, type BuildingGeometry, type BuildingFloorView } from './interiors/campusBuildingModels'
import 'maplibre-gl/dist/maplibre-gl.css'

setWorkerUrl(workerUrl)

interface Props {
  footprints: FeatureCollection
  places: MapPlace[]
  parkingArea: MultiPolygon
  buildingPoiNames: string[]
  services: CampusPlace[]
  providerPlace: ProviderPlace | null
  onProviderSelect: (place: ProviderPlace) => void
  onTravelModeChange: (mode: CampusViewMode) => void
  selected: CampusFeatureId | null
  focus: CampusFeatureId | null
  resetKey: number
  onSelect: (id: CampusFeatureId, placeId?: string) => void
  travelMode: CampusViewMode
  sourceUrl: string
  reference: CampusReferenceData
  interior: BuildingGeometry | null
  floorView: BuildingFloorView
}

type MapMarker = { marker: Marker; place: MapPlace; button: HTMLButtonElement }

function campusPadding(map: Map): number {
  return Math.max(35, map.getContainer().clientWidth * .1)
}

function updateMarkerVisibility(map: Map, entries: MapMarker[], selected: CampusFeatureId | null, mode: CampusViewMode) {
  const occupied: Array<{ x: number; y: number; width: number; height: number }> = []
  const visible = new Set(visibleMapPlaces(entries.map((entry) => entry.place), mode, selected).map((place) => place.id))
  const ranked = [...entries].sort((a, b) => Number(b.place.id === selected) - Number(a.place.id === selected))
  for (const entry of ranked) {
    const active = entry.place.id === selected
    if (!visible.has(entry.place.id)) { entry.button.style.display = 'none'; continue }
    entry.button.setAttribute('aria-pressed', String(active))
    entry.button.classList.toggle('active', active)
    entry.button.classList.toggle('subdued', selected !== null && !active)
    entry.button.classList.toggle('compact', mode === 'driving' || map.getZoom() < 15.9)
    entry.button.style.display = 'grid'
    const { x, y } = map.project(entry.marker.getLngLat())
    let box = { x, y, width: entry.button.offsetWidth, height: entry.button.offsetHeight }
    const overlaps = () => occupied.some((other) => Math.abs(x - other.x) < (box.width + other.width) / 2 + 3
      && Math.abs(y - other.y) < (box.height + other.height) / 2 + 3)
    if (!active && overlaps()) {
      entry.button.classList.add('compact')
      box = { x, y, width: entry.button.offsetWidth, height: entry.button.offsetHeight }
    }
    const hidden = !active && overlaps()
    entry.button.style.display = hidden ? 'none' : 'grid'
    if (!hidden) occupied.push(box)
  }
}

export default function GeographicCampusMap({ footprints, places, parkingArea, buildingPoiNames, services, providerPlace, onProviderSelect, onTravelModeChange, selected, focus, resetKey, onSelect, travelMode, sourceUrl, reference, interior, floorView }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const instance = useRef<Map | null>(null)
  const loadedMap = useRef<Map | null>(null)
  const markers = useRef<MapMarker[]>([])
  const interiorId = travelMode === 'walking' ? interior?.features[0]?.properties.campusId ?? null : null
  const latest = useRef({ onSelect, onProviderSelect, selected, travelMode, interiorId })
  const providerLayers = useRef<LayerSpecification[]>([])
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [following, setFollowing] = useState(false)
  const [is3D, setIs3D] = useState(true)
  const [floorCanvas, setFloorCanvas] = useState<HTMLCanvasElement | null>(null)
  const [floorError, setFloorError] = useState('')
  const [floorAttempt, setFloorAttempt] = useState(0)
  const activeMode = useRef<CampusViewMode | null>(null)
  const streetCamera = useRef<{ center: [number, number]; zoom: number; bearing: number; pitch: number } | null>(null)
  const lastFocus = useRef({ focus, resetKey, mode: travelMode })
  const framedBuilding = useRef<{ id: string; resetKey: number } | null>(null)
  const location = useCampusLocation()

  useEffect(() => {
    if (travelMode !== 'walking' || floorCanvas) return
    let active = true
    loadCampusFloor().then((canvas) => { if (active) { setFloorCanvas(canvas); setFloorError('') } },
      (cause: unknown) => { if (active) setFloorError(cause instanceof Error ? cause.message : 'The original campus map could not load.') })
    return () => { active = false }
  }, [travelMode, floorCanvas, floorAttempt])

  useEffect(() => { latest.current = { onSelect, onProviderSelect, selected, travelMode, interiorId } }, [onSelect, onProviderSelect, selected, travelMode, interiorId])
  useEffect(() => {
    if (!container.current) return
    // oxlint-disable-next-line react/set-state-in-effect -- A recreated map must wait for its own load event.
    setReady(false)
    let map: Map
    try {
      map = new Map({
        container: container.current,
        style: 'https://tiles.openfreemap.org/styles/liberty',
        bounds: campusBounds,
        fitBoundsOptions: { padding: 35 },
        pitch: 0,
        maxPitch: 60,
        renderWorldCopies: false,
        attributionControl: { compact: true },
      })
    } catch (cause) {
      // oxlint-disable-next-line react/set-state-in-effect -- WebGL construction failure must be visible.
      setError(cause instanceof Error ? cause.message : 'The geographic map could not start.')
      return
    }
    instance.current = map
    loadedMap.current = null
    const timeout = setTimeout(() => setError('The online map is taking too long to load. Check your connection or open the source PDF.'), 25000)
    map.addControl(new NavigationControl({ visualizePitch: true }), 'top-right')
    map.on('error', () => setError('Some online map data could not load. Check your connection, retry, or open the source PDF.'))
    map.on('webglcontextlost', () => setError('The map display was interrupted. Retry or open the source PDF.'))
    map.on('dragstart', () => setFollowing(false))
    map.on('pitchend', () => setIs3D(map.getPitch() > 15))
    function updateMarkers() {
      const available = latest.current.travelMode === 'walking' ? reference.places : places
      const entries = markers.current.filter((entry) => available.some((place) => place.id === entry.place.id) && entry.place.id !== latest.current.interiorId)
      markers.current.filter((entry) => !entries.includes(entry)).forEach((entry) => { entry.button.style.display = 'none' })
      updateMarkerVisibility(map, entries, latest.current.selected, latest.current.travelMode)
    }
    map.on('load', () => {
      clearTimeout(timeout)
      providerLayers.current = map.getStyle().layers
      const firstBuilding = providerLayers.current.find((layer) => layer.type === 'fill-extrusion')?.id
      for (const layer of providerLayers.current) {
        if ('source-layer' in layer && layer['source-layer'] === 'poi') {
          const filter: FilterSpecification = ['all', convertFilter(layer.filter ?? true),
            ['!', ['all', ['within', parkingArea], ['==', ['get', 'class'], 'parking']]]]
          map.setFilter(layer.id, filter)
        }
      }
      map.addSource('campus-footprints', { type: 'geojson', data: footprints, attribution: '<a href="https://www.openstreetmap.org/copyright">Campus geometry © OpenStreetMap contributors</a>' })
      map.addLayer({
        id: 'campus-parking', type: 'fill', source: 'campus-footprints',
        filter: ['==', ['get', 'kind'], 'parking'],
        paint: { 'fill-color': '#5e91ac', 'fill-opacity': .3 },
      }, firstBuilding)
      map.addLayer({
        id: 'campus-building-footprints', type: 'fill', source: 'campus-footprints',
        filter: ['==', ['get', 'kind'], 'building'],
        paint: { 'fill-opacity': 0 },
      }, firstBuilding)
      map.addLayer({
        id: 'campus-building-boundaries', type: 'line', source: 'campus-footprints',
        filter: ['==', ['get', 'kind'], 'building'],
        paint: { 'line-color': ['get', 'color'], 'line-width': 3, 'line-opacity': .9 },
      })
      map.addLayer({
        id: 'campus-pois', type: 'symbol', source: 'openmaptiles', 'source-layer': 'poi', minzoom: 14,
        filter: ['all', ['has', 'name'], ['within', campusArea], ['!=', ['get', 'class'], 'parking'],
          ['!', ['in', ['get', 'name'], ['literal', buildingPoiNames]]]],
        layout: {
          'text-field': ['coalesce', ['get', 'name_en'], ['get', 'name']],
          'text-font': ['Noto Sans Regular'], 'text-size': 12, 'text-max-width': 12,
          'text-variable-anchor': ['top-right', 'top-left', 'bottom-right', 'bottom-left'],
          'text-radial-offset': 1,
          'symbol-sort-key': ['case', ['==', ['get', 'class'], 'cafe'], 0, ['coalesce', ['get', 'rank'], 100]],
        },
        paint: { 'text-color': '#704c29', 'text-halo-color': '#fff', 'text-halo-width': 2 },
      })
      map.addSource('campus-mask', { type: 'geojson', data: outsideCampus })
      map.addLayer({ id: 'campus-mask', type: 'fill', source: 'campus-mask', paint: { 'fill-color': '#edf1eb' } })
      map.addLayer({
        id: 'campus-selection', type: 'line', source: 'campus-footprints',
        filter: ['==', ['get', 'campusId'], latest.current.selected ?? ''],
        paint: { 'line-color': '#dc9a12', 'line-width': 4 },
      })
      const empty: FeatureCollection = { type: 'FeatureCollection', features: [] }
      map.addSource('provider-selection', { type: 'geojson', data: empty })
      map.addLayer({ id: 'provider-selection', type: 'circle', source: 'provider-selection', paint: { 'circle-color': '#246f59', 'circle-radius': 9, 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 } })
      map.addSource('user-location', { type: 'geojson', data: empty })
      map.addLayer({ id: 'location-accuracy', type: 'fill', source: 'user-location', filter: ['==', '$type', 'Polygon'], paint: { 'fill-color': '#1676e8', 'fill-opacity': .15 } })
      map.addLayer({ id: 'location-dot', type: 'circle', source: 'user-location', filter: ['==', '$type', 'Point'], paint: { 'circle-radius': 8, 'circle-color': '#1676e8', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 3 } })
      map.addLayer({ id: 'reference-background', type: 'background', paint: { 'background-color': '#e0e4e3' } })
      map.addSource('reference-footprints', { type: 'geojson', data: reference.footprints })
      map.addLayer({ id: 'reference-hit', type: 'fill', source: 'reference-footprints', paint: { 'fill-opacity': 0 } })
      map.addLayer({ id: 'reference-selection', type: 'line', source: 'reference-footprints',
        filter: ['==', ['get', 'campusId'], ''], paint: { 'line-color': '#d08b0c', 'line-width': 4 } })
      map.addSource('reference-buildings', { type: 'geojson', data: campusBuildingShells(reference) })
      map.addLayer({ id: 'reference-shells', type: 'fill-extrusion', source: 'reference-buildings',
        filter: ['==', ['get', 'kind'], 'shell'],
        paint: { 'fill-extrusion-color': '#a5a8a8', 'fill-extrusion-opacity': .7,
          'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'height'] } })
      map.addLayer({ id: 'reference-bands', type: 'fill-extrusion', source: 'reference-buildings',
        filter: ['==', ['get', 'kind'], 'band'],
        paint: { 'fill-extrusion-color': '#717c82', 'fill-extrusion-opacity': .65,
          'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'height'] } })
      map.addSource('reference-interior', { type: 'geojson', data: empty })
      map.addLayer({ id: 'reference-surfaces', type: 'fill-extrusion', source: 'reference-interior',
        filter: ['!=', ['get', 'kind'], 'wall'],
        paint: { 'fill-extrusion-color': ['case', ['==', ['get', 'kind'], 'surface'], '#edf0ef', '#b6bec1'],
          'fill-extrusion-opacity': .78, 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'height'] } })
      map.addLayer({ id: 'reference-walls', type: 'fill-extrusion', source: 'reference-interior',
        filter: ['==', ['get', 'kind'], 'wall'],
        paint: { 'fill-extrusion-color': '#77838a', 'fill-extrusion-opacity': .8,
          'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'height'] } })
      const allPlaces = [...places, ...reference.places.filter((place) => !places.some((item) => item.id === place.id))]
      markers.current = allPlaces.map((place) => {
        const button = document.createElement('button')
        button.type = 'button'
        button.className = `geo-marker ${place.kind}`
        const code = document.createElement('span')
        code.textContent = place.label
        const title = document.createElement('span')
        title.className = 'geo-marker-title'
        title.textContent = place.subtitle ?? place.name
        button.append(code, title)
        button.setAttribute('aria-label', place.kind === 'building' ? `${place.label}: ${place.name}` : place.name)
        button.title = place.name
        button.style.display = 'none'
        button.addEventListener('click', () => latest.current.onSelect(place.id))
        const marker = new Marker({ element: button }).setLngLat(place.position).addTo(map)
        return { marker, place, button }
      })
      map.on('move', updateMarkers)
      map.on('idle', updateMarkers)
      updateMarkers()
      const nativePoiIds = providerLayers.current.filter((layer) => 'source-layer' in layer && layer['source-layer'] === 'poi').map((layer) => layer.id)
      const poiIds = ['campus-pois', ...nativePoiIds]
      map.on('click', (event) => {
        if (latest.current.travelMode === 'walking') {
          const hit = map.queryRenderedFeatures(event.point, { layers: ['reference-walls', 'reference-surfaces', 'reference-shells', 'reference-hit'] })[0]
          const place = reference.places.find((item) => item.id === hit?.properties.campusId)
          if (place) latest.current.onSelect(place.id)
          return
        }
        const poi = map.queryRenderedFeatures(event.point, { layers: nativePoiIds })
          .find((feature) => typeof feature.properties.name === 'string')
        if (poi && poi.geometry.type === 'Point') {
          const position: [number, number] = [poi.geometry.coordinates[0], poi.geometry.coordinates[1]]
          const buildingIds = map.queryRenderedFeatures(map.project(position), { layers: ['campus-building-footprints'] })
            .map((feature) => String(feature.properties.campusId))
          const match = resolveCampusService(poi.properties.name, buildingIds, services)
          const building = places.find((place) => buildingIds.includes(place.id) && place.providerNames?.includes(poi.properties.name))
          if (match) latest.current.onSelect(match.buildingId, match.placeId)
          else if (building) latest.current.onSelect(building.id)
          else latest.current.onProviderSelect({ name: poi.properties.name, position })
          return
        }
        const hit = map.queryRenderedFeatures(event.point, { layers: ['campus-parking'] })[0]
        const place = places.find((item) => item.id === hit?.properties.campusId)
        if (place) latest.current.onSelect(place.id)
      })
      for (const layer of [...poiIds, 'campus-building-footprints', 'campus-parking', 'reference-hit', 'reference-shells', 'reference-walls', 'reference-surfaces']) {
        map.on('mouseenter', layer, () => {
          if (layer !== 'campus-building-footprints' || latest.current.travelMode === 'walking') map.getCanvas().style.cursor = 'pointer'
        })
        map.on('mouseleave', layer, () => { map.getCanvas().style.cursor = '' })
      }
      loadedMap.current = map
      activeMode.current = null
      setReady(true)
    })
    const observer = new ResizeObserver(() => map.resize())
    observer.observe(container.current)
    return () => {
      clearTimeout(timeout)
      observer.disconnect()
      markers.current.forEach(({ marker }) => marker.remove())
      markers.current = []
      loadedMap.current = null
      instance.current = null
      map.remove()
    }
  }, [footprints, places, parkingArea, buildingPoiNames, services, attempt, reference])

  useEffect(() => {
    const map = instance.current
    if (!map || !ready || loadedMap.current !== map || !floorCanvas || map.getSource('reference-floor')) return
    map.addSource('reference-floor', { type: 'canvas', canvas: floorCanvas, coordinates: reference.corners, animate: false })
    map.addLayer({ id: 'reference-floor', type: 'raster', source: 'reference-floor',
      layout: { visibility: travelMode === 'walking' ? 'visible' : 'none' },
      paint: { 'raster-fade-duration': 0 } }, 'reference-hit')
  }, [floorCanvas, ready, reference, travelMode])

  useEffect(() => {
    const map = instance.current
    if (!map || !ready || loadedMap.current !== map) return
    const walking = travelMode === 'walking'
    const selection = places.find((place) => place.id === selected)
    map.setFilter('campus-selection', ['==', ['get', 'campusId'], walking || selection?.kind === 'parking' ? selected ?? '' : ''])
    map.setFilter('campus-parking', walking
      ? ['all', ['==', ['get', 'kind'], 'parking'], ['==', ['get', 'campusId'], selected ?? '']]
      : ['==', ['get', 'kind'], 'parking'])
    for (const layer of providerLayers.current) {
      map.setLayoutProperty(layer.id, 'visibility', walking ? 'none' : layer.layout?.visibility ?? 'visible')
    }
    for (const id of ['campus-mask', 'campus-pois', 'campus-building-boundaries']) map.setLayoutProperty(id, 'visibility', 'none')
    for (const id of ['reference-background', 'reference-hit', 'reference-selection', 'reference-floor', 'reference-shells', 'reference-bands', 'reference-surfaces', 'reference-walls']) {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', walking ? 'visible' : 'none')
    }
    for (const id of ['campus-parking', 'campus-building-footprints', 'campus-selection', 'provider-selection', 'location-dot', 'location-accuracy']) {
      map.setLayoutProperty(id, 'visibility', walking ? 'none' : 'visible')
    }
    map.setFilter('reference-selection', ['==', ['get', 'campusId'], selected ?? ''])
    for (const entry of markers.current) {
      const source = (walking ? reference.places : places).find((place) => place.id === entry.place.id)
      if (source && entry.place.id !== interiorId) entry.marker.setLngLat(source.position)
      else entry.button.style.setProperty('display', 'none')
    }
    updateMarkerVisibility(map, markers.current.filter((entry) => entry.place.id !== interiorId && (walking ? reference.places : places).some((place) => place.id === entry.place.id)), selected, travelMode)
  }, [selected, ready, travelMode, places, reference, interiorId])

  useEffect(() => {
    const map = instance.current
    if (!map || !ready || loadedMap.current !== map) return
    map.setTransformCameraUpdate(null)
    if (activeMode.current !== travelMode) {
      if (travelMode === 'walking') {
        streetCamera.current = { center: map.getCenter().toArray(), zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() }
        const camera = map.cameraForBounds(reference.mapBounds, { padding: 35 })
        if (camera) map.jumpTo({ ...camera, pitch: 50, bearing: 0 })
      } else if (streetCamera.current) map.jumpTo(streetCamera.current)
      activeMode.current = travelMode
    }
    const constrainCampus = () => {
      map.setTransformCameraUpdate(null)
      if (travelMode !== 'walking') return
      const overview = map.cameraForBounds(reference.bounds, { padding: 35 })
      if (!overview || overview.zoom === undefined) {
        setError('The original campus map could not be fitted to this screen.')
        return
      }
      const minZoom = overview.zoom
      map.setTransformCameraUpdate((next) => ({
        center: new MapLngLat(...clampToBounds([next.center.lng, next.center.lat], reference.bounds)),
        zoom: Math.max(next.zoom, minZoom),
      }))
    }
    constrainCampus()
    map.on('resize', constrainCampus)
    return () => { map.off('resize', constrainCampus); map.setTransformCameraUpdate(null) }
  }, [ready, travelMode, reference])

  useEffect(() => {
    const map = instance.current
    if (!map || !ready || loadedMap.current !== map) return
    const changed = lastFocus.current.focus !== focus || lastFocus.current.resetKey !== resetKey
    const restoredStreet = lastFocus.current.mode !== travelMode && travelMode === 'driving' && !changed && !focus && !providerPlace
    if (changed) setFollowing(false)
    lastFocus.current = { focus, resetKey, mode: travelMode }
    if (restoredStreet) return
    const walking = travelMode === 'walking'
    const place = walking ? reference.places.find((item) => item.id === focus) : providerPlace ?? places.find((item) => item.id === focus)
    const mobileHome = !walking && map.getContainer().clientWidth < 680 ? places.find((item) => item.id === 'C') : undefined
    if (place) map.easeTo({
      center: place.position, zoom: walking ? 18.5 : 17.5, duration: 500,
      offset: [0, map.getContainer().clientWidth < 680 ? -Math.min(map.getContainer().clientHeight * .2, 170) : 0],
    })
    else if (mobileHome) map.easeTo({ center: mobileHome.position, zoom: 16.2, duration: 500 })
    else map.fitBounds(walking ? reference.mapBounds : campusBounds, { padding: walking ? 35 : campusPadding(map), duration: 500, bearing: 0, pitch: walking ? 50 : 0 })
    map.getSource<GeoJSONSource>('provider-selection')?.setData({ type: 'FeatureCollection', features: providerPlace
      ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: providerPlace.position } }] : [] })
  }, [focus, resetKey, ready, places, providerPlace, travelMode, reference])

  useEffect(() => {
    const map = instance.current
    if (!map || !ready || loadedMap.current !== map) return
    const shown = travelMode === 'walking' ? interior : null
    const id = shown?.features[0]?.properties.campusId ?? ''
    map.getSource<GeoJSONSource>('reference-interior')?.setData(shown ?? { type: 'FeatureCollection', features: [] })
    for (const [layer, kind] of [['reference-shells', 'shell'], ['reference-bands', 'band']]) {
      map.setFilter(layer, ['all', ['==', ['get', 'kind'], kind], ['!=', ['get', 'campusId'], id]])
    }
    map.setPaintProperty('reference-surfaces', 'fill-extrusion-opacity', floorView === 'all' ? .42 : .94)
    map.setPaintProperty('reference-walls', 'fill-extrusion-opacity', floorView === 'all' ? .65 : .86)
    if (!shown || !id) { framedBuilding.current = null; return }
    if (framedBuilding.current?.id === id && framedBuilding.current.resetKey === resetKey) return
    framedBuilding.current = { id, resetKey }
    const bounds = new LngLatBounds()
    for (const feature of shown.features) for (const point of feature.geometry.coordinates[0]) bounds.extend([point[0], point[1]])
    const phone = window.matchMedia('(max-width: 680px)').matches
    const height = map.getContainer().clientHeight
    map.fitBounds(bounds, { padding: phone ? { top: Math.min(180, height * .26), bottom: Math.min(410, height * .55), left: 38, right: 38 }
      : { top: 120, bottom: 160, left: 60, right: Math.min(360, map.getContainer().clientWidth * .55) }, maxZoom: 21, pitch: 52, duration: 650 })
  }, [interior, floorView, ready, travelMode, resetKey])

  useEffect(() => {
    const map = instance.current
    if (!map || !ready || loadedMap.current !== map) return
    const fix = location.fix
    const data: FeatureCollection = { type: 'FeatureCollection', features: fix ? [
      { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [accuracyRing(fix)] } },
      { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [fix.longitude, fix.latitude] } },
    ] : [] }
    map.getSource<GeoJSONSource>('user-location')?.setData(data)
    if (fix && following && travelMode === 'driving') map.easeTo({ center: [fix.longitude, fix.latitude], zoom: Math.max(map.getZoom(), 16.5), duration: 700 })
  }, [location.fix, following, ready, travelMode])

  return <div className="geographic-map">
    <div ref={container} className="geographic-canvas" aria-label={travelMode === 'walking' ? 'Original campus map' : 'Geographic campus map'} />
    {!ready && !error && <div className="geo-message" role="status">Loading the real-world campus map...</div>}
    {error && <div className="geo-message" role="alert"><p>{error}</p>
      <button type="button" onClick={() => { setReady(false); setError(''); setAttempt((value) => value + 1) }}>Retry map</button>
      <a href={sourceUrl} target="_blank" rel="noreferrer">Open source PDF</a>
    </div>}
    {travelMode === 'walking' && !floorCanvas && <div className="geo-message" role={floorError ? 'alert' : 'status'}>
      <p>{floorError || 'Preparing the original campus map...'}</p>
      {floorError && <><button type="button" onClick={() => setFloorAttempt((value) => value + 1)}>Retry original map</button>
        <a href={sourceUrl} target="_blank" rel="noreferrer">Open source PDF</a></>}
    </div>}
    <div className="geo-location-controls">
      {travelMode === 'walking' && <>
        <button type="button" aria-label="3D buildings" aria-pressed={is3D} disabled={!ready} onClick={() => instance.current?.easeTo({ pitch: is3D ? 0 : 52, duration: 400 })}>{is3D ? 'Top view' : '3D view'}</button>
        <button type="button" disabled={!ready} onClick={() => instance.current?.fitBounds(reference.mapBounds, { padding: 45, bearing: 0, pitch: 50 })}>Campus overview</button>
      </>}
      <button type="button" className="geo-locate" disabled={!ready || location.status === 'locating'} aria-pressed={following && location.status === 'tracking' && travelMode === 'driving'} onClick={() => {
        if (travelMode === 'walking') onTravelModeChange('driving')
        setFollowing(true)
        if (!location.fix) location.start()
      }}>{travelMode === 'walking' ? 'Location in Street View' : location.status === 'locating' ? 'Finding location...' : following && location.fix ? 'Following you' : location.fix ? 'Recenter on me' : 'Use my location'}</button>
      {(location.status === 'locating' || location.status === 'tracking') && <button type="button" onClick={() => { location.stop(); setFollowing(false) }}>Stop location</button>}
      <button type="button" onClick={() => {
        setFollowing(false)
        const map = instance.current
        if (map) map.fitBounds(travelMode === 'walking' ? reference.bounds : campusBounds, { padding: 35, bearing: 0, pitch: 0 })
      }}>{travelMode === 'walking' ? 'Full map & legend' : 'Show campus'}</button>
    </div>
    <div className="geo-location-status" role={location.error ? 'alert' : 'status'}>
      {location.error || (travelMode === 'walking' ? `Original campus map. ${location.status === 'tracking' ? 'GPS tracking continues in Street View; no GPS dot on this schematic.' : 'Select a building to explore inside.'}`
        : location.fix ? `Location accuracy: +/- ${Math.round(location.fix.accuracy)} m${location.fix.accuracy > 50 ? ' - weak signal; do not rely on it near entrances.' : '. Outdoor positioning only.'}`
        : travelMode === 'driving' ? 'Parking & arrival. Driving directions unavailable.'
          : 'Buildings & services. Walking directions unavailable.')}
    </div>
  </div>
}
