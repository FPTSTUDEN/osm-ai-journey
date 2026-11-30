import type { GeoJSONFeature, Map as MapLibreMap } from 'maplibre-gl'
import type { Place } from '../types/domain'
import { buildStreetGraph, enter, junctionsAhead, metresBetween, nameStreetLines, positionPoint, shortestPath, snapToStreet, streetNameAt, tileBounds, trailPointAt, turnAngle, turnAround, turnAtJunction, walkAlong, type JunctionAhead, type LngLat, type NameLine, type StreetGraph, type StreetLine, type TrailPoint, type Turn, type WalkPosition } from '../providers/streetGraph'
import { selectHints, type Hint } from '../providers/hints'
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
  /** Walking speed multiplier from the user's setting (stroll=0.5, normal=1, brisk=2). Defaults to 1. */
  speedMultiplier?: () => number
  /** Destination the traveller walks toward automatically (tap-to-walk). When set, keys are ignored. */
  target?: () => LngLat | null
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
  /** Called each frame with the traveller's current position, bearing and street name while walking. */
  onPosition?: (position: { coordinates: LngLat; bearing: number; streetName: string }) => void
  /** True while a hint card is open; Escape closes the card instead of stopping walking. */
  hintCardOpen: () => boolean
  /** Called when the user presses E on the focused hint (hint is null to close the card). */
  onHintAction?: (hint: Hint | null) => void
  /** Called when the user presses Q to focus the next hint. */
  onHintFocused?: (hint: Hint | null) => void
}

type TileFeature = GeoJSONFeature & { tile?: { z: number; x: number; y: number } }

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

/**
 * Street lines from every loaded vector tile, clipped to their own tile. Only the most detailed zoom is used. Names
 * come from the `transportation_name` layer: OpenMapTiles' `transportation` lines carry no `name` (checked against a
 * real OpenFreeMap tile in Tokyo: 197 transportation features, none named; 52 transportation_name features, all named).
 */
