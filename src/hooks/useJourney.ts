import { useEffect, useRef, useState } from 'react'
import { deleteActiveJourney, loadActiveJourney, saveActiveJourney } from '../storage/journey'
import { newEntry, starterEntries, STARTER_MESSAGE } from '../storage/messages'
import type { ChatEntry, Coordinates, JourneyConversation, JourneyLeg, JourneyPosition, JourneyState, JourneyTimeline, MapViewport, NarrativeEvent, Place, SceneTag, StoryBranch, StoryCheckpoint, StoryProgress } from '../types/domain'
import { latestStoryStop } from '../providers/storyFormat'
import { DEFAULT_PERSONA_ID } from '../providers/config'
import { SAVED_PLACES_LIMIT } from '../storage/journeyTransfer'

function conversationTitle(messages: ChatEntry[]): string {
  const firstMessage = messages.find((entry) => entry.role === 'user')?.text.trim()
  if (!firstMessage) return 'New conversation'
  return firstMessage.length > 42 ? `${firstMessage.slice(0, 39).trimEnd()}…` : firstMessage
}

function newConversation(messages = starterEntries()): JourneyConversation {
  return { id: crypto.randomUUID(), title: conversationTitle(messages), createdAt: new Date().toISOString(), messages, narrativeEvents: [], conversationSummary: '', storyProgress: null, branches: [] }
}

function emptyJourney(): JourneyState {
  const conversation = newConversation()
  return { id: 'active', personaId: DEFAULT_PERSONA_ID, currentDestination: null, mapViewport: null, destinationHistory: [], currentScene: 1, sceneTag: undefined, scenePhotoId: undefined, storyClockOffsetMs: 0, messages: conversation.messages, knownPeople: [], knownEntities: [], userFacts: [], narrativeEvents: [], conversationSummary: '', storyProgress: null, legs: [], branches: [], conversations: [conversation], activeConversationId: conversation.id }
}

export function newJourneyEvent(type: NarrativeEvent['type'], text: string, placeId?: string): NarrativeEvent {
  return { id: crypto.randomUUID(), type, createdAt: new Date().toISOString(), text, placeId }
}

