import type { GeoJSONFeature, Map as MapLibreMap } from 'maplibre-gl'
import { buildStreetGraph, junctionsAhead, metresBetween, positionPoint, snapToStreet, streetNameAt, tileBounds, turnAngle, turnAround, turnAtJunction, walkAlong, type JunctionAhead, type LngLat, type StreetGraph, type StreetLine, type Turn, type WalkPosition } from '../providers/streetGraph'
import { WALK_HELP, type WalkNotice } from '../hooks/useWalkMode'

/** 5 km/h with time compressed 20× (TODO-gameplay.md 4.2 "Speed"): a 10-minute walk takes about 30 s. */
export const WALK_METRES_PER_SECOND = (5000 / 3600) * 20
export const WALK_ZOOM = 17
export const WALK_MIN_ZOOM = 15
const SNAP_METRES = 150

export const NO_STREETS_MESSAGE = 'No walkable streets here yet. Zoom in or wait for the map to load.'
export const ZOOM_IN_MESSAGE = 'Zoom in to keep walking.'

/** The companion trails the traveller by this much (TODO-gameplay.md 4.2 "Companion"). */
const COMPANION_LAG_MS = 150

type Options = {
  start: LngLat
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
  /** When true the companion trails ~150 ms behind the traveller; otherwise it stays alongside. */
  companionFollows: boolean
  /** Called with the path walked so far whenever it grows. */
  onPath?: (path: LngLat[]) => void
  /** Called with the final path when walking stops, so it can be saved as a walked road. */
  onWalkStopped?: (path: LngLat[], position?: { coordinates: LngLat; bearing: number; streetName: string } | null) => void
  /** Called whenever the walker's position changes (coordinates, bearing, street name). */
  onPosition?: (position: { coordinates: LngLat; bearing: number; streetName: string }) => void
}

