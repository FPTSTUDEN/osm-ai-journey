import { memo, useEffect, useMemo, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import type { DataDrivenPropertyValueSpecification, ExpressionSpecification, GeoJSONFeature, Map as MapLibreMap, MapMouseEvent, Marker, StyleSpecification } from 'maplibre-gl'
import { Protocol, TileType } from 'pmtiles'
import { OPENFREEMAP_STYLE } from '../providers/config'
import type { LocalPmtilesArchive } from '../providers/localPmtiles'
import { deduplicatePlaces, placeFromFeature } from '../providers/localPlaceIndex'
import type { OfflineZone } from '../storage/offlineZones'
import { getInitialMapViewport } from './mapViewport'
import { easeInOut, partialPath, travelKind, travelPath, travelTimeline } from './journeyMotion'
import type { Coordinates, JourneyLeg, MapViewport, Place, WalkingRoute } from '../types/domain'
import type { MapBounds } from '../providers/placeFilters'
import type { DayPhase, MapLook } from '../providers/mapLook'
import { routeLineAppearance, travellerMarkerBearing, type CompanionMarker, type LabelDensity, type LabelLanguage, type PlaceIconStyle, type RoadEmphasis, type RouteColor, type RouteStyle, type TravellerMarker, type VisitedMarkers } from '../providers/mapStyle'
import { forgetStyleState, setBuildings3d, setExploredGlow, setFlowingRoutes, setGlobe, setHillshade, setPalette, setRoadEmphasis, setTimeTint, setVignette } from './mapLookEffects'
import { drawFogCanvas, forgetMapStyleEffects, labelTextFieldExpression, setMapLabelStyle, setPlaceIconStyle, type FogClearance, type FogRouteClearance } from './mapStyleEffects'
import { createTravellerMarkerElement } from './travellerMarker'
import { closeCompanionCard, createCompanionMarkerElement, updateCompanionMarkerElement } from './companionMarker'
import { startMapWalk } from './mapWalk'
import type { WalkNotice } from '../hooks/useWalkMode'
import { metresBetween, type JunctionAhead, type LngLat } from '../providers/streetGraph'
import { resolveCollisions } from '../providers/hints'
import type { Hint, Hint as MapHint, ScreenObject, ScreenRect } from '../providers/hints'
import 'maplibre-gl/dist/maplibre-gl.css'

maplibregl.setWorkerUrl(maplibreWorkerUrl)
const pmtilesProtocol = new Protocol()
maplibregl.addProtocol('pmtiles', pmtilesProtocol.tile)

type MapCanvasProps = {
  motionEnabled: boolean
  onPlaceSelected: (place: Place) => void
  onPlacesLoaded: (places: Place[]) => void
  onMapStatusChange: (status: 'loading' | 'ready' | 'unavailable') => void
  selectedPlace: Place | null
  initialViewport: MapViewport | null
  onViewportChange: (viewport: MapViewport) => void
  route: WalkingRoute | null
  localArchive: LocalPmtilesArchive | null
  offlineZone: OfflineZone | null
  zoneEditing: boolean
  onZoneBoundsChange: (bounds: OfflineZone['bounds']) => void
  legs?: JourneyLeg[]
  /** Increment to trigger a fit-to-journey animation. */
  flyToLegsSignal?: number
  /** "Want to go" places, drawn as amber rings. */
  savedPlaces?: Place[]
  /** Places to highlight (a category the user or companion picked). `undefined` means no highlight is active. */
  highlights?: Place[]
  highlightFocusId?: string | null
  onHighlightHover?: (placeId: string | null) => void
  /** Visible area after each move, as [west, south, east, north]. */
  onBoundsChange?: (bounds: MapBounds) => void
  /** Map look effects, each on or off (Settings → Map look). */
  look: MapLook
  travellerMarker: TravellerMarker
  companionMarker: CompanionMarker
  routeStyle: RouteStyle
  routeColor: RouteColor
  visitedMarkers: VisitedMarkers
  visitedPhotoUrls?: Record<string, string>
  placeIcons: PlaceIconStyle
  labelLanguage: LabelLanguage
  labelDensity: LabelDensity
  fogOfWar: boolean
  searchResults?: Place[]
  walkedRoads: boolean
  roadEmphasis: RoadEmphasis
  companionPersonaId: string
  companionName: string
  companionColor: string
  companionSpriteUrl: string | null
  onCompanionTalk: () => void
  onHideCompanion: () => void
  highlightSuggestedBy: string | null
  highlightColor: string
  dayPhase: DayPhase
  storyClockOffsetMs?: number
  /** Walk mode (TODO-gameplay.md 4.2): the traveller walks the loaded streets with the keyboard. */
  walking?: boolean
  /** Walking stays enabled but pauses while the phone dialogue is expanded. */
  walkPaused?: boolean
  onWalkStart?: () => void
  onWalkStop?: (problem?: string) => void
  onWalkNotice?: (notice: WalkNotice | null) => void
  onStoryClockAdvance?: (milliseconds: number) => void
  /** The walker's final position when walking stops, so the journey can restore it on reload. */
  onWalkPosition?: (position: { coordinates: Coordinates; bearing: number; streetName: string }) => void
  /** Where the traveller stopped walking (saved with the journey). The traveller marker stands here instead of at the
   * place, and walk mode starts from here. */
  walkPosition?: { coordinates: Coordinates; bearing: number; streetName: string } | null
  /** Unfinished path retained with the journey, including after reload. */
  walkedPath?: Coordinates[]
  /** Hint card actions (TODO-gameplay.md 4.2 "Hint card"). */
  onHintStepIn?: (place: Place) => void
  onHintLookAround?: (place: Place) => void
  onHintAsk?: (place: Place) => void
  onHintSave?: (place: Place) => void
  /** Walk narration callbacks (TODO-gameplay.md 4.2 "Narration while walking"). */
  onNarrationHints?: (hints: Hint[]) => void
  onNarrationPosition?: (position: { coordinates: LngLat; bearing: number; streetName: string; neighbourhood: string | null }) => void
  /** Walking speed multiplier from the user's setting (stroll=0.5, normal=1, brisk=2). */
  walkSpeed?: number
  /** The path walked so far while walking (TODO-gameplay.md 4.2 "Visits and journey legs"). */
  onWalkedPath?: (path: Coordinates[]) => void
  /** Narration mode: 'ai' sends model calls, 'simple' hides the Ask {companion} button. */
  narrationMode?: 'ai' | 'simple'
  /** Bounds [west, south, east, north] for a loaded local archive or ready cached zone. */
  zoneBounds?: [number, number, number, number] | null
  /** True when there's no network connection. Walking stops at the zone edge when offline. */
  isOffline?: boolean
}

/** Camera tilt on arrival when 3D buildings are on. */
const ARRIVAL_PITCH = 50
const FLOW_LAYER_ID = 'look-flow-line'

function applyRouteLinePaint(map: MapLibreMap, lineId: string, underlayId: string, appearance: ReturnType<typeof routeLineAppearance>) {
  if (map.getLayer(lineId)) {
    map.setPaintProperty(lineId, 'line-color', appearance.color)
    map.setPaintProperty(lineId, 'line-width', appearance.width)
    map.setPaintProperty(lineId, 'line-opacity', appearance.opacity)
    map.setPaintProperty(lineId, 'line-blur', appearance.blur ?? 0)
    map.setPaintProperty(lineId, 'line-dasharray', appearance.dasharray)
  }
  if (map.getLayer(underlayId)) {
    map.setPaintProperty(underlayId, 'line-color', appearance.underlay?.color ?? appearance.color)
    map.setPaintProperty(underlayId, 'line-width', appearance.underlay?.width ?? 0)
    map.setPaintProperty(underlayId, 'line-opacity', appearance.underlay?.opacity ?? 0)
    map.setPaintProperty(underlayId, 'line-blur', appearance.underlay?.blur ?? 0)
  }
}

/** Overlay layers whose features stand for a known `Place` (looked up by the feature's `placeId`), not raw map data. */
type OverlayKind = 'highlight' | 'saved' | 'visited'
const HIGHLIGHT_SOURCE = 'place-highlights'
const HIGHLIGHT_LAYERS = ['place-highlights-halo', 'place-highlights-dot', 'place-highlights-label'] as const
/** The style's own POI icons are faded while a highlight is active, so the matches stand out. */
const DIMMED_OPACITY = 0.3
const SAVED_SOURCE = 'saved-places'
const SAVED_LAYERS = ['saved-places-ring', 'saved-places-dot', 'saved-places-label'] as const
const SAVED_COLOR = '#f2c46d'

/** The style's label font, if it has glyphs. Local archive styles have none, so overlays there get no labels. */
function styleFont(map: MapLibreMap) {
  const style = map.getStyle()
  if (!style.glyphs) return undefined
  return style.layers.flatMap((layer) => layer.type === 'symbol' && Array.isArray(layer.layout?.['text-font']) ? [layer.layout['text-font'] as string[]] : [])[0]
}

function overlayCollection(places: Place[], kind: OverlayKind, focusId: string | null) {
  return {
    type: 'FeatureCollection' as const,
    features: places.map((place) => ({ type: 'Feature' as const, properties: { overlay: kind, placeId: place.id, name: place.name, 'name:en': place.englishName ?? '', name_int: place.internationalName ?? '', focus: place.id === focusId }, geometry: { type: 'Point' as const, coordinates: place.coordinates } })),
  }
}

function localArchiveStyle(archive: LocalPmtilesArchive): StyleSpecification {
  const sourceKey = archive.pmtiles.source.getKey()
  const sourceUrl = `pmtiles://${sourceKey}`
  const sources: StyleSpecification['sources'] = archive.tileType === TileType.Mvt
    ? { offline: { type: 'vector', url: sourceUrl, bounds: archive.bounds, minzoom: archive.minZoom, maxzoom: archive.maxZoom, attribution: 'Local PMTiles archive' } }
    : { offline: { type: 'raster', tiles: [`${sourceUrl}/{z}/{x}/{y}`], bounds: archive.bounds, minzoom: archive.minZoom, maxzoom: archive.maxZoom, tileSize: 256, attribution: 'Local PMTiles archive' } }
  const layers: StyleSpecification['layers'] = [{ id: 'offline-background', type: 'background', paint: { 'background-color': '#132b26' } }]

  if (archive.tileType !== TileType.Mvt) {
    layers.push({ id: 'offline-raster', type: 'raster', source: 'offline', paint: { 'raster-opacity': 1 } })
    return { version: 8, sources, layers }
  }

  for (const sourceLayer of archive.vectorLayers) {
    const layerName = sourceLayer.toLowerCase()
    const layerId = sourceLayer.replace(/[^a-zA-Z0-9_-]/g, '-') || 'layer'
    let styled = false
    if (/water|ocean|lake|landcover|landuse|park|building|earth|land/.test(layerName)) {
      styled = true
      layers.push({
        id: `offline-fill-${layerId}`,
        type: 'fill',
        source: 'offline',
        'source-layer': sourceLayer,
        paint: { 'fill-color': /water|ocean|lake/.test(layerName) ? '#315d66' : /building/.test(layerName) ? '#536258' : '#263f35', 'fill-opacity': 0.9 },
      })
    }
    if (/road|transport|waterway|boundary|rail|path|bridge|tunnel/.test(layerName)) {
      styled = true
      layers.push({
        id: `offline-line-${layerId}`,
        type: 'line',
        source: 'offline',
        'source-layer': sourceLayer,
        paint: { 'line-color': /waterway/.test(layerName) ? '#4c8490' : '#b4c58e', 'line-width': 1.5, 'line-opacity': 0.8 },
      })
    }
    if (!styled) {
      layers.push(
        { id: `offline-fill-${layerId}`, type: 'fill', source: 'offline', 'source-layer': sourceLayer, filter: ['==', '$type', 'Polygon'], paint: { 'fill-color': '#31483a', 'fill-opacity': 0.8 } },
        { id: `offline-line-${layerId}`, type: 'line', source: 'offline', 'source-layer': sourceLayer, filter: ['==', '$type', 'LineString'], paint: { 'line-color': '#9daf82', 'line-width': 1.2, 'line-opacity': 0.8 } },
        { id: `offline-point-${layerId}`, type: 'circle', source: 'offline', 'source-layer': sourceLayer, filter: ['==', '$type', 'Point'], paint: { 'circle-color': '#d5ef9a', 'circle-radius': 2.5 } },
      )
    }
  }
  return { version: 8, sources, layers }
}

/**
 * Draw every journey leg. Routed legs are solid; the active leg is highlighted;
 * earlier legs are muted. Unrouted transitions get a dashed faint line so they
 * are visibly not a walking route. Places visited earlier get small dim pins.
 * `hiddenLegId` is left out while its move is being animated.
 */
function legFeatureCollection(legs: JourneyLeg[], hiddenLegId: string | null = null, visitedMarkers: VisitedMarkers = 'dots', visitedPhotoUrls: Record<string, string> = {}) {
  const shown = legs.filter((leg) => leg.id !== hiddenLegId)
  const lines = shown.flatMap((leg) => {
    const active = leg.id === legs.at(-1)?.id
    if (leg.routed) {
      if (!leg.geometry || leg.geometry.length < 2) return []
      return [{ type: 'Feature' as const, properties: { kind: 'routed', active }, geometry: { type: 'LineString' as const, coordinates: leg.geometry } }]
    }
    return [{ type: 'Feature' as const, properties: { kind: 'unrouted', active }, geometry: { type: 'LineString' as const, coordinates: [leg.from?.coordinates ?? leg.to.coordinates, leg.to.coordinates] } }]
  })
  const visited = new Map<string, Place>()
  const current = legs.at(-1)?.to.id
  for (const leg of legs) for (const place of [leg.from, leg.to]) if (place && place.id !== current && !visited.has(place.id)) visited.set(place.id, place)
  const pins = [...visited.values()].map((place, index) => ({
    type: 'Feature' as const,
    properties: {
      kind: 'visited', overlay: 'visited', placeId: place.id, name: place.name,
      markerOrder: index + 1, markerLetter: place.name.trim().charAt(0).toLocaleUpperCase() || '?',
      photoUrl: visitedPhotoUrls[place.id] ?? '', markerStyle: visitedMarkers,
    },
    geometry: { type: 'Point' as const, coordinates: place.coordinates },
  }))
  return { type: 'FeatureCollection' as const, features: [...lines, ...pins] }
}

function visitedIconCanvas(style: VisitedMarkers, label: string, image?: HTMLImageElement) {
  const canvas = document.createElement('canvas')
  const size = style === 'dots' ? 24 : 64
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')!
  if (image) {
    context.save()
    context.beginPath()
    context.roundRect(3, 3, size - 6, size - 6, 10)
    context.clip()
    const scale = Math.max((size - 6) / image.width, (size - 6) / image.height)
    const width = image.width * scale
    const height = image.height * scale
    context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height)
    context.restore()
    context.beginPath()
    context.roundRect(3, 3, size - 6, size - 6, 10)
    context.strokeStyle = '#f4f1df'
    context.lineWidth = 4
    context.stroke()
    return canvas
  }
  if (style === 'dots') {
    context.beginPath()
    context.arc(size / 2, size / 2, 8, 0, Math.PI * 2)
    context.fillStyle = '#88a37b'
    context.fill()
    context.strokeStyle = '#12201c'
    context.lineWidth = 3
    context.stroke()
    return canvas
  }
  context.beginPath()
  context.arc(size / 2, size / 2, 27, 0, Math.PI * 2)
  context.fillStyle = style === 'stamps' ? '#e2d7b5' : '#263a31'
  context.fill()
  context.strokeStyle = style === 'stamps' ? '#e2d7b5' : '#b7c99e'
  context.lineWidth = style === 'stamps' ? 3 : 4
  if (style === 'stamps') context.setLineDash([4, 3])
  context.stroke()
  if (style === 'stamps') {
    context.beginPath()
    context.arc(size / 2, size / 2, 21, 0, Math.PI * 2)
    context.stroke()
  }
  context.fillStyle = style === 'stamps' ? '#172521' : '#f1f3e7'
  context.font = `600 ${label.length > 1 ? 23 : 29}px sans-serif`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(label, size / 2, size / 2 + 1)
  return canvas
}