export function useJourney() {
  const [selectedPlace, setSelectedPlace] = useState<Place | null>(null)
  const [personaId, setPersonaId] = useState(DEFAULT_PERSONA_ID)
  const [mapViewport, setMapViewport] = useState<MapViewport | null>(null)
  const [walkPosition, setWalkPosition] = useState<JourneyPosition | null>(null)
  const [walkedPath, setWalkedPath] = useState<Coordinates[]>([])
  const [messages, setMessages] = useState<ChatEntry[]>(starterEntries)
  const [destinationHistory, setDestinationHistory] = useState<Place[]>([])
  const [currentScene, setCurrentScene] = useState(1)
  const [sceneTag, setSceneTag] = useState<SceneTag | undefined>(undefined)
  const [scenePhotoId, setScenePhotoId] = useState<string | undefined>(undefined)
  const [storyClockOffsetMs, setStoryClockOffsetMs] = useState(0)
  const [narrativeEvents, setNarrativeEvents] = useState<NarrativeEvent[]>([])
  const [knownPeople, setKnownPeople] = useState<string[]>([])
  const [knownEntities, setKnownEntities] = useState<string[]>([])
  const [userFacts, setUserFacts] = useState<string[]>([])
  const [conversationSummary, setConversationSummary] = useState('')
  const [storyProgress, setStoryProgress] = useState<StoryProgress | null>(null)
  const [legs, setLegs] = useState<JourneyLeg[]>([])
  const [savedPlaces, setSavedPlaces] = useState<Place[]>([])
  const [branches, setBranches] = useState<StoryBranch[]>([])
  const [initialConversation] = useState(() => newConversation())
  const [conversations, setConversations] = useState<JourneyConversation[]>([initialConversation])
  const [activeConversationId, setActiveConversationId] = useState(initialConversation.id)
  const [summaryMessageCount, setSummaryMessageCount] = useState(0)
  const [journeyReady, setJourneyReady] = useState(false)
  const [journeyLoadState, setJourneyLoadState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [journeyLoadStage, setJourneyLoadStage] = useState<'storage' | 'restore'>('storage')
  const [journeyLoadError, setJourneyLoadError] = useState<Error | null>(null)
  const [journeyLoadAttempt, setJourneyLoadAttempt] = useState(0)

  function timeline(): JourneyTimeline {
    return { personaId, currentDestination: selectedPlace, mapViewport, position: walkPosition, destinationHistory, currentScene, sceneTag, scenePhotoId, storyClockOffsetMs, ...(walkedPath.length ? { walkedPath } : {}), messages, knownPeople, knownEntities, userFacts, narrativeEvents, conversationSummary, storyProgress, legs }
  }

  function checkpoint(): StoryCheckpoint {
    const { messages: _messages, storyProgress: _storyProgress, ...snapshot } = timeline()
    return snapshot
  }

  function currentConversation(): JourneyConversation {
    const id = activeConversationId || conversations[0]?.id || crypto.randomUUID()
    const previous = conversations.find((conversation) => conversation.id === id)
    return { id, title: conversationTitle(messages), createdAt: previous?.createdAt ?? new Date().toISOString(), messages, narrativeEvents, conversationSummary, storyProgress, branches }
  }

  function conversationList(): JourneyConversation[] {
    const active = currentConversation()
    return conversations.some((conversation) => conversation.id === active.id)
      ? conversations.map((conversation) => conversation.id === active.id ? active : conversation)
      : [...conversations, active]
  }

  function restoreConversation(conversation: JourneyConversation) {
    setMessages(conversation.messages)
    setNarrativeEvents(conversation.narrativeEvents)
    setConversationSummary(conversation.conversationSummary)
    setStoryProgress(conversation.storyProgress)
    setBranches(conversation.branches)
    setSummaryMessageCount(conversation.messages.length)
  }

  function restoreTimeline(snapshot: JourneyTimeline) {
    setPersonaId(snapshot.personaId ?? DEFAULT_PERSONA_ID)
    setSelectedPlace(snapshot.currentDestination)
    setMapViewport(snapshot.mapViewport ?? null)
    setWalkPosition(snapshot.position ?? null)
    setDestinationHistory(snapshot.destinationHistory)
    setCurrentScene(snapshot.currentScene)
    setSceneTag(snapshot.sceneTag)
    setScenePhotoId(snapshot.scenePhotoId)
    setStoryClockOffsetMs(snapshot.storyClockOffsetMs ?? 0)
    setWalkedPath(snapshot.walkedPath ?? [])
    setMessages(snapshot.messages)
    setNarrativeEvents(snapshot.narrativeEvents)
    setKnownPeople(snapshot.knownPeople)
    setKnownEntities(snapshot.knownEntities)
    setUserFacts(snapshot.userFacts)
    setConversationSummary(snapshot.conversationSummary ?? '')
    setStoryProgress(snapshot.storyProgress ?? null)
    setLegs(snapshot.legs ?? [])
    setSummaryMessageCount(snapshot.messages.length)
  }

  function restoreCheckpoint(snapshot: StoryCheckpoint) {
    setPersonaId(snapshot.personaId ?? DEFAULT_PERSONA_ID)
    setSelectedPlace(snapshot.currentDestination)
    setMapViewport(snapshot.mapViewport ?? null)
    setWalkPosition(snapshot.position ?? null)
    setDestinationHistory(snapshot.destinationHistory)
    setCurrentScene(snapshot.currentScene)
    setSceneTag(snapshot.sceneTag)
    setScenePhotoId(snapshot.scenePhotoId)
    setStoryClockOffsetMs(snapshot.storyClockOffsetMs ?? 0)
    setWalkedPath(snapshot.walkedPath ?? [])
    setNarrativeEvents(snapshot.narrativeEvents)
    setKnownPeople(snapshot.knownPeople)
    setKnownEntities(snapshot.knownEntities)
    setUserFacts(snapshot.userFacts)
    setConversationSummary(snapshot.conversationSummary ?? '')
    setLegs(snapshot.legs ?? [])
  }

  useEffect(() => {
    let active = true
    setJourneyLoadState('loading')
    setJourneyLoadStage('storage')
    setJourneyLoadError(null)
    void loadActiveJourney(() => {
      if (active) setJourneyLoadStage('restore')
    }).then((journey) => {
      if (!active) return
      const restored = journey ?? emptyJourney()
      setPersonaId(restored.personaId ?? DEFAULT_PERSONA_ID)
      setSelectedPlace(restored.currentDestination)
      setMapViewport(restored.mapViewport ?? null)
      setWalkPosition(restored.position ?? null)
      setWalkedPath(restored.walkedPath ?? [])
      setDestinationHistory(restored.destinationHistory)
      setCurrentScene(restored.currentScene)
      setSceneTag(restored.sceneTag)
      setScenePhotoId(restored.scenePhotoId)
      setStoryClockOffsetMs(restored.storyClockOffsetMs ?? 0)
      setKnownPeople(restored.knownPeople)
      setKnownEntities(restored.knownEntities)
      setUserFacts(restored.userFacts)
      setLegs(restored.legs ?? [])
      setSavedPlaces(restored.savedPlaces ?? [])
      const records = restored.conversations?.length ? restored.conversations : [{
        id: crypto.randomUUID(), title: conversationTitle(restored.messages), createdAt: new Date().toISOString(),
        messages: restored.messages.length ? restored.messages : starterEntries(), narrativeEvents: restored.narrativeEvents,
        conversationSummary: restored.conversationSummary ?? '', storyProgress: restored.storyProgress ?? null, branches: restored.branches ?? [],
      }]
      const activeConversation = records.find((conversation) => conversation.id === restored.activeConversationId) ?? records[0]
      setConversations(records)
      setActiveConversationId(activeConversation.id)
      restoreConversation(activeConversation)
      setJourneyReady(true)
      setJourneyLoadState('ready')
    }).catch((error: unknown) => {
      if (!active) return
      setJourneyLoadError(error instanceof Error ? error : new Error('Unknown local storage error'))
      setJourneyLoadState('error')
    })
    return () => { active = false }
  }, [journeyLoadAttempt])

  // Latest state for deferred and pagehide saves (snapshot() is the function declared below).
  const latestSnapshot = useRef<JourneyState | null>(null)
  latestSnapshot.current = journeyReady ? snapshot() : null
  const pendingSave = useRef<number | undefined>(undefined)

  function flushSave() {
    window.clearTimeout(pendingSave.current)
    pendingSave.current = undefined
    if (latestSnapshot.current) void saveActiveJourney(latestSnapshot.current)
  }

  // Discrete changes (destination, scene, memory, events, conversations) are saved at once, so a reload right after
  // choosing a place keeps it. The old single 400 ms debounce was pushed back by every map move and could be lost on reload.
  // The render where loading finishes is skipped: loading is not a change, and the stored record stays as it was.
  const skipDiscreteSave = useRef(true)
  useEffect(() => {
    if (!journeyReady) return
    if (skipDiscreteSave.current) { skipDiscreteSave.current = false; return }
    flushSave()
  }, [activeConversationId, branches, conversationSummary, conversations, currentScene, destinationHistory, journeyReady, knownEntities, knownPeople, legs, narrativeEvents, personaId, savedPlaces, scenePhotoId, sceneTag, selectedPlace, storyProgress, userFacts])

  // Streamed replies change `messages` per token and the map reports every move: debounce only those.
  const skipDebouncedSave = useRef(true)
  useEffect(() => {
    if (!journeyReady) return
    if (skipDebouncedSave.current) { skipDebouncedSave.current = false; return }
    window.clearTimeout(pendingSave.current)
    pendingSave.current = window.setTimeout(flushSave, 400)
  }, [journeyReady, mapViewport, messages, storyClockOffsetMs, walkPosition, walkedPath])

  // Do not lose a pending debounced save when the tab is hidden, closed or the hook unmounts.
  useEffect(() => {
    if (!journeyReady) return
    const flushPending = () => { if (pendingSave.current !== undefined) flushSave() }
    const onVisibility = () => { if (document.visibilityState === 'hidden') flushPending() }
    window.addEventListener('pagehide', flushPending)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', flushPending)
      document.removeEventListener('visibilitychange', onVisibility)
      flushPending()
    }
  }, [journeyReady])

  function applyJourney(journey: JourneyState) {
    setPersonaId(journey.personaId ?? DEFAULT_PERSONA_ID)
    setSelectedPlace(journey.currentDestination)
    setMapViewport(journey.mapViewport ?? null)
    setWalkPosition(journey.position ?? null)
    setWalkedPath(journey.walkedPath ?? [])
    setDestinationHistory(journey.destinationHistory)
    setCurrentScene(journey.currentScene)
    setSceneTag(journey.sceneTag)
    setScenePhotoId(journey.scenePhotoId)
    setStoryClockOffsetMs(journey.storyClockOffsetMs ?? 0)
    setKnownPeople(journey.knownPeople)
    setKnownEntities(journey.knownEntities)
    setUserFacts(journey.userFacts)
    setLegs(journey.legs ?? [])
    setSavedPlaces(journey.savedPlaces ?? [])
    const records = journey.conversations?.length ? journey.conversations : [{
      id: crypto.randomUUID(), title: conversationTitle(journey.messages), createdAt: new Date().toISOString(),
      messages: journey.messages, narrativeEvents: journey.narrativeEvents, conversationSummary: journey.conversationSummary ?? '',
      storyProgress: journey.storyProgress ?? null, branches: journey.branches ?? [],
    }]
    const active = records.find((conversation) => conversation.id === journey.activeConversationId) ?? records[0]
    setConversations(records)
    setActiveConversationId(active.id)
    restoreConversation(active)
  }

  function resetJourney() {
    const journey = emptyJourney()
    setPersonaId(DEFAULT_PERSONA_ID)
    setSelectedPlace(journey.currentDestination)
    setMapViewport(journey.mapViewport ?? null)
    setWalkPosition(null)
    setWalkedPath([])
    setDestinationHistory(journey.destinationHistory)
    setCurrentScene(journey.currentScene)
    setSceneTag(journey.sceneTag)
    setScenePhotoId(journey.scenePhotoId)
    setStoryClockOffsetMs(journey.storyClockOffsetMs ?? 0)
    setKnownPeople(journey.knownPeople)
    setKnownEntities(journey.knownEntities)
    setUserFacts(journey.userFacts)
    setLegs(journey.legs ?? [])
    setSavedPlaces([])
    setConversations(journey.conversations ?? [])
    setActiveConversationId(journey.activeConversationId ?? '')
    restoreConversation(journey.conversations?.[0] ?? newConversation())
    setSummaryMessageCount(0)
  }

  function retryJourneyLoad() {
    setJourneyLoadAttempt((attempt) => attempt + 1)
  }

  function continueWithoutSavedJourney() {
    applyJourney(emptyJourney())
    setJourneyReady(true)
    setJourneyLoadState('ready')
  }

  function snapshot(): JourneyState {
    return { id: 'active', ...timeline(), branches, conversations: conversationList(), activeConversationId: activeConversationId || conversations[0]?.id, savedPlaces }
  }

  function createConversation() {
    const conversation = newConversation()
    setConversations([...conversationList(), conversation])
    setActiveConversationId(conversation.id)
    restoreConversation(conversation)
  }

  function switchConversation(conversationId: string) {
    if (conversationId === activeConversationId) return
    const records = conversationList()
    const conversation = records.find((item) => item.id === conversationId)
    if (!conversation) return
    setConversations(records)
    setActiveConversationId(conversation.id)
    restoreConversation(conversation)
  }

  function deleteConversation(conversationId: string) {
    const records = conversationList()
    if (records.length <= 1 || !records.some((item) => item.id === conversationId)) return
    const remaining = records.filter((item) => item.id !== conversationId)
    setConversations(remaining)
    if (conversationId !== activeConversationId) return
    const next = [...remaining].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
    setActiveConversationId(next.id)
    restoreConversation(next)
  }

  function forkAt(messagesOnBranch: ChatEntry[], checkpointAtBranch: StoryCheckpoint, progress: StoryProgress) {
    const archived = timeline()
    const completeProgress = latestStoryStop(archived.messages)
    setBranches((current) => [...current, {
      id: crypto.randomUUID(),
      label: `Rewound timeline ${current.length + 1}`,
      createdAt: new Date().toISOString(),
      snapshot: { ...archived, storyProgress: completeProgress },
    }])
    restoreCheckpoint(checkpointAtBranch)
    setMessages(messagesOnBranch)
    setStoryProgress(progress)
    setSummaryMessageCount(messagesOnBranch.length)
  }

  function switchBranch(branchId: string) {
    const selected = branches.find((branch) => branch.id === branchId)
    if (!selected) return
    const current = timeline()
    const currentProgress = latestStoryStop(current.messages)
    setBranches((items) => [
      ...items.filter((branch) => branch.id !== branchId),
      { id: crypto.randomUUID(), label: 'Previous active timeline', createdAt: new Date().toISOString(), snapshot: { ...current, storyProgress: currentProgress } },
    ])
    restoreTimeline(selected.snapshot)
  }

  async function deleteJourney() {
    await deleteActiveJourney()
    resetJourney()
  }

  function appendArrival(text: string, type: NarrativeEvent['type'], placeId: string) {
    const arrivalEntry = { ...newEntry('event', text), placeId }
    setMessages((current) => current.length === 1 && current[0].text === STARTER_MESSAGE ? [arrivalEntry] : [...current, arrivalEntry])
    setNarrativeEvents((current) => [...current, newJourneyEvent(type, text, placeId)])
    setStoryProgress(null)
  }

  function appendLeg(leg: JourneyLeg) {
    setLegs((current) => [...current, leg])
  }

  /** Add a place to "Want to go", or remove it if it is already there. Newest first. */
  function toggleSavedPlace(place: Place) {
    setSavedPlaces((current) => current.some((item) => item.id === place.id)
      ? current.filter((item) => item.id !== place.id)
      : [place, ...current].slice(0, SAVED_PLACES_LIMIT))
  }

  return {
    selectedPlace, setSelectedPlace,
    personaId, setPersonaId,
    mapViewport, setMapViewport,
    messages, setMessages,
    destinationHistory, setDestinationHistory,
    currentScene, setCurrentScene,
    sceneTag, setSceneTag,
    scenePhotoId, setScenePhotoId,
    storyClockOffsetMs, setStoryClockOffsetMs,
    narrativeEvents, setNarrativeEvents,
    knownPeople, setKnownPeople,
    knownEntities, setKnownEntities,
    userFacts, setUserFacts,
    conversationSummary, setConversationSummary,
    summaryMessageCount, setSummaryMessageCount,
    journeyReady,
    journeyLoadState,
    journeyLoadStage,
    journeyLoadError,
    retryJourneyLoad,
    continueWithoutSavedJourney,
    storyProgress,
    setStoryProgress,
    legs,
    branches,
    conversations: conversationList(),
    activeConversationId: activeConversationId || conversations[0]?.id,
    createConversation,
    switchConversation,
    deleteConversation,
    checkpoint,
    forkAt,
    switchBranch,
    applyJourney,
    resetJourney,
    snapshot,
    deleteJourney,
    appendArrival,
    appendLeg,
    savedPlaces,
    toggleSavedPlace,
    walkPosition,
    setWalkPosition,
    walkedPath,
    setWalkedPath,
  }
}
