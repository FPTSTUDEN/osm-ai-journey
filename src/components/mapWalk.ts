import type { GeoJSONFeature, Map as MapLibreMap } from 'maplibre-gl'
import type { Place } from '../types/domain'
import { buildStreetGraph, junctionsAhead, routeBetween, walkRoute, routeToCoordinates, metresBetween, nameStreetLines, positionPoint, snapToStreet, streetNameAt, tileBounds, trailPointAt, turnAngle, turnAround, turnAtJunction, walkAlong, type JunctionAhead, type LngLat, type RouteLeg, type RouteProgress, type NameLine, type StreetGraph, type StreetLine, type TrailPoint, type Turn, type WalkPosition } from '../providers/streetGraph'
import { selectHints, type Hint } from '../providers/hints'
import { nearestNeighbourhoodName, type NeighbourhoodLabel } from '../providers/walkNarration'
import { WALK_HELP, type WalkNotice } from '../hooks/useWalkMode'

/** 5 km/h with time compressed 20× (TODO-gameplay.md 4.2 "Speed"): a 10-minute walk takes about 30 s. */
export const WALK_METRES_PER_SECOND = (5000 / 3600) * 20
export const WALK_ZOOM = 17
export const WALK_MIN_ZOOM = 15
const SNAP_METRES = 150

/** Walking speed multiplier from the user's setting: stroll = 0.5 (10×), normal = 1 (20×), brisk = 2 (40×). */
export function walkSpeedMultiplier(speed: 'stroll' | 'normal' | 'brisk'): number {
  return speed === 'stroll' ? 0.5 : speed === 'brisk' ? 2 : 1
}

export const NO_STREETS_MESSAGE = 'No walkable streets here yet. Zoom in or wait for the map to load.'
export const ZOOM_IN_MESSAGE = 'Zoom in to keep walking.'
export const OFFLINE_ZONE_MESSAGE = 'End of your offline map.'

/** The companion trails the traveller by this much (TODO-gameplay.md 4.2 "Companion"). */
const COMPANION_LAG_MS = 150

type Options = {
  start: LngLat
  initialPath?: LngLat[]
  motionEnabled: () => boolean
  /** 3D buildings on: the camera follows the traveller, tilted and turned to the walking direction. */
  buildings3d: () => boolean
  /** Move the traveller marker. */
  moveTraveller: (coordinates: LngLat, bearing: number) => void
  /** Move the companion marker. With `companionFollows` it trails ~150 ms behind the traveller ("walking beside"),
   * otherwise it stays at the traveller's side. */
  moveCompanion: (coordinates: LngLat) => void
  travellerElement: () => HTMLElement | undefined
  onStop: (problem?: string) => void
  onNotice: (notice: WalkNotice | null) => void
  /** Called whenever the junctions ahead change (including when none). */
  onJunctions: (junctions: JunctionAhead[]) => void
  /** Called whenever the camera moves (easeTo or jumpTo) so consumers can recompute overlays like edge arrows. */
  onCameraMoved?: () => void
  /** When true the companion trails ~150 ms behind the traveller; otherwise it stays alongside. */
  companionFollows: boolean
  /** Walking speed multiplier from the user's setting (stroll=0.5, normal=1, brisk=2). Defaults to 1. */
  speedMultiplier?: () => number
  /** The cached offline zone bounds [west, south, east, north], when a local archive is loaded. */
  zoneBounds?: [number, number, number, number] | null
  /** True when there's no network connection. Walking stops at the zone edge when offline. */
  isOffline?: () => boolean
  /** Loaded places, used to compute hints for places ahead or to either side. */
  places: () => Place[]
  /** Saved "Want to go" places, shown from farther away and with a gold outline. */
  savedPlaces: () => Place[]
  /** Place IDs already visited, shown with a small tick. */
  visitedPlaceIds: () => Set<string>
  /** Called with the path walked so far whenever it grows. */
  onPath?: (path: LngLat[]) => void
  /** Called once when walking stops, with where the traveller is standing, so the journey can save it. */
  onWalkStopped?: (position: { coordinates: LngLat; bearing: number; streetName: string } | null) => void
  /** Called whenever the hints ahead or to either side change. */
  onHints?: (hints: Hint[]) => void
  /** Called each frame with the traveller's position, bearing, street and nearest neighbourhood while walking. */
  onPosition?: (position: { coordinates: LngLat; bearing: number; streetName: string; neighbourhood: string | null }) => void
  /** Called with story-clock milliseconds earned by distance walked at 5 km/h. */
  onStoryClockAdvance?: (milliseconds: number) => void
  /** True while a hint card is open; Escape closes the card instead of stopping walking. */
  hintCardOpen: () => boolean
  /** Called when the user presses E on the focused hint (hint is null to close the card). */
  onHintAction?: (hint: Hint | null) => void
  /** Called when the user presses Q to focus the next hint. */
  onHintFocused?: (hint: Hint | null) => void
}

