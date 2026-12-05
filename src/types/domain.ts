import type { MapLookChoices } from '../providers/mapLook'
import type { MapStyleChoices } from '../providers/mapStyle'

export type Coordinates = [number, number]

export type MapViewport = {
  center: Coordinates
  zoom: number
}

export type WalkingRoute = {
  coordinates: Coordinates[]
  distanceMeters: number
  durationSeconds: number
  provider: 'osrm'
}

export type Place = {
  id: string
  name: string
  /** OpenMapTiles `name:en` and `name_int`, retained for map label controls. */
  englishName?: string
  internationalName?: string
  category?: string
  /** OSM tag value when `category` is a broader class, e.g. category `shop`, subcategory `mall` (OpenMapTiles `subclass`). */
  subcategory?: string
  osmType?: string
  osmId?: string
  wikidataId?: string
  /** Resolved locality for city-scoped scene searches. */
  city?: string
  wikipediaTitle?: string
  openingHours?: string
  description?: string
  coordinates: Coordinates
  source: 'map' | 'online'
}

export type PlacePhoto = {
  id: string
  title: string
  description?: string
  author?: string
  publishedAt?: string
  license?: string
  licenseUrl?: string
  attributionRequired?: boolean
  imageUrl: string
  sceneUrl?: string
  thumbnailUrl: string
  sourceUrl: string
  source: 'wikimedia-commons'
  distanceMeters?: number
  photoCoordinates?: Coordinates
  /** Commons categories without the "Category:" prefix, used for scene chips. */
  categories?: string[]
}

export type StoryPresentationMode = 'novel' | 'visual-novel' | 'chat'
export type MotionPreference = 'on' | 'auto' | 'off'
export type NarrationMode = 'ai' | 'simple'
/** `set-scene` records a scene the user picked (a card, a chip on the photo or a search result). It asks for no reply. */
export type JourneyActionType = 'step-in' | 'step-out' | 'look-around' | 'sit-down' | 'stand-up' | 'walk' | 'wait' | 'set-scene' | 'narration'

export type SceneSetting = string
export type SceneTime = 'dawn' | 'sunrise' | 'day' | 'sunset' | 'dusk' | 'night'
export type SceneWeather = 'clear' | 'rain' | 'snow'
export type SceneSeason = 'spring' | 'summer' | 'autumn' | 'winter'

export type SceneTag = {
  setting?: SceneSetting
  subject?: string
  time?: SceneTime
  weather?: SceneWeather
  season?: SceneSeason
  detail?: string[]
  /** Values the user or an action asked for. Photos must show these; the other values are preferences. */
  pinned?: string[]
  /** The place this scene belongs to; a new place starts a new scene, a restored one keeps it. */
  placeId?: string
  /** Free words from "Describe a scene" that matched no list word; shown as "Custom: …". */
  custom?: string
}

export type SceneChanges = 'automatic' | 'ask-me' | 'only-when-i-choose'

export type PersonaSpriteId = string

export type PersonaProfile = {
  id: string
  name: string
  instructions: string
  spriteId: PersonaSpriteId
  color?: string
}

export type UserSettings = {
  storyPresentationMode?: StoryPresentationMode
  narrationMode?: NarrationMode
  /** Walking speed multiplier: "stroll" (10×), "normal" (20×, the default) or "brisk" (40×). */
  walkingSpeed?: 'stroll' | 'normal' | 'brisk'
  motionPreference?: MotionPreference
  /** Map column width in px set with the divider; undefined uses the layout default. */
  mapPanelWidth?: number
  /** Map effects the user switched on or off explicitly; the rest use their defaults (see providers/mapLook.ts). */
  mapLook?: MapLookChoices
  /** Explicit map-style choices; unset values resolve to defaults and stay out of journey files. */
  mapStyle?: MapStyleChoices
  personaProfiles?: PersonaProfile[]
  llmProvider: 'ollama' | 'openai' | 'lmstudio' | 'vllm' | 'custom'
  llmBaseUrl: string
  llmModel: string
  llmApiKey: string
  personaName: string
  personaInstructions: string
  onlineGeocoder: 'nominatim' | 'photon'
  calculateWalkingRoutes: boolean
  routingBaseUrl: string
  liveDataEnabled: boolean
  weatherBaseUrl: string
  overpassApiUrl: string
  companionImage: boolean
  /** How automatic scene sources change the photo: "automatic", "ask-me" (the default) or "only-when-i-choose". */
  sceneChanges?: SceneChanges
}

