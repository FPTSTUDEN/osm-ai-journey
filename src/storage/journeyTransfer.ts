import type { Coordinates, JourneyConversation, JourneyLeg, JourneyState, JourneyTimeline, Place, StoryBranch, StoryProgress } from '../types/domain'
import { DEFAULT_PERSONA_ID } from '../providers/config'
import { normalizeStoryClockOffset } from '../providers/storyClock'
import { normalizeMessages } from './messages'

export function isPlace(value: unknown): value is Place {
  if (!value || typeof value !== 'object') return false
  const place = value as Partial<Place>
  return typeof place.id === 'string'
    && typeof place.name === 'string'
    && Array.isArray(place.coordinates)
    && place.coordinates.length === 2
    && place.coordinates.every((coordinate) => typeof coordinate === 'number' && Number.isFinite(coordinate))
    && (place.source === 'map' || place.source === 'online')
}

export function isCoordinatesPath(value: unknown): value is Coordinates[] {
  return Array.isArray(value) && value.every((point) => Array.isArray(point)
    && point.length === 2
    && typeof point[0] === 'number' && Number.isFinite(point[0]) && point[0] >= -180 && point[0] <= 180
    && typeof point[1] === 'number' && Number.isFinite(point[1]) && point[1] >= -90 && point[1] <= 90)
}

function parseWalkedPath(value: unknown): Coordinates[] | undefined {
  if (value === undefined) return undefined
  if (!isCoordinatesPath(value)) throw new Error('Journey file has an invalid walked path')
  return value
}

function parseLegs(value: unknown): JourneyLeg[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new Error('Journey file has invalid legs')
  return value.map((item) => {
    if (!item || typeof item !== 'object') throw new Error('Journey file has an invalid leg')
    const leg = item as Partial<JourneyLeg>
    if (typeof leg.id !== 'string' || !isPlace(leg.to) || typeof leg.routed !== 'boolean' || typeof leg.createdAt !== 'string') throw new Error('Journey file has an invalid leg')
    if (leg.from !== null && !isPlace(leg.from)) throw new Error('Journey file has an invalid leg origin')
    return {
      id: leg.id,
      from: leg.from ?? null,
      to: leg.to,
      routed: leg.routed,
      geometry: Array.isArray(leg.geometry) ? leg.geometry as JourneyLeg['geometry'] : undefined,
      distanceMeters: typeof leg.distanceMeters === 'number' ? leg.distanceMeters : undefined,
      durationSeconds: typeof leg.durationSeconds === 'number' ? leg.durationSeconds : undefined,
      createdAt: leg.createdAt,
    }
  })
}

