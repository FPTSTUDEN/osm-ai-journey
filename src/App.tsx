import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { DialogueBox } from './components/DialogueBox'
import { OpeningScreen } from './components/OpeningScreen'
import { StartupScreen } from './components/StartupScreen'
import { StoryPanels } from './components/StoryPanels'
import { JourneySettingsPanel } from './components/JourneySettingsPanel'
import { useAppSettings } from './hooks/useAppSettings'
import { usePlaceData } from './hooks/usePlaceData'
import { useStoryPanels } from './hooks/useStoryPanels'
import { useMapSearch } from './hooks/useMapSearch'
import { useLocalPmtiles } from './hooks/useLocalPmtiles'
import { useJourneyManagement } from './hooks/useJourneyManagement'
import { useJourney, newJourneyEvent } from './hooks/useJourney'
import { useChat } from './hooks/useChat'
import { newEntry } from './storage/messages'
import { useEntrySpeakers } from './hooks/useEntrySpeakers'
import { useScene } from './hooks/useScene'
import { usePlaceHighlight } from './hooks/usePlaceHighlight'
import { useMapLook } from './hooks/useMapLook'
import { useMapStyle } from './hooks/useMapStyle'
import { useWalkMode } from './hooks/useWalkMode'
import { useWalkNarration } from './hooks/useWalkNarration'
import { walkSpeedMultiplier } from './components/mapWalk'
import { placeFilterById } from './providers/placeFilters'
import { availableDoActions, currentPlaceActivity, recordJourneyAction } from './providers/journeyActions'
import { storyClockWaitDuration, type WaitTarget } from './providers/storyClock'
import { filterUsablePhotos } from './providers/photos'
import { sceneEntryText, seasonFor, tagsForAction, weatherFromCode, type SceneContext } from './providers/sceneTags'
import { resolvePersonaColor } from './providers/personaColors'
import { weatherLabel } from './providers/weather'
import { usePlacePhase } from './hooks/useMapLook'
import { DEFAULT_PERSONA, DEFAULT_PERSONA_ID } from './providers/config'
import { PERSONA_SPRITES } from './providers/bundledPersonaSprites'
import type { JourneyLeg, PersonaProfile, Place, PlacePhoto, SceneChanges, SceneTag, WalkingRoute, JourneyPosition, Coordinates } from './types/domain'
import './styles/app.css'
import { Icon } from './components/Icon'
import { SceneArt } from './components/SceneArt'
import { SceneLabel } from './components/SceneLabel'
import { ScenePanel } from './components/ScenePanel'
import { SceneBanner } from './components/SceneBanner'
import { PhotoChips } from './components/PhotoChips'
import { transitionIntoScene } from './components/sceneTransition'
import { ARRIVAL_CARD_MS, ARRIVAL_CARD_WITH_STRIP_MS, type ArrivalCardState } from './components/ArrivalCard'
import { travelArrivalMs, travelKind } from './components/journeyMotion'