function visitedPhotoIconId(url: string) {
  let hash = 2166136261
  for (let index = 0; index < url.length; index++) hash = Math.imul(hash ^ url.charCodeAt(index), 16777619)
  return `visited-photo-${(hash >>> 0).toString(36)}`
}

function ensureVisitedIcon(map: MapLibreMap, id: string, style: VisitedMarkers, label: string) {
  if (map.hasImage(id)) return
  const canvas = visitedIconCanvas(style, label)
  const image = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
  map.addImage(id, { width: image.width, height: image.height, data: image.data }, { pixelRatio: 2 })
}

/** Restart the one-shot arrival pulse on a marker element. */
function pulseMarker(element: HTMLElement | undefined, motionEnabled: boolean) {
  if (!element || !motionEnabled) return
  element.classList.remove('marker-arrive')
  void element.offsetWidth
  element.classList.add('marker-arrive')
}

function companionOffset(mode: CompanionMarker, marker: TravellerMarker): [number, number] {
  if (mode === 'badge') return marker === 'pin' ? [0, -18] : [0, 0]
  return marker === 'pin' ? [-25, -18] : [-25, 0]
}

/** HTML element for a junction chevron marker (TODO-gameplay.md 4.2 "Junctions"). A 32px circle with one arrow per branch; the picked branch is lime. Street names label the chevron. */
function createJunctionChevronElement(junction: JunctionAhead): HTMLElement {
  const element = document.createElement('div')
  element.className = 'junction-chevron'
  element.style.position = 'absolute'
  element.style.width = '32px'
  element.style.height = '32px'
  element.style.marginLeft = '-16px'
  element.style.marginTop = '-32px'
  element.style.pointerEvents = 'none'
  element.style.zIndex = '10'

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('width', '32')
  svg.setAttribute('height', '32')
  svg.setAttribute('viewBox', '0 0 32 32')
  svg.style.position = 'absolute'
  svg.style.top = '0'
  svg.style.left = '0'

  const ring = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
  ring.setAttribute('cx', '16')
  ring.setAttribute('cy', '16')
  ring.setAttribute('r', '15')
  ring.setAttribute('fill', '#12201ceb')
  ring.setAttribute('stroke', '#496b5a')
  ring.setAttribute('stroke-width', '1')
  svg.appendChild(ring)

  // Arrows use compass bearings; the group is turned by the map's bearing (setChevronBearing) so they line up with
  // the streets when the follow camera rotates the map.
  const arrows = document.createElementNS('http://www.w3.org/2000/svg', 'g')
  arrows.setAttribute('class', 'junction-chevron-arrows')
  for (const branch of junction.branches) {
    // A short stroked chevron pointing out along the branch; the picked one is lime with a 3px stroke (4.4 specs).
    const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    arrow.setAttribute('d', 'M 16 15 L 16 5 M 12.5 8.5 L 16 5 L 19.5 8.5')
    arrow.setAttribute('transform', `rotate(${branch.bearing}, 16, 16)`)
    arrow.setAttribute('fill', 'none')
    arrow.setAttribute('stroke', branch.isPicked ? '#d5ef9a' : '#9cbd83')
    arrow.setAttribute('stroke-width', branch.isPicked ? '3' : '2')
    arrow.setAttribute('stroke-linecap', 'round')
    arrow.setAttribute('stroke-linejoin', 'round')
    arrow.setAttribute('class', branch.isPicked ? 'junction-chevron-arrow junction-chevron-arrow--picked' : 'junction-chevron-arrow')
    // Which key picks this branch: A for left, D for right (TODO-gameplay.md 4.2 "Junctions").
    arrow.dataset.side = branch.angle < -20 ? 'left' : branch.angle > 20 ? 'right' : 'straight'
    arrows.appendChild(arrow)
  }
  svg.appendChild(arrows)

  element.appendChild(svg)

  const names = junction.branches.map((b) => b.name).filter(Boolean)
  if (names.length) {
    const label = document.createElement('span')
    label.className = 'junction-chevron-label'
    label.textContent = names.join(' · ')
    element.appendChild(label)
  }

  return element
}

/** Turn a chevron's arrows so compass bearings match a map rotated by `mapBearing` degrees. */
function setChevronBearing(element: HTMLElement, mapBearing: number) {
  element.querySelector('.junction-chevron-arrows')?.setAttribute('transform', `rotate(${-mapBearing}, 16, 16)`)
}

/** HTML element for a hint bubble (TODO-gameplay.md 4.2 "How hints look"). A pill with the place's icon and name;
 * the focused hint also shows the key prompt ("E to step in" or "Tap to step in" on touch). */
function createHintBubbleElement(hint: MapHint, isFocused: boolean, isTouch: boolean): HTMLButtonElement {
  const element = document.createElement('button')
  element.type = 'button'
  element.className = `hint-bubble ${isFocused ? 'hint-bubble--focused' : ''} ${hint.saved ? 'hint-bubble--saved' : ''}`
  element.setAttribute('aria-label', `${hint.place.name}${isFocused ? (isTouch ? ', tap to step in' : ', E to step in') : ''}`)
  element.dataset.placeId = hint.place.id
  element.style.position = 'absolute'
  element.style.pointerEvents = 'auto'
  element.style.zIndex = '20'
  element.style.touchAction = 'manipulation'

  const icon = document.createElement('span')
  icon.className = 'hint-bubble-icon'
  icon.textContent = '●'
  element.appendChild(icon)

  const name = document.createElement('span')
  name.className = 'hint-bubble-name'
  name.textContent = hint.place.name
  element.appendChild(name)

  if (isFocused) {
    const prompt = document.createElement('span')
    prompt.className = 'hint-bubble-prompt'
    prompt.textContent = isTouch ? 'Tap to step in' : 'E to step in'
    element.appendChild(prompt)
  }

  return element
}

/** Where the ray from centre through point hits the edge of a width×height rectangle. */
function edgeIntersection(centre: { x: number; y: number }, point: { x: number; y: number }, width: number, height: number, insetX = 0, insetY = 0): { x: number; y: number } {
  const dx = point.x - centre.x
  const dy = point.y - centre.y
  let t = Infinity
  if (dx > 0) t = Math.min(t, (width - insetX - centre.x) / dx)
  else if (dx < 0) t = Math.min(t, (insetX - centre.x) / dx)
  if (dy > 0) t = Math.min(t, (height - insetY - centre.y) / dy)
  else if (dy < 0) t = Math.min(t, (insetY - centre.y) / dy)
  return { x: centre.x + t * dx, y: centre.y + t * dy }
}

// Estimated on-screen rect of a hint bubble (anchor bottom, offset [0, -8], 28px tall).
function hintBubbleRect(map: MapLibreMap, coordinates: LngLat, width: number): ScreenRect {
  const point = map.project(coordinates)
  const height = 30
  return [point.x - width / 2, point.y - 8 - height, point.x + width / 2, point.y - 8]
}

// Estimated width of a hint bubble: padding + icon + name + optional "E to step in" prompt.
function bubbleWidth(name: string, focused: boolean): number {
  const nameWidth = Math.min(name.length * 6, 140)
  return 18 + 14 + 5 + nameWidth + (focused ? 6 + 90 : 0)
}

// Estimated on-screen rect of an edge arrow (anchor center).
function edgeArrowRect(map: MapLibreMap, point: [number, number], width: number, height: number): ScreenRect {
  const p = map.project(point)
  return [p.x - width / 2, p.y - height / 2, p.x + width / 2, p.y + height / 2]
}

// Estimated size of an edge arrow: border + icon + label.
function edgeArrowSize(label: string): [number, number] {
  const labelWidth = Math.max(24, Math.min(240, label.length * 6))
  return [14 + labelWidth, 46]
}

// Build hint bubbles and edge arrows as screen objects, for collision avoidance
// (TODO-gameplay.md 4.4 "Hints and edge arrows don't overlap").
function walkScreenObjects(
  map: MapLibreMap,
  hints: MapHint[],
  edgeArrows: Array<{ place: Place; point: [number, number]; distance: number; bearing: number }>,
  focusedHint: MapHint | null,
): ScreenObject[] {
  const objects: ScreenObject[] = []
  const focused = hints.find((hint) => hint.place.id === focusedHint?.place.id) ?? hints[0]
  for (const hint of hints) {
    objects.push({
      id: `hint:${hint.place.id}`,
      rect: hintBubbleRect(map, hint.place.coordinates, bubbleWidth(hint.place.name, hint === focused)),
      focused: hint === focused,
    })
  }
  for (const arrow of edgeArrows) {
    const [width, height] = edgeArrowSize(`${arrow.place.name} · ${Math.round(arrow.distance)} m`)
    objects.push({
      id: `arrow:${arrow.place.id}`,
      rect: edgeArrowRect(map, arrow.point, width, height),
      isEdgeArrow: true,
    })
  }
  return objects
}

/** HTML element for an edge arrow (TODO-gameplay.md 4.2 "Hints beyond the screen"). An arrow at the map edge
 * pointing toward an off-screen saved place, with name and distance. Clicking turns the traveller toward it. */
function createEdgeArrowElement(arrow: { place: Place; distance: number; bearing: number }): HTMLElement {
  const element = document.createElement('div')
  element.className = 'edge-arrow'
  element.style.position = 'absolute'
  element.style.pointerEvents = 'auto'
  element.style.zIndex = '20'

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('width', '24')
  svg.setAttribute('height', '24')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.style.transform = `rotate(${arrow.bearing}deg)`
  svg.style.transformOrigin = '12px 12px'

  const arrowPath = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  arrowPath.setAttribute('d', 'M 12 2 L 18 8 L 12 10 L 6 8 Z')
  arrowPath.setAttribute('fill', '#e3c48a')
  svg.appendChild(arrowPath)
  element.appendChild(svg)

  const label = document.createElement('div')
  label.className = 'edge-arrow-label'
  label.textContent = `${arrow.place.name} · ${Math.round(arrow.distance)} m`
  element.appendChild(label)

  return element
}

/** HTML element for a hint card (TODO-gameplay.md 4.2 "Hint card"). Shows place info and action buttons;
 * floating next to the hint on desktop, docked to the map bottom on smaller screens. */