type TileFeature = GeoJSONFeature & { tile?: { z: number; x: number; y: number } }

export function storyClockMillisecondsForWalk(metres: number): number {
  return Math.max(0, metres) * (3600 / 5000) * 1000
}

function loadedFeatures(map: MapLibreMap, sourceLayer: string): TileFeature[] {
  const found: TileFeature[] = []
  for (const [sourceId, source] of Object.entries(map.getStyle().sources)) {
    if ((source as { type?: string }).type !== 'vector') continue
    try {
      found.push(...map.querySourceFeatures(sourceId, { sourceLayer }) as TileFeature[])
    } catch {
      // A source can be declared before its first tile is available.
    }
  }
  return found
}

function lineParts(feature: GeoJSONFeature): LngLat[][] {
  const geometry = feature.geometry
  return (geometry.type === 'LineString' ? [geometry.coordinates] : geometry.type === 'MultiLineString' ? geometry.coordinates : []) as LngLat[][]
}

function loadedNeighbourhoodLabels(map: MapLibreMap): NeighbourhoodLabel[] {
  const labels = new Map<string, NeighbourhoodLabel>()
  for (const feature of loadedFeatures(map, 'place')) {
    const properties = feature.properties ?? {}
    const placeClass = String(properties.class ?? '').toLocaleLowerCase()
    if (placeClass !== 'neighbourhood' && placeClass !== 'neighborhood') continue
    const name = String(properties.name ?? '').trim()
    const geometry = feature.geometry
    if (!name || geometry.type !== 'Point' || !Array.isArray(geometry.coordinates)
      || typeof geometry.coordinates[0] !== 'number' || typeof geometry.coordinates[1] !== 'number') continue
    const coordinates: LngLat = [geometry.coordinates[0], geometry.coordinates[1]]
    labels.set(`${name}:${coordinates[0]}:${coordinates[1]}`, { name, coordinates })
  }
  return [...labels.values()]
}

/** True when `point` ([lon, lat]) is inside `bounds` ([west, south, east, north]). */
export function withinZone([lon, lat]: LngLat, [minLon, minLat, maxLon, maxLat]: [number, number, number, number]): boolean {
  return lon >= minLon && lon <= maxLon && lat >= minLat && lat <= maxLat
}

/**
 * Street lines from every loaded vector tile, clipped to their own tile. Only the most detailed zoom is used. Names
 * come from the `transportation_name` layer: OpenMapTiles' `transportation` lines carry no `name` (checked against a
 * real OpenFreeMap tile in Tokyo: 197 transportation features, none named; 52 transportation_name features, all named).
 */