function parseTimeline(value: unknown): JourneyTimeline {
  if (!value || typeof value !== 'object') throw new Error('Journey branch has invalid timeline')
  const timeline = value as Partial<JourneyTimeline>
  const messages = normalizeMessages(timeline.messages)
  if (!isPlace(timeline.currentDestination) && timeline.currentDestination !== null) throw new Error('Journey branch has invalid destination')
  if (!Array.isArray(timeline.destinationHistory) || !timeline.destinationHistory.every(isPlace)) throw new Error('Journey branch has invalid destination history')
  if (typeof timeline.currentScene !== 'number' || !Number.isInteger(timeline.currentScene) || timeline.currentScene < 1) throw new Error('Journey branch has invalid scene')
  if (!messages || !Array.isArray(timeline.knownPeople) || !timeline.knownPeople.every((item) => typeof item === 'string')) throw new Error('Journey branch has invalid messages or people')
  if (!Array.isArray(timeline.knownEntities) || !timeline.knownEntities.every((item) => typeof item === 'string')) throw new Error('Journey branch has invalid entities')
  if (!Array.isArray(timeline.userFacts) || !timeline.userFacts.every((item) => typeof item === 'string')) throw new Error('Journey branch has invalid facts')
  if (!Array.isArray(timeline.narrativeEvents) || !timeline.narrativeEvents.every((item) => item && typeof item === 'object')) throw new Error('Journey branch has invalid events')
  const progress = timeline.storyProgress as Partial<StoryProgress> | null | undefined
  const progressEntry = progress && messages.find((entry) => entry.id === progress.entryId && entry.role === 'assistant')
  const blockCount = progressEntry?.storyTurn?.blocks.length ?? (progressEntry ? 1 : 0)
  const storyProgress = progressEntry && typeof progress?.blockIndex === 'number' && Number.isInteger(progress.blockIndex) && progress.blockIndex >= 0 && progress.blockIndex < blockCount
    ? { entryId: progress.entryId!, blockIndex: progress.blockIndex }
    : null
  return {
    personaId: typeof timeline.personaId === 'string' ? timeline.personaId : DEFAULT_PERSONA_ID,
    currentDestination: timeline.currentDestination ?? null,
    mapViewport: timeline.mapViewport ?? null,
    destinationHistory: timeline.destinationHistory,
    currentScene: timeline.currentScene,
    ...(timeline.sceneTag !== undefined ? { sceneTag: timeline.sceneTag } : {}),
    ...(typeof timeline.scenePhotoId === 'string' ? { scenePhotoId: timeline.scenePhotoId } : {}),
    ...(timeline.storyClockOffsetMs !== undefined ? { storyClockOffsetMs: normalizeStoryClockOffset(timeline.storyClockOffsetMs) } : {}),
    ...(timeline.walkedPath !== undefined ? { walkedPath: parseWalkedPath(timeline.walkedPath) } : {}),
    messages,
    knownPeople: timeline.knownPeople,
    knownEntities: timeline.knownEntities,
    userFacts: timeline.userFacts,
    narrativeEvents: timeline.narrativeEvents,
    conversationSummary: typeof timeline.conversationSummary === 'string' ? timeline.conversationSummary : '',
    storyProgress,
    legs: parseLegs(timeline.legs),
    ...(timeline.position !== undefined ? { position: timeline.position } : {}),
  }
}

function parseBranches(value: unknown): StoryBranch[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new Error('Journey file has invalid branches')
  return value.map((item) => {
    if (!item || typeof item !== 'object') throw new Error('Journey file has an invalid branch')
    const branch = item as Partial<StoryBranch>
    if (typeof branch.id !== 'string' || typeof branch.label !== 'string' || typeof branch.createdAt !== 'string') throw new Error('Journey file has an invalid branch')
    return { id: branch.id, label: branch.label, createdAt: branch.createdAt, snapshot: parseTimeline(branch.snapshot) }
  })
}

function parseConversations(value: unknown): JourneyConversation[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.length === 0) throw new Error('Journey file has invalid conversations')
  const conversations = value.map((item) => {
    if (!item || typeof item !== 'object') throw new Error('Journey file has an invalid conversation')
    const conversation = item as Partial<JourneyConversation>
    const messages = normalizeMessages(conversation.messages)
    if (typeof conversation.id !== 'string' || typeof conversation.createdAt !== 'string' || !messages
      || !Array.isArray(conversation.narrativeEvents) || !conversation.narrativeEvents.every((event) => event && typeof event === 'object')) {
      throw new Error('Journey file has an invalid conversation')
    }
    const progress = conversation.storyProgress as Partial<StoryProgress> | null | undefined
    const progressEntry = progress && messages.find((entry) => entry.id === progress.entryId && entry.role === 'assistant')
    const blockCount = progressEntry?.storyTurn?.blocks.length ?? (progressEntry ? 1 : 0)
    const storyProgress = progressEntry && typeof progress?.blockIndex === 'number' && Number.isInteger(progress.blockIndex) && progress.blockIndex >= 0 && progress.blockIndex < blockCount
      ? { entryId: progress.entryId!, blockIndex: progress.blockIndex }
      : null
    const firstMessage = messages.find((entry) => entry.role === 'user')?.text.trim()
    const title = firstMessage ? (firstMessage.length > 42 ? `${firstMessage.slice(0, 39).trimEnd()}…` : firstMessage) : 'New conversation'
    return {
      id: conversation.id,
      title,
      createdAt: conversation.createdAt,
      messages,
      narrativeEvents: conversation.narrativeEvents,
      conversationSummary: typeof conversation.conversationSummary === 'string' ? conversation.conversationSummary : '',
      storyProgress,
      branches: parseBranches(conversation.branches),
    }
  })
  if (new Set(conversations.map((conversation) => conversation.id)).size !== conversations.length) throw new Error('Journey file has duplicate conversation IDs')
  return conversations
}

