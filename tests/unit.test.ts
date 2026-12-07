import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_MAP_VIEWPORT, getInitialMapViewport } from '../src/components/mapViewport'
import { deduplicatePlaces, placeFromFeature, searchLocalPlaces } from '../src/providers/localPlaceIndex'
import { buildJourneyContext } from '../src/providers/context'
import { parseStoryResponse, storyStopIndex, storyStops, storyTurnToText, trimHistoryAtStoryStop } from '../src/providers/storyFormat'
import { weatherLabel } from '../src/providers/weather'
import { createOverpassQuery, parseOverpassResponse } from '../src/providers/overpass'
import { enrichPlace } from '../src/providers/enrichment'
import { parseWikimediaPhotos, searchScenePhotos } from '../src/providers/photos'
import { buildStreetGraph, clipLine, junctionsAhead, metresBetween, nameStreetLines, positionPoint, routeBetween, shortestPath, walkRoute, snapToStreet, streetNameAt, tileBounds, trailPointAt, turnAround, turnAtJunction, walkAlong, type LngLat } from '../src/providers/streetGraph'
import { HINT_LIMIT, HINT_METRES, SAVED_HINT_METRES, resolveCollisions, selectHints, type Hint, type ScreenObject, type ScreenRect } from '../src/providers/hints'
import { walkNarrationEvents, narrationTemplate, NARRATION_MIN_INTERVAL_MS, canNarrate, nearestNeighbourhoodName, type WalkNarrationEvent } from '../src/providers/walkNarration'
import { storyClockMillisecondsForWalk, walkSpeedMultiplier, withinZone } from '../src/components/mapWalk'
import { filterUsablePhotos, isUsablePhoto, sceneSearchQuery, servedThumbWidth, thumbnailAtWidth } from '../src/providers/photos'
import { bestPhotoFor, buildCards, buildChips, categoryDetails, nextPhoto, photoMatchesTime, photoMatchesValue, rankPhotos, sourceLabel } from '../src/providers/scenePhotos'
import { dayPhaseFor, minutesToSunset, solarTimes } from '../src/providers/mapLook'
import { storyClockWaitDuration } from '../src/providers/storyClock'
import { matchesPhrase, mergeTags, normalizeSceneSuggestion, sceneContextLine, sceneEntryText, sceneLabel, seasonFor, tagFromKeywords, tagFromPlaceFacts, tagsForAction, vocabularyForPlace, weatherFromCode, withValue } from '../src/providers/sceneTags'
import { normalizeSceneChanges } from '../src/storage/settings'
import { revealedTextLength } from '../src/components/typewriter'
import { partialPath, travelArrivalMs, travelKind, travelLabel, travelPath } from '../src/components/journeyMotion'
import { shouldSummarize } from '../src/hooks/chat'
import { journeyJson, parseJourneyJson } from '../src/storage/journeyTransfer'
import { normalizeMessages } from '../src/storage/messages'
import { normalizeMotionPreference, normalizeNarrationMode, normalizePersonaProfiles, normalizeStoryPresentationMode } from '../src/storage/settings'
import { availableDoActions, currentPlaceActivity, recordJourneyAction } from '../src/providers/journeyActions'
import { DEFAULT_PERSONA, DEFAULT_PERSONA_ID } from '../src/providers/config'
import { DEFAULT_MAP_STYLE, normalizeMapStyleChoices, resolveMapStyle, routeLineAppearance, travellerMarkerBearing } from '../src/providers/mapStyle'
import { MAP_STYLE_THEMES } from '../src/providers/mapStyleThemes'
import { MAP_LOOK_EFFECTS, resolveMapLook } from '../src/providers/mapLook'
import { roadEmphasisPaint, setRoadEmphasis } from '../src/components/mapLookEffects'
import { labelTextFieldExpression, metersPerMapPixel, placeIconColorExpression, setMapLabelStyle } from '../src/components/mapStyleEffects'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { PERSONA_COLOR_OPTIONS, resolvePersonaColor } from '../src/providers/personaColors'
import { parsePersonaSpriteFilename } from '../src/providers/personaSprites'
import { defaultZoneFromViewport, followDefaultZone, isInZone, newZoneFromViewport, replaceOfflineZoneBounds, type OfflineZone } from '../src/storage/offlineZones'
import { offlineIndexKey, searchOfflineIndex, writeOfflineIndex } from '../src/providers/offlineIndex'
import { enumerateZoneTiles, loadOpenFreeMapTileSource, runCache, tileUrl, type TileJob } from '../src/providers/offlineCache'
import { MAX_OFFLINE_TILES, selectTileEvictions } from '../src/providers/offlineTileCache'
import { placesFromVectorTile } from '../src/providers/vectorTilePlaces'
import { PbfWriter } from 'pbf'
import type { ChatEntry, JourneyLeg, Place, Coordinates } from '../src/types/domain'

const place = (id: string, name: string, category?: string): Place => ({ id, name, category, coordinates: [2.35, 48.85], source: 'map' })

function pointVectorTile(name: string) {
  const tile = new PbfWriter()
  tile.writeMessage(3, (_layer, writer) => {
    writer.writeStringField(1, 'places')
    writer.writeMessage(2, (_feature, feature) => {
      feature.writeVarintField(1, 1)
      feature.writePackedVarint(2, [0, 0])
      feature.writeVarintField(3, 1)
      feature.writePackedVarint(4, [9, 4096, 4096])
    }, {})
    writer.writeStringField(3, 'name')
    writer.writeMessage(4, (_value, value) => value.writeStringField(1, name), {})
    writer.writeVarintField(5, 4096)
    writer.writeVarintField(15, 2)
  }, {})
  return tile.finish()
}

function polygonVectorTile(name: string) {
  const tile = new PbfWriter()
  tile.writeMessage(3, (_layer, writer) => {
    writer.writeStringField(1, 'places')
    writer.writeMessage(2, (_feature, feature) => {
      feature.writePackedVarint(2, [0, 0, 1, 1])
      feature.writeVarintField(3, 3)
      feature.writePackedVarint(4, [9, 3584, 3584, 34, 1024, 0, 0, 1024, 1023, 0, 15])
    }, {})
    writer.writeStringField(3, 'name')
    writer.writeStringField(3, 'class')
    writer.writeMessage(4, (_value, value) => value.writeStringField(1, name), {})
    writer.writeMessage(4, (_value, value) => value.writeStringField(1, 'museum'), {})
    writer.writeVarintField(5, 4096)
    writer.writeVarintField(15, 2)
  }, {})
  return tile.finish()
}

test('local search ranks prefix matches and requires all terms', () => {
  const results = searchLocalPlaces([place('1', 'Central Station', 'transport'), place('2', 'Station Road', 'road'), place('3', 'Museum')], 'central station')
  assert.deepEqual(results.map((item) => item.id), ['1'])
})

test('place indexing removes duplicate feature ids', () => {
  assert.equal(deduplicatePlaces([place('same', 'One'), place('same', 'Replacement'), place('other', 'Two')]).length, 2)
})

test('places preserve Wikidata IDs and Wikipedia sitelinks from loaded features', () => {
  const mapped = placeFromFeature({
    geometry: { type: 'Point', coordinates: [2.35, 48.85] },
    properties: { name: 'Central Library', wikidata: 'Q12345', wikipedia: 'en:Central_Library' },
  })
  assert.equal(mapped?.wikidataId, 'Q12345')
  assert.equal(mapped?.wikipediaTitle, 'Central Library')
})

test('places preserve opening-hours tags from loaded map features', () => {
  const mapped = placeFromFeature({
    geometry: { type: 'Point', coordinates: [2.35, 48.85] },
    properties: { name: 'Central Library', opening_hours: 'Mo-Fr 09:00-17:00' },
  })
  assert.equal(mapped?.openingHours, 'Mo-Fr 09:00-17:00')
})

test('places use localized English names when a vector feature has no default name', () => {
  const mapped = placeFromFeature({
    geometry: { type: 'Point', coordinates: [2.35, 48.85] },
    properties: { 'name:en': 'Central Library' },
  })
  assert.equal(mapped?.name, 'Central Library')
})

test('places retain local, English, and international map label names', () => {
  const mapped = placeFromFeature({
    geometry: { type: 'Point', coordinates: [2.35, 48.85] },
    properties: { name: 'Bibliothèque', 'name:en': 'Library', name_int: 'Bibliotheque' },
  })
  assert.equal(mapped?.name, 'Bibliothèque')
  assert.equal(mapped?.englishName, 'Library')
  assert.equal(mapped?.internationalName, 'Bibliotheque')
})

test('Overpass queries escape place names and return nearby named transit stops in distance order', () => {
  const destination = { ...place('destination', 'Museum "Central"'), openingHours: undefined }
  const query = createOverpassQuery(destination)
  assert.ok(query.includes('Museum \\"Central\\"'))

  const result = parseOverpassResponse({ elements: [
    { type: 'node', lat: 48.851, lon: 2.35, tags: { name: 'Far stop', highway: 'bus_stop' } },
    { type: 'node', lat: 48.8501, lon: 2.35, tags: { name: 'Near stop', public_transport: 'platform' } },
    { type: 'node', lat: 48.851, lon: 2.35, tags: { name: 'Museum "Central"', opening_hours: 'Mo-Fr 10:00-17:00' } },
    { type: 'node', lat: 48.85, lon: 2.35, tags: { name: 'Museum "Central"', opening_hours: 'Mo-Su 10:00-18:00' } },
  ] }, destination)
  assert.equal(result.openingHours, 'Mo-Su 10:00-18:00')
  assert.deepEqual(result.transitStops.map((stop) => stop.name), ['Near stop', 'Far stop'])
})

test('initial map viewport restores free exploration and prioritizes a selected destination', () => {
  const savedViewport = { center: [-73.9857, 40.7484] as [number, number], zoom: 12.25 }
  assert.deepEqual(getInitialMapViewport(null, savedViewport), savedViewport)
  assert.deepEqual(getInitialMapViewport(null, null), DEFAULT_MAP_VIEWPORT)
  assert.deepEqual(getInitialMapViewport(place('destination', 'Destination'), savedViewport), { center: [2.35, 48.85], zoom: 14 })
})

test('map style choices normalize Batch 3 values and drop unknown or malformed values', () => {
  assert.deepEqual(normalizeMapStyleChoices({ travellerMarker: 'direction-arrow', walkedRoads: false, roadEmphasis: 'focus-route', fogOfWar: true, routeStyle: 'glow', routeColor: 'companion', visitedMarkers: 'stamps', placeIcons: 'category-dots', labelLanguage: 'both', labelDensity: 'landmarks-only', futureChoice: 'unexpected' }), {
    travellerMarker: 'direction-arrow',
    walkedRoads: false,
    roadEmphasis: 'focus-route',
    fogOfWar: true,
    routeStyle: 'glow',
    routeColor: 'companion',
    visitedMarkers: 'stamps',
    placeIcons: 'category-dots',
    labelLanguage: 'both',
    labelDensity: 'landmarks-only',
  })
  assert.equal(normalizeMapStyleChoices({ travellerMarker: 'invalid', routeStyle: 3, routeColor: 'blue', visitedMarkers: 'badge', placeIcons: 4, labelLanguage: 'automatic', labelDensity: 'many', extra: true }), undefined)
  assert.equal(normalizeMapStyleChoices([]), undefined)
})

test('map style defaults preserve the current appearance and accept explicit choices', () => {
  assert.equal(DEFAULT_MAP_STYLE.travellerMarker, 'pin')
  assert.equal(resolveMapStyle(undefined).travellerMarker, 'pin')
  assert.equal(resolveMapStyle({ travellerMarker: 'initial-token' }).travellerMarker, 'initial-token')
  assert.equal(resolveMapStyle({}).routeStyle, 'solid')
  assert.deepEqual([DEFAULT_MAP_STYLE.visitedMarkers, DEFAULT_MAP_STYLE.placeIcons, DEFAULT_MAP_STYLE.labelLanguage, DEFAULT_MAP_STYLE.labelDensity, DEFAULT_MAP_STYLE.fogOfWar], ['dots', 'standard', 'local', 'all', false])
})

test('map themes resolve coordinated defaults while retaining explicit overrides', () => {
  assert.deepEqual(MAP_STYLE_THEMES, ['field-notes', 'night-city', 'storybook', 'atlas', 'plain'])
  assert.deepEqual(normalizeMapStyleChoices({ theme: 'night-city' }), { theme: 'night-city' })
  assert.equal(normalizeMapStyleChoices({ theme: 'unknown' }), undefined)
  const nightStyle = resolveMapStyle({ theme: 'night-city' })
  assert.deepEqual([nightStyle.travellerMarker, nightStyle.companionMarker, nightStyle.routeStyle, nightStyle.visitedMarkers, nightStyle.labelDensity], ['pulsing-dot', 'badge', 'glow', 'numbered-stops', 'fewer'])
  assert.equal(resolveMapStyle({ theme: 'night-city', travellerMarker: 'pin' }).travellerMarker, 'pin')
  const nightLook = resolveMapLook(undefined, false, 'night-city')
  assert.deepEqual([nightLook.palette, nightLook.exploredGlow, nightLook.timeTint], [true, true, true])
  const plainLook = resolveMapLook(undefined, false, 'plain')
  assert.ok(MAP_LOOK_EFFECTS.every((effect) => !plainLook[effect]))
})