function loadedStreetSnapshot(map: MapLibreMap): { lines: StreetLine[]; signature: string } {
  const found = loadedFeatures(map, 'transportation')
  const nameFeatures = loadedFeatures(map, 'transportation_name')
  const tiles = new Set<string>()
  for (const feature of found) if (feature.tile) tiles.add(`transportation:${feature.tile.z}/${feature.tile.x}/${feature.tile.y}`)
  for (const feature of nameFeatures) if (feature.tile) tiles.add(`transportation_name:${feature.tile.z}/${feature.tile.x}/${feature.tile.y}`)
  // Parent tiles kept on screen while children load hold the same streets with less detail.
  const zoom = Math.max(-1, ...found.map(({ tile }) => tile?.z ?? -1))
  const lines: StreetLine[] = []
  for (const feature of found) {
    const { tile } = feature
    if (tile && tile.z !== zoom) continue
    const kind = String(feature.properties?.class ?? '')
    const brunnel = feature.properties?.brunnel ? String(feature.properties.brunnel) : undefined
    const bounds = tile ? tileBounds(tile.z, tile.x, tile.y) : undefined
    for (const coordinates of lineParts(feature)) lines.push({ coordinates, kind, brunnel, bounds })
  }
  const names: NameLine[] = []
  for (const feature of nameFeatures) {
    const name = String(feature.properties?.name ?? '').trim()
    if (name) for (const coordinates of lineParts(feature)) names.push({ coordinates, name })
  }
  return { lines: nameStreetLines(lines, names), signature: [...tiles].sort().join('|') }
}

export function loadedStreetLines(map: MapLibreMap): StreetLine[] {
  return loadedStreetSnapshot(map).lines
}

function isEditable(target: EventTarget | null) {
  return target instanceof HTMLElement && Boolean(target.closest('input,textarea,select,[contenteditable="true"],[contenteditable=""]'))
}

/** Controls that use the arrow keys themselves (segmented controls, tabs, the map resize handle). */
function ownsArrowKeys(target: EventTarget | null) {
  return target instanceof HTMLElement && Boolean(target.closest('[role="radiogroup"],[role="tablist"],[role="slider"],[role="separator"],[role="listbox"],[role="menu"]'))
}

/** Something else open that Escape should close first. */
function escapeBelongsElsewhere() {
  return Boolean(document.querySelector('[role="dialog"], #scene-panel, .companion-map-card:not([hidden])'))
}

const KEY_ACTIONS: Record<string, 'forward' | 'back' | 'left' | 'right'> = {
  w: 'forward', ArrowUp: 'forward',
  s: 'back', ArrowDown: 'back',
  a: 'left', ArrowLeft: 'left',
  d: 'right', ArrowRight: 'right',
}

/**
 * Walk the traveller along the loaded streets with the keyboard. Eases to street zoom, snaps to the nearest street
 * and listens for keys until the returned function is called. The marker stays wherever the walk ended.
 */