export const SAVED_PLACES_LIMIT = 200

/** Keeps valid, unique places; anything else in the list is dropped rather than failing the whole journey. */
export function normalizeSavedPlaces(value: unknown): Place[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  return value.filter((place): place is Place => isPlace(place) && !seen.has(place.id) && Boolean(seen.add(place.id))).slice(0, SAVED_PLACES_LIMIT)
}

export function parseJourneyJson(value: unknown): JourneyState {
  if (!value || typeof value !== 'object') throw new Error('Journey file must contain a JSON object')
  const journey = value as Partial<JourneyState>
  if (journey.id !== 'active') throw new Error('Journey file has an invalid id')
  if (!isPlace(journey.currentDestination) && journey.currentDestination !== null) throw new Error('Journey file has an invalid current destination')
  if (!Array.isArray(journey.destinationHistory) || !journey.destinationHistory.every(isPlace)) throw new Error('Journey file has invalid destination history')
  if (typeof journey.currentScene !== 'number' || !Number.isInteger(journey.currentScene) || journey.currentScene < 1) throw new Error('Journey file has an invalid scene')
  const messages = normalizeMessages(journey.messages)
  if (!messages) throw new Error('Journey file has invalid messages')
  if (!Array.isArray(journey.knownPeople) || !journey.knownPeople.every((item) => typeof item === 'string')) throw new Error('Journey file has invalid people')
  if (!Array.isArray(journey.knownEntities) || !journey.knownEntities.every((item) => typeof item === 'string')) throw new Error('Journey file has invalid entities')
  if (!Array.isArray(journey.userFacts) || !journey.userFacts.every((item) => typeof item === 'string')) throw new Error('Journey file has invalid facts')
  if (!Array.isArray(journey.narrativeEvents) || !journey.narrativeEvents.every((item) => item && typeof item === 'object')) throw new Error('Journey file has invalid events')
  const conversations = parseConversations(journey.conversations)
  const savedPlaces = normalizeSavedPlaces(journey.savedPlaces)
  if (conversations && typeof journey.activeConversationId === 'string' && !conversations.some((conversation) => conversation.id === journey.activeConversationId)) {
    throw new Error('Journey file has an invalid active conversation')
  }
  return {
    id: 'active',
    personaId: typeof journey.personaId === 'string' ? journey.personaId : DEFAULT_PERSONA_ID,
    currentDestination: journey.currentDestination ?? null,
    mapViewport: journey.mapViewport ?? null,
    destinationHistory: journey.destinationHistory,
    currentScene: journey.currentScene,
    ...(journey.sceneTag !== undefined ? { sceneTag: journey.sceneTag } : {}),
    ...(typeof journey.scenePhotoId === 'string' ? { scenePhotoId: journey.scenePhotoId } : {}),
    ...(journey.storyClockOffsetMs !== undefined ? { storyClockOffsetMs: normalizeStoryClockOffset(journey.storyClockOffsetMs) } : {}),
    ...(journey.walkedPath !== undefined ? { walkedPath: parseWalkedPath(journey.walkedPath) } : {}),
    messages,
    knownPeople: journey.knownPeople,
    knownEntities: journey.knownEntities,
    userFacts: journey.userFacts,
    narrativeEvents: journey.narrativeEvents,
    conversationSummary: typeof journey.conversationSummary === 'string' ? journey.conversationSummary : '',
    storyProgress: parseTimeline({ ...journey, storyProgress: journey.storyProgress }).storyProgress ?? null,
    legs: parseLegs(journey.legs),
    branches: parseBranches(journey.branches),
    ...(journey.position !== undefined ? { position: journey.position } : {}),
    // Left out when empty so files from before this field round-trip unchanged.
    ...(savedPlaces.length ? { savedPlaces } : {}),
    ...(conversations ? { conversations, activeConversationId: journey.activeConversationId ?? conversations[0].id } : {}),
  }
}

export function journeyJson(journey: JourneyState): string {
  return JSON.stringify(journey, null, 2)
}