export type NarrativeEvent = {
  id: string
  type: 'destination-transition' | 'routed-transition' | 'unrouted-transition' | 'message'
  createdAt: string
  text: string
  placeId?: string
}

export type StoryBlock =
  | { id: string; type: 'prose' | 'narration' | 'scene'; text: string }
  | { id: string; type: 'dialogue'; speaker: string; text: string }

export type StoryTurn = {
  format: 'structured' | 'plain-text'
  blocks: StoryBlock[]
  /** A kind of nearby place the companion suggests, as a `PLACE_FILTERS` id. The map highlights real places of that kind. */
  highlight?: string
  /** Optional, validated scene idea. It is a suggestion only; the traveller still chooses the scene. */
  sceneSuggestion?: SceneTag
}

export type StoryProgress = { entryId: string; blockIndex: number }

export type JourneyLeg = {
  id: string
  from: Place | null
  to: Place
  routed: boolean
  /** Undefined when the transition did not use a walking route. */
  geometry?: Coordinates[]
  distanceMeters?: number
  durationSeconds?: number
  createdAt: string
}

export type JourneyPosition = { coordinates: Coordinates; bearing: number; streetName: string }

export type JourneyTimeline = {
  personaId?: string
  currentDestination: Place | null
  mapViewport?: MapViewport | null
  position?: JourneyPosition | null
  destinationHistory: Place[]
  currentScene: number
  sceneTag?: SceneTag
  scenePhotoId?: string
  /** Elapsed story time from the device clock, shared by walking and explicit waits. */
  storyClockOffsetMs?: number
  /** Unfinished walked geometry, retained until a visit turns it into a journey leg. */
  walkedPath?: Coordinates[]
  messages: ChatEntry[]
  knownPeople: string[]
  knownEntities: string[]
  userFacts: string[]
  narrativeEvents: NarrativeEvent[]
  conversationSummary?: string
  storyProgress?: StoryProgress | null
  legs?: JourneyLeg[]
}

export type StoryCheckpoint = Omit<JourneyTimeline, 'messages' | 'storyProgress'>

export type StoryBranch = {
  id: string
  label: string
  createdAt: string
  snapshot: JourneyTimeline
}

/** Who wrote an assistant entry, recorded when it was created so switching persona later keeps the original speaker. */
export type EntryPersona = {
  id: string
  /** Name at the time of writing; shown if the persona has since been deleted. */
  name: string
  spriteId?: PersonaSpriteId
}

export type ChatEntry = {
  id: string
  /** `event` entries are app-generated narration; `action` entries record traveller actions. */
  role: 'user' | 'assistant' | 'event' | 'action'
  text: string
  actionType?: JourneyActionType
  placeId?: string
  storyTurn?: StoryTurn
  checkpoint?: StoryCheckpoint
  /** Assistant entries only. Missing on entries saved before this field existed: those fall back to the active persona. */
  persona?: EntryPersona
  createdAt: string
}

export type JourneyConversation = {
  id: string
  title: string
  createdAt: string
  messages: ChatEntry[]
  narrativeEvents: NarrativeEvent[]
  conversationSummary: string
  storyProgress: StoryProgress | null
  branches: StoryBranch[]
}

export type JourneyState = JourneyTimeline & {
  id: 'active'
  branches?: StoryBranch[]
  conversations?: JourneyConversation[]
  activeConversationId?: string
  /** "Want to go" places. Journey-wide: not part of timelines or checkpoints, so rewinding the story keeps them. */
  savedPlaces?: Place[]
}