export function startMapWalk(map: MapLibreMap, options: Options): { stop: () => void; turnTowards: (bearing: number) => void; walkTo: (point: LngLat) => boolean; routeTo: (target: LngLat) => LngLat[] | null; setPaused: (paused: boolean) => void } {
  let stopped = false
  let graph: StreetGraph | null = null
  let graphTileSignature = ''
  let neighbourhoodLabels: NeighbourhoodLabel[] = []
  let graphDirty = true
  let graphBuildCount = 0
  let rebuildPending = false
  let cancelPendingRebuild = () => {}
  let position: WalkPosition | null = null
  let bearing = 0
  let forward = false
  let fast = false
  let pendingTurn: Turn = null
  let paused = false
  let userPaused = false
  let frame = 0
  let last = 0
  let listening = false
  let lastJunctions: JunctionAhead[] = []
  let lastHints: Hint[] = []
  let focusedHintIndex = -1
  let lastCameraBearing: number | null = null
  let lastCameraCentre: LngLat | null = null
  // Traveller position history with timestamps, so the companion can trail ~150 ms behind.
  const trail: TrailPoint[] = []
  let pendingStoryClockMs = 0
  // The path walked so far, including any unfinished path restored from the journey.
  const path: LngLat[] = [...(options.initialPath ?? [])]
  // How long the last graph rebuild took, in milliseconds. Used to decide whether to defer
  // the rebuild off the main thread (TODO-gameplay.md 4.2 "Update as the user walks").
  let graphBuildMs = 0
  // Tap-to-walk: the route to the tapped point and how far along it the traveller is. A walk key cancels it.
  let route: RouteLeg[] | null = null
  let routeProgress: RouteProgress = { leg: 0, walked: 0 }
  let routeTarget: LngLat | null = null
// The help pill shows when walking starts and hides after 6 s. It comes back once, when the user first
// holds a walk key in the session (TODO-gameplay.md 4.2 "Walk button").
let helpReOffered = false

  const place = () => {
    if (!graph || !position) return
    const at = positionPoint(graph, position)
    bearing = at.bearing
    options.moveTraveller(at.coordinates, bearing)
    followCamera(at.coordinates, bearing)
    // Record where the traveller is so the companion can trail it.
    const now = performance.now()
    const previous = trail[trail.length - 1]
    if (!previous || metresBetween(previous.coordinates, at.coordinates) > 0.01) {
      trail.push({ time: now, coordinates: at.coordinates })
      const cutoff = now - COMPANION_LAG_MS * 2
      // Keep one point from before the lag window, so the companion still walks from it after a pause.
      while (trail.length > 2 && trail[1].time < cutoff) trail.shift()
    }
    // Hints: places ahead or to either side within range. Recompute when the traveller moves.
    const hints = selectHints({
      places: options.places(),
      position: at.coordinates,
      bearing,
      savedPlaces: options.savedPlaces(),
      visitedPlaceIds: options.visitedPlaceIds(),
    })
    const changed = hints.length !== lastHints.length ||
      hints.some((h, i) => h.place.id !== lastHints[i]?.place.id)
    if (changed) {
      lastHints = hints
      focusedHintIndex = hints.length > 0 ? 0 : -1
      options.onHints?.(hints)
      options.onHintFocused?.(focusedHintIndex >= 0 ? hints[focusedHintIndex] : null)
    }
    options.onPosition?.({
      coordinates: at.coordinates,
      bearing,
      streetName: streetNameAt(graph, position) ?? '',
      neighbourhood: nearestNeighbourhoodName(neighbourhoodLabels, at.coordinates),
    })
  }

  const accrueStoryClock = (metres: number) => {
    pendingStoryClockMs += storyClockMillisecondsForWalk(metres)
    if (pendingStoryClockMs >= 10_000) {
      options.onStoryClockAdvance?.(pendingStoryClockMs)
      pendingStoryClockMs = 0
    }
  }

  // Where the companion should be right now: where the traveller was ~150 ms ago ("walking beside"), or right
  // beside the traveller otherwise.
  const companionAt = (now: number): LngLat | null => {
    if (!graph || !position) return null
    const current = positionPoint(graph, position).coordinates
    return options.companionFollows ? trailPointAt(trail, now - COMPANION_LAG_MS) ?? current : current
  }

  // With 3D buildings and motion on, the camera stays behind the traveller: tilted 55°, turned to the walking
  // direction, and direction changes ease over 300ms. With motion off (or no 3D), the camera stays flat and
  // north-up and recentres in one step only when the traveller gets within 20% of the map edge.
  const followCamera = (coordinates: LngLat, bearing: number) => {
    if (options.motionEnabled() && options.buildings3d()) {
      const turned = lastCameraBearing === null || Math.abs(turnAngle(lastCameraBearing, bearing)) > 3
      if (turned) {
        lastCameraBearing = bearing
        map.easeTo({ center: coordinates, bearing, pitch: 55, duration: 300 })
        options.onCameraMoved?.()
      } else if (!map.isMoving()) {
        const moved = !lastCameraCentre || metresBetween(lastCameraCentre, coordinates) > 8
        if (moved) {
          lastCameraCentre = coordinates
          map.jumpTo({ center: coordinates })
          options.onCameraMoved?.()
        }
      }
    } else {
      if (keepInView(coordinates)) options.onCameraMoved?.()
    }
  }

  // Recentre when the traveller gets within 20% of the map edge (the follow camera comes later).
  const keepInView = (coordinates: LngLat): boolean => {
    if (map.isMoving()) return false
    const container = map.getContainer()
    const point = map.project(coordinates)
    const marginX = container.clientWidth * 0.2
    const marginY = container.clientHeight * 0.2
    if (point.x >= marginX && point.x <= container.clientWidth - marginX && point.y >= marginY && point.y <= container.clientHeight - marginY) return false
    if (options.motionEnabled()) map.easeTo({ center: coordinates, duration: 400 })
    else map.jumpTo({ center: coordinates })
    return true
  }

  // Record where the traveller just moved to, so the walked path can be drawn and saved.
  // Only adds a point when the traveller has moved more than a metre, so the path stays
  // dense enough to look like a line without recording every frame.
  const recordPath = () => {
    if (!graph || !position) return
    const at = positionPoint(graph, position)
    const previous = path[path.length - 1]
    if (!previous || metresBetween(previous, at.coordinates) > 1) {
      path.push(at.coordinates)
      options.onPath?.([...path])
    }
  }

  // A small nudge forward at a dead end, on the marker's contents (MapLibre owns the marker's own transform).
  const bump = () => {
    const content = options.travellerElement()?.firstElementChild as HTMLElement | null | undefined
    if (!content || !options.motionEnabled() || typeof content.animate !== 'function') return
    const radians = (bearing * Math.PI) / 180
    const nudge = `${(Math.sin(radians) * 4).toFixed(1)}px ${(-Math.cos(radians) * 4).toFixed(1)}px`
    content.animate([{ translate: '0 0' }, { translate: nudge }, { translate: '0 0' }], { duration: 180, easing: 'ease-out' })
  }

  const tick = (now: number) => {
    frame = 0
    if (stopped || !graph || !position) return
    const seconds = Math.min((now - last) / 1000, 0.1)
    last = now
    if (userPaused) {
      const companion = companionAt(now)
      if (companion) options.moveCompanion(companion)
      if (route || paused || (trail.length > 0 && now - trail[trail.length - 1].time < COMPANION_LAG_MS)) {
        frame = requestAnimationFrame(tick)
      }
      return
    }
    if (map.getZoom() < WALK_MIN_ZOOM) {
      if (!paused) options.onNotice({ kind: 'paused', text: ZOOM_IN_MESSAGE })
      paused = true
      frame = requestAnimationFrame(tick)
      return
    }
    if (paused) {
      paused = false
      options.onNotice(null)
    }
    if (route) {
      // Tap-to-walk: follow the route; walk mode stays on when the traveller gets there.
      const speedMultiplier = options.speedMultiplier ? options.speedMultiplier() : 1
      const step = walkRoute(graph, route, routeProgress, WALK_METRES_PER_SECOND * speedMultiplier * (fast ? 2 : 1) * seconds)
      position = step.position
      routeProgress = step.progress
      if (step.distanceWalked > 0) accrueStoryClock(step.distanceWalked)
      place()
      recordPath()
      if (step.arrived) {
        clearRoute()
      } else {
        forward = true
        reportJunctions()
      }
    } else if (forward) {
      const speedMultiplier = options.speedMultiplier ? options.speedMultiplier() : 1
      const step = walkAlong(graph, position, WALK_METRES_PER_SECOND * speedMultiplier * (fast ? 2 : 1) * seconds, pendingTurn)
      if (step.turned) pendingTurn = null
      position = step.position
      if (step.distanceWalked > 0) accrueStoryClock(step.distanceWalked)
      place()
      recordPath()
      if (step.deadEnd) {
        forward = false
        bump()
      } else {
        reportJunctions()
      }
    }
    // Offline: stop at the edge of the cached zone (TODO-gameplay.md 4.2 "Offline").
    if (options.isOffline?.() && options.zoneBounds && graph && position) {
      const at = positionPoint(graph, position)
      if (!withinZone(at.coordinates, options.zoneBounds)) {
        forward = false
        options.onStop(OFFLINE_ZONE_MESSAGE)
        return
      }
    }
    // Keep the companion trailing the traveller; after the traveller stops it catches up over the lag.
    const companion = companionAt(now)
    if (companion) options.moveCompanion(companion)
    // Keep ticking while walking, or until the companion has caught up after a stop.
    if (forward || paused || route !== null || (trail.length > 0 && now - trail[trail.length - 1].time < COMPANION_LAG_MS)) {
      frame = requestAnimationFrame(tick)
    }
  }

  function reportJunctions() {
    if (!graph || !position) return
    const junctions = junctionsAhead(graph, position, 30, pendingTurn)
    const changed = junctions.length !== lastJunctions.length ||
      junctions.some((j, i) => j.distance !== lastJunctions[i]?.distance || j.branches.some((b, k) => b.isPicked !== lastJunctions[i]?.branches[k]?.isPicked))
    if (changed) {
      lastJunctions = junctions
      options.onJunctions(junctions)
    }
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.altKey || event.metaKey || isEditable(event.target)) return
    if (event.key === 'Escape') {
      if (options.hintCardOpen()) {
        event.preventDefault()
        event.stopImmediatePropagation()
        options.onHintAction?.(null)
        return
      }
      if (escapeBelongsElsewhere()) return
      event.preventDefault()
      // Before the story panels' own Escape handler, which would close the map.
      event.stopImmediatePropagation()
      options.onStop()
      return
    }
    if (userPaused) return
    if (event.key === 'Shift') {
      fast = true
      event.stopImmediatePropagation()
      return
    }
    if (event.key === 'e' || event.key === 'E') {
      event.preventDefault()
      event.stopImmediatePropagation()
      const hint = focusedHintIndex >= 0 ? lastHints[focusedHintIndex] : null
      options.onHintAction?.(hint)
      return
    }
    if (event.key === 'q' || event.key === 'Q') {
      event.preventDefault()
      event.stopImmediatePropagation()
      if (lastHints.length > 0) {
        focusedHintIndex = (focusedHintIndex + 1) % lastHints.length
        options.onHintFocused?.(lastHints[focusedHintIndex])
      }
      return
    }
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
    const action = KEY_ACTIONS[key]
    if (!action || (key.startsWith('Arrow') && ownsArrowKeys(event.target))) return
    if (options.hintCardOpen()) options.onHintAction?.(null)
    // Re-show the help pill once, when the user first holds a walk key in the session.
    if (!helpReOffered) {
      helpReOffered = true
      options.onNotice({ kind: 'help', text: WALK_HELP })
    }
    // A walk key takes over from a tap-to-walk route.
    if (route) clearRoute()
    event.preventDefault()
    // Walk keys don't step the Novel story or finish the typing animation (DialogueBox listens on window too).
    event.stopImmediatePropagation()
    fast = event.shiftKey
    if (event.repeat || !graph || !position) return
    if (action === 'forward') {
      if (!forward) {
        forward = true
        last = performance.now()
        frame ||= requestAnimationFrame(tick)
      }
    } else if (action === 'back') {
      position = turnAround(position)
      place()
      reportJunctions()
    } else {
      const turned = turnAtJunction(graph, position, action)
      if (turned) {
        position = turned
        pendingTurn = null
        place()
        reportJunctions()
      } else {
        pendingTurn = action
        reportJunctions()
      }
    }
  }

  const onKeyUp = (event: KeyboardEvent) => {
    if (event.key === 'Shift') fast = false
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
    if (KEY_ACTIONS[key] === 'forward') forward = false
  }
  const onBlur = () => {
    forward = false
    fast = false
  }
  // Typing in the chat box pauses walking: a held W stops when focus moves into a text field.
  const onFocusIn = (event: FocusEvent) => {
    if (isEditable(event.target)) onBlur()
  }

  // New tiles load as the traveller moves: rebuild the graph and find the same spot on it.
  const rebuild = () => {
    if (stopped || !graph || !position) return
    const start = performance.now()
    const snapshot = loadedStreetSnapshot(map)
    neighbourhoodLabels = loadedNeighbourhoodLabels(map)
    if (snapshot.signature === graphTileSignature) {
      graphDirty = false
      return
    }
    const here = positionPoint(graph, position)
    graphDirty = false
    const next = buildStreetGraph(snapshot.lines)
    graphBuildMs = performance.now() - start
    const again = snapToStreet(next, here.coordinates, 5, here.bearing)
    if (!again) return
    graph = next
    graphTileSignature = snapshot.signature
    graphDirty = false
    graphBuildCount += 1
    position = again
    place()
    showGraphSize()
    // A route holds edge numbers from the old graph: plan it again from here on the new one.
    if (route && routeTarget) {
      const target = snapToStreet(graph, routeTarget, 60)
      const legs = target ? routeBetween(graph, position, target) : null
      if (legs && legs.length) route = legs
      else clearRoute()
      routeProgress = { leg: 0, walked: 0 }
    }
  }

  // Schedule the graph rebuild off the main thread using requestIdleCallback when available,
  // falling back to a timeout. This keeps movement smooth while new tiles load.
  const scheduleRebuild = () => {
    if (stopped || !graphDirty || rebuildPending) return
    rebuildPending = true
    const run = () => {
      rebuildPending = false
      cancelPendingRebuild = () => {}
      rebuild()
    }
    const idleWindow = window as typeof window & {
      requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number
      cancelIdleCallback?: (id: number) => void
    }
    const idleCallback = idleWindow.requestIdleCallback
    if (idleCallback) {
      const id = idleCallback.call(window, run, { timeout: 500 })
      cancelPendingRebuild = () => idleWindow.cancelIdleCallback?.(id)
    } else {
      const id = window.setTimeout(run, 0)
      cancelPendingRebuild = () => window.clearTimeout(id)
    }
  }

  const onSourceData = (event: { sourceId?: string; sourceDataType?: string }) => {
    const source = event.sourceId ? map.getStyle().sources[event.sourceId] as { type?: string } | undefined : undefined
    if (source?.type === 'vector' && event.sourceDataType === 'content') graphDirty = true
  }

  let easeAttempts = 0
  // Ease to street zoom once the map is still. An arrival fly-in can still be running (or start just after the map
  // loads), so if the camera ends up somewhere else, ease again (a few times at most).
  const settle = () => {
    if (stopped) return
    if (!map.loaded() || map.isMoving()) {
      map.once('idle', settle)
      return
    }
    easeAttempts += 1
    map.once('idle', begin)
    map.easeTo({ center: options.start, zoom: WALK_ZOOM, duration: options.motionEnabled() ? 600 : 0 })
    map.triggerRepaint()
  }

  // For tests: how many streets the graph has and how many have names, plus the last rebuild time in ms.
  const showGraphSize = () => {
    if (!graph) return
    map.getContainer().dataset.walkStreets = `${graph.edges.length}:${graph.edges.filter((edge) => edge.name).length}`
    map.getContainer().dataset.walkBuildMs = String(Math.round(graphBuildMs))
    map.getContainer().dataset.walkBuildCount = String(graphBuildCount)
  }

  const begin = () => {
    if (stopped) return
    if (Math.abs(map.getZoom() - WALK_ZOOM) > 0.5 && easeAttempts < 3) {
      settle()
      return
    }
    const buildStart = performance.now()
    const snapshot = loadedStreetSnapshot(map)
    neighbourhoodLabels = loadedNeighbourhoodLabels(map)
    graph = buildStreetGraph(snapshot.lines)
    graphBuildMs = performance.now() - buildStart
    graphTileSignature = snapshot.signature
    graphDirty = false
    graphBuildCount = 1
    position = snapToStreet(graph, options.start, SNAP_METRES)
    if (!position) {
      options.onStop(NO_STREETS_MESSAGE)
      return
    }
    place()
    // Seed the walked path with the snapped starting point.
    recordPath()
    // Lets tests (and styles) see that the walk has snapped to a street and is taking keys.
    map.getContainer().dataset.walk = 'ready'
    showGraphSize()
    options.onNotice({ kind: 'help', text: WALK_HELP })
    reportJunctions()
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('keyup', onKeyUp, true)
    window.addEventListener('blur', onBlur)
    document.addEventListener('focusin', onFocusIn)
    map.on('idle', scheduleRebuild)
    map.on('sourcedata', onSourceData)
    listening = true
    if (pendingTarget) {
      const point = pendingTarget
      pendingTarget = null
      walkTo(point)
    }
  }

  settle()

  /**
   * Tap-to-walk: walk to the street nearest `point` (within 60 m) along the shortest route. Returns false when there's
   * no street there or no way to reach it. Before the walk has snapped to a street, the point waits until it has.
   */
  const walkTo = (point: LngLat): boolean => {
    if (stopped) return false
    if (!graph || !position) {
      pendingTarget = point
      return true
    }
    const target = snapToStreet(graph, point, 60)
    const legs = target ? routeBetween(graph, position, target) : null
    if (!legs) {
      options.onNotice({ kind: 'problem', text: 'No street to walk to there.' })
      return false
    }
    if (!legs.length) return true
    route = legs
    routeTarget = point
    routeProgress = { leg: 0, walked: 0 }
    pendingTurn = null
    // For tests: where the route ends.
    const end = positionPoint(graph, target!).coordinates
    map.getContainer().dataset.walkRoute = `${end[0].toFixed(5)},${end[1].toFixed(5)}`
    last = performance.now()
    frame ||= requestAnimationFrame(tick)
    return true
  }
  let pendingTarget: LngLat | null = null
  function clearRoute() {
    route = null
    routeTarget = null
    forward = false
    delete map.getContainer().dataset.walkRoute
  }

  /** Tap-to-walk preview: returns the map coordinates of the shortest route to `target`, without starting to walk. Null when unreachable. */
  const routeTo = (target: LngLat): LngLat[] | null => {
    if (stopped || !graph || !position) return null
    const snappedTarget = snapToStreet(graph, target, 60)
    if (!snappedTarget) return null
    const legs = routeBetween(graph, position, snappedTarget)
    if (!legs || !legs.length) return null
    return routeToCoordinates(graph, legs)
  }

  // Turn the traveller to face a given bearing, updating the marker immediately.
  const turnTowards = (newBearing: number) => {
    bearing = newBearing
    if (position && graph) {
      const at = positionPoint(graph, position)
      options.moveTraveller(at.coordinates, bearing)
      followCamera(at.coordinates, bearing)
    }
  }

  const setPaused = (next: boolean) => {
    userPaused = next
    if (next) {
      forward = false
      fast = false
    } else {
      last = performance.now()
      if (route) frame ||= requestAnimationFrame(tick)
    }
    if (userPaused) map.getContainer().dataset.walkPaused = 'true'
    else delete map.getContainer().dataset.walkPaused
  }

  return {
    stop: () => {
      stopped = true
      cancelAnimationFrame(frame)
      cancelPendingRebuild()
      map.off('idle', settle)
      map.off('idle', begin)
      delete map.getContainer().dataset.walk
      delete map.getContainer().dataset.walkStreets
      delete map.getContainer().dataset.walkRoute
      if (!listening) return
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('keyup', onKeyUp, true)
      window.removeEventListener('blur', onBlur)
      document.removeEventListener('focusin', onFocusIn)
      map.off('idle', scheduleRebuild)
      map.off('sourcedata', onSourceData)
      // Hand back where the traveller stopped; the accumulated path is already saved through onPath.
      const final = position && graph ? positionPoint(graph, position) : null
      const finalStreet = position && graph ? streetNameAt(graph, position) : undefined
      options.onWalkStopped?.(final ? { coordinates: final.coordinates, bearing: final.bearing, streetName: finalStreet ?? '' } : null)
      if (pendingStoryClockMs > 0) {
        options.onStoryClockAdvance?.(pendingStoryClockMs)
        pendingStoryClockMs = 0
      }
    },
    turnTowards,
    routeTo,
    walkTo,
    setPaused,
  }
}