function createHintCardElement(hint: MapHint, isTouch: boolean, onStepIn: () => void, onLookAround: () => void, onAsk: () => void, onSave: () => void, narrationMode: 'ai' | 'simple'): HTMLElement {
  const element = document.createElement('div')
  element.className = 'hint-card'
  element.style.position = 'absolute'
  element.style.pointerEvents = 'auto'
  element.style.zIndex = '30'
  element.style.width = '240px'

  const name = document.createElement('h3')
  name.className = 'hint-card-name'
  name.textContent = hint.place.name
  element.appendChild(name)

  const details = document.createElement('div')
  details.className = 'hint-card-details'
  const type = (hint.place.subcategory ?? hint.place.category ?? 'place').replace(/_/g, ' ')
  const hours = hint.place.openingHours ? ` · ${hint.place.openingHours}` : ''
  details.textContent = `${type}${hours}`
  element.appendChild(details)

  const buttons = document.createElement('div')
  buttons.className = 'hint-card-buttons'

  const stepIn = document.createElement('button')
  stepIn.type = 'button'
  stepIn.className = 'hint-card-button'
  stepIn.textContent = 'Step in'
  stepIn.onclick = (event) => { event.stopPropagation(); onStepIn() }
  buttons.appendChild(stepIn)

  const lookAround = document.createElement('button')
  lookAround.type = 'button'
  lookAround.className = 'hint-card-button'
  lookAround.textContent = 'Look around'
  lookAround.onclick = (event) => { event.stopPropagation(); onLookAround() }
  buttons.appendChild(lookAround)

  if (narrationMode !== 'simple') {
    const ask = document.createElement('button')
    ask.type = 'button'
    ask.className = 'hint-card-button'
    ask.textContent = `Ask {companion}`
    ask.onclick = (event) => { event.stopPropagation(); onAsk() }
    buttons.appendChild(ask)
  }

  const save = document.createElement('button')
  save.type = 'button'
  save.className = 'hint-card-button hint-card-button--save'
  save.textContent = hint.saved ? 'Saved' : 'Want to go'
  save.onclick = (event) => { event.stopPropagation(); onSave() }
  buttons.appendChild(save)

  element.appendChild(buttons)

  if (isTouch) {
    const tapHint = document.createElement('div')
    tapHint.className = 'hint-card-tap-hint'
    tapHint.textContent = 'Tap a button or walk on to close'
    element.appendChild(tapHint)
  }

  return element
}

function selectedPlaceLabelOverlaps(map: MapLibreMap, place: Place, offset: [number, number], styleReady: boolean): boolean {
  if (!styleReady) return false
  const symbolLayers = map.getStyle().layers.filter((layer) => layer.type === 'symbol').map((layer) => layer.id)
  if (!symbolLayers.length) return false
  const point = map.project(place.coordinates)
  const half = 13
  const bounds: [[number, number], [number, number]] = [
    [point.x + offset[0] - half, point.y + offset[1] - half],
    [point.x + offset[0] + half, point.y + offset[1] + half],
  ]
  return map.queryRenderedFeatures(bounds, { layers: symbolLayers }).some((feature) => Object.values(feature.properties ?? {}).some((value) => typeof value === 'string' && value === place.name))
}