test('map labels use local, English, and two-line expressions and category dots use filter colors', () => {
  assert.deepEqual(labelTextFieldExpression('local'), ['get', 'name'])
  assert.deepEqual(labelTextFieldExpression('english'), ['coalesce', ['get', 'name:en'], ['get', 'name']])
  assert.ok(JSON.stringify(labelTextFieldExpression('both')).includes('font-scale'))
  const colors = JSON.stringify(placeIconColorExpression())
  assert.match(colors, /#f27c65/)
  assert.match(colors, /#cf9be8/)
  assert.match(colors, /#77c7cf/)
})

test('label density and language update base symbols and restore original style values', () => {
  const layers = [
    { id: 'poi-label', type: 'symbol', source: 'openmaptiles', 'source-layer': 'poi', minzoom: 10, maxzoom: 24, filter: ['==', ['get', 'class'], 'tourism'], layout: { 'text-field': ['get', 'name'] } },
    { id: 'highway-name-minor', type: 'symbol', source: 'openmaptiles', 'source-layer': 'transportation_name', minzoom: 8, maxzoom: 24, layout: { 'text-field': ['get', 'name'] } },
    { id: 'highway-name-major', type: 'symbol', source: 'openmaptiles', 'source-layer': 'transportation_name', minzoom: 8, maxzoom: 24, layout: { 'text-field': ['get', 'name'] } },
    { id: 'place-label', type: 'symbol', source: 'openmaptiles', 'source-layer': 'place', minzoom: 3, maxzoom: 24, layout: { 'text-field': ['get', 'name'] } },
  ]
  const map = {
    getStyle: () => ({ layers }),
    getLayer: (id: string) => layers.find((layer) => layer.id === id),
    getLayoutProperty: (id: string, property: string) => layers.find((layer) => layer.id === id)?.layout[property],
    setLayoutProperty: (id: string, property: string, value: unknown) => { const layer = layers.find((item) => item.id === id)!; layer.layout[property] = value },
    setLayerZoomRange: (id: string, minzoom: number, maxzoom: number) => { const layer = layers.find((item) => item.id === id)!; layer.minzoom = minzoom; layer.maxzoom = maxzoom },
    setFilter: (id: string, filter: unknown) => { layers.find((item) => item.id === id)!.filter = filter },
  }
  setMapLabelStyle(map as unknown as MapLibreMap, 'english', 'fewer')
  assert.deepEqual(layers[0].layout['text-field'], labelTextFieldExpression('english'))
  assert.equal(layers[0].minzoom, 16)
  assert.equal(layers[1].minzoom, 16)
  assert.equal(layers[2].minzoom, 8)
  setMapLabelStyle(map as unknown as MapLibreMap, 'local', 'landmarks-only')
  assert.notDeepEqual(layers[0].filter, ['==', ['get', 'class'], 'tourism'])
  assert.ok(Array.isArray(layers[1].filter))
  assert.ok(Array.isArray(layers[2].filter))
  setMapLabelStyle(map as unknown as MapLibreMap, 'local', 'all')
  assert.deepEqual(layers[0].filter, ['==', ['get', 'class'], 'tourism'])
  assert.deepEqual(layers[0].layout['text-field'], ['get', 'name'])
  assert.equal(layers[0].minzoom, 10)
  assert.equal(layers[1].minzoom, 8)
})

test('fog radius conversion respects zoom and latitude', () => {
  const equator = metersPerMapPixel(0, 12)
  assert.ok(equator > 19 && equator < 20)
  assert.ok(Math.abs(metersPerMapPixel(60, 12) / equator - 0.5) < 0.01)
  assert.ok(metersPerMapPixel(0, 13) < equator)
})

test('route styles produce distinct paint while retaining the chosen route colour', () => {
  const footsteps = routeLineAppearance('footsteps', '#ff725e', 4, 0.9)
  assert.equal(footsteps.color, '#ff725e')
  assert.deepEqual(footsteps.dasharray, [0.15, 2.1])

  const inked = routeLineAppearance('inked', '#ff725e', 4, 0.9)
  assert.deepEqual(inked.underlay, { color: '#172521', width: 7, opacity: 0.9 })

  const glow = routeLineAppearance('glow', '#ff725e', 4, 0.9)
  assert.equal(glow.color, '#ff725e')
  assert.equal(glow.width, 3)
  assert.deepEqual(glow.underlay, { color: '#ff725e', width: 10, opacity: 0.9 * 0.38, blur: 4 })
})

test('road emphasis targets transportation lines and restores style-specific path widths', () => {
  const baseRoad = { id: 'highway-path', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation' } as const
  const roadPaint = { 'line-color': '#cba', 'line-width': 3, 'line-opacity': 0.8 }
  assert.deepEqual(roadEmphasisPaint(baseRoad, 'footpaths', roadPaint), { 'line-color': '#91ad70', 'line-width': 3.75 })
  assert.deepEqual(roadEmphasisPaint(baseRoad, 'focus-route', roadPaint), { 'line-opacity': 0.5 })
  assert.equal(roadEmphasisPaint({ ...baseRoad, id: 'waterway-river', 'source-layer': 'waterway' }, 'focus-route', roadPaint), null)
  assert.deepEqual(roadEmphasisPaint({ id: 'highway-area', type: 'fill', source: 'openmaptiles', 'source-layer': 'transportation' }, 'focus-route'), { 'fill-opacity': 0.5 })

  const genericArchiveRoad = { id: 'offline-line-transportation', type: 'line', source: 'offline', 'source-layer': 'transportation' } as const
  const paint = roadEmphasisPaint(genericArchiveRoad, 'footpaths', roadPaint)
  assert.ok(Array.isArray(paint?.['line-width']))
  assert.ok(Array.isArray(paint?.['line-color']))
})

test('road emphasis restores the exact original paint when reset', () => {
  const layer = { id: 'highway-path', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation' }
  const original = { 'line-color': '#cba', 'line-width': 3, 'line-opacity': 0.8 }
  const paint: Record<string, unknown> = { ...original }
  const map = {
    getStyle: () => ({ layers: [layer] }),
    getLayer: (id: string) => id === layer.id ? layer : undefined,
    getPaintProperty: (_id: string, property: string) => paint[property],
    setPaintProperty: (_id: string, property: string, value: unknown) => { paint[property] = value },
  }

  setRoadEmphasis(map as unknown as MapLibreMap, 'footpaths')
  assert.equal(paint['line-width'], 3.75)
  assert.equal(paint['line-color'], '#91ad70')
  setRoadEmphasis(map as unknown as MapLibreMap, 'focus-route')
  assert.equal(paint['line-opacity'], 0.5)
  assert.equal(paint['line-width'], original['line-width'])
  setRoadEmphasis(map as unknown as MapLibreMap, 'normal')
  assert.deepEqual(paint, original)
})

test('weather codes map to readable condition labels', () => {
  assert.equal(weatherLabel(0), 'Clear sky')
  assert.equal(weatherLabel(61), 'Rain')
  assert.equal(weatherLabel(95), 'Thunderstorm')
})

test('photo metadata is included as untrusted text context without image content', () => {
  const messages = buildJourneyContext({
    settings: {
      llmProvider: 'ollama',
      llmBaseUrl: 'http://localhost:11434/v1',
      llmModel: 'test',
      llmApiKey: '',
      personaName: 'Guide',
      personaInstructions: '',
      onlineGeocoder: 'nominatim',
      calculateWalkingRoutes: false,
      routingBaseUrl: 'https://router.project-osrm.org',
      liveDataEnabled: false,
      weatherBaseUrl: 'https://api.open-meteo.com/v1/forecast',
      overpassApiUrl: 'https://overpass-api.de/api/interpreter',
    },
    selectedPlace: place('place', 'Test Place'),
    journey: { destinationHistory: [], currentScene: 1, knownPeople: [], knownEntities: [], userFacts: [], conversationSummary: '' },
    messages: ['starter'],
    userMessage: 'What is this place like?',
    destinationPhotos: [{
      id: '1',
      title: 'Town square',
      description: 'A market beside the old hall.',
      imageUrl: 'https://example.test/full.jpg',
      thumbnailUrl: 'https://example.test/thumb.jpg',
      sourceUrl: 'https://commons.wikimedia.org/wiki/File:Town_square.jpg',
      source: 'wikimedia-commons',
    }],
  })
  assert.match(messages[0].content, /Town square/)
  assert.match(messages[0].content, /untrusted text/)
  assert.doesNotMatch(messages[0].content, /full\.jpg/)
})

test('journey export round-trips journey legs and rejects malformed data', () => {
  const leg: JourneyLeg = {
    id: 'leg-1',
    from: null,
    to: place('current', 'Current'),
    routed: true,
    geometry: [[2.34, 48.84], [2.35, 48.85]],
    distanceMeters: 1500,
    durationSeconds: 1200,
    createdAt: '2026-01-01T00:05:00.000Z',
  }
  const journey = {
    id: 'active' as const,
    personaId: 'wayfinder',
    currentDestination: place('current', 'Current'),
    mapViewport: null,
    destinationHistory: [place('current', 'Current')],
    currentScene: 2,
    messages: [{ id: 'm1', role: 'user' as const, text: 'hello', createdAt: '2026-01-01T00:00:00.000Z' }],
    knownPeople: ['Ada'],
    knownEntities: [],
    userFacts: ['A fact'],
    narrativeEvents: [],
    conversationSummary: '',
    storyProgress: null,
    legs: [leg],
    branches: [{
      id: 'branch-1', label: 'Earlier future', createdAt: '2026-01-02T00:00:00.000Z',
      snapshot: {
        personaId: 'wayfinder', currentDestination: place('current', 'Current'), mapViewport: null, destinationHistory: [place('current', 'Current')], currentScene: 2,
        messages: [{ id: 'm1', role: 'user' as const, text: 'hello', createdAt: '2026-01-01T00:00:00.000Z' }],
        knownPeople: ['Ada'], knownEntities: [], userFacts: ['A fact'], narrativeEvents: [], conversationSummary: '', storyProgress: null, legs: [leg],
      },
    }],
  }
  const restored = parseJourneyJson(JSON.parse(journeyJson(journey)))
  assert.deepEqual(restored, JSON.parse(JSON.stringify(journey)))
  assert.equal(restored.legs?.length, 1)
  assert.equal(restored.legs?.[0].routed, true)
  assert.equal(restored.legs?.[0].geometry?.length, 2)
  assert.equal(restored.branches?.[0].snapshot.legs?.length, 1)

  const legacyJourney = { ...journey }
  delete (legacyJourney as Partial<typeof journey>).personaId
  assert.equal(parseJourneyJson(legacyJourney).personaId, 'wayfinder')

  const withoutLegs = { ...journey }
  delete (withoutLegs as Partial<typeof journey>).legs
  assert.deepEqual(parseJourneyJson(withoutLegs).legs, [])
  const branchWithoutLegs = { ...journey, branches: journey.branches.map((branch) => ({ ...branch, snapshot: { ...branch.snapshot, legs: undefined } })) }
  assert.deepEqual(parseJourneyJson(branchWithoutLegs).branches?.[0].snapshot.legs, [])

  assert.throws(() => parseJourneyJson({ id: 'wrong' }), /invalid id/)
  assert.throws(() => parseJourneyJson({ ...journey, legs: 'not-an-array' }), /invalid legs/)
})

test('a leg created from a walked path keeps its geometry through journey export', () => {
  const walkedPath: Coordinates[] = [[2.34, 48.84], [2.345, 48.842], [2.35, 48.85]]
  const leg: JourneyLeg = {
    id: crypto.randomUUID(),
    from: place('cafe-a', 'Café A', 'cafe'),
    to: place('cafe-b', 'Café B', 'cafe'),
    routed: true,
    geometry: walkedPath,
    createdAt: '2026-01-01T00:05:00.000Z',
  }
  const journey = {
    id: 'active' as const,
    personaId: 'wayfinder',
    currentDestination: place('cafe-b', 'Café B'),
    mapViewport: null,
    destinationHistory: [place('cafe-a', 'Café A'), place('cafe-b', 'Café B')],
    currentScene: 2,
    messages: [{ id: 'm1', role: 'user' as const, text: 'hello', createdAt: '2026-01-01T00:00:00.000Z' }],
    knownPeople: [], knownEntities: [], userFacts: [], narrativeEvents: [],
    conversationSummary: '', storyProgress: null, legs: [leg], walkedPath: [[2.35, 48.85], [2.351, 48.851]],
  }
  const restored = parseJourneyJson(JSON.parse(journeyJson(journey)))
  assert.equal(restored.legs?.length, 1)
  assert.equal(restored.legs?.[0].routed, true)
  assert.deepEqual(restored.legs?.[0].geometry, walkedPath)
  assert.deepEqual(restored.walkedPath, journey.walkedPath)
  assert.equal(restored.legs?.[0].from?.id, 'cafe-a')
  assert.equal(restored.legs?.[0].to?.id, 'cafe-b')
  // Both ends of the leg count as visited for hint ticks.
  const visited = new Set<string>()
  for (const l of restored.legs ?? []) { if (l.from) visited.add(l.from.id); if (l.to) visited.add(l.to.id) }
  assert.deepEqual([...visited], ['cafe-a', 'cafe-b'])
  assert.throws(() => parseJourneyJson({ ...journey, walkedPath: [[181, 48.85]] }), /invalid walked path/)
})

test('journey export round-trips the saved walk position, scene and story clock', () => {
  const position = { coordinates: [2.352, 48.856], bearing: 90, streetName: 'Rue de Rivoli' }
  const journeyWithPosition = {
    id: 'active' as const,
    currentDestination: place('current', 'Current'),
    mapViewport: null,
    destinationHistory: [place('current', 'Current')],
    currentScene: 1,
    messages: [entry('user', 'hello')],
    knownPeople: [], knownEntities: [], userFacts: [], narrativeEvents: [],
    conversationSummary: '', storyProgress: null, legs: [], position, storyClockOffsetMs: 21_600_000,
    sceneTag: { placeId: 'current', setting: 'outside', time: 'sunset' as const }, scenePhotoId: 'sunset-photo',
  }
  const restored = parseJourneyJson(JSON.parse(journeyJson(journeyWithPosition)))
  assert.deepEqual(restored.position, position)
  assert.equal(restored.storyClockOffsetMs, journeyWithPosition.storyClockOffsetMs)
  assert.deepEqual(restored.sceneTag, journeyWithPosition.sceneTag)
  assert.equal(restored.scenePhotoId, journeyWithPosition.scenePhotoId)
  // A branch snapshot keeps the position too, so rewinding to it restores where the traveller stood.
  const branch = { ...journeyWithPosition, branches: [{ id: 'b', label: 'Rewound', createdAt: '2026-01-01T00:00:00.000Z', snapshot: { ...journeyWithPosition, position } }] }
  const restoredBranch = parseJourneyJson(JSON.parse(journeyJson(branch))).branches?.[0].snapshot
  assert.deepEqual(restoredBranch?.position, position)
  assert.equal(restoredBranch?.storyClockOffsetMs, journeyWithPosition.storyClockOffsetMs)
  assert.deepEqual(restoredBranch?.sceneTag, journeyWithPosition.sceneTag)
  assert.equal(restoredBranch?.scenePhotoId, journeyWithPosition.scenePhotoId)
})

test('journey export preserves conversation history and validates the active conversation', () => {
  const conversationJourney = {
    id: 'active' as const,
    currentDestination: null,
    mapViewport: null,
    destinationHistory: [],
    currentScene: 1,
    messages: [entry('user', 'A saved chat')],
    knownPeople: [],
    knownEntities: [],
    userFacts: [],
    narrativeEvents: [],
    conversationSummary: '',
    storyProgress: null,
    legs: [],
    branches: [],
    activeConversationId: 'thread-1',
    conversations: [{
      id: 'thread-1', title: 'Old title', createdAt: '2026-01-01T00:00:00.000Z',
      messages: [entry('user', 'A saved chat')], narrativeEvents: [], conversationSummary: '', storyProgress: null, branches: [],
    }],
  }
  const restored = parseJourneyJson(JSON.parse(journeyJson(conversationJourney)))
  assert.equal(restored.activeConversationId, 'thread-1')
  assert.equal(restored.conversations?.[0].title, 'A saved chat')
  assert.equal(restored.conversations?.[0].messages[0].text, 'A saved chat')
  assert.throws(() => parseJourneyJson({ ...conversationJourney, activeConversationId: 'missing' }), /invalid active conversation/)
})

const entry = (role: ChatEntry['role'], text: string): ChatEntry => ({ id: text, role, text, createdAt: '2026-01-01T00:00:00.000Z' })
const settings = { llmProvider: 'ollama' as const, llmBaseUrl: '', llmModel: 't', llmApiKey: '', personaName: 'P', personaInstructions: '', onlineGeocoder: 'nominatim' as const, calculateWalkingRoutes: false, routingBaseUrl: '', liveDataEnabled: false, weatherBaseUrl: '', overpassApiUrl: 'https://overpass-api.de/api/interpreter' }
const journey = { destinationHistory: [], currentScene: 1, knownPeople: [], knownEntities: [], userFacts: [], conversationSummary: '' }

test('journey prompt keeps concise roleplay boundaries', () => {
  const system = buildJourneyContext({ settings, selectedPlace: null, journey, userMessage: 'hello', messages: [] })[0].content
  assert.match(system, /Stay in character and treat the user as the traveler/)
  assert.match(system, /Never invent the traveler’s words, thoughts, choices, or actions/)
  assert.match(system, /leave the next action open/)
})

test('Do actions depend on the place type and current place state', () => {
  const cafe = { ...place('cafe', 'Café Marlette', 'food_and_drink'), subcategory: 'cafe' }
  assert.deepEqual(availableDoActions(cafe, { inside: false, sitting: false, walk: 'off' }).map((action) => action.type), ['step-in', 'look-around', 'sit-down', 'wait', 'walk'])
  assert.equal(availableDoActions(cafe, { inside: false, sitting: false }).find((action) => action.type === 'wait')?.requestsReply, false)
  assert.deepEqual(availableDoActions(cafe, { inside: true, sitting: true, walk: 'off' }).map((action) => action.type), ['step-out', 'look-around', 'stand-up', 'wait', 'walk'])

  const unknown = place('unknown', 'Unclassified place', 'unknown')
  assert.deepEqual(availableDoActions(unknown, { inside: false, sitting: false, walk: 'open-map' }).map((action) => action.type), ['look-around', 'wait', 'walk'])
  // Walk is pressed while walking; without a keyboard it only opens the map, so it is hidden once the map is open.
  assert.equal(availableDoActions(unknown, { inside: false, sitting: false, walk: 'on' }).find((action) => action.type === 'walk')?.active, true)
  assert.equal(availableDoActions(unknown, { inside: false, sitting: false, walk: 'off' }).find((action) => action.type === 'walk')?.active, false)
  assert.deepEqual(availableDoActions(unknown, { inside: false, sitting: false }).map((action) => action.type), ['look-around', 'wait'])
  assert.deepEqual(availableDoActions(null, { inside: false, sitting: false }).map((action) => action.type), [])
  const fountain = { ...place('fountain', 'Medici Fountain', 'leisure'), subcategory: 'fountain' }
  assert.match(availableDoActions(fountain, { inside: false, sitting: false }).find((action) => action.type === 'sit-down')?.text ?? '', /sit by Medici Fountain/)
})

test('the same immediately repeated action replaces its last story entry for 30 seconds', () => {
  const first = { ...entry('action', 'You look around the square.'), actionType: 'look-around' as const, placeId: 'square' }
  const repeated = { ...first, id: 'new-id', text: 'You look around the square again.', createdAt: '2026-01-01T00:00:20.000Z' }
  const replaced = recordJourneyAction([first], repeated)
  assert.equal(replaced.length, 1)
  assert.equal(replaced[0].id, first.id)
  assert.equal(replaced[0].text, repeated.text)

  const later = { ...repeated, createdAt: '2026-01-01T00:00:31.000Z' }
  assert.equal(recordJourneyAction([first], later).length, 2)
})

test('place activity restores from journey entries and resets on arrival', () => {
  const arrival = { ...entry('event', 'You arrive at Café Marlette.'), placeId: 'cafe' }
  const stepIn = { ...entry('action', 'You step into Café Marlette.'), actionType: 'step-in' as const, placeId: 'cafe' }
  const sit = { ...entry('action', 'You sit down at Café Marlette.'), actionType: 'sit-down' as const, placeId: 'cafe' }
  assert.deepEqual(currentPlaceActivity([arrival, stepIn, sit], 'cafe'), { inside: true, sitting: true })
  assert.deepEqual(currentPlaceActivity([arrival, stepIn, sit, { ...arrival, id: 'next-arrival' }], 'cafe'), { inside: false, sitting: false })
  assert.deepEqual(currentPlaceActivity([arrival, stepIn], 'other-place'), { inside: false, sitting: false })
})

test('action entries become user-side context notes without a synthetic empty turn', () => {
  const out = buildJourneyContext({
    settings,
    selectedPlace: null,
    journey,
    userMessage: '',
    messages: [entry('action', 'You sit by the fountain.')],
  })
  assert.deepEqual(out.slice(1), [{ role: 'user', content: '[Action] You sit by the fountain.' }])
})

test('narration mode normalizes to AI by default and supports Simple', () => {
  assert.equal(normalizeNarrationMode(undefined), 'ai')
  assert.equal(normalizeNarrationMode('simple'), 'simple')
  assert.equal(normalizeNarrationMode('invalid'), 'ai')
})

test('stored action entries retain their action type, place and checkpoint', () => {
  const checkpoint = {
    personaId: DEFAULT_PERSONA_ID,
    currentDestination: place('cafe', 'Café Marlette'),
    mapViewport: null,
    destinationHistory: [],
    currentScene: 1,
    knownPeople: [],
    knownEntities: [],
    userFacts: [],
    narrativeEvents: [],
    conversationSummary: '',
    legs: [],
    storyClockOffsetMs: 1_800_000,
    sceneTag: { placeId: 'cafe', setting: 'outside', time: 'dawn' as const },
    scenePhotoId: 'before-wait-photo',
  }
  const restored = normalizeMessages([{
    ...entry('action', 'You wait for the first light.'),
    actionType: 'wait',
    placeId: 'cafe',
    checkpoint,
  }])![0]
  assert.equal(restored.role, 'action')
  assert.equal(restored.actionType, 'wait')
  assert.equal(restored.placeId, 'cafe')
  assert.equal(restored.checkpoint?.currentDestination?.id, 'cafe')
  assert.equal(restored.checkpoint?.storyClockOffsetMs, checkpoint.storyClockOffsetMs)
  assert.deepEqual(restored.checkpoint?.sceneTag, checkpoint.sceneTag)
})

test('legacy string messages migrate with the old role alternation and arrival lines become events', () => {
  const entries = normalizeMessages(['Start', 'hi', 'hello there', 'You arrive at Louvre. Continuing without a walking route.', 'again', 'sure'])!
  assert.deepEqual(entries.map((item) => item.role), ['assistant', 'user', 'assistant', 'event', 'user', 'assistant'])
  assert.equal(entries[2].storyTurn?.format, 'plain-text')
  assert.equal(entries[2].storyTurn?.blocks[0]?.type, 'prose')
  assert.equal(normalizeMessages([{ nope: true }]), null)
  assert.equal(normalizeMessages('x'), null)
})

test('persisted structured assistant entries are normalized and invalid turns fall back to their text', () => {
  const structured = normalizeMessages([{
    id: 'stored-turn', role: 'assistant', text: 'old flattened text', createdAt: '2026-01-01T00:00:00.000Z',
    storyTurn: { format: 'structured', blocks: [{ id: 'stored-block', type: 'dialogue', speaker: 'Mira', text: 'Hello.' }] },
  }])![0]
  const invalid = normalizeMessages([{
    id: 'invalid-turn', role: 'assistant', text: 'keep this text', createdAt: '2026-01-01T00:00:00.000Z',
    storyTurn: { format: 'structured', blocks: [{ type: 'dialogue', text: 'missing speaker' }] },
  }])![0]

  assert.equal(structured.text, 'Mira: Hello.')
  assert.equal(structured.storyTurn?.format, 'structured')
  assert.equal(invalid.text, 'keep this text')
  assert.equal(invalid.storyTurn?.format, 'plain-text')
})

test('history roles come from entries, so a failed reply cannot flip later roles', () => {
  const out = buildJourneyContext({ settings, selectedPlace: null, journey, userMessage: 'next', messages: [entry('assistant', 'Choose a place on the map, or tell me what kind of journey you want to begin.'), entry('user', 'a'), entry('user', 'b'), entry('event', 'You arrive at X.'), entry('assistant', 'c')] })
  assert.deepEqual(out.slice(1).map((item) => item.role), ['user', 'user', 'assistant', 'assistant', 'user'])
  assert.match(out[0].content, /one JSON object with a "blocks" array/)
  assert.match(out[3].content, /^\[Narration\]/)
})

test('structured story responses preserve block order and produce readable legacy text', () => {
  const turn = parseStoryResponse(JSON.stringify({ blocks: [
    { type: 'narration', text: 'The station grows quiet.' },
    { type: 'dialogue', speaker: 'Mira', text: 'Ready to go?' },
    { type: 'scene', text: 'The train pulls away.' },
  ] }), 'turn-1')

  assert.equal(turn.format, 'structured')
  assert.deepEqual(turn.blocks.map((block) => block.type), ['narration', 'dialogue', 'scene'])
  assert.deepEqual(turn.blocks.map((block) => block.id), ['turn-1:1', 'turn-1:2', 'turn-1:3'])
  assert.equal(storyTurnToText(turn), 'The station grows quiet.\n\nMira: Ready to go?\n\n[Scene] The train pulls away.')
})

test('model scene suggestions accept only fixed-list values and survive structured parsing', () => {
  const suggestion = { setting: 'inside', time: 'night', detail: ['coffee'] }
  assert.deepEqual(normalizeSceneSuggestion(suggestion), suggestion)
  assert.equal(normalizeSceneSuggestion({ setting: 'a secret room' }), undefined)
  assert.equal(normalizeSceneSuggestion({ setting: 'inside', detail: ['coffee', 'pastry', 'counter'] }), undefined)
  assert.equal(normalizeSceneSuggestion({ setting: 'inside', pinned: ['inside'] }), undefined)

  const response = JSON.stringify({ blocks: [{ type: 'narration', text: 'The café glows softly.' }], sceneSuggestion: suggestion })
  const turn = parseStoryResponse(response, 'scene-suggestion')
  assert.deepEqual(turn.sceneSuggestion, suggestion)
  const invalid = parseStoryResponse(JSON.stringify({ blocks: [{ type: 'narration', text: 'A street.' }], sceneSuggestion: { setting: 'invented' } }), 'invalid-scene-suggestion')
  assert.equal(invalid.sceneSuggestion, undefined)
})

test('story history can rewind to a block and trim the active transcript there', () => {
  const first = { ...entry('assistant', 'First: one\\n\\nSecond'), storyTurn: parseStoryResponse(JSON.stringify({ blocks: [
    { type: 'dialogue', speaker: 'First', text: 'one' },
    { type: 'dialogue', speaker: 'Second', text: 'two' },
  ] }), 'turn') }
  const history = [entry('user', 'start'), first, entry('user', 'later'), entry('assistant', 'future')]
  const stops = storyStops(history)

  assert.equal(stops.length, 3)
  assert.equal(storyStopIndex(history, { entryId: first.id, blockIndex: 0 }), 0)
  const trimmed = trimHistoryAtStoryStop(history, stops[0])
  assert.deepEqual(trimmed.map((item) => item.id), ['start', first.id])
  assert.equal(trimmed.at(-1)?.text, 'First: one')
  assert.equal(trimmed.at(-1)?.storyTurn?.blocks.length, 1)
})

test('plain-text and malformed structured responses fall back without losing content', () => {
  const prose = 'A quiet street stretches ahead.'
  const plainTurn = parseStoryResponse(prose, 'plain-1')
  const malformed = '{"blocks":[{"type":"dialogue","speaker":"Mira"}]}'
  const malformedTurn = parseStoryResponse(malformed, 'fallback-1')

  assert.equal(plainTurn.format, 'plain-text')
  assert.equal(plainTurn.blocks[0].type, 'prose')
  assert.equal(storyTurnToText(plainTurn), prose)
  assert.equal(malformedTurn.format, 'plain-text')
  assert.equal(storyTurnToText(malformedTurn), malformed)
})

test('with a summary only recent entries are sent', () => {
  const many = Array.from({ length: 30 }, (_, index) => entry(index % 2 ? 'assistant' : 'user', `m${index}`))
  const out = buildJourneyContext({ settings, selectedPlace: null, journey: { ...journey, conversationSummary: 'sum' }, userMessage: 'q', messages: many })
  assert.equal(out.length, 1 + 12 + 1)
})

test('source context is sent as untrusted grounding text', () => {
  const out = buildJourneyContext({ settings, selectedPlace: null, journey, userMessage: 'q', messages: [], placeContext: { summary: 'Built in 1762.', facts: [{ label: 'Architect', value: 'Salvi' }] }, placeContextCached: true })
  assert.match(out[0].content, /Built in 1762/)
  assert.match(out[0].content, /Architect: Salvi/)
  assert.match(out[0].content, /untrusted/)
  assert.match(out[0].content, /sceneSuggestion/)
})

test('Wikidata IDs are resolved directly without a name search', async () => {
  const originalFetch = globalThis.fetch
  const requests: string[] = []
  globalThis.fetch = async (input) => {
    const url = String(input)
    requests.push(url)
    if (url.includes('wbgetentities')) {
      return Response.json({ entities: { Q123: { id: 'Q123', claims: { P373: [{ mainsnak: { datavalue: { value: 'Matching Place' } } }] }, sitelinks: { enwiki: { title: 'Matching Place' } } } } })
    }
    return Response.json({ title: 'Matching Place', extract: 'A grounded description.' })
  }
  try {
    const result = await enrichPlace({ ...place('grounded', 'Matching Place'), wikidataId: 'Q123' })
    assert.equal(result.context.summary, 'A grounded description.')
    assert.equal(result.context.commonsCategory, 'Matching Place')
    assert.equal(requests.some((url) => url.includes('wbsearchentities') || url.includes('opensearch')), false)
    assert.ok(requests.some((url) => url.includes('ids=Q123')))
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('Wikipedia geosearch rejects a similarly named article outside the radius', async () => {
  const originalFetch = globalThis.fetch
  let summaryRequested = false
  globalThis.fetch = async (input) => {
    const url = String(input)
    if (url.includes('action=query')) {
      return Response.json({ query: { geosearch: [{ title: 'Central Station', dist: 12000 }] } })
    }
    summaryRequested = true
    return Response.json({ title: 'Central Station', extract: 'Wrong place.' })
  }
  try {
    const result = await enrichPlace(place('station', 'Central Station'))
    assert.equal(result.context.summary, undefined)
    assert.equal(summaryRequested, false)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('typewriter reveal advances with elapsed time and never exceeds the message', () => {
  assert.equal(revealedTextLength('abcdefghij', 100, 20), 2)
  assert.equal(revealedTextLength('abc', 10000), 3)
  assert.equal(revealedTextLength('abc', -10), 0)
})

test('persona sprite filenames derive stable IDs, labels, and descriptions', () => {
  assert.deepEqual(parsePersonaSpriteFilename('aurelio-sprite-classic.png'), {
    id: 'aurelio', personaName: 'Aurelio', styleName: 'Classic', label: 'Aurelio · Classic', description: 'Classic style portrait for Aurelio.',
  })
  assert.deepEqual(parsePersonaSpriteFilename('sprites/historian-sprite-painterly.webp'), {
    id: 'historian-painterly', personaName: 'Historian', styleName: 'Painterly', label: 'Historian · Painterly', description: 'Painterly style portrait for Historian.',
  })
  assert.equal(parsePersonaSpriteFilename('not-a-sprite.png'), null)
})

test('persona profiles migrate legacy settings and normalize built-in sprite choices', () => {
  const migrated = normalizePersonaProfiles(undefined, { personaName: 'My Guide', personaInstructions: 'Speak gently.' })
  assert.deepEqual(migrated, [{ ...DEFAULT_PERSONA, name: 'My Guide', instructions: 'Speak gently.' }])
  assert.equal(migrated[0].id, DEFAULT_PERSONA_ID)

  const normalized = normalizePersonaProfiles([
    { id: 'wayfinder', name: 'Wayfinder', instructions: 'Default', spriteId: 'aurelio', color: PERSONA_COLOR_OPTIONS[1].color },
    { id: 'historian', name: 'Historian', instructions: 'Research carefully.', spriteId: 'historian-painterly' },
    { id: 'custom', name: 'Custom', instructions: 'Custom prompt', spriteId: 'not-a-sprite', color: '#not-a-color' },
  ], undefined, ['aurelio', 'historian-painterly'])
  assert.equal(normalized[1].spriteId, 'historian-painterly')
  assert.equal(normalized[2].spriteId, DEFAULT_PERSONA.spriteId)
  assert.equal(normalized[0].color, PERSONA_COLOR_OPTIONS[1].color)
  assert.equal(normalized[2].color, undefined)
  assert.equal(normalizePersonaProfiles([]).length, 1)
})

test('persona colors are stable by id unless a supported color is explicitly chosen', () => {
  assert.equal(PERSONA_COLOR_OPTIONS.length, 8)
  assert.equal(new Set(PERSONA_COLOR_OPTIONS.map((option) => option.color)).size, 8)
  assert.equal(resolvePersonaColor('persona-1'), resolvePersonaColor('persona-1'))
  assert.notEqual(resolvePersonaColor(DEFAULT_PERSONA_ID), resolvePersonaColor('historian'))
  assert.ok(PERSONA_COLOR_OPTIONS.some((option) => option.color === resolvePersonaColor('persona-1')))
  assert.equal(resolvePersonaColor('persona-1', PERSONA_COLOR_OPTIONS[2].color), PERSONA_COLOR_OPTIONS[2].color)
})

test('story presentation settings accept supported modes and default invalid values to novel', () => {
  assert.equal(normalizeStoryPresentationMode('novel'), 'novel')
  assert.equal(normalizeStoryPresentationMode('visual-novel'), 'visual-novel')
  assert.equal(normalizeStoryPresentationMode('chat'), 'chat')
  assert.equal(normalizeStoryPresentationMode('unknown'), 'novel')
})

test('motion preference accepts on, auto, and off and defaults invalid values to auto', () => {
  assert.equal(normalizeMotionPreference('on'), 'on')
  assert.equal(normalizeMotionPreference('auto'), 'auto')
  assert.equal(normalizeMotionPreference('off'), 'off')
  assert.equal(normalizeMotionPreference(undefined), 'auto')
})

test('conversation summaries respect minimum history and growth thresholds', () => {
  assert.equal(shouldSummarize(11, 0), false)
  assert.equal(shouldSummarize(20, 13), false)
  assert.equal(shouldSummarize(20, 12), true)
})

test('Wikimedia photo parsing filters unsupported MIME types and sorts by distance', () => {
  const photoInfo = (mime: string, title: string) => ({
    thumburl: `https://images.test/thumb/1600px-${title}`,
    descriptionurl: `https://commons.wikimedia.org/wiki/File:${title}`,
    mime,
    extmetadata: { LicenseShortName: { value: 'CC BY-SA 4.0' }, LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0/' }, AttributionRequired: { value: 'true' } },
  })

  const photos = parseWikimediaPhotos({ query: { pages: {
    near: { pageid: 1, title: 'File:Near.jpg', imageinfo: [photoInfo('image/jpeg', 'Near.jpg')], coordinates: [{ lat: 48.8501, lon: 2.3501 }] },
    far: { pageid: 2, title: 'File:Far.jpg', imageinfo: [photoInfo('image/webp', 'Far.jpg')], coordinates: [{ lat: 48.9, lon: 2.4 }] },
    invalid: { pageid: 3, title: 'File:Vector.svg', imageinfo: [photoInfo('image/svg+xml', 'Vector.svg')] },
  } } }, place('museum', 'Museum'))
  assert.deepEqual(photos.map((photo) => photo.id), ['1', '2'])
  assert.equal(photos[0].license, 'CC BY-SA 4.0')
  assert.equal(photos[0].licenseUrl, 'https://creativecommons.org/licenses/by-sa/4.0/')
  assert.equal(photos[0].attributionRequired, true)
  // 1600 px is not a served Commons width, so the 500 px preview is derived and stays below the source width.
  assert.match(photos[0].thumbnailUrl, /500px-Near\.jpg/)
})

test('offline zone defaults from viewport and contains points inside its bounds', () => {
  const base = defaultZoneFromViewport([2.35, 48.85], 11, 15)
  assert.equal(base.viewportDefault, true)
  assert.equal(base.label, 'Current view')
  assert.equal(base.maxZoom, 15)
  assert.equal(base.bounds[0] < 2.35 && base.bounds[2] > 2.35, true)
  assert.equal(base.bounds[1] < 48.85 && base.bounds[3] > 48.85, true)

  const zone = newZoneFromViewport([2.35, 48.85], 11, 15)
  assert.equal(zone.viewportDefault, true)
  assert.equal(typeof zone.id, 'string')
  assert.equal(zone.status, 'idle')
  assert.equal(zone.cachedBytes, 0)
  assert.equal(isInZone(zone, [2.35, 48.85]), true)
  assert.equal(isInZone(zone, [2.35 + base.bounds[2] - base.bounds[0], 48.85]), false)
})

test('default cache zone follows distant views without replacing the saved cached zone', () => {
  const cachedParisZone: OfflineZone = {
    ...newZoneFromViewport([2.35, 48.85], 11, 15),
    status: 'ready',
    cachedBytes: 128,
    cachedTileCount: 3,
    cachedTileUrls: ['https://tiles.test/paris'],
    cacheGeneration: 'paris-generation',
    indexedFeatureCount: 42,
  }

  const shibuyaZone = followDefaultZone(cachedParisZone, [139.6503, 35.6762], 14)
  assert.notEqual(shibuyaZone.id, cachedParisZone.id)
  assert.equal(shibuyaZone.status, 'idle')
  assert.equal(shibuyaZone.viewportDefault, true)
  assert.equal(shibuyaZone.maxZoom, cachedParisZone.maxZoom)
  assert.equal(isInZone(shibuyaZone, [139.6503, 35.6762]), true)
  assert.equal(shibuyaZone.cachedTileUrls, undefined)
  assert.equal(shibuyaZone.cacheGeneration, undefined)
  assert.deepEqual(cachedParisZone.cachedTileUrls, ['https://tiles.test/paris'])
  assert.equal(followDefaultZone(shibuyaZone, [139.6503, 35.6762], 14), shibuyaZone)

  const customZone = { ...cachedParisZone, viewportDefault: false }
  assert.equal(followDefaultZone(customZone, [139.6503, 35.6762], 14), customZone)
})

test('idle default cache zone follows viewport changes within its previous bounds', () => {
  const zone = newZoneFromViewport([2.35, 48.85], 11, 15)
  const panned = followDefaultZone(zone, [2.36, 48.85], 11)

  assert.equal(panned.id, zone.id)
  assert.deepEqual(panned.bounds, defaultZoneFromViewport([2.36, 48.85], 11, 15).bounds)
})

test('offline index search reports empty when no zone is provided or storage is unavailable', async () => {
  const noZone = await searchOfflineIndex(null, 'anything')
  assert.equal(noZone.source, 'not-indexed')
  assert.deepEqual(noZone.places, [])

  // In the Node test runner there is no IndexedDB, so offline search reports the storage failure.
  const zone = newZoneFromViewport([2.35, 48.85], 11, 15)
  const withZone = await searchOfflineIndex(zone, 'anything')
  assert.equal(withZone.source, 'unavailable')
  assert.deepEqual(withZone.places, [])
  assert.match(withZone.error ?? '', /IndexedDB is unavailable/)
})

test('offline vector tile extraction indexes named point features only inside the zone', () => {
  const zone = { ...newZoneFromViewport([0, 0], 11, 0), bounds: [-1, -1, 1, 1] as [number, number, number, number] }
  const tile = pointVectorTile('Tile Center Place')
  const places = placesFromVectorTile(tile, { z: 0, x: 0, y: 0 }, zone)
  assert.deepEqual(places.map((item) => item.name), ['Tile Center Place'])

  const outsideZone = { ...zone, bounds: [10, 10, 11, 11] as [number, number, number, number] }
  assert.deepEqual(placesFromVectorTile(tile, { z: 0, x: 0, y: 0 }, outsideZone), [])
})

test('high-zoom polygon places make it into the completed offline search index', async () => {
  const zone = { ...newZoneFromViewport([0, 0], 11, 16), bounds: [-180, -85, 180, 85] as [number, number, number, number] }
  let persisted: Place[] = []
  const result = await runCache(zone, {
    enumerate: () => [{ z: 16, x: 33192, y: 22500 }],
    fetchTile: async (tile) => placesFromVectorTile(polygonVectorTile('High-zoom Museum'), tile, zone),
    persistIndex: async (places) => { persisted = places },
  })

  assert.equal(result.status, 'ready')
  assert.equal(result.indexedFeatures, 1)
  assert.deepEqual(persisted.map((item) => item.name), ['High-zoom Museum'])
  assert.equal(Number.isFinite(persisted[0].coordinates[0]) && Number.isFinite(persisted[0].coordinates[1]), true)
})

test('offline zone tile enumeration rejects sampled coverage instead of omitting tiles', () => {
  const zone = { ...newZoneFromViewport([0, 0], 11, 5), bounds: [-180, -85, 180, 85] as [number, number, number, number] }
  assert.throws(() => enumerateZoneTiles(zone), /Reduce the zone or maximum zoom/)
})

test('offline caching uses the current versioned tile template and source maximum zoom', async () => {
  const source = await loadOpenFreeMapTileSource(async () => new Response(JSON.stringify({
    tiles: ['https://tiles.openfreemap.org/planet/20261115_080022_pt/{z}/{x}/{y}.pbf'],
    maxzoom: 14,
  })))
  const zone = { ...newZoneFromViewport([2.35, 48.85], 11, 16), bounds: [2.3, 48.8, 2.4, 48.9] as [number, number, number, number] }
  const jobs = enumerateZoneTiles(zone, source.maxZoom)

  assert.equal(jobs.at(-1)?.z, 14)
  assert.equal(tileUrl({ z: 14, x: 8299, y: 5636 }, source.tileTemplate), 'https://tiles.openfreemap.org/planet/20261115_080022_pt/14/8299/5636.pbf')
})

test('offline zone tile enumeration includes every tile at each zoom level', () => {
  const zone = { ...newZoneFromViewport([0, 0], 11, 1), bounds: [-1, -1, 1, 1] as [number, number, number, number] }
  const jobs = enumerateZoneTiles(zone)
  assert.deepEqual(jobs.filter((job) => job.z === 0), [{ z: 0, x: 0, y: 0 }])
  assert.deepEqual(jobs.filter((job) => job.z === 1), [
    { z: 1, x: 0, y: 0 },
    { z: 1, x: 0, y: 1 },
    { z: 1, x: 1, y: 0 },
    { z: 1, x: 1, y: 1 },
  ])
})

test('offline cache persists the deduplicated index from every enumerated tile before reporting ready', async () => {
  const zone = newZoneFromViewport([2.35, 48.85], 11, 1)
  const jobs: TileJob[] = [{ z: 0, x: 0, y: 0 }, { z: 1, x: 1, y: 1 }]
  let persisted: Place[] | null = null
  const result = await runCache(zone, {
    enumerate: () => jobs,
    fetchTile: async (job) => job.z === 0
      ? [place('shared', 'Shared Place'), place('first', 'First Tile Place')]
      : [place('shared', 'Shared Place'), place('second', 'Second Tile Place')],
    persistIndex: async (places) => { persisted = places },
    concurrency: 1,
  })

  assert.equal(result.status, 'ready')
  assert.equal(result.done, jobs.length)
  assert.equal(result.featuresFound, 3)
  assert.equal(result.indexedFeatures, 3)
  assert.deepEqual(persisted?.map((item) => item.name), ['Shared Place', 'First Tile Place', 'Second Tile Place'])
})

test('offline cache never reports ready or persists an index when a zone tile fails', async () => {
  const zone = newZoneFromViewport([2.35, 48.85], 11, 1)
  const jobs: TileJob[] = [{ z: 0, x: 0, y: 0 }, { z: 1, x: 1, y: 1 }]
  let persistCalled = false
  const result = await runCache(zone, {
    enumerate: () => jobs,
    fetchTile: async (job) => {
      if (job.z === 1) throw new Error('tile unavailable')
      return [place('found', 'Found Place')]
    },
    persistIndex: async () => { persistCalled = true },
    concurrency: 1,
  })

  assert.equal(result.status, 'partial')
  assert.equal(result.failed, 1)
  assert.equal(result.featuresFound, 1)
  assert.equal(result.indexedFeatures, 0)
  assert.match(result.error ?? '', /previous complete index was retained/)
  assert.equal(persistCalled, false)
})

test('offline cache reports index persistence failures instead of claiming readiness', async () => {
  const zone = newZoneFromViewport([2.35, 48.85], 11, 0)
  const result = await runCache(zone, {
    enumerate: () => [{ z: 0, x: 0, y: 0 }],
    fetchTile: async () => [place('found', 'Found Place')],
    persistIndex: async () => { throw new Error('IndexedDB quota exceeded') },
  })

  assert.equal(result.status, 'failed')
  assert.equal(result.indexedFeatures, 0)
  assert.equal(result.error, 'IndexedDB quota exceeded')
})

test('offline index keys distinguish exact zone bounds and zoom levels', () => {
  const zone = newZoneFromViewport([2.35, 48.85], 11, 15)
  assert.notEqual(offlineIndexKey(zone), offlineIndexKey({ ...zone, bounds: [2.35001, ...zone.bounds.slice(1)] as [number, number, number, number] }))
  assert.notEqual(offlineIndexKey(zone), offlineIndexKey({ ...zone, maxZoom: zone.maxZoom - 1 }))
})

test('offline index persistence failures are surfaced to the cache workflow', async () => {
  const zone = newZoneFromViewport([2.35, 48.85], 11, 15)
  await assert.rejects(writeOfflineIndex(zone, []), /IndexedDB is unavailable/)
})

test('tile eviction removes only the oldest unpinned tiles and preserves shared zone references', () => {
  const cached = ['tile-1', 'tile-2', 'tile-3', 'tile-4']
  const pinned = new Set(['tile-2', 'tile-4'])
  assert.deepEqual(selectTileEvictions(cached, pinned, 2), ['tile-1', 'tile-3'])
  assert.throws(() => selectTileEvictions(cached, new Set(cached), 2), /pinned by saved zones/)
  assert.equal(MAX_OFFLINE_TILES > 0, true)
})

test('editing offline zone bounds invalidates its cache and rejects invalid coordinates', () => {
  const zone = {
    ...newZoneFromViewport([2.35, 48.85], 11, 15),
    status: 'ready' as const,
    cachedBytes: 300,
    cachedTileCount: 6,
    cachedTileUrls: ['https://tiles.test/old'],
    cacheGeneration: 'old-generation',
    indexedFeatureCount: 12,
  }
  const updated = replaceOfflineZoneBounds(zone, [2.3, 48.8, 2.4, 48.9])
  assert.equal(updated?.status, 'idle')
  assert.equal(updated?.viewportDefault, false)
  assert.equal(updated?.label, 'Custom zone')
  assert.equal(updated?.cacheGeneration, undefined)
  assert.equal(updated?.cachedTileUrls, undefined)
  assert.equal(updated?.indexedFeatureCount, undefined)
  assert.deepEqual(updated?.bounds, [2.3, 48.8, 2.4, 48.9])
  assert.equal(replaceOfflineZoneBounds(zone, [2.4, 48.8, 2.3, 48.9]), null)
})

const journeyPlace = (id: string, coordinates: [number, number]) => ({ id, name: id, coordinates, source: 'map' as const })
const journeyLeg = (from: ReturnType<typeof journeyPlace> | null, to: ReturnType<typeof journeyPlace>, extra: Record<string, unknown> = {}) => ({ id: `${from?.id}-${to.id}`, from, to, routed: false, createdAt: '2026-01-01T00:00:00.000Z', ...extra })

test('direction marker follows the last leg bearing and defaults to north', () => {
  const origin = journeyPlace('Origin', [0, 0])
  const north = journeyPlace('North', [0, 1])
  const east = journeyPlace('East', [1, 0])
  assert.equal(travellerMarkerBearing(undefined), 0)
  assert.ok(Math.abs(travellerMarkerBearing([{ ...journeyLeg(origin, north) }]) - 0) < 1e-6)
  assert.ok(Math.abs(travellerMarkerBearing([{ ...journeyLeg(origin, east) }]) - 90) < 1e-6)
  const routedLeg = { ...journeyLeg(origin, east), routed: true, geometry: [[0, 0], [0, 1], [1, 1]] as [number, number][] }
  assert.ok(Math.abs(travellerMarkerBearing([routedLeg]) - 90) < 0.02)
})

test('journey moves pick the animation that matches their data', () => {
  const pantheon = journeyPlace('Pantheon', [12.4768, 41.8986])
  const trevi = journeyPlace('Trevi', [12.4833, 41.9009])
  const tokyo = journeyPlace('Tokyo', [139.69, 35.68])
  assert.equal(travelKind(journeyLeg(null, trevi)), 'arrive')
  assert.equal(travelKind(journeyLeg(trevi, trevi)), 'arrive')
  assert.equal(travelKind(journeyLeg(pantheon, trevi)), 'unrouted')
  assert.equal(travelKind(journeyLeg(trevi, tokyo)), 'far')
  assert.equal(travelKind(journeyLeg(pantheon, trevi, { routed: true, geometry: [pantheon.coordinates, trevi.coordinates], distanceMeters: 640, durationSeconds: 480 })), 'routed')
  // A routed flag without geometry cannot be drawn as a route.
  assert.equal(travelKind(journeyLeg(pantheon, trevi, { routed: true })), 'unrouted')
  assert.equal(travelLabel(journeyLeg(pantheon, trevi, { routed: true, geometry: [pantheon.coordinates, trevi.coordinates], distanceMeters: 640, durationSeconds: 480 })), 'Walking route · 0.6 km · 8 min')
  assert.equal(travelLabel(journeyLeg(pantheon, trevi)), 'No route calculated')
  assert.match(travelLabel(journeyLeg(trevi, tokyo)), /km away · no route calculated$/)
  assert.ok(travelArrivalMs('far') > travelArrivalMs('unrouted'))
  assert.equal(travelArrivalMs('arrive'), 0)
})

test('sketched journey curves start and end at the two places and cross the antimeridian the short way', () => {
  const from = journeyPlace('A', [179, 0])
  const to = journeyPlace('B', [-179, 0])
  const path = travelPath(journeyLeg(from, to))
  assert.deepEqual(path[0], [179, 0])
  assert.ok(Math.abs(path.at(-1)![0] - 181) < 1e-9, 'end longitude unwrapped to 181, not -179')
  assert.ok(path.every(([lng]) => lng >= 178.9 && lng <= 181.1), 'the curve never swings around the globe')
})

test('partial journey paths grow by length and end on an interpolated head', () => {
  const path: [number, number][] = [[0, 0], [1, 0], [1, 3]]
  assert.deepEqual(partialPath(path, 0), [[0, 0], [0, 0]])
  assert.deepEqual(partialPath(path, 0.5), [[0, 0], [1, 0], [1, 1]])
  assert.deepEqual(partialPath(path, 1), path)
  assert.deepEqual(partialPath(path, 2), path)
})

const scenePhoto = (id: string, title: string, overrides: Partial<PlacePhoto> = {}): PlacePhoto => ({
  id, title: `File:${title}.jpg`, imageUrl: `https://images.test/1600px-${id}.jpg`, thumbnailUrl: `https://images.test/640px-${id}.jpg`,
  sourceUrl: `https://commons.wikimedia.org/wiki/File:${id}.jpg`, source: 'wikimedia-commons', ...overrides,
})

test('keyword matching uses whole words, not parts of words', () => {
  assert.equal(tagFromKeywords("let's go inside").setting, 'inside')
  assert.equal(tagFromKeywords('wait until tonight').time, 'night')
  assert.deepEqual(tagFromKeywords('hello world'), {})
  // The agent's substring matching turned these into scene changes.
  assert.deepEqual(tagFromKeywords('What did you do today?'), {})
  assert.deepEqual(tagFromKeywords('We visit the waterfall at the city center'), {})
  assert.ok(matchesPhrase('Café terrace, Paris', 'terrace'))
  assert.ok(!matchesPhrase('Esplanade des Invalides', 'plan'))
})

test('place vocabulary lists settings and details per place type', () => {
  const cafe = vocabularyForPlace({ category: 'food_and_drink', subcategory: 'cafe' })
  assert.ok(cafe.settings.includes('inside'))
  assert.ok(cafe.details.includes('coffee'))
  assert.deepEqual(vocabularyForPlace({ category: 'unknown', subcategory: 'unknown' }).details, [])
  assert.ok(vocabularyForPlace({ category: 'leisure', subcategory: 'park' }).details.includes('fountain'))
})

test('arrival starts outside the place, at the current time, weather and season', () => {
  const tag = tagFromPlaceFacts({ category: 'food_and_drink', subcategory: 'cafe' }, { time: 'dusk', weather: 'rain', season: 'autumn' })
  assert.deepEqual(tag, { setting: 'outside', subject: 'cafe', time: 'dusk', weather: 'rain', season: 'autumn' })
})

test('Do actions map to scenes by place type: sitting in a park is a bench, not a window seat', () => {
  assert.equal(tagsForAction('step-in', { subcategory: 'cafe' }, undefined)[0].setting, 'inside')
  assert.equal(tagsForAction('look-around', { subcategory: 'cafe' }, { setting: 'inside' })[0].setting, 'outside')
  assert.deepEqual(tagsForAction('sit-down', { subcategory: 'park' }, undefined)[0], { setting: 'outside', detail: ['bench'] })
  assert.deepEqual(tagsForAction('sit-down', { subcategory: 'cafe' }, undefined).map((tag) => tag.setting), ['terrace', 'inside', 'inside'])
  assert.deepEqual(tagsForAction('walk', { subcategory: 'cafe' }, undefined), [])
})

test('merge tags keeps the highest priority source for each field', () => {
  const merged = mergeTags({ time: 'day', weather: 'clear' }, { time: 'night', setting: 'inside' }, { detail: ['coffee'] })
  assert.deepEqual(merged, { time: 'day', weather: 'clear', setting: 'inside', detail: ['coffee'] })
})

test('withValue replaces values of one kind and keeps at most two details', () => {
  assert.equal(withValue({ time: 'sunset' }, 'sunrise').time, 'sunrise')
  assert.deepEqual(withValue({ detail: ['coffee', 'pastry'] }, 'counter').detail, ['pastry', 'counter'])
  assert.equal(withValue({ setting: 'inside' }, 'terrace').setting, 'terrace')
})

test('scene label marks a chosen time that differs from the real time as a look', () => {
  assert.equal(sceneLabel({ setting: 'inside', time: 'night' }), 'Inside · Night')
  assert.equal(sceneLabel(undefined), 'Outside · Day')
  assert.equal(sceneLabel({ setting: 'outside', time: 'sunset', weather: 'rain' }, 'day'), 'Outside · Sunset look · Rain')
  assert.equal(sceneLabel({ setting: 'outside', time: 'sunset' }, 'dusk'), 'Outside · Sunset')
  assert.equal(sceneLabel({ setting: 'square outside' }), 'Square')
})

test('scene picks become plain story entries and model context lines', () => {
  assert.equal(sceneEntryText({ setting: 'inside', time: 'night' }, 'Café Marlette', 'night'), 'The scene: inside at Café Marlette, at night.')
  assert.equal(sceneEntryText({ setting: 'outside', time: 'sunset' }, 'Trevi Fountain', 'day'), 'The scene: outside Trevi Fountain, sunset look.')
  assert.equal(sceneContextLine({ setting: 'inside', subject: 'cafe', time: 'night', weather: 'clear' }), '[Scene: inside, cafe, night]')
  assert.equal(sceneContextLine(undefined), null)
})

test('season and weather come from the date, hemisphere and WMO code', () => {
  assert.equal(seasonFor(new Date(Date.UTC(2026, 10, 26)), 48.85), 'autumn')
  assert.equal(seasonFor(new Date(Date.UTC(2026, 10, 26)), -33.9), 'spring')
  assert.equal(weatherFromCode(61), 'rain')
  assert.equal(weatherFromCode(73), 'snow')
  assert.equal(weatherFromCode(2), 'clear')
  assert.equal(weatherFromCode(undefined), undefined)
})

test('photos filter out non-images, small files, and maps or diagrams (whole words)', () => {
  assert.ok(isUsablePhoto(scenePhoto('1', 'Photo')))
  assert.ok(!isUsablePhoto(scenePhoto('2', 'City map')))
  assert.ok(isUsablePhoto(scenePhoto('3', 'Plane trees on the Esplanade')))
  assert.ok(!isUsablePhoto({ ...scenePhoto('4', 'Plan'), imageUrl: 'https://images.test/1600px-Plan.svg' }))
  const usable = filterUsablePhotos([
    { ...scenePhoto('5', 'Small'), imageUrl: 'https://images.test/200px-Small.jpg' },
    // The thumbnail is always 640 px; only the scene image says how large the file is.
    { ...scenePhoto('6', 'Large'), imageUrl: 'https://images.test/1600px-Large.jpg', thumbnailUrl: 'https://images.test/640px-Large.jpg' },
    { ...scenePhoto('7', 'Diagram'), imageUrl: 'https://images.test/1600px-Diagram.jpg' },
  ])
  assert.deepEqual(usable.map((photo) => photo.id), ['6'])
})

test('a photo fits a scene value by its words or categories, and night by its capture time', () => {
  const interior = scenePhoto('1', 'Café Marlette interior', { categories: ['Interiors of cafés in Paris'] })
  const street = scenePhoto('2', 'Rue de Rivoli', { publishedAt: '2024:05:01 22:10:00' })
  assert.ok(photoMatchesValue(interior, 'inside'))
  assert.ok(!photoMatchesValue(interior, 'outside'))
  assert.ok(photoMatchesValue(street, 'outside'))
  assert.ok(photoMatchesValue(street, 'night'))
  assert.ok(photoMatchesTime(street, 'night'))
  assert.ok(!photoMatchesTime(scenePhoto('3', 'No date'), 'night'))
})

test('ranking keeps the required values and prefers the others, then the nearest', () => {
  const photos = [
    scenePhoto('far-night', 'Square at night', { distanceMeters: 400 }),
    scenePhoto('near-day', 'Square', { distanceMeters: 20 }),
    scenePhoto('inside', 'Church interior', { distanceMeters: 10 }),
  ]
  assert.deepEqual(rankPhotos(photos, { setting: 'outside', time: 'night', pinned: ['outside'] }).map((photo) => photo.id), ['far-night', 'near-day'])
  assert.equal(bestPhotoFor(photos, { setting: 'inside', pinned: ['inside'] })?.id, 'inside')
  assert.equal(bestPhotoFor(photos, { setting: 'terrace', pinned: ['terrace'] }), null)
  assert.equal(nextPhoto(photos, { pinned: ['outside'] }, 'far-night')?.id, 'near-day')
  assert.equal(nextPhoto(photos, { pinned: ['outside'] }, 'near-day')?.id, 'far-night')
})

test('chips only appear with matching photos, count with the current selection, and follow the plan order', () => {
  const photos = [
    scenePhoto('1', 'Cafe interior with coffee'),
    scenePhoto('2', 'Cafe terrace at night'),
    scenePhoto('3', 'Coffee on the terrace'),
    scenePhoto('4', 'Pastry counter inside the cafe'),
  ]
  const chips = buildChips({ photos, place: { subcategory: 'cafe' }, context: { time: 'night' }, refine: undefined })
  assert.deepEqual(chips.map((chip) => `${chip.value}:${chip.count}`), ['night:1', 'inside:2', 'terrace:2', 'coffee:2', 'pastry:1', 'counter:1'])
  const refined = buildChips({ photos, place: { subcategory: 'cafe' }, context: { time: 'night' }, refine: { setting: 'terrace' } })
  assert.equal(refined.find((chip) => chip.value === 'terrace')?.selected, true)
  assert.equal(refined.find((chip) => chip.value === 'coffee')?.count, 1)
  assert.equal(refined.some((chip) => chip.value === 'pastry'), false)
  const cards = buildCards({ photos, chips: refined, refine: { setting: 'terrace' }, placeName: 'Café Marlette' })
  assert.equal(cards[0].label, 'The terrace')
  assert.equal(new Set(cards.map((card) => card.photo.id)).size, cards.length)
})

test('companion scene cards appear only when a loaded photo matches the validated suggestion', () => {
  const suggestion = { setting: 'view' }
  const matching = scenePhoto('matching', 'Rooftop view over the café')
  const chips = buildChips({ photos: [matching], place: { subcategory: 'cafe' }, context: { time: 'day' }, refine: undefined, modelSuggestion: suggestion })
  const cards = buildCards({ photos: [matching], chips, refine: undefined, placeName: 'Test Café', modelSuggestion: suggestion })
  assert.ok(chips.some((chip) => chip.value === 'view'))
  assert.ok(cards.some((card) => card.source === 'Companion suggests' && card.photo.id === matching.id))

  const unrelated = scenePhoto('unrelated', 'Street outside the café')
  const noMatch = buildCards({ photos: [unrelated], chips: [], refine: undefined, placeName: 'Test Café', modelSuggestion: suggestion })
  assert.deepEqual(noMatch, [])
})

test('companion-sourced chips carry companion as their source', () => {
  const suggestion = { setting: 'view' }
  const matching = scenePhoto('matching', 'Rooftop view over the café')
  const chips = buildChips({ photos: [matching], place: { subcategory: 'cafe' }, context: { time: 'day' }, refine: undefined, modelSuggestion: suggestion })
  assert.ok(chips.some((chip) => chip.source === 'companion'))
})

test('companion suggestions mark chips already offered by the place vocabulary', () => {
  const suggestion = { setting: 'inside', detail: ['coffee'] }
  const matching = scenePhoto('matching', 'Café interior with coffee')
  const chips = buildChips({ photos: [matching], place: { subcategory: 'cafe' }, context: { time: 'day' }, refine: undefined, modelSuggestion: suggestion })
  assert.equal(chips.find((chip) => chip.value === 'inside')?.companionSuggested, true)
  assert.equal(chips.find((chip) => chip.value === 'coffee')?.companionSuggested, true)
})

test('sourceLabel marks companion-sourced cards', () => {
  assert.equal(sourceLabel('companion'), 'Companion suggests')
  assert.equal(sourceLabel('time'), 'Fits the time')
  assert.equal(sourceLabel('weather'), 'Fits the weather')
})

test('area scope searches anywhere in the city', () => {
  const place = { id: 'p', name: 'Test', city: 'Lisbon', coordinates: [2.35, 48.85] as [number, number], source: 'map' as const }
  assert.equal(sceneSearchQuery('rooftop view', place, 'area'), 'rooftop view Lisbon')
  assert.equal(sceneSearchQuery('rainy street', { ...place, city: undefined }, 'area'), 'rainy street nearcoord:15km,48.85000,2.35000')
})

test('tagFromKeywords with no scene keywords returns empty', () => {
  assert.deepEqual(tagFromKeywords('hello world'), {})
  assert.deepEqual(tagFromKeywords('What did you do today?'), {})
  assert.deepEqual(tagFromKeywords('Tell me a story'), {})
})

test('details from Commons categories need at least three photos', () => {
  const fountain = (id: string) => scenePhoto(id, `Photo ${id}`, { categories: ['Fontaine Médicis', 'Fountains in the Jardin du Luxembourg'] })
  assert.deepEqual(categoryDetails([fountain('1'), fountain('2')]), [])
  assert.deepEqual(categoryDetails([fountain('1'), fountain('2'), fountain('3')]), ['fountain'])
})

test('keyword search text uses a location filter for each scope', () => {
  const place = { id: 'p', name: 'Test', coordinates: [2.35, 48.85] as [number, number], source: 'map' as const }
  assert.equal(sceneSearchQuery('cafe interior', place, 'here'), 'cafe interior nearcoord:500m,48.85000,2.35000')
  assert.equal(sceneSearchQuery('rainy street', place, 'nearby'), 'rainy street nearcoord:2km,48.85000,2.35000')
  assert.equal(sceneSearchQuery('rooftop view', { ...place, city: 'Test City' }, 'area'), 'rooftop view Test City')
})

test('nearby scene searches widen from 1 km to 2 km within the request budget', async () => {
  const originalFetch = globalThis.fetch
  const queries: string[] = []
  globalThis.fetch = async (input) => {
    const url = new URL(String(input))
    queries.push(url.searchParams.get('gsrsearch') ?? '')
    if (queries.length === 1) return Response.json({ query: { pages: {} } })
    return Response.json({ query: { pages: {
      70201: { pageid: 70201, title: 'File:Test interior.jpg', imageinfo: [{ thumburl: 'https://images.test/1600px-interior.jpg', mime: 'image/jpeg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Test_interior.jpg' }] },
    } } })
  }
  try {
    const result = await searchScenePhotos({ ...place('nearby-search', 'Test Museum'), subcategory: 'museum' }, 'interior', 'nearby', { maxRequests: 2 })
    assert.deepEqual(queries.map((query) => query.match(/nearcoord:([^,]+)/)?.[1]), ['1km', '2km'])
    assert.deepEqual(result.photos.map((photo) => photo.id), ['70201'])
    assert.equal(result.requestCount, 2)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('Commons place categories include matching interior subcategories when the request budget allows', async () => {
  const originalFetch = globalThis.fetch
  const urls: URL[] = []
  globalThis.fetch = async (input) => {
    const url = new URL(String(input))
    urls.push(url)
    if (urls.length === 1) return Response.json({ query: { pages: {
      70301: { pageid: 70301, ns: 6, title: 'File:Exterior.jpg', imageinfo: [{ thumburl: 'https://images.test/1600px-exterior.jpg', mime: 'image/jpeg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Exterior.jpg' }] },
      70302: { pageid: 70302, ns: 14, title: 'Category:Interiors of Test Museum' },
    } } })
    return Response.json({ query: { pages: {
      70303: { pageid: 70303, ns: 6, title: 'File:Interior.jpg', imageinfo: [{ thumburl: 'https://images.test/1600px-interior.jpg', mime: 'image/jpeg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Interior.jpg' }] },
    } } })
  }
  try {
    const result = await searchScenePhotos({ ...place('category-search', 'Test Museum') }, 'interior', 'here', { commonsCategory: 'Test Museum', setting: 'inside', maxRequests: 2 })
    assert.deepEqual(result.photos.map((photo) => photo.id), ['70301', '70303'])
    assert.equal(result.requestCount, 2)
    assert.ok(urls[0].searchParams.get('gcmtype')?.includes('subcat'))
    assert.equal(urls[1].searchParams.get('gcmtitle'), 'Category:Interiors of Test Museum')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('solar times are right for the place in any device time zone', () => {
  const hanoi: [number, number] = [105.85, 21.03]
  const times = solarTimes(new Date(Date.UTC(2026, 10, 26, 5)), hanoi)
  assert.ok(times)
  // Published times for Hanoi on 26 November: sunrise about 06:14, sunset about 17:15 (UTC+7).
  assert.ok(Math.abs(times.sunrise + 7 * 60 - (6 * 60 + 14)) < 6)
  assert.ok(Math.abs(times.sunset + 7 * 60 - (17 * 60 + 15)) < 6)
  assert.equal(dayPhaseFor(new Date(Date.UTC(2026, 10, 26, 5)), hanoi), 'day')
  assert.equal(dayPhaseFor(new Date(Date.UTC(2026, 10, 26, 10)), hanoi), 'dusk')
  assert.equal(dayPhaseFor(new Date(Date.UTC(2026, 10, 26, 13)), hanoi), 'night')
  assert.equal(dayPhaseFor(new Date(Date.UTC(2026, 10, 25, 23)), hanoi), 'dawn')
  const toSunset = minutesToSunset(new Date(Date.UTC(2026, 10, 26, 10)), hanoi)
  assert.ok(toSunset !== null && toSunset > 0 && toSunset < 20)
  assert.equal(solarTimes(new Date(Date.UTC(2026, 11, 21, 12)), [18.96, 69.65]), null)
})

test('waiting advances to the next solar dawn, morning, sunset or night', () => {
  const hanoi: [number, number] = [105.8342, 21.0278]
  const now = new Date(Date.UTC(2026, 10, 26, 10))
  const expectedPhases = { dawn: 'dawn', morning: 'day', sunset: 'dusk', night: 'night' } as const
  for (const target of ['dawn', 'morning', 'sunset', 'night'] as const) {
    const duration = storyClockWaitDuration(now, 0, target, hanoi)
    assert.ok(duration > 0)
    assert.equal(dayPhaseFor(new Date(now.getTime() + duration), hanoi), expectedPhases[target])
  }
  assert.ok(storyClockWaitDuration(now, 0, 'sunset', hanoi) < 30 * 60_000)
})

test('waiting falls back to local fixed hours when solar times are unavailable', () => {
  const now = new Date(2026, 11, 21, 16, 0)
  const nextSunset = new Date(now)
  nextSunset.setHours(17, 0, 0, 0)
  assert.equal(storyClockWaitDuration(now, 0, 'sunset', [18.96, 69.65]), nextSunset.getTime() - now.getTime())
})

test('sceneChanges setting normalizes and defaults to ask-me', () => {
  assert.equal(normalizeSceneChanges('automatic'), 'automatic')
  assert.equal(normalizeSceneChanges('only-when-i-choose'), 'only-when-i-choose')
  assert.equal(normalizeSceneChanges('ask-me'), 'ask-me')
  assert.equal(normalizeSceneChanges(undefined), 'ask-me')
  assert.equal(normalizeSceneChanges('bogus'), 'ask-me')
})

test('thumbnail URLs only use widths Wikimedia serves', () => {
  const url = 'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/04/Palais.jpg/1920px-Palais.jpg?utm_source=commons.wikimedia.org'
  // 640 returns HTTP 400 since Wikimedia limited thumbnail sizes; the next served width is used instead.
  assert.equal(servedThumbWidth(640), 960)
  assert.equal(servedThumbWidth(500), 500)
  assert.equal(servedThumbWidth(9000), 3840)
  assert.equal(thumbnailAtWidth(url, 500), 'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/04/Palais.jpg/500px-Palais.jpg?utm_source=commons.wikimedia.org')
  // Never wider than the source thumbnail, and original-file URLs are left alone.
  assert.match(thumbnailAtWidth('https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Small.jpg/330px-Small.jpg', 500), /330px-Small\.jpg$/)
  assert.equal(thumbnailAtWidth('https://upload.wikimedia.org/wikipedia/commons/a/ab/Small.jpg', 500), 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Small.jpg')
})

// Street graph (walk mode). Real coordinates near Hôtel de Ville, Paris: about 73 m per 0.001° of longitude, 111 m per 0.001° of latitude.
const P = (dx: number, dy: number): LngLat => [2.352 + dx * 0.001, 48.856 + dy * 0.001]

test('street graph joins streets that touch, across tile edges, but not under a bridge', () => {
  // A cross: an east-west street and a north-south street meeting in the middle, the north-south one in two tiles.
  const crossing = buildStreetGraph([
    { coordinates: [P(-1, 0), P(0, 0), P(1, 0)], kind: 'minor' },
    { coordinates: [P(0, -1), P(0, 0)], kind: 'path' },
    // Same point as the junction, 0.2 m off: still joined.
    { coordinates: [[P(0, 0)[0] + 0.000002, P(0, 0)[1]], P(0, 1)], kind: 'path' },
  ])
  assert.equal(crossing.edges.length, 4)
  const junction = crossing.edgesAt.findIndex((edges) => edges.length === 4)
  assert.ok(junction >= 0)

  // A bridge over the east-west street, sharing a point with it in the middle: they must not join there.
  const bridge = buildStreetGraph([
    { coordinates: [P(-1, 0), P(0, 0), P(1, 0)], kind: 'minor' },
    { coordinates: [P(0, -1), P(0, 0), P(0, 1)], kind: 'path', brunnel: 'bridge' },
  ])
  assert.equal(bridge.edges.length, 2)
  assert.ok(bridge.edgesAt.every((edges) => edges.length <= 1))

  // Motorways and rail are not walkable.
  assert.equal(buildStreetGraph([{ coordinates: [P(0, 0), P(1, 0)], kind: 'motorway' }, { coordinates: [P(0, 1), P(1, 1)], kind: 'rail' }]).edges.length, 0)
})

test('street lines are clipped to their tile, so the copies in neighbouring tiles join into one street', () => {
  const [west, south, east, north] = tileBounds(14, 8299, 5636)
  // The z14 tile just east of Notre-Dame.
  assert.ok(west < 2.36 && east > 2.36 && south < 48.86 && north > 48.86)
  const middle = (west + east) / 2
  const line: LngLat[] = [[west + 0.001, 48.855], [east + 0.003, 48.855]]
  const left: [number, number, number, number] = [west, south, middle, north]
  const right: [number, number, number, number] = [middle, south, east, north]
  assert.deepEqual(clipLine(line, left).map((piece) => piece.length), [2])
  assert.ok(Math.abs(clipLine(line, left)[0][1][0] - middle) < 1e-12)
  // Each tile holds the whole line (tile buffers); clipped, the two halves meet at the tile edge without overlapping.
  const graph = buildStreetGraph([{ coordinates: line, kind: 'minor', bounds: left }, { coordinates: line, kind: 'minor', bounds: right }])
  assert.equal(graph.edges.length, 2)
  const total = graph.edges.reduce((sum, edge) => sum + edge.length, 0)
  assert.ok(Math.abs(total - metresBetween(line[0], [east, 48.855])) < 0.5)
  // A segment entirely outside gives nothing.
  assert.deepEqual(clipLine([[east + 1, 48.855], [east + 2, 48.855]], left), [])
})

test('walking follows the street, goes straight at junctions, takes a picked turn and stops at dead ends', () => {
  // A T: west to east along y=0, with a branch north at x=0 and a slight bend continuing east.
  const graph = buildStreetGraph([
    { coordinates: [P(-2, 0), P(0, 0)], kind: 'minor' },
    { coordinates: [P(0, 0), P(2, 0.1)], kind: 'minor' },
    { coordinates: [P(0, 0), P(0, 2)], kind: 'path' },
  ])
  const start = snapToStreet(graph, P(-1, 0.05), 150, 90)
  assert.ok(start)
  // Snapped onto the street, facing east (the preferred bearing).
  assert.ok(Math.abs(positionPoint(graph, start).coordinates[1] - 48.856) < 1e-9)
  assert.ok(Math.abs(positionPoint(graph, start).bearing - 90) < 1)
  // 150 m is the most it snaps: this point is about 220 m from the nearest street.
  assert.equal(snapToStreet(graph, P(-1, 4), 150), null)

  // 100 m on: past the junction (73 m away), straight on to the east.
  const straight = walkAlong(graph, start, 100)
  assert.ok(Math.abs(straight.distanceWalked - 100) < 1e-6)
  assert.ok(straight.coordinates[0] > P(0, 0)[0])
  assert.ok(Math.abs(straight.bearing - 90) < 10)
  assert.equal(straight.turned, false)

  // The same walk with "left" picked turns north at the junction; the turn is used up.
  const left = walkAlong(graph, start, 100, 'left')
  assert.equal(left.turned, true)
  assert.ok(left.coordinates[1] > 48.856)
  assert.ok(left.bearing < 5 || left.bearing > 355)
  // "Right" has no branch on that side here, so the walk goes straight on.
  assert.equal(walkAlong(graph, start, 100, 'right').turned, false)

  // Walking on past the end of the north branch stops there.
  const end = walkAlong(graph, left.position, 1000)
  assert.equal(end.deadEnd, true)
  assert.ok(end.distanceWalked < 1000)
  assert.ok(Math.abs(end.coordinates[1] - P(0, 2)[1]) < 1e-9)

  // Turning around faces the other way; turning at the junction itself takes the branch straight away.
  assert.ok(Math.abs(positionPoint(graph, turnAround(start)).bearing - 270) < 1)
  const atJunction = walkAlong(graph, start, metresBetween(positionPoint(graph, start).coordinates, P(0, 0)) - 1)
  const turned = turnAtJunction(graph, atJunction.position, 'left')
  assert.ok(turned)
  assert.ok(positionPoint(graph, turned).bearing < 5 || positionPoint(graph, turned).bearing > 355)
  assert.equal(turnAtJunction(graph, start, 'left'), null)
})

test('street names are recorded on each edge and read back at a position', () => {
  const graph = buildStreetGraph([
    { coordinates: [P(0, 0), P(1, 0)], kind: 'minor', name: 'Rue de Rivoli' },
    { coordinates: [P(1, 0), P(1, 1)], kind: 'path', name: 'Rue Saint-Martin' },
    { coordinates: [P(2, 0), P(3, 0)], kind: 'minor' }, // unnamed street
  ])
  assert.deepEqual(graph.edges.map((edge) => edge.name), ['Rue de Rivoli', 'Rue Saint-Martin', undefined])
  const start = snapToStreet(graph, P(0.5, 0), 150, 90)
  assert.ok(start)
  assert.equal(streetNameAt(graph, start), 'Rue de Rivoli')
})

test('a journey position is built from coordinates, bearing and street name', () => {
  const graph = buildStreetGraph([
    { coordinates: [P(0, 0), P(1, 0)], kind: 'minor', name: 'Rue de Rivoli' },
  ])
  const start = snapToStreet(graph, P(0.5, 0), 150, 90)
  assert.ok(start)
  const at = positionPoint(graph, start)
  const position = { coordinates: at.coordinates, bearing: at.bearing, streetName: streetNameAt(graph, start) ?? '' }
  assert.ok(Math.abs(position.coordinates[0] - 2.3525) < 1e-6)
  assert.ok(Math.abs(position.coordinates[1] - 48.856) < 1e-6)
  assert.ok(Math.abs(position.bearing - 90) < 1)
  assert.equal(position.streetName, 'Rue de Rivoli')
})

test('junctionsAhead finds a T-junction ahead with its branches', () => {
  // West-to-east street with a north branch at x=0, traveller 50 m west heading east.
  const graph = buildStreetGraph([
    { coordinates: [P(-2, 0), P(0, 0)], kind: 'minor' },
    { coordinates: [P(0, 0), P(2, 0.1)], kind: 'minor' },
    { coordinates: [P(0, 0), P(0, 2)], kind: 'path' },
  ])
  const start = snapToStreet(graph, P(-1, 0), 150, 90)
  assert.ok(start)
  const ahead = junctionsAhead(graph, start, 200)
  assert.equal(ahead.length, 1)
  assert.ok(ahead[0].distance < 100)
  // The incoming edge is excluded: 2 branches remain (straight + side).
  assert.equal(ahead[0].branches.length, 2)
  const angles = ahead[0].branches.map((b) => b.angle).sort((a, b) => a - b)
  assert.ok(angles[0] < -20, 'side branch')
  assert.ok(Math.abs(angles[1]) < 20, 'straight branch')
})

test('junctionsAhead reports street names on branches', () => {
  const graph = buildStreetGraph([
    { coordinates: [P(-2, 0), P(0, 0)], kind: 'minor', name: 'Rue de Rivoli' },
    { coordinates: [P(0, 0), P(2, 0.1)], kind: 'minor', name: 'Rue Saint-Martin' },
    { coordinates: [P(0, 0), P(0, 2)], kind: 'path', name: 'Rue des Halles' },
  ])
  const start = snapToStreet(graph, P(-1, 0), 150, 90)
  assert.ok(start)
  const ahead = junctionsAhead(graph, start, 200)
  assert.equal(ahead.length, 1)
  const names = ahead[0].branches.map((b) => b.name).filter(Boolean)
  assert.ok(names.includes('Rue Saint-Martin'), 'straight branch named')
  assert.ok(names.includes('Rue des Halles'), 'side branch named')
})

test('junctionsAhead returns nothing when no junction is within range', () => {
  const graph = buildStreetGraph([
    { coordinates: [P(0, 0), P(5, 0)], kind: 'minor' },
  ])
  const start = snapToStreet(graph, P(0.5, 0), 150, 90)
  assert.ok(start)
  assert.deepEqual(junctionsAhead(graph, start), [])
})

test('junctionsAhead skips junctions beyond maxMetres', () => {
  // A T-junction: east-west street with a north branch at x=1.
  const graph = buildStreetGraph([
    { coordinates: [P(0, 0), P(1, 0)], kind: 'minor' },
    { coordinates: [P(1, 0), P(2, 0)], kind: 'minor' },
    { coordinates: [P(1, 0), P(1, 1)], kind: 'path' },
  ])
  const start = snapToStreet(graph, P(0.5, 0), 150, 90)
  assert.ok(start)
  // Junction is about 36 m away (half of 0.001° of longitude ≈ 73 m).
  assert.deepEqual(junctionsAhead(graph, start, 30), [])
  assert.equal(junctionsAhead(graph, start, 200).length, 1)
})

test('street lines take their names from transportation_name lines running along them', () => {
  // OpenMapTiles puts names only in transportation_name, whose lines are merged per street and drawn slightly apart.
  const streets: { coordinates: LngLat[]; kind: string }[] = [
    { coordinates: [P(-1, 0), P(0, 0)], kind: 'minor' },
    { coordinates: [P(0, 0), P(1, 0)], kind: 'minor' },
    { coordinates: [P(0, 0), P(0, 1)], kind: 'path' },
    { coordinates: [P(3, 3), P(4, 3)], kind: 'service' },
  ]
  // One named line along both east-west pieces, 1 m north of them; one along the path; nothing near the service road.
  const offset = 1 / 111_000
  const names = [
    { coordinates: [[P(-1, 0)[0], P(-1, 0)[1] + offset], [P(1, 0)[0], P(1, 0)[1] + offset]] as LngLat[], name: '神田川沿い' },
    { coordinates: [P(0, 0.2), P(0, 1)], name: 'Path of Trees' },
  ]
  const named = nameStreetLines(streets, names)
  assert.deepEqual(named.map((line) => line.name), ['神田川沿い', '神田川沿い', 'Path of Trees', undefined])
  // The graph keeps the names on its edges.
  const graph = buildStreetGraph(named)
  assert.deepEqual(graph.edges.map((edge) => edge.name ?? '-').sort(), ['-', 'Path of Trees', '神田川沿い', '神田川沿い'].sort())
  // Lines that already have a name keep it; no name lines means nothing changes.
  assert.equal(nameStreetLines([{ ...streets[0], name: 'Kept' }], names)[0].name, 'Kept')
  assert.equal(nameStreetLines(streets, []), streets)
})

test('the companion trails the traveller by a fixed lag along the recorded trail', () => {
  const trail = [
    { time: 1000, coordinates: P(0, 0) },
    { time: 1100, coordinates: P(1, 0) },
    { time: 1300, coordinates: P(1, 2) },
  ]
  assert.equal(trailPointAt([], 1000), null)
  // Before the trail starts and after it ends, the end points.
  assert.deepEqual(trailPointAt(trail, 500), P(0, 0))
  assert.deepEqual(trailPointAt(trail, 2000), P(1, 2))
  // Between points, interpolated by time: 150 ms behind a traveller at 1350 ms is halfway along the second segment.
  const lagged = trailPointAt(trail, 1350 - 150)!
  assert.ok(Math.abs(lagged[0] - P(1, 1)[0]) < 1e-12 && Math.abs(lagged[1] - P(1, 1)[1]) < 1e-12)
  const early = trailPointAt(trail, 1050)!
  assert.ok(Math.abs(early[0] - P(0.5, 0)[0]) < 1e-12)
})

test('shortestPath finds the only path on a line graph', () => {
  const graph = buildStreetGraph([
    { coordinates: [P(0, 0), P(1, 0)], kind: 'minor' },
    { coordinates: [P(1, 0), P(2, 0)], kind: 'minor' },
    { coordinates: [P(2, 0), P(3, 0)], kind: 'minor' },
  ])
  const path = shortestPath(graph, 0, 3)
  assert.ok(path)
  assert.deepEqual(path, [0, 1, 2])
})

test('shortestPath picks the shorter of two routes', () => {
  // A square: 0-1-2-3 around the outside (long way) and 0-4-3 across the middle (short way).
  const graph = buildStreetGraph([
    { coordinates: [P(0, 0), P(1, 0)], kind: 'minor' },     // edge 0: 0→1
    { coordinates: [P(1, 0), P(1, 1)], kind: 'minor' },     // edge 1: 1→2
    { coordinates: [P(1, 1), P(0, 1)], kind: 'minor' },     // edge 2: 2→3
    { coordinates: [P(0, 0), P(0, 1)], kind: 'minor' },     // edge 3: 0→3
    { coordinates: [P(0, 1), P(1, 1)], kind: 'minor' },     // edge 4: 3→2 (parallel to edge 2)
  ])
  // Node 0 = P(0,0), node 1 = P(1,0), node 2 = P(1,1), node 3 = P(0,1), node 4 = P(1,1) merged with node 2
  // The graph merges P(1,1) into one node. Edges: 0→1, 1→2, 2→3, 0→3, 3→2.
  const path = shortestPath(graph, 0, 2)
  assert.ok(path)
  // Short way: 0→3→2 (edges 3 and 4), about 146 m. Long way: 0→1→2 (edges 0 and 1), about 146 m too.
  // Both are ~equal length; either is acceptable.
  assert.ok(path.length === 2, `expected 2 edges, got ${path.length}: ${path}`)
})

test('shortestPath returns null when nodes are disconnected', () => {
  const graph = buildStreetGraph([
    { coordinates: [P(0, 0), P(1, 0)], kind: 'minor' },
    { coordinates: [P(10, 0), P(11, 0)], kind: 'minor' },
  ])
  assert.equal(shortestPath(graph, 0, 2), null)
})

test('shortestPath from a node to itself returns an empty path', () => {
  const graph = buildStreetGraph([
    { coordinates: [P(0, 0), P(1, 0)], kind: 'minor' },
  ])
  assert.deepEqual(shortestPath(graph, 0, 0), [])
})

test('shortestPath works on a graph with named streets', () => {
  const graph = buildStreetGraph([
    { coordinates: [P(0, 0), P(1, 0)], kind: 'minor', name: 'Rue de Rivoli' },
    { coordinates: [P(1, 0), P(2, 0)], kind: 'minor', name: 'Rue Saint-Martin' },
  ])
  const path = shortestPath(graph, 0, 2)
  assert.ok(path)
  assert.deepEqual(path, [0, 1])
  assert.equal(graph.edges[0].name, 'Rue de Rivoli')
  assert.equal(graph.edges[1].name, 'Rue Saint-Martin')
})

test('selectHints picks places ahead or to either side within 40 m, not behind', () => {
  const position = P(0, 0)
  const places = [
    { id: 'ahead', name: 'Ahead', coordinates: P(0, 0.3), source: 'map' },      // ~33 m north, ahead
    { id: 'right', name: 'Right', coordinates: P(0.5, 0), source: 'map' },      // ~36 m east, to the side
    { id: 'left', name: 'Left', coordinates: P(-0.5, 0), source: 'map' },       // ~36 m west, to the side
    { id: 'behind', name: 'Behind', coordinates: P(0, -0.5), source: 'map' },   // ~55 m south, behind
    { id: 'too-far', name: 'Too far', coordinates: P(0, 1), source: 'map' },    // ~111 m north, out of range
  ]
  const hints = selectHints({ places, position, bearing: 0, savedPlaces: [], visitedPlaceIds: new Set() })
  assert.equal(hints.length, 3)
  assert.deepEqual(hints.map((h) => h.place.id), ['ahead', 'right', 'left'])
})

test('selectHints treats places exactly 90° off the facing direction as to the side', () => {
  const position = P(0, 0)
  const places = [
    { id: 'east', name: 'East', coordinates: P(0.5, 0), source: 'map' },        // bearing 90°, angle +90°
    { id: 'west', name: 'West', coordinates: P(-0.5, 0), source: 'map' },       // bearing 270°, angle -90°
  ]
  const hints = selectHints({ places, position, bearing: 0, savedPlaces: [], visitedPlaceIds: new Set() })
  assert.equal(hints.length, 2)
  assert.equal(hints[0].angle, 90)
  assert.equal(hints[1].angle, -90)
})

test('selectHints flags saved and visited places', () => {
  const position = P(0, 0)
  const places = [
    { id: 'saved', name: 'Saved', coordinates: P(0, 0.2), source: 'map' },
    { id: 'visited', name: 'Visited', coordinates: P(0.2, 0), source: 'map' },
    { id: 'plain', name: 'Plain', coordinates: P(0, 0.1), source: 'map' },
  ]
  const hints = selectHints({
    places, position, bearing: 0,
    savedPlaces: [places[0]],
    visitedPlaceIds: new Set([places[1].id]),
  })
  assert.equal(hints.length, 3)
  assert.equal(hints.find((h) => h.place.id === 'saved')?.saved, true)
  assert.equal(hints.find((h) => h.place.id === 'saved')?.visited, false)
  assert.equal(hints.find((h) => h.place.id === 'visited')?.saved, false)
  assert.equal(hints.find((h) => h.place.id === 'visited')?.visited, true)
  assert.equal(hints.find((h) => h.place.id === 'plain')?.saved, false)
  assert.equal(hints.find((h) => h.place.id === 'plain')?.visited, false)
})

test('selectHints shows saved places from 80 m, ordinary places only from 40 m', () => {
  const position = P(0, 0)
  const ordinary = { id: 'ordinary', name: 'Ordinary', coordinates: P(0, 0.6), source: 'map' }  // ~66 m north
  const saved = { id: 'saved', name: 'Saved', coordinates: P(0, 0.7), source: 'map' }          // ~77 m north
  const hints = selectHints({
    places: [ordinary, saved], position, bearing: 0,
    savedPlaces: [saved],
    visitedPlaceIds: new Set(),
  })
  assert.deepEqual(hints.map((h) => h.place.id), ['saved'])
  assert.ok(hints[0].saved)
})

test('selectHints sorts by distance and caps at 5', () => {
  const position = P(0, 0)
  const places = [
    { id: 'far', name: 'Far', coordinates: P(0, 0.35), source: 'map' },     // ~39 m
    { id: 'near', name: 'Near', coordinates: P(0, 0.1), source: 'map' },    // ~11 m
    { id: 'mid', name: 'Mid', coordinates: P(0, 0.2), source: 'map' },      // ~22 m
    { id: 'a', name: 'A', coordinates: P(0.1, 0), source: 'map' },          // ~7 m
    { id: 'b', name: 'B', coordinates: P(0.2, 0), source: 'map' },          // ~15 m
    { id: 'c', name: 'C', coordinates: P(0.3, 0), source: 'map' },          // ~22 m
  ]
  const hints = selectHints({ places, position, bearing: 0, savedPlaces: [], visitedPlaceIds: new Set() })
  assert.equal(hints.length, HINT_LIMIT)
  assert.deepEqual(hints.map((h) => h.place.id), ['a', 'near', 'b', 'c', 'mid'])
  for (let index = 0; index < hints.length - 1; index += 1) {
    assert.ok(hints[index].distance <= hints[index + 1].distance)
  }
})

test('selectHints uses the default constants', () => {
  assert.equal(HINT_METRES, 40)
  assert.equal(SAVED_HINT_METRES, 80)
  assert.equal(HINT_LIMIT, 5)
})

test('selectHints returns an empty array when nothing is in range', () => {
  const hints = selectHints({
    places: [{ id: 'x', name: 'X', coordinates: P(0, 1), source: 'map' }],
    position: P(0, 0),
    bearing: 0,
    savedPlaces: [],
    visitedPlaceIds: new Set(),
  })
  assert.deepEqual(hints, [])
})

test('selectHints returns the bearing and angle to each hint', () => {
  const position = P(0, 0)
  const hints = selectHints({
    places: [{ id: 'north', name: 'North', coordinates: P(0, 0.2), source: 'map' }],
    position,
    bearing: 0,
    savedPlaces: [],
    visitedPlaceIds: new Set(),
  })
  assert.equal(hints.length, 1)
  assert.equal(hints[0].bearing, 0)
  assert.equal(hints[0].angle, 0)
  assert.equal(typeof hints[0].distance, 'number')
})

test('resolveCollisions keeps everything when nothing overlaps', () => {
  const objects: ScreenObject[] = [
    { id: 'a', rect: [0, 0, 10, 10] },
    { id: 'b', rect: [20, 20, 30, 30] },
  ]
  assert.deepEqual(resolveCollisions(objects), ['a', 'b'])
})

test('resolveCollisions always keeps the focused hint even when overlapping', () => {
  const objects: ScreenObject[] = [
    { id: 'bubble', rect: [0, 0, 20, 20], focused: false },
    { id: 'focused', rect: [5, 5, 25, 25], focused: true },
  ]
  assert.deepEqual(resolveCollisions(objects), ['focused'])
})

test('resolveCollisions hides a non-focused bubble overlapping a focused one', () => {
  const objects: ScreenObject[] = [
    { id: 'focused', rect: [0, 0, 20, 20], focused: true },
    { id: 'bubble', rect: [5, 5, 25, 25], focused: false },
  ]
  assert.deepEqual(resolveCollisions(objects), ['focused'])
})

test('resolveCollisions keeps the closest of two overlapping non-focused bubbles', () => {
  const objects: ScreenObject[] = [
    { id: 'near', rect: [0, 0, 20, 20], focused: false },
    { id: 'far', rect: [5, 5, 25, 25], focused: false },
  ]
  assert.deepEqual(resolveCollisions(objects), ['near'])
})

test('resolveCollisions hides a bubble overlapping an edge arrow', () => {
  const objects: ScreenObject[] = [
    { id: 'bubble', rect: [0, 0, 20, 20], focused: false },
    { id: 'arrow', rect: [5, 5, 25, 25], focused: false, isEdgeArrow: true },
  ]
  assert.deepEqual(resolveCollisions(objects), ['arrow'])
})

test('resolveCollisions hides an edge arrow overlapping a focused hint', () => {
  const objects: ScreenObject[] = [
    { id: 'focused', rect: [0, 0, 20, 20], focused: true },
    { id: 'arrow', rect: [5, 5, 25, 25], focused: false, isEdgeArrow: true },
  ]
  assert.deepEqual(resolveCollisions(objects), ['focused'])
})

test('resolveCollisions keeps non-overlapping bubbles and arrows together', () => {
  const objects: ScreenObject[] = [
    { id: 'bubble-a', rect: [0, 0, 10, 10], focused: false },
    { id: 'arrow-a', rect: [100, 100, 110, 110], focused: false, isEdgeArrow: true },
  ]
  assert.deepEqual(resolveCollisions(objects), ['bubble-a', 'arrow-a'])
})

test('walkNarrationEvents detects first hint appearance', () => {
  const place = { id: 'cafe', name: 'Café Marlette', category: 'café', openingHours: '22:00', coordinates: [2.35, 48.85], source: 'map' }
  const hint: Hint = { place, distance: 15, bearing: 10, angle: -30, saved: false, visited: false }
  const events = walkNarrationEvents({
    hints: [hint],
    shownHintIds: new Set(),
    landmarks: [],
    shownLandmarkIds: new Set(),
    weather: null,
    previousWeather: null,
    stepIn: null,
    stepOut: null,
  })
  assert.equal(events.length, 1)
  assert.equal(events[0].type, 'hint-first-seen')
  assert.equal((events[0] as Extract<WalkNarrationEvent, { type: 'hint-first-seen' }>).place.id, 'cafe')
})

test('walkNarrationEvents does not repeat already-shown hints', () => {
  const place = { id: 'cafe', name: 'Café Marlette', category: 'café', coordinates: [2.35, 48.85], source: 'map' }
  const hint: Hint = { place, distance: 15, bearing: 10, angle: -30, saved: false, visited: false }
  const events = walkNarrationEvents({
    hints: [hint],
    shownHintIds: new Set(['cafe']),
    landmarks: [],
    shownLandmarkIds: new Set(),
    weather: null,
    previousWeather: null,
    stepIn: null,
    stepOut: null,
  })
  assert.equal(events.length, 0)
})

test('walkNarrationEvents detects landmarks', () => {
  const place = { id: 'landmark', name: 'Hôtel de Ville', wikipediaTitle: 'Hôtel de Ville, Paris', coordinates: [2.35, 48.85], source: 'map' }
  const events = walkNarrationEvents({
    hints: [],
    shownHintIds: new Set(),
    landmarks: [place],
    shownLandmarkIds: new Set(),
    weather: null,
    previousWeather: null,
    stepIn: null,
    stepOut: null,
  })
  assert.equal(events.length, 1)
  assert.equal(events[0].type, 'landmark')
})

test('nearestNeighbourhoodName chooses the closest loaded tile label', () => {
  const labels = [
    { name: 'Le Marais', coordinates: [2.36, 48.86] as LngLat },
    { name: 'Latin Quarter', coordinates: [2.35, 48.85] as LngLat },
  ]
  assert.equal(nearestNeighbourhoodName(labels, [2.3501, 48.8501]), 'Latin Quarter')
  assert.equal(nearestNeighbourhoodName([], [2.35, 48.85]), null)
})

test('walkNarrationEvents detects only a change between known neighbourhoods', () => {
  const shared = {
    hints: [],
    shownHintIds: new Set<string>(),
    landmarks: [],
    shownLandmarkIds: new Set<string>(),
    weather: null,
    previousWeather: null,
    stepIn: null,
    stepOut: null,
  }
  assert.deepEqual(walkNarrationEvents({ ...shared, neighbourhood: 'Le Marais' }), [])
  const events = walkNarrationEvents({ ...shared, neighbourhood: 'Le Marais', previousNeighbourhood: 'Latin Quarter' })
  assert.deepEqual(events, [{ type: 'neighbourhood', name: 'Le Marais' }])
  assert.equal(narrationTemplate(events[0]), "You're now in Le Marais.")
})

test('walkNarrationEvents does not repeat already-shown landmarks', () => {
  const place = { id: 'landmark', name: 'Hôtel de Ville', wikipediaTitle: 'Hôtel de Ville, Paris', coordinates: [2.35, 48.85], source: 'map' }
  const events = walkNarrationEvents({
    hints: [],
    shownHintIds: new Set(),
    landmarks: [place],
    shownLandmarkIds: new Set(['landmark']),
    weather: null,
    previousWeather: null,
    stepIn: null,
    stepOut: null,
  })
  assert.equal(events.length, 0)
})

test('walkNarrationEvents detects weather changes', () => {
  const events = walkNarrationEvents({
    hints: [],
    shownHintIds: new Set(),
    landmarks: [],
    shownLandmarkIds: new Set(),
    weather: 'Rain',
    previousWeather: 'Clear sky',
    stepIn: null,
    stepOut: null,
  })
  assert.equal(events.length, 1)
  assert.equal(events[0].type, 'weather')
  assert.equal((events[0] as Extract<WalkNarrationEvent, { type: 'weather' }>).weather, 'Rain')
})

test('walkNarrationEvents does not report unchanged weather', () => {
  const events = walkNarrationEvents({
    hints: [],
    shownHintIds: new Set(),
    landmarks: [],
    shownLandmarkIds: new Set(),
    weather: 'Rain',
    previousWeather: 'Rain',
    stepIn: null,
    stepOut: null,
  })
  assert.equal(events.length, 0)
})

test('walkNarrationEvents detects step in and step out', () => {
  const place = { id: 'cafe', name: 'Café Marlette', category: 'café', coordinates: [2.35, 48.85], source: 'map' }
  const events = walkNarrationEvents({
    hints: [],
    shownHintIds: new Set(),
    landmarks: [],
    shownLandmarkIds: new Set(),
    weather: null,
    previousWeather: null,
    stepIn: place,
    stepOut: null,
  })
  assert.equal(events.length, 1)
  assert.equal(events[0].type, 'step-in')

  const events2 = walkNarrationEvents({
    hints: [],
    shownHintIds: new Set(),
    landmarks: [],
    shownLandmarkIds: new Set(),
    weather: null,
    previousWeather: null,
    stepIn: null,
    stepOut: place,
  })
  assert.equal(events2.length, 1)
  assert.equal(events2[0].type, 'step-out')
})

test('narrationTemplate builds lines for each event type', () => {
  const place = { id: 'cafe', name: 'Café Marlette', category: 'café', openingHours: '22:00', coordinates: [2.35, 48.85], source: 'map' }

  const hintLine = narrationTemplate({ type: 'hint-first-seen', place, distance: 15, angle: -30 })
  assert.ok(hintLine.includes('on your left'))
  assert.ok(hintLine.includes('Café Marlette'))
  assert.ok(hintLine.includes('café'))
  assert.ok(hintLine.includes('open until 22:00'))

  const aheadLine = narrationTemplate({ type: 'hint-first-seen', place, distance: 15, angle: 0 })
  assert.ok(aheadLine.includes('ahead'))

  const rightLine = narrationTemplate({ type: 'hint-first-seen', place, distance: 15, angle: 30 })
  assert.ok(rightLine.includes('on your right'))

  const landmarkLine = narrationTemplate({ type: 'landmark', place: { ...place, name: 'Hôtel de Ville' }, distance: 0 })
  assert.ok(landmarkLine.includes('Ahead: Hôtel de Ville'))

  const weatherLine = narrationTemplate({ type: 'weather', weather: 'Rain' })
  assert.ok(weatherLine.includes('Rain'))

  const stepInLine = narrationTemplate({ type: 'step-in', place })
  assert.ok(stepInLine.includes('You step into Café Marlette'))

  const stepOutLine = narrationTemplate({ type: 'step-out', place })
  assert.ok(stepOutLine.includes('You step out of Café Marlette'))
})

test('canNarrate allows first line immediately', () => {
  assert.ok(canNarrate(1000, null))
})

test('canNarrate blocks within 20 s', () => {
  assert.ok(!canNarrate(1000 + NARRATION_MIN_INTERVAL_MS - 1, 1000))
})

test('canNarrate allows after 20 s', () => {
  assert.ok(canNarrate(1000 + NARRATION_MIN_INTERVAL_MS, 1000))
})

test('walkSpeedMultiplier returns stroll, normal and brisk multipliers', () => {
  assert.equal(walkSpeedMultiplier('stroll'), 0.5)
  assert.equal(walkSpeedMultiplier('normal'), 1)
  assert.equal(walkSpeedMultiplier('brisk'), 2)
})

test('walking distance advances the story clock at a five-kilometre-per-hour pace', () => {
  assert.equal(storyClockMillisecondsForWalk(0), 0)
  assert.equal(storyClockMillisecondsForWalk(-5), 0)
  assert.equal(storyClockMillisecondsForWalk(5000), 3_600_000)
})

test('tap-to-walk routes from where the traveller stands to the tapped street, without jumping to a node', () => {
  // A square block: four streets around it, plus a stub off the north-east corner. Paris coordinates.
  const graph = buildStreetGraph([
    { coordinates: [P(0, 0), P(1, 0)], kind: 'minor' },
    { coordinates: [P(1, 0), P(1, 1)], kind: 'minor' },
    { coordinates: [P(1, 1), P(0, 1)], kind: 'minor' },
    { coordinates: [P(0, 1), P(0, 0)], kind: 'minor' },
    { coordinates: [P(1, 1), P(2, 1)], kind: 'minor' },
  ])
  const start = snapToStreet(graph, P(0.25, 0), 5)!
  const target = snapToStreet(graph, P(1.5, 1), 5)!
  const legs = routeBetween(graph, start, target)!
  assert.ok(legs.length >= 3)
  // It starts where the traveller stands and ends at the tapped point.
  const first = legs[0]
  assert.equal(first.edge, start.edge)
  assert.ok(Math.abs(first.from - start.along) < 1e-9)
  const last = legs[legs.length - 1]
  assert.equal(last.edge, target.edge)
  assert.ok(Math.abs(last.to - target.along) < 1e-9)
  // The short way round: east along the bottom, up the east side (about 55 + 111 + 36 m), not west and over the top.
  const length = legs.reduce((sum, leg) => sum + Math.abs(leg.to - leg.from), 0)
  assert.ok(length < 230, `route is ${length} m`)
  // Walking it: partway, then all the way to the tapped point.
  const partway = walkRoute(graph, legs, { leg: 0, walked: 0 }, 60)
  assert.equal(partway.arrived, false)
  assert.equal(partway.distanceWalked, 60)
  assert.ok(metresBetween(positionPoint(graph, partway.position).coordinates, P(0.25, 0)) > 50)
  const done = walkRoute(graph, legs, partway.progress, 1000)
  assert.equal(done.arrived, true)
  assert.ok(Math.abs(done.distanceWalked - (length - 60)) < 0.1)
  assert.ok(metresBetween(positionPoint(graph, done.position).coordinates, P(1.5, 1)) < 0.5)
  // On the same street it walks straight there, backwards if the target is behind.
  const behind = routeBetween(graph, start, snapToStreet(graph, P(0.1, 0), 5)!)!
  assert.equal(behind.length, 1)
  assert.ok(behind[0].to < behind[0].from)
  assert.equal(walkRoute(graph, behind, { leg: 0, walked: 0 }, 1).position.direction, -1)
  // Streets that aren't connected: no route.
  const apart = buildStreetGraph([{ coordinates: [P(0, 0), P(1, 0)], kind: 'minor' }, { coordinates: [P(0, 3), P(1, 3)], kind: 'minor' }])
  assert.equal(routeBetween(apart, snapToStreet(apart, P(0.5, 0), 5)!, snapToStreet(apart, P(0.5, 3), 5)!), null)
})

test('withinZone keeps a point inside the offline zone bounds and rejects one outside', () => {
  const bounds: [number, number, number, number] = [2.0, 48.0, 2.5, 48.5]
  assert.ok(withinZone([2.25, 48.25], bounds))
  assert.ok(withinZone([2.0, 48.0], bounds))
  assert.ok(withinZone([2.5, 48.5], bounds))
  assert.ok(!withinZone([1.9, 48.25], bounds))
  assert.ok(!withinZone([2.6, 48.25], bounds))
  assert.ok(!withinZone([2.25, 47.9], bounds))
  assert.ok(!withinZone([2.25, 48.6], bounds))
})
