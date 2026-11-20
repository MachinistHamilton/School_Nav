import { useEffect, useRef, useState } from 'react'
import { Map, Marker, NavigationControl, LngLatBounds, LngLat as MapLngLat, setWorkerUrl, addProtocol, type ExpressionSpecification, type GeoJSONSource, type LayerSpecification, type FilterSpecification } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { convertFilter } from '@maplibre/maplibre-gl-style-spec'
import type { FeatureCollection, MultiPolygon } from 'geojson'
import { arrivalOverview, campusArea, campusPanBounds, clampToBounds, outsideCampus, type MapPlace } from './campusGeography'
import { barrieBuildings, type CampusFeatureId, type CampusPlace } from './barrieCampus'
import { resolveCampusService, type ProviderPlace } from './campusMapPresentation'
import { campusReference, type CampusReferenceData } from './campusReference'
import { campusTileRequest, loadCampusBuildingTile } from './campusBuildingTiles'
import { campusBuildingShells, floorElevation, type BuildingGeometry, type BuildingFloorView } from './interiors/campusBuildingModels'
import { campusFloorPoint, routeStripes, type CampusCamera, type CampusGuidance } from './interiors/campusGuidance'
import { allPlanRooms, type InteriorFloor, type PlanRoom } from './interiors/interiorPlans'
import { fSimpleFloor } from './interiors/fSimpleFloor'
import 'maplibre-gl/dist/maplibre-gl.css'

setWorkerUrl(workerUrl)
addProtocol('campus-buildings', (request, controller) => loadCampusBuildingTile(request.url, controller.signal, request.headers, request.credentials))

interface Props {
  footprints: FeatureCollection
  places: MapPlace[]
  parkingArea: MultiPolygon
  buildingPoiNames: string[]
  services: CampusPlace[]
  providerPlace: ProviderPlace | null
  onProviderSelect: (place: ProviderPlace) => void
  selected: CampusFeatureId | null
  focus: CampusFeatureId | null
  resetKey: number
  onSelect: (id: CampusFeatureId, placeId?: string) => void
  sourceUrl: string
  reference: CampusReferenceData
  interior: BuildingGeometry | null
  floorView: BuildingFloorView
  floorLabels: InteriorFloor['labels']
  insets: { top: number; bottom: number; left: number; right: number }
  campusCamera: CampusCamera
  cameraSnap: number
  room?: PlanRoom
  guidance: CampusGuidance | null
  onRoomSelect: (code: string) => void
  selectedService?: CampusPlace
  // Review mode: points drawn over the floor, and every map click goes to onClick instead of selecting.
  review?: { points: ReviewPoint[]; lines?: ReviewLine[]; onClick: (position: [number, number]) => void }
}

// Sidewalks the admin drew (or is drawing), and mapped ones marked hidden.
export interface ReviewLine { coords: [number, number][]; kind: 'admin' | 'steps' | 'pending' | 'hidden'; verified?: boolean }

export interface ReviewPoint {
  id: string
  position: [number, number]
  kind: 'door' | 'entrance' | 'stair' | 'lift'
  verified: boolean
  guessed: boolean
  selected: boolean
}

type MapMarker = { marker: Marker; place: MapPlace; button: HTMLButtonElement }

// Solid until `progress`, transparent after it, so the line can be revealed along its length.
function routeGradient(color: string, progress: number): ExpressionSpecification {
  if (progress >= 0.998) return ['interpolate', ['linear'], ['line-progress'], 0, color, 1, color]
  const edge = Math.max(progress, 0.001)
  const clear = color === '#ffffff' ? 'rgba(255,255,255,0)' : 'rgba(22,130,81,0)'
  return ['interpolate', ['linear'], ['line-progress'], 0, color, edge, color, edge + 0.002, clear, 1, clear]
}