export const MapCanvas = memo(function MapCanvas({ motionEnabled, onPlaceSelected, onPlacesLoaded, onMapStatusChange, selectedPlace, initialViewport, onViewportChange, route, localArchive, legs, flyToLegsSignal, offlineZone, zoneEditing, onZoneBoundsChange, savedPlaces, highlights, highlightFocusId = null, onHighlightHover, onBoundsChange, look, travellerMarker, companionMarker, routeStyle, routeColor, visitedMarkers, visitedPhotoUrls = {}, placeIcons, labelLanguage, labelDensity, fogOfWar, searchResults = [], walkedRoads, roadEmphasis, companionPersonaId, companionName, companionColor, companionSpriteUrl, onCompanionTalk, onHideCompanion,     highlightSuggestedBy, highlightColor,   dayPhase, storyClockOffsetMs = 0, walking = false, walkPaused = false, onWalkStart, onWalkStop, onWalkNotice, onStoryClockAdvance, onWalkPosition, walkPosition, walkedPath = [], onHintStepIn, onHintLookAround, onHintAsk, onHintSave, onWalkedPath, onNarrationHints, onNarrationPosition, walkSpeed, narrationMode = 'ai', zoneBounds, isOffline }: MapCanvasProps) {
  const savedWalkedPath = walking ? null : walkedPath
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const markerRef = useRef<Marker | null>(null)
  const selectedLabelMarkerRef = useRef<Marker | null>(null)
  const companionMarkerRef = useRef<Marker | null>(null)
  const markerPlaceIdRef = useRef<string | null>(null)
  const flyTargetRef = useRef<{ center: [number, number]; zoom: number; pitch?: number } | null>(null)
  const zoneMarkersRef = useRef<Marker[]>([])
  const junctionMarkersRef = useRef<Marker[]>([])
  const hintMarkersRef = useRef<Marker[]>([])
  const hintCardMarkerRef = useRef<Marker | null>(null)
  const walkControlRef = useRef<{ turnTowards: (bearing: number) => void; walkTo: (point: LngLat) => boolean; routeTo: (target: LngLat) => LngLat[] | null; setPaused: (paused: boolean) => void } | null>(null)
  // A tap that starts walk mode: walked to as soon as the walk has snapped to a street.
  const pendingWalkTargetRef = useRef<LngLat | null>(null)
  const travellerPosRef = useRef<{ coordinates: LngLat; bearing: number; streetName: string } | null>(null)
  const activeArchiveKeyRef = useRef<string | null>(null)
  const onPlaceSelectedRef = useRef(onPlaceSelected)
  const onWalkStartRef = useRef(onWalkStart)
  const walkingRef = useRef(walking)
  const onPlacesLoadedRef = useRef(onPlacesLoaded)
  const onMapStatusChangeRef = useRef(onMapStatusChange)
  const onViewportChangeRef = useRef(onViewportChange)
  const onZoneBoundsChangeRef = useRef(onZoneBoundsChange)
  const motionEnabledRef = useRef(motionEnabled)
  const zoneBoundsRef = useRef(zoneBounds)
  const isOfflineRef = useRef(isOffline ?? false)
  const companionMarkerModeRef = useRef(companionMarker)
  const onCompanionTalkRef = useRef(onCompanionTalk)
  const onHideCompanionRef = useRef(onHideCompanion)
  // Legs restored with the journey are drawn as they are; only a leg added while the map is open is animated.
  const lastLegIdRef = useRef<string | undefined>(legs?.at(-1)?.id)
  const travelRef = useRef<{ hiddenLegId: string | null; kind: 'routed' | 'unrouted' | 'far' | null; cancel: (() => void) | null }>({ hiddenLegId: null, kind: null, cancel: null })
  const walkedLegIdsRef = useRef(new Set((legs ?? []).filter((leg) => leg.routed && leg.geometry?.length && leg.geometry.length > 1).map((leg) => leg.id)))
  const walkedRoadFrameRef = useRef<number | null>(null)
  const fogFrameRef = useRef<number | null>(null)
  const fogPlaceIdsRef = useRef(new Set<string>())
  const fogRouteIdsRef = useRef(new Set<string>())
  const fogHasRunRef = useRef(false)
  const refreshLegsRef = useRef<() => void>(() => {})
  const overlayPlacesRef = useRef<Record<OverlayKind, Map<string, Place>>>({ highlight: new Map(), saved: new Map(), visited: new Map() })
  const onHighlightHoverRef = useRef(onHighlightHover)
  const onBoundsChangeRef = useRef(onBoundsChange)
  const highlightFocusRef = useRef(highlightFocusId)
  const highlightSuggestedByRef = useRef(highlightSuggestedBy)
  const lookRef = useRef(look)
  const routePresentationRef = useRef({ routeStyle, routeColor, companionColor })
  routePresentationRef.current = { routeStyle, routeColor, companionColor }
  // Bumped on every style load (first load and offline archive switches): look effects re-apply to the new style.
  const [styleGeneration, setStyleGeneration] = useState(0)
  const styleReadyRef = useRef(false)

  onPlaceSelectedRef.current = onPlaceSelected
  onPlacesLoadedRef.current = onPlacesLoaded
  onMapStatusChangeRef.current = onMapStatusChange
  onViewportChangeRef.current = onViewportChange
  onZoneBoundsChangeRef.current = onZoneBoundsChange
  motionEnabledRef.current = motionEnabled
  zoneBoundsRef.current = zoneBounds ?? (offlineZone?.status === 'ready' ? offlineZone.bounds : null)
  isOfflineRef.current = isOffline ?? false
  companionMarkerModeRef.current = companionMarker
  onCompanionTalkRef.current = onCompanionTalk
  onHideCompanionRef.current = onHideCompanion
  onHighlightHoverRef.current = onHighlightHover
  onBoundsChangeRef.current = onBoundsChange
  highlightFocusRef.current = highlightFocusId
  highlightSuggestedByRef.current = highlightSuggestedBy
  lookRef.current = look
  const onWalkStopRef = useRef(onWalkStop)
  const onWalkNoticeRef = useRef(onWalkNotice)
  const onWalkPositionRef = useRef(onWalkPosition)
  const onWalkedPathRef = useRef(onWalkedPath)
  const onNarrationPositionRef = useRef(onNarrationPosition)
  const onNarrationHintsRef = useRef(onNarrationHints)
  const onHintStepInRef = useRef(onHintStepIn)
  const onHintLookAroundRef = useRef(onHintLookAround)
  const onHintAskRef = useRef(onHintAsk)
  const onHintSaveRef = useRef(onHintSave)
  onWalkStopRef.current = onWalkStop
  onWalkNoticeRef.current = onWalkNotice
  onWalkPositionRef.current = onWalkPosition
  onWalkedPathRef.current = onWalkedPath
  onNarrationPositionRef.current = onNarrationPosition
  onNarrationHintsRef.current = onNarrationHints
  onHintStepInRef.current = onHintStepIn
  onHintLookAroundRef.current = onHintLookAround
  onHintAskRef.current = onHintAsk
  onHintSaveRef.current = onHintSave
  onWalkStartRef.current = onWalkStart
  walkingRef.current = walking
  const routeStyleRef = useRef(routeStyle)
  const routeColorRef = useRef(routeColor)
  const companionColorRef = useRef(companionColor)
  routeStyleRef.current = routeStyle
  routeColorRef.current = routeColor
  companionColorRef.current = companionColor
  // Flush the walked-path source off the walk tick so the heavy MapLibre redraw can't stall the
  // companion's requestAnimationFrame loop. Only the latest path is flushed, once per frame.
  const pathFlushRef = useRef<number | null>(null)
  const [junctions, setJunctions] = useState<JunctionAhead[]>([])
  const [hints, setHints] = useState<MapHint[]>([])
  const [focusedHint, setFocusedHint] = useState<MapHint | null>(null)
  const [hintCardOpen, setHintCardOpen] = useState(false)
  // The walk session is started once per walk (its effect depends only on `walking`), so the getters it's given must
  // read refs: a getter over state or props would keep the value from when walking started. Esc with a hint card
  // open read `false` here and stopped walking instead of closing the card.
  const hintCardOpenRef = useRef(hintCardOpen)
  hintCardOpenRef.current = hintCardOpen
  const walkSpeedRef = useRef(walkSpeed)
  walkSpeedRef.current = walkSpeed
  const walkPausedRef = useRef(walkPaused)
  walkPausedRef.current = walkPaused
  const savedPlacesRef = useRef(savedPlaces)
  savedPlacesRef.current = savedPlaces
  const [edgeArrows, setEdgeArrows] = useState<Array<{ place: Place; point: [number, number]; distance: number; bearing: number }>>([])
  // A faint line showing the route to a place beyond the screen, drawn when an edge arrow is clicked.
  const [faintRoute, setFaintRoute] = useState<LngLat[] | null>(null)
  const loadedPlacesRef = useRef<Place[]>([])
  const visitedIdsRef = useRef<Set<string>>(new Set())
  const edgeArrowMarkersRef = useRef<Marker[]>([])
  const recomputeRef = useRef<(() => void) | null>(null)
  /** Tap-to-walk destination: the traveller walks here automatically when set. */

  /** Tilt for arrival fly-ins: only with 3D buildings, motion on, and the online style (archives have no heights). */
  const arrivalPitch = () => lookRef.current.buildings3d && motionEnabledRef.current && !activeArchiveKeyRef.current ? ARRIVAL_PITCH : undefined

  useEffect(() => {
    if (!containerRef.current) return
    onMapStatusChangeRef.current('loading')

    const viewport = getInitialMapViewport(selectedPlace, initialViewport)
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: OPENFREEMAP_STYLE,
      center: viewport.center,
      zoom: viewport.zoom,
      // Collapsed to the (i) button: expanded, the attribution box covered a third of the panel. The caption still credits OSM.
      attributionControl: { compact: true },
    })
    let mapLoaded = false
    mapRef.current = map
    // Opening a panel can resize the map while a fly-to is running, and MapLibre then lands off-centre by half the size change.
    // If a flight was interrupted, fly to the same target again.
    const resizeObserver = new ResizeObserver(() => {
      const target = flyTargetRef.current
      map.resize()
      if (target && map.isMoving()) {
        map.flyTo({ ...target, duration: motionEnabledRef.current ? 400 : 0 })
        flyTargetRef.current = target
      }
    })
    resizeObserver.observe(containerRef.current)
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right')

    const saveViewport = () => {
      const center = map.getCenter()
      onViewportChangeRef.current({ center: [center.lng, center.lat], zoom: map.getZoom() })
      const bounds = map.getBounds()
      onBoundsChangeRef.current?.([bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()])
      containerRef.current?.setAttribute('data-map-center', `${center.lng.toFixed(4)},${center.lat.toFixed(4)}`)
      containerRef.current?.setAttribute('data-map-pitch', `${Math.round(map.getPitch())}`)
      containerRef.current?.setAttribute('data-map-bearing', `${Math.round(map.getBearing())}`)
    }

    const collectLoadedPlaces = () => {
      const places: Place[] = []
      const style = map.getStyle()
      const sources = Object.entries(style.sources)
        .filter(([, source]) => (source as { type?: string }).type === 'vector')
        .map(([sourceId]) => sourceId)

      for (const sourceId of sources) {
        // Vector sources return nothing from querySourceFeatures without a source layer, so ask each layer the style draws.
        const sourceLayers = new Set(style.layers.flatMap((layer) => 'source' in layer && layer.source === sourceId && 'source-layer' in layer && layer['source-layer'] ? [layer['source-layer']] : []))
        for (const sourceLayer of sourceLayers) {
          try {
            map.querySourceFeatures(sourceId, { sourceLayer }).forEach((feature: GeoJSONFeature) => {
              const place = placeFromFeature(feature)
              if (place) places.push(place)
            })
          } catch {
            // A source can be declared before its first tile is available.
          }
        }
      }

      const deduped = deduplicatePlaces(places)
      loadedPlacesRef.current = deduped
      onPlacesLoadedRef.current(deduped)
    }

    // The topmost place under a point. Overlay features map back to the full `Place` they were drawn from.
    const placeAt = (point: MapMouseEvent['point']): { place: Place; overlay: OverlayKind | null } | null => {
      for (const feature of map.queryRenderedFeatures(point)) {
        const overlay = feature.properties?.overlay as OverlayKind | undefined
        const known = overlay && overlayPlacesRef.current[overlay]?.get(String(feature.properties?.placeId))
        if (known && overlay) return { place: known, overlay }
        const place = placeFromFeature(feature)
        if (place) return { place, overlay: null }
      }
      return null
    }

    const handleClick = (event: MapMouseEvent) => {
      const target = event.originalEvent.target
      if (target instanceof Element && target.closest('.hint-bubble, .hint-card, .edge-arrow')) return
      const hit = placeAt(event.point)
      if (hit) { clearHover(); onPlaceSelectedRef.current(hit.place) }
      else {
        // Tap-to-walk: a click on the map background walks there along the streets, starting walk mode if needed.
        const point: LngLat = [event.lngLat.lng, event.lngLat.lat]
        if (walkingRef.current && walkControlRef.current) walkControlRef.current.walkTo(point)
        else if (onWalkStartRef.current) {
          pendingWalkTargetRef.current = point
          onWalkStartRef.current()
        }
      }
    }

    // Hover card: name and category of the place under the pointer, after a short pause. Mouse/trackpad only.
    const hoverPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 14, className: 'map-hover-card', maxWidth: '240px' })
    let hoverTimer = 0
    let hoverId: string | null = null
    let hoverFrame = 0
    let hoverHighlightId: string | null = null
    const setHoverHighlight = (id: string | null) => {
      if (id === hoverHighlightId) return
      hoverHighlightId = id
      onHighlightHoverRef.current?.(id)
    }
    const clearHover = () => {
      window.clearTimeout(hoverTimer)
      hoverId = null
      hoverPopup.remove()
      map.getCanvas().style.cursor = ''
      setHoverHighlight(null)
    }
    const handleHover = (event: MapMouseEvent) => {
      if (hoverFrame) return
      hoverFrame = requestAnimationFrame(() => {
        hoverFrame = 0
        if (mapRef.current !== map) return
        const hit = placeAt(event.point)
        if (!hit) { clearHover(); return }
        const { place } = hit
        setHoverHighlight(hit.overlay === 'highlight' ? place.id : null)
        map.getCanvas().style.cursor = 'pointer'
        if (place.id === hoverId) return
        hoverId = place.id
        window.clearTimeout(hoverTimer)
        hoverPopup.remove()
        hoverTimer = window.setTimeout(() => {
          // Names come from map data: set them as text, never as HTML.
          const card = document.createElement('div')
          const name = document.createElement('strong')
          name.textContent = place.name
          const meta = document.createElement('span')
          const suggestedBy = hit.overlay === 'highlight' && highlightSuggestedByRef.current ? `Suggested by ${highlightSuggestedByRef.current} · ` : ''
          meta.textContent = `${suggestedBy}${hit.overlay === 'saved' ? 'Want to go · ' : ''}${(place.subcategory ?? place.category ?? 'place').replace(/_/g, ' ')} · OpenStreetMap`
          card.append(name, meta)
          hoverPopup.setLngLat(place.coordinates).setDOMContent(card).addTo(map)
        }, 150)
      })
    }
    if (window.matchMedia('(hover: hover)').matches) {
      map.on('mousemove', handleHover)
      map.on('mouseout', clearHover)
      map.on('movestart', clearHover)
    }

    map.on('load', () => {
      mapLoaded = true
      // MapLibre opens the compact attribution expanded on first load; start it collapsed (the (i) button still opens it).
      containerRef.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show')
      onMapStatusChangeRef.current('ready')
      saveViewport()
      collectLoadedPlaces()
    })
    // `moveend`, not `move`: `move` fires every frame and re-rendered the whole app while panning.
    map.on('moveend', () => { flyTargetRef.current = null; saveViewport() })
    map.on('style.load', () => {
      forgetStyleState(map)
      forgetMapStyleEffects(map)
      styleReadyRef.current = true
      setStyleGeneration((value) => value + 1)
    })
    // The arrival tilt levels out once the user pans away.
    map.on('dragend', () => {
      if (map.getPitch() > 1 && lookRef.current.buildings3d) map.easeTo({ pitch: 0, duration: motionEnabledRef.current ? 600 : 0 })
    })
    map.on('idle', collectLoadedPlaces)
    map.on('click', handleClick)
    map.on('error', () => {
      if (!mapLoaded) onMapStatusChangeRef.current('unavailable')
    })

    return () => {
      resizeObserver.disconnect()
      cancelAnimationFrame(hoverFrame)
      window.clearTimeout(hoverTimer)
      hoverPopup.remove()
      markerRef.current?.remove()
      selectedLabelMarkerRef.current?.remove()
      companionMarkerRef.current?.remove()
      companionMarkerRef.current = null
      map.remove()
      mapRef.current = null
      if (activeArchiveKeyRef.current) pmtilesProtocol.tiles.delete(activeArchiveKeyRef.current)
      activeArchiveKeyRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    if (!selectedPlace) {
      markerRef.current?.remove()
      markerRef.current = null
      markerPlaceIdRef.current = null
      return
    }

    markerRef.current?.remove()
    const placeChanged = markerPlaceIdRef.current !== selectedPlace.id
    // After a walk the traveller stands where they stopped, facing the way they walked, until the next place.
    const standing = walkPosition?.coordinates ?? selectedPlace.coordinates
    const element = createTravellerMarkerElement(travellerMarker, selectedPlace.name, motionEnabled, walkPosition?.bearing ?? travellerMarkerBearing(legs))
    element.dataset.coordinates = `${standing[0].toFixed(5)},${standing[1].toFixed(5)}`
    if (travelRef.current.hiddenLegId) element.classList.add('journey-marker-hidden')
    markerRef.current = new maplibregl.Marker({ element, anchor: travellerMarker === 'pin' ? 'bottom' : 'center' })
      .setLngLat(standing)
      .addTo(map)
    markerPlaceIdRef.current = selectedPlace.id
    if (placeChanged) pulseMarker(markerRef.current.getElement(), motionEnabled)
  }, [legs, motionEnabled, selectedPlace, travellerMarker, walkPosition])

  useEffect(() => {
    const map = mapRef.current
    selectedLabelMarkerRef.current?.remove()
    selectedLabelMarkerRef.current = null
    if (!map || !selectedPlace || (labelLanguage === 'local' && labelDensity === 'all')) return
    const element = document.createElement('span')
    element.className = 'selected-place-map-label'
    element.setAttribute('aria-hidden', 'true')
    element.style.pointerEvents = 'none'
    const english = selectedPlace.englishName ?? selectedPlace.internationalName
    element.textContent = labelLanguage === 'english'
      ? english || selectedPlace.name
      : labelLanguage === 'both' && english && english !== selectedPlace.name
        ? `${selectedPlace.name}\n${english}`
        : selectedPlace.name
    selectedLabelMarkerRef.current = new maplibregl.Marker({ element, anchor: 'bottom', offset: [0, -20] })
      .setLngLat(selectedPlace.coordinates)
      .addTo(map)
  }, [labelDensity, labelLanguage, selectedPlace])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !selectedPlace || companionMarker === 'hidden') {
      companionMarkerRef.current?.remove()
      companionMarkerRef.current = null
      return
    }

    const options = { personaId: companionPersonaId, name: companionName, color: companionColor, spriteUrl: companionSpriteUrl, marker: companionMarker, motionEnabled }
    let marker = companionMarkerRef.current
    if (!marker) {
      const element = createCompanionMarkerElement(options)
      marker = new maplibregl.Marker({ element, anchor: 'center', offset: companionOffset(companionMarker, travellerMarker) })
        .setLngLat(walkPosition?.coordinates ?? selectedPlace.coordinates)
        .addTo(map)
      companionMarkerRef.current = marker
    } else {
      updateCompanionMarkerElement(marker.getElement(), options)
      marker.setOffset(companionOffset(companionMarker, travellerMarker))
      marker.setLngLat(walkPosition?.coordinates ?? selectedPlace.coordinates)
    }

    const element = marker.getElement()
    const tokenButton = element.querySelector<HTMLButtonElement>('.companion-map-token')
    const card = element.querySelector<HTMLElement>('.companion-map-card')
    const talkButton = element.querySelector<HTMLButtonElement>('.companion-map-card-talk')
    const hideButton = element.querySelector<HTMLButtonElement>('.companion-map-card-hide')
    if (!tokenButton || !card || !talkButton || !hideButton) return

    const toggleCard = (event: MouseEvent) => {
      event.stopPropagation()
      card.hidden = !card.hidden
      tokenButton.setAttribute('aria-expanded', String(!card.hidden))
    }
    const talk = (event: MouseEvent) => {
      event.stopPropagation()
      closeCompanionCard(element)
      onCompanionTalkRef.current()
    }
    const hide = (event: MouseEvent) => {
      event.stopPropagation()
      closeCompanionCard(element)
      onHideCompanionRef.current()
    }
    const closeOutside = (event: PointerEvent) => {
      if (!element.contains(event.target as Node)) closeCompanionCard(element)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || card.hidden) return
      event.preventDefault()
      event.stopPropagation()
      closeCompanionCard(element)
      tokenButton.focus()
    }
    const syncOffset = () => {
      let offset = companionOffset(companionMarker, travellerMarker)
      if (companionMarker === 'walking-beside' && selectedPlaceLabelOverlaps(map, selectedPlace, offset, styleReadyRef.current)) offset = [-offset[0], offset[1]]
      companionMarkerRef.current?.setOffset(offset)
    }
    const syncWhileMapMoves = () => {
      if (companionMarker === 'walking-beside') syncOffset()
    }

    tokenButton.addEventListener('click', toggleCard)
    talkButton.addEventListener('click', talk)
    hideButton.addEventListener('click', hide)
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    map.on('moveend', syncWhileMapMoves)
    syncOffset()

    return () => {
      tokenButton.removeEventListener('click', toggleCard)
      talkButton.removeEventListener('click', talk)
      hideButton.removeEventListener('click', hide)
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
      map.off('moveend', syncWhileMapMoves)
    }
  }, [companionColor, companionMarker, companionName, companionPersonaId, companionSpriteUrl, motionEnabled, selectedPlace, styleGeneration, travellerMarker, walkPosition])

  // Walk mode starts from where the traveller marker is and moves it (and the companion) along the streets.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !walking || !selectedPlace) return
    setFaintRoute(null)
    let lastMarkerDataUpdate = 0
    let lastMarkerBearing: number | null = null
    const start = walkPosition?.coordinates ?? markerRef.current?.getLngLat().toArray() as [number, number] | undefined ?? selectedPlace.coordinates
    const control = startMapWalk(map, {
      start: start ?? selectedPlace.coordinates,
      initialPath: walkedPath,
      motionEnabled: () => motionEnabledRef.current,
      buildings3d: () => Boolean(lookRef.current?.buildings3d),
      travellerElement: () => markerRef.current?.getElement(),
      moveTraveller: (coordinates, bearing) => {
        markerRef.current?.setLngLat(coordinates)
        const element = markerRef.current?.getElement()
        if (element && (lastMarkerBearing === null || Math.abs(((bearing - lastMarkerBearing + 540) % 360) - 180) >= 0.1)) {
          element.style.setProperty('--traveller-marker-bearing', `${bearing}deg`)
          lastMarkerBearing = bearing
        }
        const now = performance.now()
        if (element && now - lastMarkerDataUpdate >= 100) {
          element.dataset.coordinates = `${coordinates[0].toFixed(5)},${coordinates[1].toFixed(5)}`
          lastMarkerDataUpdate = now
        }
      },
      moveCompanion: (coordinates) => {
        companionMarkerRef.current?.setLngLat(coordinates)
      },
      onStop: (problem) => onWalkStopRef.current?.(problem),
      onNotice: (notice) => onWalkNoticeRef.current?.(notice),
      onStoryClockAdvance,
      onJunctions: setJunctions,
      onCameraMoved: () => recomputeRef.current?.(),
      onPath: (path) => {
        const map = mapRef.current
        if (!map || !styleReadyRef.current) return
        containerRef.current?.setAttribute('data-walked-path-length', String(path.length))
        onWalkedPathRef.current?.(path)
        // Defer the (potentially heavy) GeoJSON source redraw off the walk tick so it cannot stall
        // the companion's requestAnimationFrame loop. Only the latest path is flushed, once per frame.
        if (pathFlushRef.current !== null) window.cancelAnimationFrame(pathFlushRef.current)
        pathFlushRef.current = window.requestAnimationFrame(() => {
          pathFlushRef.current = null
          const source = map.getSource('walked-path') as maplibregl.GeoJSONSource | undefined
          if (source) {
            try {
              source.setData({
                type: 'FeatureCollection',
                features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: path } }],
              })
            } catch { /* keep the previously drawn path if the redraw fails */ }
          }
        })
      },
      // Where the traveller stopped, saved with the journey so a reload or rewind puts them back there.
      onWalkStopped: (position) => {
        if (position) onWalkPositionRef.current?.(position)
      },
      companionFollows: companionMarker === 'walking-beside',
      places: () => loadedPlacesRef.current,
      savedPlaces: () => savedPlacesRef.current ?? [],
      visitedPlaceIds: () => visitedIdsRef.current,
      zoneBounds: zoneBoundsRef.current,
      isOffline: () => isOfflineRef.current,
      onHints: (hints) => {
        setHints(hints)
        onNarrationHintsRef.current?.(hints)
      },
      onPosition: (pos) => {
        travellerPosRef.current = pos
        onNarrationPositionRef.current?.(pos)
      },
      hintCardOpen: () => hintCardOpenRef.current,
      onHintAction: (hint) => {
        if (hint) {
          hintCardOpenRef.current = true
          setFocusedHint(hint)
          setHintCardOpen(true)
        } else {
          hintCardOpenRef.current = false
          setHintCardOpen(false)
          setFocusedHint(null)
        }
      },
      onHintFocused: (hint) => {
        if (!hintCardOpenRef.current) setFocusedHint(hint)
      },
      speedMultiplier: () => walkSpeedRef.current ?? 1,
    })
    walkControlRef.current = control
    control.setPaused(walkPausedRef.current)
    if (pendingWalkTargetRef.current) {
      control.walkTo(pendingWalkTargetRef.current)
      pendingWalkTargetRef.current = null
    }
    return control.stop
    // selectedPlace is read once at the start; App stops walking when the place changes.
  }, [walking])

  useEffect(() => {
    walkControlRef.current?.setPaused(walkPaused)
  }, [walkPaused])

  // Draw the path walked so far, using the chosen route style (TODO-gameplay.md 4.2 "Walked path").
  // The line stays visible after walking stops; onPath redraws it while walking. Only removed when
  // the style changes or the component unmounts.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !styleReadyRef.current) return
    const sourceId = 'walked-path'
    const layerId = 'walked-path-line'
    if (map.getSource(sourceId)) return
    const color = routeColorRef.current === 'companion' ? companionColorRef.current : '#d5ef9a'
    const appearance = routeLineAppearance(routeStyleRef.current, color, 3, 0.8)
    map.addSource(sourceId, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
    const firstSymbol = map.getStyle().layers.find((layer) => layer.type === 'symbol')?.id
    const routeUnderlay = ['walking-route-underlay', 'journey-legs-muted-underlay', 'journey-legs-active-underlay'].find((id) => map.getLayer(id))
    map.addLayer({
      id: layerId,
      type: 'line',
      source: sourceId,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': appearance.color,
        'line-width': appearance.width,
        'line-opacity': appearance.opacity,
        ...(appearance.dasharray ? { 'line-dasharray': appearance.dasharray } : {}),
      },
    }, firstSymbol ?? routeUnderlay)
    return () => {
      if (map.getLayer(layerId)) map.removeLayer(layerId)
      if (map.getSource(sourceId)) map.removeSource(sourceId)
    }
  }, [styleGeneration])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !styleReadyRef.current || walking) return
    const source = map.getSource('walked-path') as maplibregl.GeoJSONSource | undefined
    if (!source) return
    containerRef.current?.setAttribute('data-walked-path-length', String(walkedPath.length))
    source.setData({
      type: 'FeatureCollection',
      features: walkedPath.length > 1
        ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: walkedPath } }]
        : [],
    })
  }, [walkedPath, walking, styleGeneration])

  // Draw chevrons at junctions ahead while walking.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !walking) {
      junctionMarkersRef.current.forEach((m) => m.remove())
      junctionMarkersRef.current = []
      return
    }
    junctionMarkersRef.current.forEach((m) => m.remove())
    junctionMarkersRef.current = []
    for (const junction of junctions) {
      const element = createJunctionChevronElement(junction)
      setChevronBearing(element, map.getBearing())
      const marker = new maplibregl.Marker({ element, anchor: 'center' })
        .setLngLat(junction.coordinates)
        .addTo(map)
      junctionMarkersRef.current.push(marker)
    }
    const onRotate = () => junctionMarkersRef.current.forEach((marker) => setChevronBearing(marker.getElement(), map.getBearing()))
    map.on('rotate', onRotate)
    return () => {
      map.off('rotate', onRotate)
      junctionMarkersRef.current.forEach((m) => m.remove())
      junctionMarkersRef.current = []
    }
  }, [walking, junctions])

  useEffect(() => {
    const ids = new Set<string>()
    for (const leg of legs ?? []) {
      if (leg.from) ids.add(leg.from.id)
      if (leg.to) ids.add(leg.to.id)
    }
    visitedIdsRef.current = ids
  }, [legs])

  // Draw hint bubbles at hinted places while walking (TODO-gameplay.md 4.2 "How hints look").
  // Bubbles that overlap another bubble or an edge arrow are hidden (collision avoidance); the focused
  // hint is always shown.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !walking) {
      hintMarkersRef.current.forEach((m) => m.remove())
      hintMarkersRef.current = []
      return
    }
    hintMarkersRef.current.forEach((m) => m.remove())
    hintMarkersRef.current = []
    const focused = hints.find((hint) => hint.place.id === focusedHint?.place.id) ?? hints[0]
    const isTouch = window.matchMedia('(hover: none) and (pointer: coarse)').matches
    const kept = new Set(resolveCollisions(walkScreenObjects(map, hints, edgeArrows, focused)))
    for (const hint of hints) {
      if (!kept.has(`hint:${hint.place.id}`)) continue
      const element = createHintBubbleElement(hint, hint === focused, isTouch)
      element.onclick = (event) => {
        event.stopPropagation()
        hintCardOpenRef.current = true
        setFocusedHint(hint)
        setHintCardOpen(true)
        walkControlRef.current?.walkTo(hint.place.coordinates)
      }
      element.addEventListener('pointerdown', (event) => event.stopPropagation())
      element.addEventListener('touchstart', (event) => event.stopPropagation(), { passive: true })
      const marker = new maplibregl.Marker({ element, anchor: 'bottom', offset: [0, -8] })
        .setLngLat(hint.place.coordinates)
        .addTo(map)
      hintMarkersRef.current.push(marker)
    }
    return () => {
      hintMarkersRef.current.forEach((m) => m.remove())
      hintMarkersRef.current = []
    }
  }, [walking, hints, edgeArrows, focusedHint])

  // Compute edge arrows for off-screen saved places within 1 km of the traveller (TODO-gameplay.md 4.2 "Hints beyond the screen").
  useEffect(() => {
    const map = mapRef.current
    if (!map || !walking) return
    const recompute = () => {
      const bounds = map.getBounds()
      const centre = map.getCenter()
      const centrePoint = map.project(centre)
      const container = map.getContainer()
      const width = container.clientWidth
      const height = container.clientHeight
      const traveller = travellerPosRef.current
      const arrows: Array<{ place: Place; point: [number, number]; distance: number; bearing: number }> = []
      for (const place of savedPlaces ?? []) {
        if (bounds.contains(place.coordinates)) continue
        const distance = traveller ? metresBetween(traveller.coordinates, place.coordinates) : 0
        if (traveller && distance > 1000) continue
        const label = `${place.name} · ${Math.round(distance)} m`
        const [arrowWidth, arrowHeight] = edgeArrowSize(label)
        const edge = edgeIntersection(centrePoint, map.project(place.coordinates), width, height, arrowWidth / 2 + 8, arrowHeight / 2 + 8)
        const geoPoint = map.unproject(new maplibregl.Point(edge.x, edge.y))
        const placePoint = map.project(place.coordinates)
        const dx = placePoint.x - centrePoint.x
        const dy = placePoint.y - centrePoint.y
        const screenBearing = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360
        arrows.push({ place, point: [geoPoint.lng, geoPoint.lat], distance, bearing: screenBearing })
      }
      setEdgeArrows(arrows)
    }
    recomputeRef.current = recompute
    map.on('moveend', recompute)
    recompute()
    return () => { map.off('moveend', recompute) }
  }, [walking, savedPlaces])

  // Render edge arrows at the map edge while walking.
  // Arrows that overlap a kept hint bubble are hidden (collision avoidance); focused hints always win.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !walking) {
      edgeArrowMarkersRef.current.forEach((m) => m.remove())
      edgeArrowMarkersRef.current = []
      return
    }
    edgeArrowMarkersRef.current.forEach((m) => m.remove())
    edgeArrowMarkersRef.current = []
    const kept = new Set(resolveCollisions(walkScreenObjects(map, hints, edgeArrows, focusedHint)))
    for (const arrow of edgeArrows) {
      if (!kept.has(`arrow:${arrow.place.id}`)) continue
      const element = createEdgeArrowElement(arrow)
      element.onclick = (event) => {
        event.stopPropagation()
        walkControlRef.current?.turnTowards(arrow.bearing)
        const route = walkControlRef.current?.routeTo(arrow.place.coordinates)
        if (route) setFaintRoute(route)
        else walkControlRef.current?.turnTowards(arrow.bearing)
      }
      const marker = new maplibregl.Marker({ element, anchor: 'center' })
        .setLngLat(arrow.point)
        .addTo(map)
      edgeArrowMarkersRef.current.push(marker)
    }
    return () => {
      edgeArrowMarkersRef.current.forEach((m) => m.remove())
      edgeArrowMarkersRef.current = []
    }
  }, [walking, edgeArrows, hints, focusedHint])

  // Draw a faint dashed line showing the route to a place beyond the screen, when an edge arrow is clicked.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !styleReadyRef.current) return
    const sourceId = 'faint-route'
    const layerId = 'faint-route-line'
    if (faintRoute) {
      map.getContainer().dataset.faintRouteLength = String(faintRoute.length)
      if (!map.getSource(sourceId)) {
        map.addSource(sourceId, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
      }
      const source = map.getSource(sourceId) as maplibregl.GeoJSONSource
      try {
        source.setData({
          type: 'FeatureCollection',
          features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: faintRoute } }],
        })
      } catch { /* keep the previously drawn route if the redraw fails */ }
      if (!map.getLayer(layerId)) {
        map.addLayer({
          id: layerId,
          type: 'line',
          source: sourceId,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#999999',
            'line-width': 3,
            'line-opacity': 0.4,
            'line-dasharray': [4, 2],
          },
        })
      }
    } else {
      delete map.getContainer().dataset.faintRouteLength
      if (map.getLayer(layerId)) map.removeLayer(layerId)
      if (map.getSource(sourceId)) map.removeSource(sourceId)
    }
    return () => {
      delete map.getContainer().dataset.faintRouteLength
      if (map.getLayer(layerId)) map.removeLayer(layerId)
      if (map.getSource(sourceId)) map.removeSource(sourceId)
    }
  }, [faintRoute])

  // Render hint card when open (TODO-gameplay.md 4.2 "Hint card").
  useEffect(() => {
    const map = mapRef.current
    if (!map || !walking || !hintCardOpen || !focusedHint) {
      hintCardMarkerRef.current?.remove()
      hintCardMarkerRef.current = null
      return
    }
    hintCardMarkerRef.current?.remove()
    const isTouch = window.matchMedia('(hover: none) and (pointer: coarse)').matches
    const element = createHintCardElement(
      focusedHint,
      isTouch,
      () => { onHintStepInRef.current?.(focusedHint.place); hintCardOpenRef.current = false; setHintCardOpen(false) },
      () => { onHintLookAroundRef.current?.(focusedHint.place); hintCardOpenRef.current = false; setHintCardOpen(false) },
      () => { onHintAskRef.current?.(focusedHint.place); hintCardOpenRef.current = false; setHintCardOpen(false) },
      () => { onHintSaveRef.current?.(focusedHint.place); hintCardOpenRef.current = false; setHintCardOpen(false) },
      narrationMode,
    )
    const mapContainer = map.getContainer()
    const dockToMap = window.matchMedia('(max-width: 1100px)').matches
    let marker: Marker
    let cleanupDock: (() => void) | null = null
    if (dockToMap) {
      element.style.width = `${Math.max(0, mapContainer.clientWidth - 20)}px`
      marker = new maplibregl.Marker({ element, anchor: 'bottom-left' })
        .setLngLat(map.unproject(new maplibregl.Point(10, Math.max(0, mapContainer.clientHeight - 10))))
        .addTo(map)
      const positionAtMapBottom = () => {
        element.style.width = `${Math.max(0, mapContainer.clientWidth - 20)}px`
        marker.setLngLat(map.unproject(new maplibregl.Point(10, Math.max(0, mapContainer.clientHeight - 10))))
      }
      map.on('move', positionAtMapBottom)
      map.on('resize', positionAtMapBottom)
      cleanupDock = () => {
        map.off('move', positionAtMapBottom)
        map.off('resize', positionAtMapBottom)
      }
      positionAtMapBottom()
      const travellerPos = travellerPosRef.current?.coordinates ?? walkPosition?.coordinates ?? selectedPlace?.coordinates
      if (travellerPos) {
        const point = map.project(travellerPos)
        const cardTop = mapContainer.clientHeight - 10 - element.offsetHeight
        const travellerHeight = markerRef.current?.getElement().offsetHeight ?? 26
        const travellerMaxY = cardTop - travellerHeight / 2 - 28
        if (point.y > travellerMaxY) {
          map.panBy([0, point.y - travellerMaxY], { duration: motionEnabledRef.current ? 300 : 0 })
        }
      }
    } else {
      marker = new maplibregl.Marker({ element, anchor: 'left', offset: [12, 0] })
        .setLngLat(focusedHint.place.coordinates)
        .addTo(map)
      marker.setOffset([12, -element.offsetHeight / 2])
    }
    hintCardMarkerRef.current = marker
    // Focus the first button so keyboard users can act immediately.
    const firstButton = element.querySelector('button')
    if (firstButton) firstButton.focus()
    return () => {
      cleanupDock?.()
      marker.remove()
      if (hintCardMarkerRef.current === marker) hintCardMarkerRef.current = null
    }
  }, [walking, hintCardOpen, focusedHint, narrationMode, walkPosition, selectedPlace])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !selectedPlace) return
    const pitch = arrivalPitch()
    const target = { center: selectedPlace.coordinates, zoom: Math.max(map.getZoom(), pitch === undefined ? 14 : 15.5), ...(pitch === undefined ? {} : { pitch }) }
    map.flyTo({ ...target, duration: motionEnabledRef.current ? 1000 : 0 })
    flyTargetRef.current = target
  }, [selectedPlace])

  // Animate a move to a new place: fit both places, draw the line with a moving head, then reveal the marker.
  // Declared before the route and legs effects so they can see the move is animating and hold back their lines.
  useEffect(() => {
    const map = mapRef.current
    const leg = legs?.at(-1)
    if (!map || !leg || leg.id === lastLegIdRef.current) return
    lastLegIdRef.current = leg.id
    travelRef.current.cancel?.()
    const kind = travelKind(leg)
    if (!motionEnabledRef.current || kind === 'arrive') return

    const { fitMs, drawMs, settleMs } = travelTimeline(kind)
    const path = travelPath(leg)
    const sourceId = 'journey-travel'
    const lineId = 'journey-travel-line'
    const underlayId = 'journey-travel-underlay'
    const headId = 'journey-travel-head'
    const timers: number[] = []
    let frame = 0
    let finished = false
    const travelData = (coordinates: [number, number][]) => ({
      type: 'FeatureCollection' as const,
      features: [
        { type: 'Feature' as const, properties: { part: 'line' }, geometry: { type: 'LineString' as const, coordinates: coordinates.length > 1 ? coordinates : [coordinates[0], coordinates[0]] } },
        { type: 'Feature' as const, properties: { part: 'head' }, geometry: { type: 'Point' as const, coordinates: coordinates[coordinates.length - 1] } },
      ],
    })

    const restore = () => {
      travelRef.current = { hiddenLegId: null, kind: null, cancel: null }
      markerRef.current?.getElement().classList.remove('journey-marker-hidden')
      if (mapRef.current !== map) return
      if (map.getLayer(headId)) map.removeLayer(headId)
      if (map.getLayer(lineId)) map.removeLayer(lineId)
      if (map.getLayer(underlayId)) map.removeLayer(underlayId)
      if (map.getSource(sourceId)) map.removeSource(sourceId)
      const presentation = routePresentationRef.current
      const color = presentation.routeColor === 'companion' ? presentation.companionColor : '#d5ef9a'
      applyRouteLinePaint(map, 'walking-route-line', 'walking-route-underlay', routeLineAppearance(presentation.routeStyle, color, 4, 0.9))
      if (map.getLayer(FLOW_LAYER_ID)) map.setPaintProperty(FLOW_LAYER_ID, 'line-opacity', 0.85)
      refreshLegsRef.current()
    }
    const finish = () => {
      if (finished) return
      finished = true
      companionMarkerRef.current?.setLngLat(leg.to.coordinates)
      restore()
      pulseMarker(markerRef.current?.getElement(), motionEnabledRef.current)
      if (mapRef.current !== map) return
      const pitch = arrivalPitch()
      const target = { center: leg.to.coordinates, zoom: Math.max(map.getZoom(), pitch === undefined ? 14 : 15.5), ...(pitch === undefined ? {} : { pitch }) }
      map.flyTo({ ...target, duration: settleMs })
      flyTargetRef.current = target
    }

    travelRef.current = {
      hiddenLegId: leg.id,
      kind,
      cancel: () => {
        cancelAnimationFrame(frame)
        timers.forEach((timer) => window.clearTimeout(timer))
        if (!finished) { finished = true; restore() }
      },
    }
    try {
      // Throws if the style itself is not loaded yet (isStyleLoaded() is also false while tiles load, so not used).
      map.addSource(sourceId, { type: 'geojson', data: travelData([path[0]]) })
    } catch {
      travelRef.current = { hiddenLegId: null, kind: null, cancel: null }
      return
    }
    markerRef.current?.getElement().classList.add('journey-marker-hidden')
    if (companionMarkerModeRef.current === 'walking-beside') companionMarkerRef.current?.setLngLat(path[0])
    refreshLegsRef.current()
    if (map.getLayer('walking-route-line')) map.setPaintProperty('walking-route-line', 'line-opacity', 0)
    if (map.getLayer(FLOW_LAYER_ID)) map.setPaintProperty(FLOW_LAYER_ID, 'line-opacity', 0)
    const presentation = routePresentationRef.current
    const routeLineColor = presentation.routeColor === 'companion' ? presentation.companionColor : '#d5ef9a'
    const isRouted = kind === 'routed'
    const appearance = routeLineAppearance(isRouted ? presentation.routeStyle : 'solid', isRouted ? routeLineColor : '#a5b6aa', isRouted ? 4.5 : 3, 0.95)
    if (!isRouted) appearance.dasharray = [1.2, 1.6]
    map.addLayer({ id: underlayId, type: 'line', source: sourceId, filter: ['==', ['get', 'part'], 'line'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': appearance.underlay?.color ?? appearance.color, 'line-width': appearance.underlay?.width ?? 0, 'line-opacity': appearance.underlay?.opacity ?? 0, 'line-blur': appearance.underlay?.blur ?? 0 } })
    map.addLayer({ id: lineId, type: 'line', source: sourceId, filter: ['==', ['get', 'part'], 'line'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': appearance.color, 'line-width': appearance.width, 'line-opacity': appearance.opacity, 'line-blur': appearance.blur ?? 0, ...(appearance.dasharray ? { 'line-dasharray': appearance.dasharray } : {}) } })
    map.addLayer({ id: headId, type: 'circle', source: sourceId, filter: ['==', ['get', 'part'], 'head'], paint: { 'circle-radius': 6, 'circle-color': appearance.color, 'circle-stroke-color': '#12201c', 'circle-stroke-width': 2 } })

    map.stop()
    flyTargetRef.current = null
    const container = map.getContainer()
    const padding = Math.max(16, Math.min(70, Math.round(Math.min(container.clientWidth, container.clientHeight) * 0.15)))
    const bounds = path.reduce((result, coordinate) => result.extend(coordinate), new maplibregl.LngLatBounds(path[0], path[0]))
    // Drawn top-down: a tilted camera from the last arrival would distort the line.
    map.fitBounds(bounds, { padding, maxZoom: 16, duration: fitMs, pitch: 0, bearing: 0 })
    timers.push(window.setTimeout(() => {
      const start = performance.now()
      const step = (now: number) => {
        if (mapRef.current !== map) return
        const elapsed = now - start
        const t = Math.min(1, elapsed / drawMs)
        ;(map.getSource(sourceId) as maplibregl.GeoJSONSource | undefined)?.setData(travelData(partialPath(path, easeInOut(t))))
        const companionFollowing = companionMarkerModeRef.current === 'walking-beside'
        if (companionFollowing) {
          const companionProgress = Math.max(0, Math.min(1, (elapsed - 150) / drawMs))
          const companionPosition = partialPath(path, easeInOut(companionProgress)).at(-1)
          if (companionPosition) companionMarkerRef.current?.setLngLat(companionPosition)
        }
        if (t < 1 || (companionFollowing && elapsed < drawMs + 150)) frame = requestAnimationFrame(step)
        else finish()
      }
      frame = requestAnimationFrame(step)
    }, fitMs))
  }, [legs])

  useEffect(() => () => travelRef.current.cancel?.(), [])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (localArchive) {
      const sourceKey = localArchive.pmtiles.source.getKey()
      pmtilesProtocol.add(localArchive.pmtiles)
      styleReadyRef.current = false
      map.setStyle(localArchiveStyle(localArchive), { diff: false })
      map.fitBounds(localArchive.bounds, { padding: 32, duration: 0 })
      activeArchiveKeyRef.current = sourceKey
    } else if (activeArchiveKeyRef.current) {
      styleReadyRef.current = false
      map.setStyle(OPENFREEMAP_STYLE, { diff: false })
      pmtilesProtocol.tiles.delete(activeArchiveKeyRef.current)
      activeArchiveKeyRef.current = null
    }
  }, [localArchive])

  const zoneBoundsKey = offlineZone?.bounds.join(',') ?? ''
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const sourceId = 'offline-zone-boundary'
    const fillId = 'offline-zone-fill'
    const lineId = 'offline-zone-line'
    const clearMarkers = () => {
      zoneMarkersRef.current.forEach((marker) => marker.remove())
      zoneMarkersRef.current = []
    }
    const removeOverlay = () => {
      clearMarkers()
      if (!styleReadyRef.current) return
      if (map.getLayer(lineId)) map.removeLayer(lineId)
      if (map.getLayer(fillId)) map.removeLayer(fillId)
      if (map.getSource(sourceId)) map.removeSource(sourceId)
    }
    const drawZone = () => {
      if (!offlineZone) {
        removeOverlay()
        return
      }
      const [west, south, east, north] = offlineZone.bounds
      if (styleReadyRef.current) {
        const data = {
          type: 'Feature' as const,
          properties: {},
          geometry: { type: 'Polygon' as const, coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]] },
        }
        const source = map.getSource(sourceId) as maplibregl.GeoJSONSource | undefined
        if (source) source.setData(data)
        else map.addSource(sourceId, { type: 'geojson', data })
        if (!map.getLayer(fillId)) map.addLayer({ id: fillId, type: 'fill', source: sourceId, paint: { 'fill-color': '#d5ef9a', 'fill-opacity': 0.08 } })
        if (!map.getLayer(lineId)) map.addLayer({ id: lineId, type: 'line', source: sourceId, paint: { 'line-color': '#d5ef9a', 'line-width': 2, 'line-dasharray': [2, 2], 'line-opacity': 0.9 } })
      }

      clearMarkers()
      if (!zoneEditing) return
      const center: [number, number] = [(west + east) / 2, (south + north) / 2]
      const addHandle = (label: string, coordinates: [number, number], className: string, onDragEnd: (marker: Marker) => void) => {
        const element = document.createElement('button')
        element.type = 'button'
        element.className = className
        element.setAttribute('aria-label', label)
        element.title = label
        const marker = new maplibregl.Marker({ element, anchor: 'center', draggable: true })
          .setLngLat(coordinates)
          .addTo(map)
        marker.on('dragend', () => onDragEnd(marker))
        zoneMarkersRef.current.push(marker)
      }
      const minSpan = 0.001
      const corners: Array<{ label: string; lng: number; lat: number; westSide: boolean; southSide: boolean }> = [
        { label: 'Resize southwest corner', lng: west, lat: south, westSide: true, southSide: true },
        { label: 'Resize southeast corner', lng: east, lat: south, westSide: false, southSide: true },
        { label: 'Resize northeast corner', lng: east, lat: north, westSide: false, southSide: false },
        { label: 'Resize northwest corner', lng: west, lat: north, westSide: true, southSide: false },
      ]
      for (const corner of corners) {
        addHandle(corner.label, [corner.lng, corner.lat], 'offline-zone-handle', (marker) => {
          const point = marker.getLngLat()
          const longitude = Math.max(-180, Math.min(180, point.lng))
          const latitude = Math.max(-85.05112878, Math.min(85.05112878, point.lat))
          const nextWest = corner.westSide ? Math.min(longitude, east - minSpan) : west
          const nextEast = corner.westSide ? east : Math.max(longitude, west + minSpan)
          const nextSouth = corner.southSide ? Math.min(latitude, north - minSpan) : south
          const nextNorth = corner.southSide ? north : Math.max(latitude, south + minSpan)
          onZoneBoundsChangeRef.current([nextWest, nextSouth, nextEast, nextNorth])
        })
      }
      addHandle('Move offline zone', center, 'offline-zone-move-handle', (marker) => {
        const point = marker.getLngLat()
        const lngDelta = point.lng - center[0]
        const latDelta = point.lat - center[1]
        const width = east - west
        const height = north - south
        const movedWest = Math.max(-180, Math.min(180 - width, west + lngDelta))
        const movedSouth = Math.max(-85.05112878, Math.min(85.05112878 - height, south + latDelta))
        onZoneBoundsChangeRef.current([movedWest, movedSouth, movedWest + width, movedSouth + height])
      })
    }

    drawZone()
    return () => {
      removeOverlay()
    }
  }, [zoneBoundsKey, offlineZone?.maxZoom, zoneEditing, localArchive, styleGeneration])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !route) return
    const sourceId = 'walking-route'
    const layerId = 'walking-route-line'
    const underlayId = 'walking-route-underlay'
    const removeRoute = () => {
      if (map.getLayer(layerId)) map.removeLayer(layerId)
      if (map.getLayer(underlayId)) map.removeLayer(underlayId)
      if (map.getSource(sourceId)) map.removeSource(sourceId)
    }
    const drawRoute = () => {
      removeRoute()
      map.addSource(sourceId, {
        type: 'geojson',
        data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: route.coordinates } },
      })
      const animating = travelRef.current.hiddenLegId !== null
      const color = routeColor === 'companion' ? companionColor : '#d5ef9a'
      const appearance = routeLineAppearance(routeStyle, color, 4, animating ? 0 : 0.9)
      map.addLayer({ id: underlayId, type: 'line', source: sourceId, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': appearance.underlay?.color ?? appearance.color, 'line-width': appearance.underlay?.width ?? 0, 'line-opacity': appearance.underlay?.opacity ?? 0, 'line-blur': appearance.underlay?.blur ?? 0 } })
      map.addLayer({ id: layerId, type: 'line', source: sourceId, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': appearance.color, 'line-width': appearance.width, 'line-opacity': appearance.opacity, 'line-blur': appearance.blur ?? 0, ...(appearance.dasharray ? { 'line-dasharray': appearance.dasharray } : {}) } })
      // While a move is animating, the travel effect owns the camera and reveals this line at the end.
      if (route.coordinates.length > 1 && !animating) {
        const bounds = route.coordinates.reduce((result, coordinate) => result.extend(coordinate), new maplibregl.LngLatBounds(route.coordinates[0], route.coordinates[0]))
        map.fitBounds(bounds, { padding: 48, maxZoom: 14, duration: motionEnabledRef.current ? 1000 : 0 })
      }
    }
    if (styleReadyRef.current) drawRoute()
    return removeRoute
  }, [route, localArchive, styleGeneration])

  // Journey legs overlay: earlier and active routed legs share the selected style; unrouted legs stay dashed grey.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const sourceId = 'journey-legs'
    overlayPlacesRef.current.visited = new Map((legs ?? []).flatMap((leg) => [leg.from, leg.to].filter((place): place is Place => Boolean(place && place.id !== legs?.at(-1)?.to.id)).map((place) => [place.id, place] as const)))
    const photoRequests = new Set<string>()
    const makeData = () => {
      const data = legFeatureCollection(legs ?? [], travelRef.current.hiddenLegId, visitedMarkers, visitedPhotoUrls)
      return {
        ...data,
        features: data.features.map((feature) => {
          if (!('markerOrder' in feature.properties)) return feature
          const { markerOrder, markerLetter, photoUrl } = feature.properties
          const number = String(markerOrder)
          let iconImage: string
          let iconText = ''
          if (visitedMarkers === 'dots') {
            iconImage = 'visited-marker-dots'
            ensureVisitedIcon(map, iconImage, 'dots', '')
          } else if (visitedMarkers === 'stamps') {
            iconImage = `visited-marker-stamp-${markerLetter}`
            ensureVisitedIcon(map, iconImage, 'stamps', markerLetter)
          } else if (visitedMarkers === 'photo-thumbnails') {
            iconImage = `visited-marker-number-${number}`
            ensureVisitedIcon(map, iconImage, 'numbered-stops', number)
            if (photoUrl) {
              const photoId = visitedPhotoIconId(photoUrl)
              if (map.hasImage(photoId)) iconImage = photoId
              else if (!photoRequests.has(photoId)) {
                photoRequests.add(photoId)
                const image = new Image()
                image.crossOrigin = 'anonymous'
                image.onload = () => {
                  if (mapRef.current !== map || !styleReadyRef.current || !map.getSource(sourceId)) return
                  try {
                    const canvas = visitedIconCanvas('photo-thumbnails', '', image)
                    const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
                    map.addImage(photoId, { width: pixels.width, height: pixels.height, data: pixels.data }, { pixelRatio: 2 })
                  } catch { /* Keep the numbered fallback when artwork cannot be registered. */ }
                  ;(map.getSource(sourceId) as maplibregl.GeoJSONSource | undefined)?.setData(makeData())
                }
                image.src = photoUrl
              }
            }
          } else {
            iconImage = `visited-marker-number-${number}`
            ensureVisitedIcon(map, iconImage, 'numbered-stops', number)
          }
          return { ...feature, properties: { ...feature.properties, iconImage } }
        }),
      }
    }
    const apply = () => {
      const data = makeData()
      const existing = map.getSource(sourceId) as maplibregl.GeoJSONSource | undefined
      if (existing) existing.setData(data)
      else map.addSource(sourceId, { type: 'geojson', data })
      const layers: Array<Parameters<MapLibreMap['addLayer']>[0] & { id: string }> = [
        { id: 'journey-legs-muted-underlay', type: 'line', source: sourceId, filter: ['all', ['==', ['get', 'kind'], 'routed'], ['==', ['get', 'active'], false]], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#172521', 'line-width': 0, 'line-opacity': 0 } },
        { id: 'journey-legs-muted', type: 'line', source: sourceId, filter: ['all', ['==', ['get', 'kind'], 'routed'], ['==', ['get', 'active'], false]], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#88a37b', 'line-width': 2.5, 'line-opacity': 0.55 } },
        { id: 'journey-legs-active-underlay', type: 'line', source: sourceId, filter: ['all', ['==', ['get', 'kind'], 'routed'], ['==', ['get', 'active'], true]], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#172521', 'line-width': 0, 'line-opacity': 0 } },
        { id: 'journey-legs-active', type: 'line', source: sourceId, filter: ['all', ['==', ['get', 'kind'], 'routed'], ['==', ['get', 'active'], true]], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#d5ef9a', 'line-width': 4.5, 'line-opacity': 0.95 } },
        { id: 'journey-legs-unrouted', type: 'line', source: sourceId, filter: ['==', ['get', 'kind'], 'unrouted'], paint: { 'line-color': '#a5b6aa', 'line-width': 2, 'line-opacity': 0.6, 'line-dasharray': [1, 2] } },
      ] as const
      for (const layer of layers) if (!map.getLayer(layer.id)) map.addLayer(layer)
      if (!map.getLayer('journey-legs-visited-low-zoom')) map.addLayer({ id: 'journey-legs-visited-low-zoom', type: 'circle', source: sourceId, maxzoom: 12.5, filter: ['==', ['get', 'kind'], 'visited'], paint: { 'circle-radius': 2.5, 'circle-color': '#88a37b', 'circle-opacity': 0.85, 'circle-stroke-color': '#12201c', 'circle-stroke-width': 1 } }, map.getStyle().layers.find((layer) => layer.type === 'symbol')?.id)
      if (!map.getLayer('journey-legs-visited-symbol')) map.addLayer({ id: 'journey-legs-visited-symbol', type: 'symbol', source: sourceId, minzoom: 12.5, filter: ['==', ['get', 'kind'], 'visited'], layout: { 'icon-image': ['get', 'iconImage'], 'icon-allow-overlap': false, 'icon-ignore-placement': false, 'icon-padding': 3, 'symbol-placement': 'point' } }, map.getStyle().layers.find((layer) => layer.type === 'symbol')?.id)
    }
    refreshLegsRef.current = () => {
      const source = map.getSource(sourceId) as maplibregl.GeoJSONSource | undefined
      source?.setData(makeData())
    }
    if (styleReadyRef.current) apply()
    return () => {
      for (const id of ['journey-legs-muted-underlay', 'journey-legs-muted', 'journey-legs-active-underlay', 'journey-legs-active', 'journey-legs-unrouted', 'journey-legs-visited-low-zoom', 'journey-legs-visited-symbol']) if (map.getLayer(id)) map.removeLayer(id)
      if (map.getSource(sourceId)) map.removeSource(sourceId)
    }
  }, [legs, localArchive, styleGeneration, visitedMarkers, visitedPhotoUrls])

  useEffect(() => {
    const map = mapRef.current
    const routedLegs = (legs ?? []).filter((leg) => leg.routed && leg.geometry && leg.geometry.length > 1)
    const legIds = new Set(routedLegs.map((leg) => leg.id))
    const newRoutedLegAdded = [...legIds].some((id) => !walkedLegIdsRef.current.has(id))
    walkedLegIdsRef.current = legIds
    if (!map || !styleReadyRef.current) return

    const sourceId = 'walked-roads'
    const layerId = 'walked-roads-underlay'
    if (walkedRoadFrameRef.current !== null) cancelAnimationFrame(walkedRoadFrameRef.current)
    walkedRoadFrameRef.current = null
    if (!walkedRoads) {
      if (map.getLayer(layerId)) map.removeLayer(layerId)
      if (map.getSource(sourceId)) map.removeSource(sourceId)
      delete map.getContainer().dataset.walkedRoadsFeatureCount
      return
    }

    const savedPathFeature = savedWalkedPath && savedWalkedPath.length > 1
      ? [{
          type: 'Feature' as const,
          properties: { legId: 'unfinished-walk' },
          geometry: { type: 'LineString' as const, coordinates: savedWalkedPath },
        }]
      : []
    const data = {
      type: 'FeatureCollection' as const,
      features: [
        ...routedLegs.map((leg) => ({
          type: 'Feature' as const,
          properties: { legId: leg.id },
          geometry: { type: 'LineString' as const, coordinates: leg.geometry! },
        })),
        ...savedPathFeature,
      ],
    }
    map.getContainer().dataset.walkedRoadsFeatureCount = String(data.features.length)
    const source = map.getSource(sourceId) as maplibregl.GeoJSONSource | undefined
    if (source) source.setData(data)
    else map.addSource(sourceId, { type: 'geojson', data })

    const shouldFade = motionEnabled && newRoutedLegAdded
    if (!map.getLayer(layerId)) {
      const firstSymbol = map.getStyle().layers.find((layer) => layer.type === 'symbol')?.id
      const routeUnderlay = ['walking-route-underlay', 'journey-legs-muted-underlay', 'journey-legs-active-underlay'].find((id) => map.getLayer(id))
      map.addLayer({
        id: layerId,
        type: 'line',
        source: sourceId,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#dce8bd', 'line-width': 10, 'line-opacity': shouldFade ? 0 : 0.3, 'line-blur': 1.5 },
      }, firstSymbol ?? routeUnderlay)
    } else {
      map.setPaintProperty(layerId, 'line-opacity', shouldFade ? 0 : 0.3)
    }

    if (!shouldFade) return
    const started = performance.now()
    const fade = (now: number) => {
      if (mapRef.current !== map || !map.getLayer(layerId)) return
      const progress = Math.min(1, (now - started) / 400)
      map.setPaintProperty(layerId, 'line-opacity', 0.3 * progress)
      if (progress < 1) walkedRoadFrameRef.current = requestAnimationFrame(fade)
      else walkedRoadFrameRef.current = null
    }
    walkedRoadFrameRef.current = requestAnimationFrame(fade)
    return () => {
      if (walkedRoadFrameRef.current !== null) cancelAnimationFrame(walkedRoadFrameRef.current)
      walkedRoadFrameRef.current = null
    }
  }, [legs, walkedRoads, savedWalkedPath, motionEnabled, styleGeneration])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !styleReadyRef.current) return
    const color = routeColor === 'companion' ? companionColor : '#d5ef9a'
    const mutedColor = routeStyle === 'solid' && routeColor === 'theme' ? '#88a37b' : color
    const animating = travelRef.current.hiddenLegId !== null
    applyRouteLinePaint(map, 'walking-route-line', 'walking-route-underlay', routeLineAppearance(routeStyle, color, 4, animating ? 0 : 0.9))
    applyRouteLinePaint(map, 'journey-legs-muted', 'journey-legs-muted-underlay', routeLineAppearance(routeStyle, mutedColor, 2.5, 0.55))
    applyRouteLinePaint(map, 'journey-legs-active', 'journey-legs-active-underlay', routeLineAppearance(routeStyle, color, 4.5, 0.95))
    if (travelRef.current.hiddenLegId && map.getLayer('journey-travel-line')) {
      const movingKind = travelRef.current.kind
      const routed = movingKind === 'routed'
      const appearance = routeLineAppearance(routed ? routeStyle : 'solid', routed ? color : '#a5b6aa', routed ? 4.5 : 3, 0.95)
      if (!routed) appearance.dasharray = [1.2, 1.6]
      applyRouteLinePaint(map, 'journey-travel-line', 'journey-travel-underlay', appearance)
      if (map.getLayer('journey-travel-head')) map.setPaintProperty('journey-travel-head', 'circle-color', appearance.color)
    }
  }, [routeStyle, routeColor, companionColor, styleGeneration])

  // "Want to go" places: amber ring with a dot, and the name from zoom 13.
  useEffect(() => {
    const map = mapRef.current
    overlayPlacesRef.current.saved = new Map((savedPlaces ?? []).map((place) => [place.id, place]))
    if (!map || !savedPlaces?.length) return
    const apply = () => {
      if (mapRef.current !== map) return
      const data = overlayCollection(savedPlaces, 'saved', null)
      const existing = map.getSource(SAVED_SOURCE) as maplibregl.GeoJSONSource | undefined
      if (existing) existing.setData(data)
      else map.addSource(SAVED_SOURCE, { type: 'geojson', data })
      const font = styleFont(map)
      const layers: Array<Parameters<MapLibreMap['addLayer']>[0] & { id: string }> = [
        { id: 'saved-places-ring', type: 'circle', source: SAVED_SOURCE, paint: { 'circle-radius': 7, 'circle-color': '#12201c', 'circle-opacity': 0.85, 'circle-stroke-color': SAVED_COLOR, 'circle-stroke-width': 2.5 } },
        { id: 'saved-places-dot', type: 'circle', source: SAVED_SOURCE, paint: { 'circle-radius': 2.5, 'circle-color': SAVED_COLOR } },
      ]
      if (font) layers.push({ id: 'saved-places-label', type: 'symbol', source: SAVED_SOURCE, minzoom: 13, layout: { 'text-field': labelTextFieldExpression(labelLanguage), 'text-font': font, 'text-size': 11, 'text-offset': [0, 1.2], 'text-anchor': 'top', 'text-optional': true, 'text-max-width': 9 }, paint: { 'text-color': SAVED_COLOR, 'text-halo-color': '#12201c', 'text-halo-width': 1.4 } })
      for (const layer of layers) if (!map.getLayer(layer.id)) map.addLayer(layer)
    }
    if (styleReadyRef.current) apply()
    return () => {
      if (mapRef.current !== map || !styleReadyRef.current) return
      for (const id of SAVED_LAYERS) if (map.getLayer(id)) map.removeLayer(id)
      if (map.getSource(SAVED_SOURCE)) map.removeSource(SAVED_SOURCE)
    }
  }, [savedPlaces, labelLanguage, localArchive, styleGeneration])

  // Category highlights: a soft ring and dot per match, its name from zoom 13, and the style's other POI icons faded.
  useEffect(() => {
    const map = mapRef.current
    overlayPlacesRef.current.highlight = new Map((highlights ?? []).map((place) => [place.id, place]))
    if (!map || !highlights) return
    const dimmed = new Map<string, { icon: DataDrivenPropertyValueSpecification<number> | undefined; text: DataDrivenPropertyValueSpecification<number> | undefined }>()
    const apply = () => {
      if (mapRef.current !== map) return
      const data = overlayCollection(highlights, 'highlight', highlightFocusRef.current)
      const existing = map.getSource(HIGHLIGHT_SOURCE) as maplibregl.GeoJSONSource | undefined
      if (existing) existing.setData(data)
      else map.addSource(HIGHLIGHT_SOURCE, { type: 'geojson', data })
      const style = map.getStyle()
      const font = styleFont(map)
      const focus: ExpressionSpecification = ['==', ['get', 'focus'], true]
      const layers: Array<Parameters<MapLibreMap['addLayer']>[0] & { id: string }> = [
        { id: 'place-highlights-halo', type: 'circle', source: HIGHLIGHT_SOURCE, paint: { 'circle-radius': ['case', focus, 16, 10], 'circle-color': highlightColor, 'circle-opacity': ['case', focus, 0.32, 0.16], 'circle-stroke-color': '#12201c', 'circle-stroke-width': 2.5, 'circle-stroke-opacity': 0.9 } },
        { id: 'place-highlights-dot', type: 'circle', source: HIGHLIGHT_SOURCE, paint: { 'circle-radius': ['case', focus, 6, 4.5], 'circle-color': highlightColor, 'circle-stroke-color': '#f4f1df', 'circle-stroke-width': 1.5 } },
      ]
      if (font) layers.push({ id: 'place-highlights-label', type: 'symbol', source: HIGHLIGHT_SOURCE, minzoom: 13, layout: { 'text-field': labelTextFieldExpression(labelLanguage), 'text-font': font, 'text-size': ['case', focus, 12.5, 11], 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-optional': true, 'text-allow-overlap': true, 'text-ignore-placement': true, 'text-max-width': 9 }, paint: { 'text-color': '#eef4e6', 'text-halo-color': '#12201c', 'text-halo-width': 1.4 } } as Parameters<MapLibreMap['addLayer']>[0] & { id: string })
      for (const layer of layers) if (!map.getLayer(layer.id)) map.addLayer(layer)
      for (const layer of style.layers) {
        if (layer.type !== 'symbol' || !('source-layer' in layer) || layer['source-layer'] !== 'poi' || dimmed.has(layer.id)) continue
        dimmed.set(layer.id, { icon: map.getPaintProperty(layer.id, 'icon-opacity'), text: map.getPaintProperty(layer.id, 'text-opacity') })
        map.setPaintProperty(layer.id, 'icon-opacity', DIMMED_OPACITY)
        map.setPaintProperty(layer.id, 'text-opacity', DIMMED_OPACITY)
      }
    }
    if (styleReadyRef.current) apply()
    return () => {
      if (mapRef.current !== map || !styleReadyRef.current) return
      for (const id of HIGHLIGHT_LAYERS) if (map.getLayer(id)) map.removeLayer(id)
      if (map.getSource(HIGHLIGHT_SOURCE)) map.removeSource(HIGHLIGHT_SOURCE)
      for (const [id, original] of dimmed) {
        if (!map.getLayer(id)) continue
        map.setPaintProperty(id, 'icon-opacity', original.icon ?? 1)
        map.setPaintProperty(id, 'text-opacity', original.text ?? 1)
      }
    }
  }, [highlightColor, highlights, labelLanguage, localArchive, styleGeneration])

  // Focus (hovered list item) only changes feature properties, so redraw the data without touching the layers.
  useEffect(() => {
    const map = mapRef.current
    const source = map?.getSource(HIGHLIGHT_SOURCE) as maplibregl.GeoJSONSource | undefined
    if (source && highlights) source.setData(overlayCollection(highlights, 'highlight', highlightFocusId))
  }, [highlightFocusId, highlights])

  // ─── Map look (each effect on its own; see mapLookEffects.ts) ───
  const onlineStyle = !localArchive
  const palette = look.palette && onlineStyle
  const withStyle = (apply: (map: MapLibreMap) => void) => {
    const map = mapRef.current
    if (!map || !styleReadyRef.current) return
    try { apply(map) } catch { /* the style is being replaced; the next style.load re-applies */ }
  }
  useEffect(() => withStyle((map) => setRoadEmphasis(map, 'normal')), [palette, styleGeneration])
  useEffect(() => withStyle((map) => setPalette(map, palette)), [palette, styleGeneration])
  useEffect(() => withStyle((map) => setRoadEmphasis(map, roadEmphasis)), [roadEmphasis, palette, styleGeneration])
  useEffect(() => withStyle((map) => setMapLabelStyle(map, labelLanguage, labelDensity)), [labelLanguage, labelDensity, styleGeneration])
  useEffect(() => withStyle((map) => setPlaceIconStyle(map, placeIcons)), [placeIcons, styleGeneration])
  useEffect(() => withStyle((map) => {
    setBuildings3d(map, look.buildings3d && onlineStyle, palette)
    if (!look.buildings3d && map.getPitch() > 1) map.easeTo({ pitch: 0, duration: motionEnabledRef.current ? 500 : 0 })
  }), [look.buildings3d, onlineStyle, palette, styleGeneration])
  useEffect(() => withStyle((map) => setGlobe(map, look.globe, palette)), [look.globe, palette, styleGeneration])
  useEffect(() => withStyle((map) => setHillshade(map, look.hillshade, palette)), [look.hillshade, palette, styleGeneration])
  useEffect(() => { if (mapRef.current) setVignette(mapRef.current, look.vignette) }, [look.vignette])
  useEffect(() => { if (mapRef.current) setTimeTint(mapRef.current, look.timeTint ? dayPhase : null) }, [dayPhase, look.timeTint])

  const glowPlaces = useMemo(() => {
    if (!look.exploredGlow) return null
    const byId = new Map<string, [number, number]>()
    for (const leg of legs ?? []) for (const place of [leg.from, leg.to]) if (place) byId.set(place.id, place.coordinates)
    if (selectedPlace) byId.set(selectedPlace.id, selectedPlace.coordinates)
    return [...byId.values()]
  }, [legs, look.exploredGlow, selectedPlace])
  useEffect(() => withStyle((map) => setExploredGlow(map, fogOfWar ? null : glowPlaces)), [fogOfWar, glowPlaces, styleGeneration])

  useEffect(() => {
    const map = mapRef.current
    const sourceId = 'style-fog-of-war'
    const layerId = 'style-fog-of-war-raster'
    const removeFog = () => {
      if (fogFrameRef.current !== null) cancelAnimationFrame(fogFrameRef.current)
      fogFrameRef.current = null
      if (map?.getLayer(layerId)) map.removeLayer(layerId)
      if (map?.getSource(sourceId)) map.removeSource(sourceId)
    }
    if (!map || !styleReadyRef.current || !fogOfWar) {
      removeFog()
      if (!fogOfWar) {
        fogPlaceIdsRef.current.clear()
        fogRouteIdsRef.current.clear()
        fogHasRunRef.current = false
      }
      return
    }

    const places = new Map<string, Place>()
    for (const leg of legs ?? []) for (const place of [leg.from, leg.to]) if (place) places.set(place.id, place)
    for (const place of [selectedPlace, ...(searchResults ?? []), ...(highlights ?? [])]) if (place) places.set(place.id, place)
    const placeClearances = [...places.values()].map((place) => ({ id: place.id, coordinates: place.coordinates, progress: 1 }))
    const routes = (legs ?? []).filter((leg) => leg.routed && leg.geometry && leg.geometry.length > 1).map((leg) => ({ id: leg.id, coordinates: leg.geometry!, progress: 1 }))
    const nextPlaceIds = new Set(places.keys())
    const nextRouteIds = new Set(routes.map((route) => route.id))
    const newPlaceIds = new Set([...nextPlaceIds].filter((id) => !fogPlaceIdsRef.current.has(id)))
    const newRouteIds = new Set([...nextRouteIds].filter((id) => !fogRouteIdsRef.current.has(id)))
    const animate = fogHasRunRef.current && motionEnabled && (newPlaceIds.size > 0 || newRouteIds.size > 0)
    fogPlaceIdsRef.current = nextPlaceIds
    fogRouteIdsRef.current = nextRouteIds
    fogHasRunRef.current = true

    const canvas = document.createElement('canvas')
    let animationProgress = animate ? 0 : 1
    const render = (progress: number) => {
      if (mapRef.current !== map || !styleReadyRef.current || !fogOfWar) return
      const currentPlaces: FogClearance[] = placeClearances.map((place) => ({ ...place, progress: animate && newPlaceIds.has(place.id) ? progress : 1 }))
      const currentRoutes: FogRouteClearance[] = routes.map((route) => ({ ...route, progress: animate && newRouteIds.has(route.id) ? progress : 1 }))
      const image = drawFogCanvas(map, canvas, currentPlaces, currentRoutes)
      const source = map.getSource(sourceId) as maplibregl.ImageSource | undefined
      if (!source) {
        const [topLeft, topRight, bottomRight, bottomLeft] = image.coordinates
        map.addSource(sourceId, { type: 'image', url: canvas.toDataURL(), coordinates: [topLeft, topRight, bottomRight, bottomLeft] as [Coordinates, Coordinates, Coordinates, Coordinates] })
        const before = map.getStyle().layers.find((layer) => layer.type === 'symbol')?.id
        map.addLayer({ id: layerId, type: 'raster', source: sourceId, paint: { 'raster-opacity': 1, 'raster-fade-duration': 0 } }, before)
      } else {
        try { source.updateImage({ image: canvas, coordinates: image.coordinates as [Coordinates, Coordinates, Coordinates, Coordinates] }) } catch { /* The image source may still be initializing after a style change. */ }
      }
    }
    const scheduleRender = () => {
      if (fogFrameRef.current !== null) return
      fogFrameRef.current = requestAnimationFrame(() => {
        fogFrameRef.current = null
        render(animationProgress)
      })
    }
    render(animate ? 0 : 1)
    map.on('move', scheduleRender)
    map.on('resize', scheduleRender)
    let animationFrame = 0
    if (animate) {
      const started = performance.now()
      const tick = (now: number) => {
        animationProgress = Math.min(1, (now - started) / 600)
        render(animationProgress)
        if (animationProgress < 1) animationFrame = requestAnimationFrame(tick)
      }
      animationFrame = requestAnimationFrame(tick)
    }
    return () => {
      map.off('move', scheduleRender)
      map.off('resize', scheduleRender)
      cancelAnimationFrame(animationFrame)
      removeFog()
    }
  }, [fogOfWar, highlights, legs, localArchive, motionEnabled, searchResults, selectedPlace, styleGeneration])

  // Declared after the route and legs effects, so the flow line is added (or moved) above the route it follows.
  const flowLines = useMemo(() => {
    if (!look.flowingRoutes || !motionEnabled) return null
    if (route && route.coordinates.length > 1) return [route.coordinates]
    const active = legs?.at(-1)
    return active?.routed && active.geometry && active.geometry.length > 1 ? [active.geometry] : null
  }, [legs, look.flowingRoutes, motionEnabled, route])
  useEffect(() => {
    let stop = () => {}
    withStyle((map) => {
      stop = setFlowingRoutes(map, flowLines)
      if (!flowLines || !map.getLayer(FLOW_LAYER_ID)) return
      map.moveLayer(FLOW_LAYER_ID)
      if (travelRef.current.hiddenLegId) map.setPaintProperty(FLOW_LAYER_ID, 'line-opacity', 0)
    })
    return () => stop()
  }, [flowLines, styleGeneration])

  // Fit-to-journey: recompute bounds from the routed geometry when the signal changes.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !flyToLegsSignal || !legs || legs.length === 0) return
    const coordinates = legs.flatMap((leg) => leg.geometry ?? [leg.from?.coordinates ?? leg.to.coordinates, leg.to.coordinates])
    if (coordinates.length < 2) return
    const bounds = coordinates.reduce((result, coordinate) => result.extend(coordinate), new maplibregl.LngLatBounds(coordinates[0], coordinates[0]))
    map.fitBounds(bounds, { padding: 64, duration: motionEnabledRef.current ? 900 : 0 })
  }, [flyToLegsSignal, legs])

  return <div className="map-canvas" ref={containerRef} data-story-clock-offset-ms={storyClockOffsetMs} aria-label="Interactive map" role="application" />
})