function App() {
  const [systemReducedMotion, setSystemReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const storyPanelState = useStoryPanels()
  const { storyMode, storyPanels, settingsOpen: showSettings, setSettingsOpen: setShowSettings, toggleStoryPanel, closeStoryPanel, closeAllPanels, toggleMode, settingsButton } = storyPanelState
  const companionArtInputRef = useRef<HTMLInputElement>(null)
  const composerInputRef = useRef<HTMLTextAreaElement>(null)
  const {
    selectedPlace, setSelectedPlace, personaId, setPersonaId, mapViewport, setMapViewport, messages, setMessages,
    destinationHistory, setDestinationHistory, currentScene, setCurrentScene, sceneTag, setSceneTag, scenePhotoId, setScenePhotoId, narrativeEvents,
    setNarrativeEvents, knownPeople, setKnownPeople, knownEntities, setKnownEntities, userFacts,
    setUserFacts, conversationSummary, setConversationSummary, summaryMessageCount,
    setSummaryMessageCount, journeyReady, journeyLoadState, journeyLoadStage, journeyLoadError,
    retryJourneyLoad, continueWithoutSavedJourney, storyProgress, setStoryProgress, branches,
    conversations, activeConversationId, createConversation, switchConversation, deleteConversation,
    checkpoint, forkAt, switchBranch, applyJourney: applyJourneyState,
    resetJourney: resetJourneyState, snapshot: journeySnapshot, deleteJourney: deleteSavedJourney,
    appendArrival, appendLeg, legs, savedPlaces, toggleSavedPlace,
    walkPosition, setWalkPosition, storyClockOffsetMs, setStoryClockOffsetMs,
  } = useJourney()
  const appSettings = useAppSettings(showSettings, companionArtInputRef, personaId)
  const { settings, setSettings, connectionState, connectionMessage, checkLlmConnection, changeProvider, companionImageUrl, companionArtError, uploadCompanionArt, removeCompanionArt } = appSettings
  const motionPreference = settings.motionPreference ?? 'auto'
  const motionEnabled = motionPreference === 'on' || (motionPreference === 'auto' && !systemReducedMotion)
  const sceneChanges = settings.sceneChanges ?? 'ask-me'
  const personaProfiles = settings.personaProfiles ?? [DEFAULT_PERSONA]
  const activePersona = personaProfiles.find((profile) => profile.id === personaId) ?? personaProfiles[0] ?? DEFAULT_PERSONA
  const companionColor = resolvePersonaColor(activePersona.id, activePersona.color)
  const activePersonaId = personaProfiles.some((profile) => profile.id === personaId) ? personaId : DEFAULT_PERSONA_ID
  const personaImageUrl = companionImageUrl ?? PERSONA_SPRITES[activePersona.spriteId]?.src ?? PERSONA_SPRITES[DEFAULT_PERSONA.spriteId].src
  const speakerFor = useEntrySpeakers({ entries: messages, activePersona, activeImageUrl: personaImageUrl, personaProfiles })
  const chatSettings = useMemo(() => ({ ...settings, personaName: activePersona.name, personaInstructions: activePersona.instructions }), [activePersona.instructions, activePersona.name, settings])
  useEffect(() => {
    if (personaId !== activePersonaId) setPersonaId(activePersonaId)
  }, [activePersonaId, personaId, setPersonaId])
  const [message, setMessage] = useState('')
  const [isOffline, setIsOffline] = useState(() => typeof navigator !== 'undefined' && !navigator.onLine)
  useEffect(() => {
    const onOnline = () => setIsOffline(false)
    const onOffline = () => setIsOffline(true)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])
  const placeData = usePlaceData(selectedPlace, settings)
  const walk = useWalkMode()
  const [phoneViewport, setPhoneViewport] = useState(() => window.matchMedia('(max-width: 520px)').matches)
  const [walkDialogueExpanded, setWalkDialogueExpanded] = useState(false)
  useEffect(() => {
    const query = window.matchMedia('(max-width: 520px)')
    const update = () => setPhoneViewport(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  useEffect(() => {
    if (!walk.walking || !phoneViewport) setWalkDialogueExpanded(false)
  }, [phoneViewport, walk.walking])
  const walkPaused = walk.walking && phoneViewport && walkDialogueExpanded
  const storyClockOffsetRef = useRef(storyClockOffsetMs)
  storyClockOffsetRef.current = storyClockOffsetMs
  const onWalkStoryClockAdvance = useCallback((milliseconds: number) => {
    if (!Number.isFinite(milliseconds) || milliseconds <= 0) return
    storyClockOffsetRef.current += milliseconds
    setStoryClockOffsetMs(storyClockOffsetRef.current)
  }, [setStoryClockOffsetMs])
  const { context: placeContext, contextState, contextCached, photos: destinationPhotos, photosState, photosCached, weather, weatherState, weatherError, loadWeather } = placeData
  const placePhase = usePlacePhase(selectedPlace?.coordinates, storyClockOffsetMs)
  const usablePhotos = useMemo(() => filterUsablePhotos(destinationPhotos), [destinationPhotos])
  const sceneWeather = weatherFromCode(weather?.data.weatherCode)
  const sceneContext = useMemo<SceneContext>(() => ({
    time: placePhase.phase,
    ...(sceneWeather ? { weather: sceneWeather } : {}),
    ...(selectedPlace ? { season: seasonFor(new Date(Date.now() + storyClockOffsetMs), selectedPlace.coordinates[1]) } : {}),
  }), [placePhase.phase, sceneWeather, selectedPlace, storyClockOffsetMs])
  const modelSceneSuggestion = useMemo(() => {
    if (!selectedPlace) return undefined
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const entry = messages[index]
      const suggestion = entry.role === 'assistant' ? entry.storyTurn?.sceneSuggestion : undefined
      if (suggestion?.placeId === selectedPlace.id) return suggestion
    }
    return undefined
  }, [messages, selectedPlace])
  const scene = useScene({
    place: selectedPlace,
    photos: usablePhotos,
    sceneTag,
    setSceneTag,
    scenePhotoId,
    setScenePhotoId,
    sceneChanges,
    context: sceneContext,
    minutesToSunset: placePhase.minutesToSunset,
    // While walking between places, the scene follows the traveller down the street.
    isWalking: walk.walking,
    walkerPosition: walkPosition ? { coordinates: walkPosition.coordinates, streetName: walkPosition.streetName } : null,
    modelSceneSuggestion,
    commonsCategory: placeContext?.commonsCategory,
    // A scene the user picked is a story entry, sent to the model as context; it asks for no reply.
    onScenePicked: (tag: SceneTag) => chat.performAction({ type: 'set-scene', text: sceneEntryText(tag, selectedPlace?.name, placePhase.phase), placeId: selectedPlace?.id, requestsReply: false }),
  })
  // The photo opened in the Place panel's detail view previews as the scene until the user goes back; it does not
  // change the stored scene (that is the Scene panel's job). With a source thumbnail, the thumbnail grows into the
  // scene (View Transitions); otherwise SceneArt crossfades.
  const [photoSelection, setPhotoSelection] = useState<{ place: Place | null; photo: PlacePhoto | null }>({ place: null, photo: null })
  const selectedPhoto = photoSelection.place === selectedPlace ? photoSelection.photo : null
  const setSelectedPhoto = (photo: PlacePhoto | null, source?: HTMLElement | null) => {
    const apply = () => setPhotoSelection({ place: selectedPlace, photo })
    if (photo && source) void transitionIntoScene(source, photo.sceneUrl ?? photo.imageUrl, motionEnabled, apply)
    else apply()
  }
  const scenePhoto = selectedPhoto ?? scene.photo
  const chat = useChat({
    entries: messages,
    setEntries: setMessages,
    journey: { personaId, destinationHistory, currentScene, sceneTag, knownPeople, knownEntities, userFacts, conversationSummary },
    place: selectedPlace,
    placeData,
    selectedPhoto: scenePhoto,
    settings: chatSettings,
    journeyReady,
    summaryMessageCount,
    setSummaryMessageCount,
    setConversationSummary,
    checkpoint: checkpoint(),
    onForkTimeline: forkStoryTimeline,
    onStoryProgressChange: setStoryProgress,
    onUserMessage: (text) => setNarrativeEvents((current) => [...current, newJourneyEvent('message', text)]),
  })
  const { llmState, llmError, animatedEntryId, summaryState } = chat
const [route, setRoute] = useState<WalkingRoute | null>(null)
const [walkedPath, setWalkedPath] = useState<Coordinates[]>([])
const [pendingDestination, setPendingDestination] = useState<Place | null>(null)
  const [routeState, setRouteState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [routeMessage, setRouteMessage] = useState('')
  const presentationMode = settings.storyPresentationMode ?? 'novel'
  const narrationMode = settings.narrationMode ?? 'ai'
  const canTalk = narrationMode === 'ai' && Boolean(settings.llmBaseUrl.trim() && settings.llmModel.trim())
  const placeActivity = currentPlaceActivity(messages, selectedPlace?.id)
  // Where the traveller stopped walking between places. Saved with the journey and each checkpoint, so reloading or
  // rewinding restores where they were standing (TODO-gameplay.md 4.2 "Position"). Arriving at a place clears it.
  const onWalkPosition = useCallback((position: JourneyPosition) => {
    setWalkPosition(position)
  }, [setWalkPosition])

  // The path walked so far while walking. Accumulates across walk sessions; cleared when the traveller steps
  // into a place (its geometry becomes a journey leg) or arrives somewhere new (TODO-gameplay.md 4.2 "Visits and journey legs").
  const onWalkedPath = useCallback((path: Coordinates[]) => {
    setWalkedPath(path)
  }, [])

  // Stepping into a hinted place records a journey leg from where the walk started, using the path actually
  // walked as its geometry, then moves to that place and steps inside (TODO-gameplay.md 4.2 "Visits and journey legs").
  const onHintStepIn = useCallback((place: Place) => {
    const leg: JourneyLeg = {
      id: crypto.randomUUID(),
      from: selectedPlace ?? null,
      to: place,
      routed: walkedPath.length > 1,
      geometry: walkedPath.length > 1 ? walkedPath : undefined,
      createdAt: new Date().toISOString(),
    }
    appendLeg(leg)
    narration.onStepIn(place)
    setSceneTag({ ...tagsForAction('step-in', place, sceneTag)[0], placeId: place.id })
    setSelectedPlace(place)
    setWalkPosition(null)
    walk.stop()
    setWalkedPath([])
    scene.notifyActivity()
    chat.performAction({ type: 'step-in', text: `You step into ${place.name}.`, placeId: place.id, requestsReply: true })
  }, [appendLeg, selectedPlace, walkedPath, sceneTag, setSelectedPlace, setSceneTag, setWalkPosition, walk, scene, chat])

  const onHintLookAround = useCallback((place: Place) => {
    setSelectedPlace(place)
    setWalkPosition(null)
    walk.stop()
    setWalkedPath([])
    scene.notifyActivity()
    chat.performAction({ type: 'look-around', text: `You look around ${place.name}.`, placeId: place.id, requestsReply: true })
  }, [setSelectedPlace, setWalkPosition, walk, scene, chat])

  const onHintAsk = useCallback((place: Place) => {
    sayToCompanion(`Tell me about ${place.name}.`)
  }, [sayToCompanion])

  const onHintSave = useCallback((place: Place) => {
    toggleSavedPlace(place)
  }, [toggleSavedPlace])
  const mapOpen = storyPanels.includes('map')
  // Walk is available on any device: on desktop the keys drive it, on phones the Walk button starts it and a tap on
  // the map walks there (TODO-gameplay.md 4.2 "Phones and touch").
  const walkAvailable = Boolean(selectedPlace)
  const walkActionState = walkAvailable ? (walk.walking ? 'on' : 'off') : storyMode && !mapOpen ? 'open-map' : undefined
  const doActions = availableDoActions(selectedPlace, { ...placeActivity, walk: walkActionState })
  const storyOpening = storyMode && !selectedPlace && !messages.some((entry) => entry.role === 'user' || entry.role === 'action')
  const localPmtiles = useLocalPmtiles()
  const mapLook = useMapLook(settings, setSettings, motionEnabled, Boolean(localPmtiles.archive), placePhase.phase)
  const mapStyle = useMapStyle(settings, setSettings)
  const [arrivalCard, setArrivalCard] = useState<ArrivalCardState | null>(null)
  // The scene label at the top waits while a move is animating and while the chapter card is up.
  const [sceneLabelHeld, setSceneLabelHeld] = useState(false)
  const [scenePanelOpen, setScenePanelOpen] = useState(false)
  const importInputRef = useRef<HTMLInputElement>(null)
  const arrivalTimer = useRef<number | undefined>(undefined)
  // Pending narration rewrite callback: when the model replies to a narration action, the rewrite replaces
  // the template line in place (TODO-gameplay.md 4.2 "The model rewrites").
  const narrationRewritePending = useRef<{ templateText: string; onRewrite: (rewritten: string) => void } | null>(null)

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setSystemReducedMotion(mediaQuery.matches)
    mediaQuery.addEventListener('change', update)
    return () => mediaQuery.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    if (narrationMode === 'simple' && chat.llmState === 'loading') chat.cancel()
  }, [chat, narrationMode])

  // When the model replies to a narration action, the rewrite replaces the template line in place.
  useEffect(() => {
    const pending = narrationRewritePending.current
    if (!pending || messages.length < 2) return
    const last = messages[messages.length - 1]
    const previous = messages[messages.length - 2]
    if (last.role === 'assistant' && previous.role === 'action' && previous.actionType === 'narration' && previous.text === pending.templateText) {
      narrationRewritePending.current = null
      pending.onRewrite(last.text)
    }
  }, [messages, narrationMode])

  useEffect(() => {
    document.documentElement.dataset.motionPreference = motionPreference
  }, [motionPreference])

  const mapSearch = useMapSearch({
    geocoder: settings.onlineGeocoder,
    mapOpen: storyPanels.includes('map'),
    toggleStoryPanel,
    onChoosePlace: choosePlace,
    onQueryChanged: () => setPendingDestination(null),
  })
  // Walk narration: lines triggered by events (hint first seen, landmark, neighbourhood, weather, step in/out),
  // paced at most once every 20 s and announced through a polite live region (TODO-gameplay.md 4.2).
  const narration = useWalkNarration({
    places: mapSearch.places,
    weather: weather ? weatherLabel(weather.data.weatherCode) : null,
    narrationMode,
    narrationRewrite: (text, onRewrite) => {
      narrationRewritePending.current = { templateText: text, onRewrite }
      chat.performAction({ type: 'narration', text, placeId: selectedPlace?.id, requestsReply: true })
    },
  })
  // Walking speed multiplier from the user's setting (TODO-gameplay.md 4.2 "Speed").
  const walkSpeed = walkSpeedMultiplier(settings.walkingSpeed ?? 'normal')
  const placeHighlight = usePlaceHighlight({ loadedPlaces: mapSearch.places, origin: selectedPlace?.coordinates ?? mapViewport?.center ?? null, settings })
  function showSuggestedPlaces(filterId: string, suggestedBy: string, suggestedColor: string) {
    const filter = placeFilterById(filterId)
    if (!filter) return
    placeHighlight.select(filter, suggestedBy, suggestedColor)
    if (storyMode && !storyPanels.includes('map')) toggleStoryPanel('map')
  }
  // The reply just generated in this session (not restored or switched-to history) highlights its suggested kind
  // of place straight away when the map is open; otherwise the dialogue box offers a "Show … on the map" chip.
  const latestEntry = messages.at(-1)
  const handledSuggestionId = useRef<string | null>(null)
  useEffect(() => {
    if (chat.llmState === 'loading' || !latestEntry || latestEntry.id !== chat.animatedEntryId || latestEntry.id === handledSuggestionId.current) return
    handledSuggestionId.current = latestEntry.id
    const filterId = latestEntry.role === 'assistant' ? latestEntry.storyTurn?.highlight : undefined
    const filter = filterId ? placeFilterById(filterId) : null
    if (filter && storyPanels.includes('map')) {
      const speaker = speakerFor(latestEntry)
      placeHighlight.select(filter, speaker.name, speaker.color)
    }
  }, [chat.animatedEntryId, chat.llmState, latestEntry, placeHighlight, speakerFor, storyPanels])
  const journeyActions = useJourneyManagement({
    resetChat: chat.reset,
    resetJourneyState,
    applyJourneyState,
    snapshot: journeySnapshot,
    deleteSavedJourney,
    clearMapSearch: mapSearch.clearSearch,
    closeAllPanels,
    setMapViewport,
    setSelectedPhoto,
    setRoute,
    setPendingDestination,
    setRouteState,
    setRouteMessage,
    memory: { people: knownPeople, entities: knownEntities, facts: userFacts },
    setMemory: { people: setKnownPeople, entities: setKnownEntities, facts: setUserFacts },
    importInputRef,
  })

  useEffect(() => () => { window.clearTimeout(arrivalTimer.current) }, [])


  async function completeTransition(place: Place, withRoute: boolean) {
    const origin = selectedPlace
    let walkingRoute: WalkingRoute | null = null
    setPendingDestination(null)
    setRouteMessage('')
    if (withRoute && origin) {
      setRouteState('loading')
      try {
        const { calculateWalkingRoute } = await import('./providers/routing')
        walkingRoute = await calculateWalkingRoute(origin, place, { baseUrl: settings.routingBaseUrl })
        setRoute(walkingRoute)
        setRouteState('ready')
      } catch (error) {
        setRoute(null)
        setRouteState('error')
        setRouteMessage(error instanceof Error ? error.message : 'Walking route unavailable')
      }
    } else {
      setRoute(null)
      setRouteState('idle')
    }
    const leg: JourneyLeg = {
      id: crypto.randomUUID(),
      from: origin,
      to: place,
      routed: Boolean(walkingRoute),
      geometry: walkingRoute?.coordinates,
      distanceMeters: walkingRoute?.distanceMeters,
      durationSeconds: walkingRoute?.durationSeconds,
      createdAt: new Date().toISOString(),
    }
    setSelectedPlace(place)
    setWalkPosition(null)
    setWalkedPath([])
    showArrival(place, leg)
    mapSearch.clearSearch()
    setDestinationHistory((current) => current.some((item) => item.id === place.id) ? current : [...current, place])
    setCurrentScene((current) => current + 1)
    const arrival = `You arrive at ${place.name}.`
    const eventType = walkingRoute ? 'routed-transition' : 'unrouted-transition'
    const eventText = walkingRoute ? `${arrival} Walking route calculated.` : `${arrival} Continuing without a walking route.`
    appendArrival(eventText, eventType, place.id)
    appendLeg(leg)
  }

  /**
   * Chapter card timing. With the map open (and motion on) the move plays on the map first, so the card waits
   * until the marker arrives. Otherwise (map closed, or motion off so the map does not animate) the card shows
   * the move itself as a from → to strip, and stays up a little longer.
   */
  function showArrival(place: Place, leg: JourneyLeg) {
    const kind = travelKind(leg)
    const mapOpen = storyPanels.includes('map')
    const showStrip = kind !== 'arrive' && (!mapOpen || !motionEnabled)
    const durationMs = showStrip && motionEnabled ? ARRIVAL_CARD_WITH_STRIP_MS : ARRIVAL_CARD_MS
    const delayMs = motionEnabled && mapOpen && kind !== 'arrive' ? travelArrivalMs(kind) : 0
    const card: ArrivalCardState = { placeName: place.name, leg, showStrip, durationMs }
    window.clearTimeout(arrivalTimer.current)
    setSceneLabelHeld(true)
    const show = () => {
      setArrivalCard(card)
      arrivalTimer.current = window.setTimeout(() => { setArrivalCard(null); setSceneLabelHeld(false) }, durationMs)
    }
    if (delayMs === 0) show()
    else {
      setArrivalCard(null)
      arrivalTimer.current = window.setTimeout(show, delayMs)
    }
  }

  function choosePlace(place: Place) {
    if (selectedPlace && selectedPlace.id !== place.id && settings.calculateWalkingRoutes) {
      setPendingDestination(place)
      setRouteState('idle')
      setRouteMessage('')
      return
    }
    void completeTransition(place, false)
  }

  function doJourneyAction(action: (typeof doActions)[number]) {
    const placeId = selectedPlace?.id
    if (action.type === 'wait') return
    if (action.type === 'walk') {
      if (storyMode && !mapOpen) toggleStoryPanel('map')
      if (walkAvailable) walk.toggle()
      return
    }
    scene.notifyActivity()
    if (action.type === 'step-in' && selectedPlace) narration.onStepIn(selectedPlace)
    if (action.type === 'step-out' && selectedPlace) narration.onStepOut(selectedPlace)
    void scene.applyAction(action.type)
    chat.performAction({ type: action.type, text: action.text, placeId, requestsReply: action.requestsReply })
  }

  function waitUntil(target: WaitTarget) {
    if (!selectedPlace) return
    const duration = storyClockWaitDuration(new Date(), storyClockOffsetRef.current, target, selectedPlace.coordinates)
    const text = target === 'dawn' ? 'You wait for the first light.'
      : target === 'morning' ? 'You wait for the morning.'
        : target === 'sunset' ? 'You wait as the light turns gold.'
          : 'You wait as night settles in.'
    scene.notifyActivity()
    scene.waitUntil(target)
    storyClockOffsetRef.current += duration
    setStoryClockOffsetMs(storyClockOffsetRef.current)
    chat.performAction({ type: 'wait', text, placeId: selectedPlace.id, requestsReply: false })
  }

  function sayToCompanion(prompt: string) {
    scene.notifyActivity()
    if (canTalk) chat.send(prompt)
  }

  function setSceneChangesPreference(value: SceneChanges) {
    setSettings((current) => ({ ...current, sceneChanges: value }))
  }

  function toggleScenePanel() {
    // The Scene panel takes the right-hand slot, so it replaces the Place and Journal panels while open.
    if (!scenePanelOpen) {
      closeStoryPanel('destination')
      closeStoryPanel('travelogue')
    }
    setScenePanelOpen(!scenePanelOpen)
  }

  useEffect(() => {
    if (storyPanels.includes('destination') || storyPanels.includes('travelogue')) setScenePanelOpen(false)
  }, [storyPanels])

  // Walking stops when the map closes, Settings opens, or the traveller moves to another place.
  const walkStop = walk.stop
  const selectedPlaceId = selectedPlace?.id
  useEffect(() => {
    if (!mapOpen || showSettings) walkStop()
  }, [mapOpen, showSettings, walkStop])
  useEffect(() => {
    walkStop()
  }, [selectedPlaceId, walkStop])

  useEffect(() => {
    if (!selectedPlace || !storyMode) setScenePanelOpen(false)
  }, [selectedPlace, storyMode])


  function updateActivePersona(updates: Partial<PersonaProfile>) {
    setSettings((current) => ({
      ...current,
      personaProfiles: (current.personaProfiles ?? [DEFAULT_PERSONA]).map((profile) => profile.id === activePersona.id ? { ...profile, ...updates } : profile),
    }))
  }

  function createPersona() {
    const profile: PersonaProfile = {
      id: crypto.randomUUID(),
      name: `Persona ${personaProfiles.length}`,
      instructions: DEFAULT_PERSONA.instructions,
      spriteId: DEFAULT_PERSONA.spriteId,
    }
    setSettings((current) => ({ ...current, personaProfiles: [...(current.personaProfiles ?? [DEFAULT_PERSONA]), profile] }))
    setPersonaId(profile.id)
  }

  function deleteActivePersona() {
    if (activePersona.id === DEFAULT_PERSONA_ID) return
    const nextProfiles = personaProfiles.filter((profile) => profile.id !== activePersona.id)
    setSettings((current) => ({ ...current, personaProfiles: nextProfiles.length ? nextProfiles : [DEFAULT_PERSONA] }))
    void removeCompanionArt(activePersona.id)
    setPersonaId(DEFAULT_PERSONA_ID)
  }

  function sendMessage(event: React.FormEvent, rewindTo?: typeof storyProgress) {
    event.preventDefault()
    const trimmed = message.trim()
    if (!trimmed) return
    setMessage('')
    chat.send(trimmed, false, presentationMode === 'visual-novel' ? rewindTo : null)
    // A message closes any scene banner; keywords in it may suggest (or, in Automatic, set) a new scene.
    scene.notifyActivity()
    scene.noteMessage(trimmed)
  }

  function switchStoryBranch(branchId: string) {
    switchBranch(branchId)
    setRoute(null)
    setPendingDestination(null)
    setRouteState('idle')
    setRouteMessage('')
    setSelectedPhoto(null)
  }

  function startConversation() {
    chat.reset()
    setMessage('')
    createConversation()
  }

  function selectConversation(conversationId: string) {
    chat.reset()
    setMessage('')
    switchConversation(conversationId)
  }

  function removeConversation(conversationId: string) {
    if (conversationId === activeConversationId) {
      chat.reset()
      setMessage('')
    }
    deleteConversation(conversationId)
  }

  function forkStoryTimeline(messagesOnBranch: Parameters<typeof forkAt>[0], checkpointAtBranch: Parameters<typeof forkAt>[1], progress: Parameters<typeof forkAt>[2]) {
    forkAt(messagesOnBranch, checkpointAtBranch, progress)
    setRoute(null)
    setPendingDestination(null)
    setRouteState('idle')
    setRouteMessage('')
    setSelectedPhoto(null)
  }

  return (
    <>
      <div id="walk-narration-live-region" aria-live="polite" className="sr-only" />
      <StartupScreen state={journeyLoadState} stage={journeyLoadStage} error={journeyLoadError} onRetry={retryJourneyLoad} onContinue={continueWithoutSavedJourney} />
      <main inert={journeyLoadState !== 'ready'} style={storyMode && settings.mapPanelWidth ? { '--map-width': `${settings.mapPanelWidth}px` } as CSSProperties : undefined} className={`app-shell presentation-${presentationMode} ${storyMode ? 'story-mode' : 'explore-mode'} ${storyOpening ? 'story-opening' : ''} ${walk.walking ? 'walk-mode-active' : ''} ${walkPaused ? 'walk-dialogue-expanded' : ''} ${storyMode && storyPanels.length === 0 && !scenePanelOpen && (Boolean(selectedPlace) || messages.some((entry) => entry.role === 'user' || entry.role === 'action')) ? 'story-no-side-panels' : ''} ${storyMode && storyPanels.includes('map') ? 'story-map-open' : ''} ${storyMode && (storyPanels.includes('destination') || scenePanelOpen) ? 'story-destination-open' : ''} ${storyMode && storyPanels.includes('map') && (storyPanels.includes('destination') || scenePanelOpen) ? 'story-map-and-destination' : ''} ${storyMode && storyPanels.includes('destination') && storyPanels.includes('travelogue') ? 'story-panels-stacked' : ''}`}>
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true"><Icon name="brand" size={16} /></div>
          <div>
            <p className="eyebrow">Open-ended field notes</p>
            <h1>Osm AI Journey</h1>
          </div>
        </div>
        <div className="topbar-actions">
          <span className="status-pill"><span className="status-dot" /> Local-first</span>
          <button className="mode-toggle" type="button" onClick={toggleMode} aria-pressed={storyMode}>
            {storyMode ? 'Story' : 'Explore'}
          </button>
          <label className="story-presentation-control">
            <span className="sr-only">Story presentation</span>
            <select aria-label="Story presentation" value={presentationMode} onChange={(event) => setSettings((current) => ({ ...current, storyPresentationMode: event.target.value as NonNullable<typeof current.storyPresentationMode> }))}>
              <option value="novel">Novel</option>
              <option value="visual-novel">Visual novel</option>
              <option value="chat">Chat</option>
            </select>
          </label>
          <button ref={settingsButton} className="icon-button" onClick={() => setShowSettings((visible) => !visible)} aria-label="Toggle settings"><Icon name="settings" /></button>
        </div>
      </header>

      <section className="workspace">
        {storyOpening && <OpeningScreen query={mapSearch.query} onQueryChange={mapSearch.updateQuery} onSearchLoadedPlaces={mapSearch.openMapForSearch} onOnlineShortcut={mapSearch.searchOnlineShortcut} />}
        <SceneArt photo={scenePhoto} />
        {storyMode && selectedPlace && !sceneLabelHeld && <div className="scene-label" key={`${currentScene}:${selectedPlace.id}`} aria-hidden="true"><span>Scene {String(currentScene).padStart(2, '0')}</span>{selectedPlace.name}</div>}
        {storyMode && storyPanels.includes('map') && !scenePhoto && <p className="stage-hint" aria-hidden="true">{selectedPlace ? (photosState === 'loading' ? `Looking for a photo of ${selectedPlace.name}…` : `No nearby photo of ${selectedPlace.name}. The scene stays ambient.`) : 'Pick a place on the map to set the scene.'}</p>}
        <StoryPanels
          panels={storyPanelState}
          search={mapSearch}
          placeData={placeData}
          settings={settings}
          motionEnabled={motionEnabled}
          selectedPlace={selectedPlace}
          setSelectedPlace={setSelectedPlace}
          selectedPhoto={selectedPhoto}
          scenePhoto={scenePhoto}
          setSelectedPhoto={setSelectedPhoto}
          journeyReady={journeyReady}
          mapViewport={mapViewport}
          setMapViewport={setMapViewport}
          route={route}
          pendingDestination={pendingDestination}
          onChoosePlace={choosePlace}
          onCompleteTransition={completeTransition}
          onClearRoute={() => { setSelectedPlace(null); setWalkPosition(null); setRoute(null) }}
          routeState={routeState}
          routeMessage={routeMessage}
          destinationHistory={destinationHistory}
          narrativeEvents={narrativeEvents}
          legs={legs}
          arrivalCard={arrivalCard}
          currentScene={currentScene}
          highlight={placeHighlight}
          savedPlaces={savedPlaces}
          onToggleSavedPlace={toggleSavedPlace}
          mapLook={mapLook}
          mapStyle={mapStyle}
          activePersona={activePersona}
          onFocusComposer={() => composerInputRef.current?.focus()}
          walk={walk}
          walkPaused={walkPaused}
          storyClockOffsetMs={storyClockOffsetMs}
          onWalkStoryClockAdvance={onWalkStoryClockAdvance}
          walkAvailable={walkAvailable}
          walkSpeed={walkSpeed}
          narrationMode={narrationMode}
          onWalkPosition={onWalkPosition}
          walkPosition={walkPosition}
          onWalkedPath={onWalkedPath}
          onHintStepIn={onHintStepIn}
          onHintLookAround={onHintLookAround}
          onHintAsk={onHintAsk}
          onHintSave={onHintSave}
          onNarrationHints={narration.onHints}
          onNarrationPosition={narration.onPosition}
          onMapWidthChange={(mapPanelWidth) => setSettings((current) => ({ ...current, mapPanelWidth }))}
          localArchive={localPmtiles.archive}
          isOffline={isOffline}
        />
        {walk.walking && narration.line && <div className="walk-narration" role="status" aria-live="polite">{narration.line}</div>}
        <DialogueBox
          entries={messages}
          speakerFor={speakerFor}
          composerInputRef={composerInputRef}
          onShowSuggestedPlaces={showSuggestedPlaces}
          message={message}
          onMessageChange={setMessage}
          onSubmit={sendMessage}
          onCancel={chat.cancel}
          onRetry={chat.retry}
          llmState={llmState}
          llmError={llmError}
          sceneNumber={currentScene}
          destinationName={selectedPlace?.name ?? null}
          destinationCount={destinationHistory.length}
          routesEnabled={settings.calculateWalkingRoutes}
          presentationMode={presentationMode}
          storyProgress={storyProgress}
          onStoryProgressChange={setStoryProgress}
          branches={branches}
          onSwitchBranch={switchStoryBranch}
          conversations={conversations}
          activeConversationId={activeConversationId ?? ''}
          onCreateConversation={startConversation}
          onSwitchConversation={selectConversation}
          onDeleteConversation={removeConversation}
          animatedEntryId={animatedEntryId}
          motionEnabled={motionEnabled}
          doActions={doActions}
          onDoAction={doJourneyAction}
          onWaitUntil={waitUntil}
          onSayAction={sayToCompanion}
          narrationMode={narrationMode}
          canTalk={canTalk}
          sceneLabelText={scene.label}
          sceneLocked={scene.locked}
          sceneChips={storyMode && selectedPlace && !scenePanelOpen && llmState !== 'loading' ? <PhotoChips scene={scene} onMore={toggleScenePanel} onWaitUntil={waitUntil} companionColor={companionColor} /> : null}
          scenePanelOpen={scenePanelOpen}
          onToggleScenePanel={toggleScenePanel}
          walking={walk.walking}
          phoneViewport={phoneViewport}
          walkDialogueExpanded={walkDialogueExpanded}
          onWalkDialogueExpandedChange={setWalkDialogueExpanded}
        />
        {storyMode && <SceneBanner banner={scene.banner} held={scenePanelOpen || llmState === 'loading'} onAccept={scene.acceptBanner} onDismiss={scene.dismissBanner} />}
      </section>

      {storyMode && scenePanelOpen && selectedPlace && <ScenePanel scene={scene} place={selectedPlace} sceneNumber={currentScene} sceneChanges={sceneChanges} onSceneChangesChange={setSceneChangesPreference} onClose={toggleScenePanel} companionName={activePersona.name} companionColor={companionColor} />}
      <JourneySettingsPanel
        open={showSettings}
        onClose={() => setShowSettings(false)}
        appSettings={appSettings}
        mapLook={mapLook}
        mapStyle={mapStyle}
        motionEnabled={motionEnabled}
        journeyActions={journeyActions}
        importInputRef={importInputRef}
        companionArtInputRef={companionArtInputRef}
        personaProfiles={personaProfiles}
        activePersona={activePersona}
        activePersonaId={activePersonaId}
        hasCustomPersonaArt={Boolean(companionImageUrl)}
        personaArtUrl={personaImageUrl}
        onPersonaSelect={setPersonaId}
        onPersonaUpdate={updateActivePersona}
        onPersonaCreate={createPersona}
        onPersonaDelete={deleteActivePersona}
        localPmtiles={localPmtiles}
        conversationSummary={conversationSummary}
        summaryState={summaryState}
        destinationCount={destinationHistory.length}
        eventCount={narrativeEvents.length}
        memory={{ people: knownPeople, entities: knownEntities, facts: userFacts }}
      />
      </main>
    </>
  )
}

export default App