function updateMarkerVisibility(map: Map, entries: MapMarker[], selected: CampusFeatureId | null) {
  const occupied: Array<{ x: number; y: number; width: number; height: number }> = []
  // The chosen place wins any overlap, then buildings, then parking lots.
  const rank = (entry: MapMarker) => entry.place.id === selected ? 0 : entry.place.kind === 'building' ? 1 : 2
  const ranked = [...entries].sort((a, b) => rank(a) - rank(b))
  for (const entry of ranked) {
    const active = entry.place.id === selected
    entry.button.setAttribute('aria-pressed', String(active))
    entry.button.classList.toggle('active', active)
    entry.button.classList.toggle('subdued', selected !== null && !active)
    entry.button.classList.toggle('compact', entry.place.kind === 'parking' || map.getZoom() < 15.9)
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

export default function GeographicCampusMap({ footprints, places, parkingArea, buildingPoiNames, services, providerPlace, onProviderSelect, selected, focus, resetKey, onSelect, sourceUrl, reference, interior, floorView, floorLabels, insets, campusCamera, cameraSnap, room, guidance, onRoomSelect, selectedService, review }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const instance = useRef<Map | null>(null)
  const loadedMap = useRef<Map | null>(null)
  const markers = useRef<MapMarker[]>([])
  const interiorId = interior?.features[0]?.properties.campusId ?? null
  const latest = useRef({ onSelect, onProviderSelect, onRoomSelect, selected, interiorId, reference, review })
  const providerLayers = useRef<LayerSpecification[]>([])
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const activeMode = useRef<'geographic' | 'schematic' | null>(null)
  const streetCamera = useRef<{ center: [number, number]; zoom: number; bearing: number; pitch: number } | null>(null)
  const idleKey = useRef('')

  useEffect(() => { latest.current = { onSelect, onProviderSelect, onRoomSelect, selected, interiorId, reference, review } }, [onSelect, onProviderSelect, onRoomSelect, selected, interiorId, reference, review])
  useEffect(() => {
    if (!container.current) return
    // oxlint-disable-next-line react/set-state-in-effect -- A recreated map must wait for its own load event.
    setReady(false)
    let map: Map
    try {
      map = new Map({
        container: container.current,
        style: 'https://tiles.openfreemap.org/styles/liberty',
        ...arrivalOverview,
        maxPitch: 60,
        renderWorldCopies: false,
        attributionControl: { compact: true },
        transformRequest: (url, type) => ({ url: type === 'Tile' ? campusTileRequest(url) : url }),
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
    function updateMarkers() {
      const available = latest.current.reference.places
      for (const entry of markers.current) {
        const title = entry.button.querySelector('.geo-marker-title')
        const directory = services.filter((service) => service.buildings.some((id) => id === entry.place.id))
        const featured = directory.find((service) => service.id === 'tim-hortons' || service.id === 'library') ?? directory[0]
        if (title) title.textContent = featured
          ? `${featured.name}${directory.length > 1 ? ` +${directory.length - 1} places` : ''}` : entry.place.subtitle ?? entry.place.name
      }
      const entries = markers.current.filter((entry) => !latest.current.interiorId && available.some((place) => place.id === entry.place.id))
      markers.current.filter((entry) => !entries.includes(entry)).forEach((entry) => { entry.button.style.display = 'none' })
      updateMarkerVisibility(map, entries, latest.current.selected)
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
        paint: { 'line-color': '#168251', 'line-width': 4 },
      })
      const empty: FeatureCollection = { type: 'FeatureCollection', features: [] }
      map.addSource('provider-selection', { type: 'geojson', data: empty })
      map.addLayer({ id: 'provider-selection', type: 'circle', source: 'provider-selection', paint: { 'circle-color': '#246f59', 'circle-radius': 9, 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 } })
      map.addLayer({ id: 'reference-background', type: 'background', paint: { 'background-color': '#e0e4e3' } })
      map.addSource('reference-footprints', { type: 'geojson', data: latest.current.reference.footprints })
      map.addLayer({ id: 'reference-hit', type: 'fill', source: 'reference-footprints', paint: { 'fill-opacity': 0 } })
      map.addLayer({ id: 'reference-selection', type: 'line', source: 'reference-footprints',
        filter: ['==', ['get', 'campusId'], ''], paint: { 'line-color': '#168251', 'line-width': 4 } })
      map.addSource('reference-buildings', { type: 'geojson', data: campusBuildingShells(latest.current.reference) })
      map.addLayer({ id: 'reference-shells', type: 'fill-extrusion', source: 'reference-buildings',
        minzoom: 14,
        filter: ['==', ['get', 'kind'], 'shell'],
        paint: { 'fill-extrusion-color': '#a5a8a8', 'fill-extrusion-opacity': .7,
          'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'height'] } })
      map.addLayer({ id: 'reference-bands', type: 'fill-extrusion', source: 'reference-buildings',
        minzoom: 14,
        filter: ['==', ['get', 'kind'], 'band'],
        paint: { 'fill-extrusion-color': '#717c82', 'fill-extrusion-opacity': .65,
          'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'height'] } })
      map.addSource('reference-interior', { type: 'geojson', data: empty })
      map.addLayer({ id: 'reference-surfaces', type: 'fill-extrusion', source: 'reference-interior',
        filter: ['!=', ['get', 'kind'], 'wall'],
        paint: { 'fill-extrusion-color': ['case', ['==', ['get', 'kind'], 'surface'], '#faf8f1', ['==', ['get', 'kind'], 'stair'], '#e4d3a8',
          ['==', ['get', 'kind'], 'lift'], '#8da0a8', '#d6e3e7'],
          'fill-extrusion-opacity': 1, 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'height'] } })
      map.addLayer({ id: 'reference-walls', type: 'fill-extrusion', source: 'reference-interior',
        filter: ['==', ['get', 'kind'], 'wall'],
        paint: { 'fill-extrusion-color': '#6d818b', 'fill-extrusion-opacity': 1,
          'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'height'] } })
      map.addSource('reference-floor-route', { type: 'geojson', data: empty })
      map.addLayer({ id: 'reference-floor-route', type: 'fill-extrusion', source: 'reference-floor-route',
        paint: { 'fill-extrusion-color': '#168251', 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'height'] } })
      // Same calculated path as the floor stripe; it stays readable when zoomed out and fades as the stripe widens.
      // A gradient (not a plain colour) lets the route draw itself from start to finish.
      map.addSource('reference-route-line', { type: 'geojson', data: empty, lineMetrics: true })
      for (const [id, color, width] of [['reference-route-casing', '#ffffff', 3], ['reference-route-line', '#168251', 0]] as const) {
        map.addLayer({ id, type: 'line', source: 'reference-route-line', layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-gradient': routeGradient(color, 1), 'line-width': ['interpolate', ['linear'], ['zoom'],
            14, 3 + width, 17, 6 + width, 18.8, 7 + width, 19.4, 0] } })
      }
      // Review mode: one circle per door, entrance, stair or lift. Green ring = checked on site, red = a guessed door.
      map.addSource('review-lines', { type: 'geojson', data: empty })
      map.addLayer({ id: 'review-lines', type: 'line', source: 'review-lines', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: {
        'line-width': ['match', ['get', 'kind'], 'pending', 4, 'hidden', 5, 3.5],
        'line-color': ['match', ['get', 'kind'], 'hidden', '#dc2626', 'pending', '#2563eb', 'steps', '#9333ea', ['case', ['get', 'verified'], '#16a34a', '#f97316']],
        'line-dasharray': ['match', ['get', 'kind'], 'hidden', ['literal', [1.5, 1.5]], 'pending', ['literal', [2, 1]], ['literal', [1, 0]]] } })
      map.addSource('review-points', { type: 'geojson', data: empty })
      map.addLayer({ id: 'review-points', type: 'circle', source: 'review-points', paint: {
        'circle-radius': ['case', ['get', 'selected'], 10, 6.5],
        'circle-color': ['match', ['get', 'kind'], 'door', '#2563eb', 'entrance', '#d97706', 'stair', '#7c3aed', '#0f766e'],
        'circle-stroke-width': ['case', ['get', 'selected'], 4, 2.5],
        'circle-stroke-color': ['case', ['get', 'selected'], '#111827', ['get', 'verified'], '#16a34a', ['get', 'guessed'], '#dc2626', '#ffffff'] } })
      const allPlaces = [...places, ...campusReference.places.filter((place) => !places.some((item) => item.id === place.id))]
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
        if (latest.current.review) { latest.current.review.onClick([event.lngLat.lng, event.lngLat.lat]); return }
        const interiorHit = map.queryRenderedFeatures(event.point, { layers: ['reference-walls', 'reference-surfaces', 'reference-shells', 'reference-hit'] })[0]
        if (typeof interiorHit?.properties.roomCode === 'string') {
          latest.current.onRoomSelect(interiorHit.properties.roomCode)
          return
        }
        const interiorPlace = latest.current.reference.places.find((item) => item.id === interiorHit?.properties.campusId)
        if (interiorPlace) {
          if (interiorPlace.id !== latest.current.interiorId) latest.current.onSelect(interiorPlace.id)
          return
        }
        if (!latest.current.reference.geographic) return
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
        const hit = map.queryRenderedFeatures(event.point, { layers: ['campus-parking', 'campus-building-footprints'] })[0]
        const place = places.find((item) => item.id === hit?.properties.campusId)
        if (place) latest.current.onSelect(place.id)
      })
      for (const layer of [...poiIds, 'campus-building-footprints', 'campus-parking', 'reference-hit', 'reference-shells', 'reference-walls', 'reference-surfaces']) {
        map.on('mouseenter', layer, () => { map.getCanvas().style.cursor = 'pointer' })
        map.on('mouseleave', layer, () => { map.getCanvas().style.cursor = '' })
      }
      loadedMap.current = map
      // A small map starts with the credits folded away behind the (i) button; they still open on tap.
      if (container.current && container.current.clientWidth < 680) {
        const credits = container.current.querySelector('.maplibregl-ctrl-attrib')
        credits?.classList.remove('maplibregl-compact-show')
        credits?.removeAttribute('open')
      }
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
  }, [footprints, places, parkingArea, buildingPoiNames, services, attempt])

  useEffect(() => {
    const map = instance.current
    if (!map || !ready || loadedMap.current !== map) return
    const schematic = !reference.geographic
    map.getSource<GeoJSONSource>('reference-footprints')?.setData(reference.footprints)
    map.getSource<GeoJSONSource>('reference-buildings')?.setData(campusBuildingShells(reference))
    const selection = places.find((place) => place.id === selected)
    // Outline whatever is chosen on the real map: a lot or any building (F has its own outline).
    map.setFilter('campus-selection', ['==', ['get', 'campusId'], selection && selection.id !== 'F' ? selected ?? '' : ''])
    map.setFilter('campus-parking', ['==', ['get', 'kind'], 'parking'])
    for (const layer of providerLayers.current) {
      map.setLayoutProperty(layer.id, 'visibility', schematic ? 'none' : layer.layout?.visibility ?? 'visible')
    }
    for (const id of ['campus-mask', 'campus-pois', 'campus-building-boundaries']) map.setLayoutProperty(id, 'visibility', 'none')
    map.setLayoutProperty('reference-background', 'visibility', schematic ? 'visible' : 'none')
    for (const id of ['reference-hit', 'reference-selection', 'reference-shells', 'reference-bands', 'reference-surfaces', 'reference-walls',
      'reference-floor-route', 'reference-route-casing', 'reference-route-line']) {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'visible')
    }
    for (const id of ['campus-parking', 'campus-building-footprints', 'campus-selection', 'provider-selection']) {
      map.setLayoutProperty(id, 'visibility', schematic ? 'none' : 'visible')
    }
    map.setFilter('reference-selection', ['==', ['get', 'campusId'], interiorId ? '' : selected ?? ''])
    for (const entry of markers.current) {
      const source = reference.places.find((place) => place.id === entry.place.id)
      if (source && !interiorId) entry.marker.setLngLat(source.position)
      else entry.button.style.setProperty('display', 'none')
    }
    updateMarkerVisibility(map, markers.current.filter((entry) => !interiorId && reference.places.some((place) => place.id === entry.place.id)), selected)
  }, [selected, ready, places, reference, interiorId])

  useEffect(() => {
    const map = instance.current
    if (!map || !ready || loadedMap.current !== map) return
    map.setTransformCameraUpdate(null)
    const mode = reference.geographic ? 'geographic' : 'schematic'
    map.setMaxZoom(24)
    if (activeMode.current !== mode) {
      map.setMaxBounds(null)
      map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 })
      if (mode === 'schematic') {
        streetCamera.current = { center: map.getCenter().toArray(), zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() }
        const camera = map.cameraForBounds(reference.mapBounds, { padding: 35 })
        if (camera) map.jumpTo({ ...camera, pitch: 0, bearing: 0 })
      } else if (streetCamera.current) map.jumpTo(streetCamera.current)
      activeMode.current = mode
    }
    // Only the campus and a margin are available; the schematic previews sit elsewhere and keep their own limits.
    map.setMaxBounds(mode === 'geographic' ? campusPanBounds : null)
    const constrainCampus = () => {
      map.setTransformCameraUpdate(null)
      if (mode !== 'schematic') return
      const overview = map.cameraForBounds(reference.mapBounds, { padding: 75 })
      if (!overview || overview.zoom === undefined) {
        setError('The campus buildings could not be fitted to this screen.')
        return
      }
      const minZoom = overview.zoom
      map.setTransformCameraUpdate((next) => ({
        center: new MapLngLat(...clampToBounds([next.center.lng, next.center.lat], reference.mapBounds)),
        zoom: Math.max(next.zoom, minZoom),
      }))
    }
    constrainCampus()
    map.on('resize', constrainCampus)
    return () => { map.off('resize', constrainCampus); map.setTransformCameraUpdate(null) }
  }, [ready, reference])

  useEffect(() => {
    const map = instance.current
    if (!map || !ready || loadedMap.current !== map) return
    const place = reference.places.find((item) => item.id === focus)
    if (place) map.easeTo({
      center: place.position, zoom: 18.5, duration: 500,
      offset: [0, map.getContainer().clientWidth < 680 ? -Math.min(map.getContainer().clientHeight * .2, 170) : 0],
    })
    else if (providerPlace) map.easeTo({ center: providerPlace.position, zoom: 18, duration: 500 })
    else if (reference.geographic) map.easeTo({ ...arrivalOverview, duration: 500 })
    else map.fitBounds(reference.mapBounds, { padding: 35, duration: 500, bearing: 0, pitch: 0 })
    map.getSource<GeoJSONSource>('provider-selection')?.setData({ type: 'FeatureCollection', features: providerPlace
      ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: providerPlace.position } }] : [] })
  }, [focus, resetKey, ready, providerPlace, reference])

  useEffect(() => {
    const map = instance.current
    if (!map || !ready || loadedMap.current !== map) return
    const shown = interior
    const id = shown?.features[0]?.properties.campusId ?? ''
    map.getSource<GeoJSONSource>('reference-interior')?.setData(shown ?? { type: 'FeatureCollection', features: [] })
    for (const [layer, kind] of [['reference-shells', 'shell'], ['reference-bands', 'band']]) {
      map.setFilter(layer, ['all', ['==', ['get', 'kind'], kind], ['!=', ['get', 'campusId'], id]])
    }
  }, [interior, floorView, ready, resetKey])

  useEffect(() => {
    const map = instance.current
    if (!map || !ready || loadedMap.current !== map) return
    const activeRoom = interior && typeof floorView === 'number' && room?.level === floorView ? room : undefined
    map.setPaintProperty('reference-surfaces', 'fill-extrusion-color', ['case',
      ['==', ['get', 'roomCode'], activeRoom?.code ?? ''], '#edbe64',
      ['==', ['get', 'kind'], 'threshold'], '#a8b7ae',
      ['==', ['get', 'kind'], 'stair'], '#e4d3a8',
      ['==', ['get', 'kind'], 'lift'], '#8da0a8',
      ['==', ['get', 'kind'], 'surface'], '#faf8f1', '#d6e3e7'])
    const shown = reference.geographic ? guidance : null
    const stripes = shown && interior && typeof floorView === 'number' ? routeStripes(shown.points, shown.levels, floorView) : []
    map.getSource<GeoJSONSource>('reference-floor-route')?.setData({ type: 'FeatureCollection', features: stripes.map((ring) => ({
      type: 'Feature', properties: { base: Math.max(0, floorElevation(floorView as number)) + .4, height: Math.max(0, floorElevation(floorView as number)) + .44 },
      geometry: { type: 'Polygon', coordinates: [ring] } })) })
    map.getSource<GeoJSONSource>('reference-route-line')?.setData({ type: 'FeatureCollection', features: shown
      ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: shown.points } }] : [] })
  }, [interior, room, guidance, floorView, ready, reference.geographic])

  const reviewPoints = review?.points
  useEffect(() => {
    const map = instance.current
    if (!map || !ready || loadedMap.current !== map) return
    map.getSource<GeoJSONSource>('review-points')?.setData({ type: 'FeatureCollection', features: (reviewPoints ?? []).map((point) => ({
      type: 'Feature', properties: { kind: point.kind, verified: point.verified, guessed: point.guessed, selected: point.selected },
      geometry: { type: 'Point', coordinates: point.position } })) })
  }, [reviewPoints, ready])

  const reviewLines = review?.lines
  useEffect(() => {
    const map = instance.current
    if (!map || !ready || loadedMap.current !== map) return
    map.getSource<GeoJSONSource>('review-lines')?.setData({ type: 'FeatureCollection', features: (reviewLines ?? []).map((line) => ({
      type: 'Feature', properties: { kind: line.kind, verified: !!line.verified }, geometry: { type: 'LineString', coordinates: line.coords } })) })
  }, [reviewLines, ready])

  // When a new route appears it draws itself from the start, then drops a pin at the destination.
  const routePoints = guidance?.points
  useEffect(() => {
    const map = instance.current
    if (!map || !ready || loadedMap.current !== map || !routePoints || !reference.geographic) return
    const start = document.createElement('div')
    start.className = 'route-start'
    start.setAttribute('role', 'img')
    start.setAttribute('aria-label', 'Route start')
    const end = document.createElement('div')
    end.className = 'route-end'
    end.setAttribute('role', 'img')
    end.setAttribute('aria-label', 'Destination')
    const markers = [
      new Marker({ element: start }).setLngLat(routePoints[0]).addTo(map),
      new Marker({ element: end, anchor: 'bottom' }).setLngLat(routePoints[routePoints.length - 1]).addTo(map),
    ]
    const paint = (progress: number) => {
      map.setPaintProperty('reference-route-casing', 'line-gradient', routeGradient('#ffffff', progress))
      map.setPaintProperty('reference-route-line', 'line-gradient', routeGradient('#168251', progress))
    }
    let frame = 0
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) paint(1)
    else {
      const began = performance.now()
      const step = (now: number) => {
        const t = Math.min(1, (now - began) / 1100)
        paint(1 - (1 - t) ** 3)
        if (t < 1) frame = requestAnimationFrame(step)
      }
      paint(0)
      frame = requestAnimationFrame(step)
    }
    return () => {
      cancelAnimationFrame(frame)
      markers.forEach((marker) => marker.remove())
      if (instance.current === map) paint(1)
    }
  }, [routePoints, reference.geographic, ready])

  useEffect(() => {
    const map = instance.current
    if (!map || !ready || loadedMap.current !== map || !interior) return
    const building = barrieBuildings.find((item) => item.id === interiorId)
    if (!building) return
    const labels: Marker[] = []
    const roomEntries: { element: HTMLElement; selected: boolean }[] = []
    const indexedRooms = allPlanRooms.filter((item) => item.buildingId === interiorId && floorView === item.level)
    for (const item of interiorId === 'F' ? indexedRooms : floorLabels) {
      if (typeof floorView !== 'number' || !interiorId) continue
      const indexed = indexedRooms.find((entry) => entry.code === room?.code && entry.sourceCode === item.code)
        ?? indexedRooms.find((entry) => entry.code === item.code || entry.sourceCode === item.code)
      const element = document.createElement(indexed ? 'button' : 'span')
      element.className = 'campus-room-label'
      element.textContent = item.code
      element.setAttribute('aria-label', `${item.code} ${indexed?.name ?? 'shown on source floor plan'}`)
      if (element instanceof HTMLButtonElement) {
        element.type = 'button'
        element.setAttribute('aria-pressed', String(indexed?.code === room?.code))
        element.addEventListener('click', (event) => { event.stopPropagation(); latest.current.onRoomSelect(indexed?.code ?? item.code) })
      }
      const marker = new Marker({ element, pitchAlignment: 'map' }).setLngLat(campusFloorPoint(building.id, floorView, item.point)).addTo(map)
      labels.push(marker)
      roomEntries.push({ element, selected: !!indexed && indexed.code === room?.code })
    }
    if (interiorId === 'F' && floorView === 1) for (const landmark of fSimpleFloor.landmarks) {
      const element = document.createElement('span')
      element.className = 'campus-floor-landmark'
      element.textContent = landmark.kind === 'washroom' ? 'WC' : 'Entrance'
      element.setAttribute('aria-label', landmark.name)
      element.title = landmark.name
      const marker = new Marker({ element, pitchAlignment: 'map' }).setLngLat(campusFloorPoint('F', 1, landmark.point)).addTo(map)
      labels.push(marker)
      roomEntries.push({ element, selected: false })
    }
    if (guidance && campusCamera === 'follow') {
      const element = document.createElement('div')
      element.className = 'campus-guided-person'
      element.setAttribute('role', 'img')
      element.setAttribute('aria-label', `Route preview marker, step ${guidance.index + 1}; not live location`)
      element.textContent = 'You'
      labels.push(new Marker({ element, anchor: 'bottom' }).setLngLat(guidance.steps[guidance.index].position).addTo(map))
    }
    roomEntries.sort((a, b) => Number(b.selected) - Number(a.selected))
    const layout = () => {
      const occupied: DOMRect[] = []
      const entries = roomEntries.map((entry) => ({ ...entry, box: entry.element.getBoundingClientRect() }))
      const tooFar = map.getZoom() < (reference.geographic ? 18 : 19)
      for (const { element, box, selected } of entries) {
        const hidden = !selected && (tooFar || occupied.some((other) =>
          box.left < other.right + 4 && box.right + 4 > other.left && box.top < other.bottom + 3 && box.bottom + 3 > other.top))
        element.style.visibility = hidden ? 'hidden' : 'visible'
        if (!hidden) occupied.push(box)
      }
    }
    layout()
    map.on('move', layout)
    return () => { map.off('move', layout); labels.forEach((marker) => marker.remove()) }
  }, [interior, interiorId, floorView, floorLabels, room, guidance, campusCamera, ready, reference.geographic])

  useEffect(() => {
    const map = instance.current
    const place = reference.places.find((item) => item.id === selected)
    if (!map || !ready || interior || !selectedService || !place) return
    const element = document.createElement('div')
    element.className = 'campus-service-label'
    element.textContent = `${selectedService.name} / Building ${selected} only`
    element.title = 'Service-to-building assignment from the campus directory. Floor and exact position not mapped.'
    const marker = new Marker({ element }).setLngLat(place.position).addTo(map)
    return () => { marker.remove() }
  }, [ready, interior, selectedService, selected, reference])

  useEffect(() => {
    const map = instance.current
    if (!map || !ready || loadedMap.current !== map) return
    const frame = (resized = false) => {
      const phone = map.getContainer().clientWidth < 680
      const padding = insets
      const duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 550
      if (!interior && !guidance && campusCamera !== 'overview' && campusCamera !== 'follow') {
        // With nothing chosen, return to the standard campus view only when the camera choice
        // changes, so panning is not undone by a resize or a panel changing height.
        const key = `${campusCamera}:${cameraSnap}:${resetKey}:${reference.geographic}`
        if (resized || idleKey.current === key) return
        idleKey.current = key
        map.stop()
        map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 })
        if (reference.geographic) map.easeTo({ ...arrivalOverview, pitch: campusCamera === 'top' ? 0 : 52, duration })
        else map.easeTo({ pitch: campusCamera === 'top' ? 0 : 52, bearing: 0, duration })
        return
      }
      idleKey.current = ''
      map.stop()
      map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 })
      if (campusCamera === 'overview') {
        if (reference.geographic) map.easeTo({ ...arrivalOverview, padding, duration })
        else map.fitBounds(reference.mapBounds, { padding, bearing: 0, pitch: 0, duration })
        return
      }
      if (campusCamera === 'follow' && guidance) {
        const step = guidance.steps[guidance.index]
        map.easeTo({ center: step.position, zoom: phone ? 21.3 : 21.9, bearing: step.bearing, pitch: 60, padding, duration })
        return
      }
      const bounds = new LngLatBounds()
      const selectedRoom = guidance && typeof floorView === 'number' && room?.level === floorView
        ? interior?.features.filter((feature) => feature.properties.roomCode === room.code) ?? [] : []
      for (const feature of selectedRoom.length ? selectedRoom : interior?.features ?? []) {
        for (const point of feature.geometry.coordinates[0]) bounds.extend([point[0], point[1]])
      }
      if (guidance) for (const point of guidance.points) bounds.extend(point)
      if (bounds.isEmpty()) return
      map.fitBounds(bounds, { padding, maxZoom: selectedRoom.length ? 23 : 21.8,
        pitch: campusCamera === 'top' ? 0 : 52, bearing: 0, duration })
    }
    frame()
    const onResize = () => frame(true)
    map.on('resize', onResize)
    return () => { map.off('resize', onResize) }
  }, [interior, floorView, room, guidance, campusCamera, cameraSnap, ready, resetKey, reference, insets])

  return <div className="geographic-map">
    <div ref={container} className="geographic-canvas" aria-label="3D campus map" />
    {!ready && !error && <div className="geo-message" role="status">Warming up the campus map…</div>}
    {error && <div className="geo-message" role="alert"><p>{error}</p>
      <button type="button" onClick={() => { setReady(false); setError(''); setAttempt((value) => value + 1) }}>Retry map</button>
      <a href={sourceUrl} target="_blank" rel="noreferrer">Open source PDF</a>
    </div>}
  </div>
}