export function loadedStreetLines(map: MapLibreMap): StreetLine[] {
  const found = loadedFeatures(map, 'transportation')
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
  for (const feature of loadedFeatures(map, 'transportation_name')) {
    const name = String(feature.properties?.name ?? '').trim()
    if (name) for (const coordinates of lineParts(feature)) names.push({ coordinates, name })
  }
  return nameStreetLines(lines, names)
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
export function startMapWalk(map: MapLibreMap, options: Options): { stop: () => void; turnTowards: (bearing: number) => void } {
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
  let lastHints: Hint[] = []
  let focusedHintIndex = -1
  let lastCameraBearing: number | null = null
  let lastCameraCentre: LngLat | null = null
  // Traveller position history with timestamps, so the companion can trail ~150 ms behind.
  const trail: TrailPoint[] = []
  // The path walked so far, drawn on the map while walking (not saved yet).
  const path: LngLat[] = []
  // How long the last graph rebuild took, in milliseconds. Used to decide whether to defer
  // the rebuild off the main thread (TODO-gameplay.md 4.2 "Update as the user walks").
  let graphBuildMs = 0
  // Tap-to-walk: the destination the traveller walks toward automatically, the shortest-path
  // edge IDs to get there, and the index of the edge the traveller is currently on.
  let target: LngLat | null = null
  let targetPath: number[] = []
  let targetPathIndex = 0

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
    options.onPosition?.({ coordinates: at.coordinates, bearing, streetName: streetNameAt(graph, position) ?? '' })
  }

  // Where the companion should be right now: where the traveller was ~150 ms ago ("walking beside"), or right
  // beside the traveller otherwise.
  const companionAt = (now: number): LngLat | null => {
    if (!graph || !position) return null
    const current = positionPoint(graph, position).coordinates
    return options.companionFollows ? trailPointAt(trail, now - COMPANION_LAG_MS) ?? current : current
  }

  // When tap-to-walk is active, compute the shortest path from the traveller's current edge to the
  // nearest edge below the target. Stored as edge IDs so the tick can walk along them one at a time.
  const computeTargetPath = (): void => {
    if (!graph || !position || !options.target) return
    const destination = options.target()
    if (!destination) {
      target = null
      targetPath = []
      targetPathIndex = 0
      return
    }
    const snapped = snapToStreet(graph, destination, 150)
    if (!snapped) {
      target = null
      targetPath = []
      targetPathIndex = 0
      return
    }
    target = destination
    const fromNode = graph.edges[position.edge].from
    const toNode = graph.edges[snapped.edge].from
    const path = shortestPath(graph, fromNode, toNode)
    targetPath = path ?? []
    targetPathIndex = 0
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
    // Tap-to-walk: when a target is set, compute (or recompute) the path and walk toward it automatically.
    if (options.target) {
      const destination = options.target()
      if (destination && (!target || metresBetween(destination, target) > 1)) {
        target = destination
        targetPath = []
        targetPathIndex = 0
      }
      if (target && targetPath.length === 0) computeTargetPath()
    }
    if (target && targetPath.length > 0) {
      forward = true
      const speedMultiplier = options.speedMultiplier ? options.speedMultiplier() : 1
      const arrived = walkTargetStep(seconds, speedMultiplier, fast)
      if (arrived) {
        options.onNotice({ kind: 'help', text: 'Arrived.' })
        options.onStop()
      } else {
        reportJunctions()
      }
    } else if (forward) {
      const speedMultiplier = options.speedMultiplier ? options.speedMultiplier() : 1
      const step = walkAlong(graph, position, WALK_METRES_PER_SECOND * speedMultiplier * (fast ? 2 : 1) * seconds, pendingTurn)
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
    const companion = companionAt(now)
    if (companion) options.moveCompanion(companion)
    // Keep ticking while walking, or until the companion has caught up after a stop.
    if (forward || paused || (trail.length > 0 && now - trail[trail.length - 1].time < COMPANION_LAG_MS)) {
      frame = requestAnimationFrame(tick)
    }
  }

  // Walk along the precomputed target path, one edge at a time. Returns true when the target is reached.
  const walkTargetStep = (seconds: number, speedMultiplier: number, fast: boolean): boolean => {
    if (!graph || !position) return true
    if (targetPath.length === 0 || targetPathIndex >= targetPath.length) return true
    const step = WALK_METRES_PER_SECOND * speedMultiplier * (fast ? 2 : 1) * seconds
    const edgeId = targetPath[targetPathIndex]
    const edge = graph!.edges[edgeId]

    // Ensure the traveller is on this edge; enter from the nearest node if not.
    if (position!.edge !== edgeId) {
      const here = positionPoint(graph!, position!).coordinates
      const distFrom = metresBetween(graph!.nodes[edge.from], here)
      const distTo = metresBetween(graph!.nodes[edge.to], here)
      position = enter(graph!, edgeId, distFrom <= distTo ? edge.from : edge.to)
      place()
      recordPath()
    }

    // Walk along this edge, but not past its end.
    const currentEdge = graph!.edges[position!.edge]
    const remaining = position!.direction === 1 ? currentEdge.length - position!.along : position!.along
    const walkMetres = Math.min(step, remaining)
    const walkStep = walkAlong(graph!, position!, walkMetres, null)
    position = walkStep.position
    place()
    recordPath()

    // If we reached the end of this edge, move to the next one in the path.
    const atEnd = position.direction === 1 ? position.along >= currentEdge.length : position.along <= 0
    if (atEnd && walkMetres >= remaining) {
      targetPathIndex += 1
      if (targetPathIndex >= targetPath.length) {
        // Arrived at the final edge's end node.
        forward = false
        target = null
        targetPath = []
        targetPathIndex = 0
        return true
      }
      const currentNode = position.direction === 1 ? currentEdge.to : currentEdge.from
      position = enter(graph, targetPath[targetPathIndex], currentNode)
      place()
      recordPath()
    }
    return false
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
    // Tap-to-walk: while walking toward a target, ignore walk keys (WASD/arrows).
    if (target) return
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
    const start = performance.now()
    const next = buildStreetGraph(loadedStreetLines(map))
    graphBuildMs = performance.now() - start
    const again = snapToStreet(next, here.coordinates, 5, here.bearing)
    if (!again) return
    graph = next
    position = again
    showGraphSize()
  }

  // Schedule the graph rebuild off the main thread using requestIdleCallback when available,
  // falling back to a timeout. This keeps movement smooth while new tiles load.
  const scheduleRebuild = () => {
    if (stopped) return
    const idleCallback = (window as typeof window & { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback
    if (idleCallback) {
      idleCallback(rebuild)
    } else {
      window.setTimeout(rebuild, 0)
    }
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
    showGraphSize()
    options.onNotice({ kind: 'help', text: WALK_HELP })
    reportJunctions()
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('keyup', onKeyUp, true)
    window.addEventListener('blur', onBlur)
    document.addEventListener('focusin', onFocusIn)
    map.on('idle', scheduleRebuild)
    listening = true
  }

  settle()

  // Turn the traveller to face a given bearing, updating the marker immediately.
  const turnTowards = (newBearing: number) => {
    bearing = newBearing
    if (position && graph) {
      const at = positionPoint(graph, position)
      options.moveTraveller(at.coordinates, bearing)
      followCamera(at.coordinates, bearing)
    }
  }

  return {
    stop: () => {
      stopped = true
      cancelAnimationFrame(frame)
      map.off('idle', settle)
      map.off('idle', begin)
      delete map.getContainer().dataset.walk
      delete map.getContainer().dataset.walkStreets
      if (!listening) return
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('keyup', onKeyUp, true)
      window.removeEventListener('blur', onBlur)
      document.removeEventListener('focusin', onFocusIn)
      map.off('idle', scheduleRebuild)
      // Hand back where the traveller stopped so the journey can save it (the walked path isn't saved yet).
      const final = position && graph ? positionPoint(graph, position) : null
      const finalStreet = position && graph ? streetNameAt(graph, position) : undefined
      options.onWalkStopped?.(final ? { coordinates: final.coordinates, bearing: final.bearing, streetName: finalStreet ?? '' } : null)
    },
    turnTowards,
  }
}