/** Street lines from every loaded vector tile, clipped to their own tile. Only the most detailed zoom is used. */
export function loadedStreetLines(map: MapLibreMap): StreetLine[] {
  const found: { feature: GeoJSONFeature; tile?: { z: number; x: number; y: number } }[] = []
  for (const [sourceId, source] of Object.entries(map.getStyle().sources)) {
    if ((source as { type?: string }).type !== 'vector') continue
    try {
      for (const feature of map.querySourceFeatures(sourceId, { sourceLayer: 'transportation' })) {
        found.push({ feature, tile: (feature as GeoJSONFeature & { tile?: { z: number; x: number; y: number } }).tile })
      }
    } catch {
      // A source can be declared before its first tile is available.
    }
  }
  // Parent tiles kept on screen while children load hold the same streets with less detail.
  const zoom = Math.max(-1, ...found.map(({ tile }) => tile?.z ?? -1))
  const lines: StreetLine[] = []
  for (const { feature, tile } of found) {
    if (tile && tile.z !== zoom) continue
    const kind = String(feature.properties?.class ?? '')
    const name = String(feature.properties?.name ?? '') || undefined
    const brunnel = feature.properties?.brunnel ? String(feature.properties.brunnel) : undefined
    const bounds = tile ? tileBounds(tile.z, tile.x, tile.y) : undefined
    const geometry = feature.geometry
    const parts = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.type === 'MultiLineString' ? geometry.coordinates : []
    for (const coordinates of parts) lines.push({ coordinates: coordinates as LngLat[], kind, brunnel, bounds, name })
  }
  return lines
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
export function startMapWalk(map: MapLibreMap, options: Options): () => void {
  let stopped = false
  let graph: StreetGraph | null = null
  let position: WalkPosition | null = null
  let bearing = 0
  let forward = false
  let fast = false
  let pendingTurn: Turn = null
  let paused = false
  let frame = 0
  let last = 0
  let listening = false
  let lastJunctions: JunctionAhead[] = []
  let lastCameraBearing: number | null = null
  let lastCameraCentre: LngLat | null = null
  // Traveller position history with timestamps, so the companion can trail ~150 ms behind.
  const trail: { time: number; coordinates: LngLat }[] = []
  // The path walked so far, recorded so it can be drawn and saved as a walked road.
  const path: LngLat[] = []

  const place = () => {
    if (!graph || !position) return
    const at = positionPoint(graph, position)
    bearing = at.bearing
    options.moveTraveller(at.coordinates, bearing)
    followCamera(at.coordinates, bearing)
    // Report where the walker stands so the journey can save it between places.
    const street = streetNameAt(graph, position)
    options.onPosition?.({ coordinates: at.coordinates, bearing, streetName: street ?? '' })
    // Record where the traveller is so the companion can trail it.
    const now = performance.now()
    const previous = trail[trail.length - 1]
    if (!previous || metresBetween(previous.coordinates, at.coordinates) > 0.01) {
      trail.push({ time: now, coordinates: at.coordinates })
      const cutoff = now - COMPANION_LAG_MS * 2
      while (trail.length > 1 && trail[0].time < cutoff) trail.shift()
    }
  }

  // Where the companion should be right now: the traveller's position ~150 ms ago ("walking beside"),
  // or right beside the traveller otherwise.
  const companionAt = (now: number): LngLat => {
    if (!graph || !position || !options.companionFollows) {
      return graph && position ? positionPoint(graph, position).coordinates : [0, 0]
    }
    const current = positionPoint(graph, position).coordinates
    const target = now - COMPANION_LAG_MS
    if (trail.length === 0 || trail[0].time > target) return current
    let companion: LngLat = current
    let found = false
    for (let i = 0; i < trail.length - 1; i += 1) {
      if (trail[i].time <= target && target <= trail[i + 1].time) {
        const span = trail[i + 1].time - trail[i].time
        const t = span ? (target - trail[i].time) / span : 0
        companion = [
          trail[i].coordinates[0] + (trail[i + 1].coordinates[0] - trail[i].coordinates[0]) * t,
          trail[i].coordinates[1] + (trail[i + 1].coordinates[1] - trail[i].coordinates[1]) * t,
        ]
        found = true
        break
      }
    }
    if (!found) companion = trail[trail.length - 1].coordinates
    return companion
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
      } else if (!map.isMoving()) {
        const moved = !lastCameraCentre || metresBetween(lastCameraCentre, coordinates) > 8
        if (moved) {
          lastCameraCentre = coordinates
          map.jumpTo({ center: coordinates })
        }
      }
    } else {
      keepInView(coordinates)
    }
  }

  // Recentre when the traveller gets within 20% of the map edge (the follow camera comes later).
  const keepInView = (coordinates: LngLat) => {
    if (map.isMoving()) return
    const container = map.getContainer()
    const point = map.project(coordinates)
    const marginX = container.clientWidth * 0.2
    const marginY = container.clientHeight * 0.2
    if (point.x >= marginX && point.x <= container.clientWidth - marginX && point.y >= marginY && point.y <= container.clientHeight - marginY) return
    if (options.motionEnabled()) map.easeTo({ center: coordinates, duration: 400 })
    else map.jumpTo({ center: coordinates })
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
    if (forward) {
      const step = walkAlong(graph, position, WALK_METRES_PER_SECOND * (fast ? 2 : 1) * seconds, pendingTurn)
      if (step.turned) pendingTurn = null
      position = step.position
      place()
      recordPath()
      if (step.deadEnd) {
        forward = false
        bump()
      } else {
        reportJunctions()
      }
    }
    // Keep the companion trailing the traveller; after the traveller stops it catches up over the lag.
    options.moveCompanion(companionAt(now))
    // Keep ticking while walking, or until the companion has caught up after a stop.
    if (forward || paused || (trail.length > 0 && now - trail[trail.length - 1].time < COMPANION_LAG_MS)) {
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
      if (escapeBelongsElsewhere()) return
      event.preventDefault()
      // Before the story panels' own Escape handler, which would close the map.
      event.stopImmediatePropagation()
      options.onStop()
      return
    }
    if (event.key === 'Shift') {
      fast = true
      event.stopImmediatePropagation()
      return
    }
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
    const action = KEY_ACTIONS[key]
    if (!action || (key.startsWith('Arrow') && ownsArrowKeys(event.target))) return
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
    const here = positionPoint(graph, position)
    const next = buildStreetGraph(loadedStreetLines(map))
    const again = snapToStreet(next, here.coordinates, 5, here.bearing)
    if (!again) return
    graph = next
    position = again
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

  const begin = () => {
    if (stopped) return
    if (Math.abs(map.getZoom() - WALK_ZOOM) > 0.5 && easeAttempts < 3) {
      settle()
      return
    }
    graph = buildStreetGraph(loadedStreetLines(map))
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
    options.onNotice({ kind: 'help', text: WALK_HELP })
    reportJunctions()
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('keyup', onKeyUp, true)
    window.addEventListener('blur', onBlur)
    document.addEventListener('focusin', onFocusIn)
    map.on('idle', rebuild)
    listening = true
  }

  settle()

  return () => {
    stopped = true
    cancelAnimationFrame(frame)
    map.off('idle', settle)
    map.off('idle', begin)
    delete map.getContainer().dataset.walk
    if (!listening) return
    window.removeEventListener('keydown', onKeyDown, true)
    window.removeEventListener('keyup', onKeyUp, true)
    window.removeEventListener('blur', onBlur)
    document.removeEventListener('focusin', onFocusIn)
    map.off('idle', rebuild)
    // Hand the final path and position back so they can be saved as a walked road.
    const final = position && graph ? positionPoint(graph, position) : null
    const finalStreet = position && graph ? streetNameAt(graph, position) : undefined
    options.onWalkStopped?.([...path], final ? { coordinates: final.coordinates, bearing: final.bearing, streetName: finalStreet ?? '' } : null)
  }
}
