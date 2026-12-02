import type { JourneyActionType, SceneSeason, SceneSetting, SceneTag, SceneTime, SceneWeather } from '../types/domain'

export type SceneVocabulary = {
  settings: SceneSetting[]
  details: string[]
}

export type SceneContext = {
  /** Current time phase at the place (from sunrise and sunset), plus sunrise or sunset when it is close. */
  time: SceneTime
  weather?: SceneWeather
  season?: SceneSeason
}

/**
 * Fixed word lists per tag value. They are matched as whole words or phrases, both in the user's latest message
 * and in photo titles, descriptions and Commons categories.
 */
export const SCENE_KEYWORDS: Record<string, string[]> = {
  outside: ['outside', 'outdoors', 'exterior', 'facade', 'façade'],
  inside: ['inside', 'indoors', 'interior', 'step in', 'go in', 'going in'],
  terrace: ['terrace', 'outdoor seating', 'sidewalk cafe', 'patio'],
  entrance: ['entrance', 'gate', 'portal', 'doorway'],
  'square outside': ['square', 'piazza', 'plaza'],
  path: ['path', 'walkway', 'footpath', 'alley'],
  lawn: ['lawn', 'grass', 'meadow'],
  stalls: ['stall', 'stalls'],
  platform: ['platform', 'platforms'],
  hall: ['hall', 'concourse', 'lobby'],
  view: ['view', 'panorama', 'skyline', 'overlook', 'rooftop'],
  street: ['street', 'road', 'avenue', 'boulevard'],
  dawn: ['dawn', 'daybreak', 'early morning'],
  sunrise: ['sunrise', 'sun rise', 'sun coming up'],
  sunset: ['sunset', 'sundown', 'golden hour'],
  dusk: ['dusk', 'twilight', 'evening'],
  night: ['night', 'tonight', 'after dark', 'at night', 'nighttime', 'illuminated', 'by night'],
  rain: ['rain', 'rainy', 'raining', 'shower', 'wet'],
  snow: ['snow', 'snowy', 'snowing'],
  spring: ['spring', 'blossom', 'blossoms'],
  summer: ['summer'],
  autumn: ['autumn', 'fall foliage'],
  winter: ['winter'],
  coffee: ['coffee', 'espresso', 'cappuccino'],
  pastry: ['pastry', 'pastries', 'cake', 'cakes', 'croissant'],
  counter: ['counter'],
  'window seat': ['window seat', 'by the window'],
  dish: ['dish', 'meal', 'plate'],
  'dining room': ['dining room'],
  kitchen: ['kitchen'],
  drinks: ['drinks', 'cocktail', 'cocktails', 'beer', 'wine'],
  'bar counter': ['bar counter'],
  gallery: ['gallery', 'exhibition'],
  sculpture: ['sculpture', 'sculptures', 'statue', 'statues'],
  nave: ['nave'],
  'stained glass': ['stained glass'],
  organ: ['organ'],
  trains: ['train', 'trains'],
  'departures board': ['departures board', 'departure board'],
  produce: ['produce', 'vegetables', 'fruit'],
  flowers: ['flowers', 'flower'],
  fountain: ['fountain', 'fountains'],
  bench: ['bench', 'benches'],
  trees: ['trees', 'tree'],
  pond: ['pond'],
}

export const SETTING_VALUES = ['outside', 'inside', 'terrace', 'entrance', 'square outside', 'path', 'lawn', 'stalls', 'platform', 'hall', 'view', 'street'] as const
export const TIME_VALUES: SceneTime[] = ['dawn', 'sunrise', 'day', 'sunset', 'dusk', 'night']
export const WEATHER_VALUES: SceneWeather[] = ['clear', 'rain', 'snow']
export const SEASON_VALUES: SceneSeason[] = ['spring', 'summer', 'autumn', 'winter']

/** Accept only fixed-list fields from a model response; user-only metadata never comes from the model. */
export function normalizeSceneSuggestion(value: unknown): SceneTag | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const input = value as Record<string, unknown>
  const allowedKeys = new Set(['setting', 'time', 'weather', 'season', 'detail'])
  if (Object.keys(input).some((key) => !allowedKeys.has(key))) return undefined

  const tag: SceneTag = {}
  if (input.setting !== undefined) {
    if (typeof input.setting !== 'string' || !(SETTING_VALUES as readonly string[]).includes(input.setting)) return undefined
    tag.setting = input.setting
  }
  if (input.time !== undefined) {
    if (typeof input.time !== 'string' || !(TIME_VALUES as string[]).includes(input.time)) return undefined
    tag.time = input.time as SceneTime
  }
  if (input.weather !== undefined) {
    if (typeof input.weather !== 'string' || !(WEATHER_VALUES as string[]).includes(input.weather)) return undefined
    tag.weather = input.weather as SceneWeather
  }
  if (input.season !== undefined) {
    if (typeof input.season !== 'string' || !(SEASON_VALUES as string[]).includes(input.season)) return undefined
    tag.season = input.season as SceneSeason
  }
  if (input.detail !== undefined) {
    if (!Array.isArray(input.detail) || input.detail.length > 2
      || !input.detail.every((detail) => typeof detail === 'string'
        && Object.hasOwn(SCENE_KEYWORDS, detail)
        && kindOfValue(detail) === 'detail')) return undefined
    if (input.detail.length) tag.detail = [...new Set(input.detail as string[])]
  }
  return tagValues(tag).length ? tag : undefined
}

/** Settings that describe being indoors. */
const INDOOR_SETTINGS = new Set<string>(['inside', 'hall'])

/** Vocabulary per place type: the settings it can offer and the detail words. */
export const PLACE_VOCABULARY: Record<string, SceneVocabulary> = {
  cafe: { settings: ['inside', 'terrace'], details: ['coffee', 'pastry', 'counter', 'window seat'] },
  restaurant: { settings: ['inside', 'terrace'], details: ['dish', 'dining room', 'kitchen'] },
  bar: { settings: ['inside', 'terrace'], details: ['drinks', 'bar counter'] },
  pub: { settings: ['inside', 'terrace'], details: ['drinks', 'bar counter'] },
  'fast food': { settings: ['inside', 'terrace'], details: ['counter'] },
  'food court': { settings: ['inside', 'terrace'], details: ['counter'] },
  museum: { settings: ['inside', 'entrance'], details: ['gallery', 'sculpture'] },
  gallery: { settings: ['inside', 'entrance'], details: ['gallery', 'sculpture'] },
  library: { settings: ['inside', 'entrance'], details: ['hall'] },
  theatre: { settings: ['inside', 'entrance'], details: ['hall'] },
  cinema: { settings: ['inside', 'entrance'], details: [] },
  church: { settings: ['inside', 'square outside'], details: ['nave', 'stained glass', 'organ'] },
  cathedral: { settings: ['inside', 'square outside'], details: ['nave', 'stained glass', 'organ'] },
  mosque: { settings: ['inside', 'square outside'], details: [] },
  temple: { settings: ['inside', 'square outside'], details: [] },
  synagogue: { settings: ['inside', 'square outside'], details: [] },
  shop: { settings: ['inside', 'entrance'], details: [] },
  mall: { settings: ['inside', 'entrance'], details: [] },
  market: { settings: ['stalls', 'inside'], details: ['produce', 'flowers'] },
  marketplace: { settings: ['stalls', 'inside'], details: ['produce', 'flowers'] },
  station: { settings: ['platform', 'hall'], details: ['trains', 'departures board'] },
  'railway station': { settings: ['platform', 'hall'], details: ['trains', 'departures board'] },
  park: { settings: ['path', 'lawn'], details: ['fountain', 'bench', 'trees', 'pond'] },
  garden: { settings: ['path', 'lawn'], details: ['fountain', 'bench', 'trees', 'pond'] },
  square: { settings: ['square outside', 'street'], details: ['fountain', 'bench', 'trees'] },
  fountain: { settings: ['outside', 'square outside'], details: ['fountain', 'sculpture'] },
  monument: { settings: ['outside', 'view'], details: ['sculpture'] },
  memorial: { settings: ['outside', 'view'], details: ['sculpture'] },
  viewpoint: { settings: ['outside', 'view'], details: [] },
  bridge: { settings: ['outside', 'view'], details: [] },
}

const DEFAULT_VOCABULARY: SceneVocabulary = { settings: ['outside', 'street', 'view'], details: [] }

/** Place types where Sit down means a seat outdoors rather than a table. */
const OUTDOOR_SEATING = new Set(['park', 'garden', 'square', 'fountain'])

/** Commons category words mapped to vocabulary detail words. Categories that match no word here are ignored. */
export const CATEGORY_TO_DETAIL: Record<string, string> = {
  fountains: 'fountain',
  fountain: 'fountain',
  benches: 'bench',
  sculptures: 'sculpture',
  statues: 'sculpture',
  'stained glass': 'stained glass',
  'stained glass windows': 'stained glass',
  'pipe organs': 'organ',
  organs: 'organ',
  naves: 'nave',
  'coffee cups': 'coffee',
  coffee: 'coffee',
  pastries: 'pastry',
  trains: 'trains',
  'railway platforms': 'trains',
  flowers: 'flowers',
  ponds: 'pond',
  trees: 'trees',
}

function placeTypes(place: { category?: string; subcategory?: string }) {
  return [place.subcategory, place.category]
    .filter((value): value is string => Boolean(value))
    .map((value) => value.toLocaleLowerCase().replace(/_/g, ' '))
}

export function vocabularyForPlace(place: { category?: string; subcategory?: string }): SceneVocabulary {
  for (const type of placeTypes(place)) if (PLACE_VOCABULARY[type]) return PLACE_VOCABULARY[type]
  return DEFAULT_VOCABULARY
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const wordPatterns = new Map<string, RegExp>()

/** Whole-word, case-insensitive match: "day" does not match "today", "fall" does not match "waterfall". */
export function matchesPhrase(text: string, phrase: string): boolean {
  let pattern = wordPatterns.get(phrase)
  if (!pattern) {
    pattern = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(phrase.toLocaleLowerCase())}($|[^\\p{L}\\p{N}])`, 'u')
    wordPatterns.set(phrase, pattern)
  }
  return pattern.test(text.toLocaleLowerCase())
}

export function matchesValue(text: string, value: string): boolean {
  return (SCENE_KEYWORDS[value] ?? [value]).some((phrase) => matchesPhrase(text, phrase))
}

export type ChipKind = 'setting' | 'time' | 'weather' | 'season' | 'detail'

export function kindOfValue(value: string): ChipKind {
  if ((SETTING_VALUES as readonly string[]).includes(value)) return 'setting'
  if ((TIME_VALUES as string[]).includes(value)) return 'time'
  if ((WEATHER_VALUES as string[]).includes(value)) return 'weather'
  if ((SEASON_VALUES as string[]).includes(value)) return 'season'
  return 'detail'
}

/** Set one value on a tag. Time, weather, season and setting replace the previous value; details add up to two. */
export function withValue(tag: SceneTag | undefined, value: string): SceneTag {
  const next: SceneTag = { ...(tag ?? {}) }
  const kind = kindOfValue(value)
  if (kind === 'setting') next.setting = value
  else if (kind === 'time') next.time = value as SceneTime
  else if (kind === 'weather') next.weather = value as SceneWeather
  else if (kind === 'season') next.season = value as SceneSeason
  else next.detail = [...(next.detail ?? []).filter((detail) => detail !== value), value].slice(-2)
  return next
}

export function withoutValue(tag: SceneTag | undefined, value: string): SceneTag {
  const next: SceneTag = { ...(tag ?? {}) }
  const kind = kindOfValue(value)
  if (kind === 'setting' && next.setting === value) delete next.setting
  else if (kind === 'time' && next.time === value) delete next.time
  else if (kind === 'weather' && next.weather === value) delete next.weather
  else if (kind === 'season' && next.season === value) delete next.season
  else if (kind === 'detail') {
    const detail = (next.detail ?? []).filter((item) => item !== value)
    if (detail.length) next.detail = detail
    else delete next.detail
  }
  return next
}

export function tagHasValue(tag: SceneTag | undefined, value: string): boolean {
  if (!tag) return false
  return tag.setting === value || tag.time === value || tag.weather === value || tag.season === value || Boolean(tag.detail?.includes(value))
}

/** The values a tag asks for, in a stable order: setting, time, weather, season, details. */
export function tagValues(tag: SceneTag | undefined): string[] {
  if (!tag) return []
  return [tag.setting, tag.time, tag.weather, tag.season, ...(tag.detail ?? [])].filter((value): value is string => Boolean(value))
}

/** Extract scene values from the user's latest message, using the fixed word lists and whole-word matching. */
export function tagFromKeywords(message: string): SceneTag {
  let tag: SceneTag = {}
  for (const value of Object.keys(SCENE_KEYWORDS)) {
    if (matchesValue(message, value)) tag = withValue(tag, value)
  }
  return tag
}

/** The scene on arrival: outside the place, at the current time, weather and season. */
export function tagFromPlaceFacts(place: { category?: string; subcategory?: string }, context: SceneContext): SceneTag {
  const subject = placeTypes(place)[0]
  return {
    setting: 'outside',
    ...(subject ? { subject } : {}),
    time: context.time,
    ...(context.weather ? { weather: context.weather } : {}),
    ...(context.season ? { season: context.season } : {}),
  }
}

/**
 * Candidate scenes for a Do action, best first. The caller uses the first one that has a matching photo and
 * otherwise keeps the current photo, so an action never jumps to an unrelated picture.
 */
export function tagsForAction(type: JourneyActionType, place: { category?: string; subcategory?: string } | null, current: SceneTag | undefined): SceneTag[] {
  const base: SceneTag = { ...(current ?? {}) }
  delete base.detail
  if (type === 'step-in') return [{ ...base, setting: 'inside' }]
  if (type === 'step-out' || type === 'look-around') return [{ ...base, setting: 'outside' }]
  if (type === 'sit-down') {
    const outdoor = place && placeTypes(place).some((value) => OUTDOOR_SEATING.has(value))
    if (outdoor) return [{ ...base, setting: 'outside', detail: ['bench'] }, { ...base, setting: 'outside' }]
    return [{ ...base, setting: 'terrace' }, { ...base, setting: 'inside', detail: ['window seat'] }, { ...base, setting: 'inside' }]
  }
  return []
}

/** Merge tags, with earlier (higher-priority) sources winning on conflict. */
export function mergeTags(...tags: SceneTag[]): SceneTag {
  const merged: SceneTag = {}
  for (const tag of tags) {
    if (tag.setting && !merged.setting) merged.setting = tag.setting
    if (tag.subject && !merged.subject) merged.subject = tag.subject
    if (tag.time && !merged.time) merged.time = tag.time
    if (tag.weather && !merged.weather) merged.weather = tag.weather
    if (tag.season && !merged.season) merged.season = tag.season
    for (const detail of tag.detail ?? []) {
      if (!merged.detail?.includes(detail)) merged.detail = [...(merged.detail ?? []), detail]
    }
  }
  return merged
}

const VALUE_LABELS: Record<string, string> = {
  'square outside': 'Square',
  'window seat': 'Window seat',
  'stained glass': 'Stained glass',
  'bar counter': 'Bar counter',
  'dining room': 'Dining room',
  'departures board': 'Departures board',
}

export function valueLabel(value: string): string {
  return VALUE_LABELS[value] ?? value.charAt(0).toLocaleUpperCase() + value.slice(1)
}

/**
 * Short summary for the scene label, e.g. "Inside · Night". When the chosen time differs from the real time at the
 * place, it reads "Sunset look", so it is clear that only the photo changed, not the story clock.
 */
export function sceneLabel(tag: SceneTag | undefined, actualTime?: SceneTime): string {
  if (!tag) return 'Outside · Day'
  const parts: string[] = [valueLabel(tag.setting ?? 'outside')]
  if (tag.time) parts.push(actualTime && tag.time !== actualTime && !sameBroadTime(tag.time, actualTime) ? `${valueLabel(tag.time)} look` : valueLabel(tag.time))
  if (tag.weather && tag.weather !== 'clear') parts.push(valueLabel(tag.weather))
  return parts.join(' · ')
}

/** Sunrise counts as dawn and sunset as dusk when deciding whether a time chip is only a "look". */
function sameBroadTime(chosen: SceneTime, actual: SceneTime) {
  const broad = (time: SceneTime) => time === 'sunrise' ? 'dawn' : time === 'sunset' ? 'dusk' : time
  return broad(chosen) === broad(actual)
}

/** A plain sentence for the story log when the user picks a scene, e.g. "The scene: inside, at night." */
export function sceneEntryText(tag: SceneTag, placeName: string | undefined, actualTime?: SceneTime): string {
  const parts: string[] = []
  const setting = tag.setting ?? 'outside'
  parts.push(setting === 'outside' ? `outside${placeName ? ` ${placeName}` : ''}` : `${valueLabel(setting).toLocaleLowerCase()}${placeName ? ` at ${placeName}` : ''}`)
  if (tag.time && tag.time !== 'day') parts.push(actualTime && tag.time !== actualTime && !sameBroadTime(tag.time, actualTime) ? `${tag.time} look` : `at ${tag.time === 'night' ? 'night' : tag.time}`)
  if (tag.weather && tag.weather !== 'clear') parts.push(`in the ${tag.weather}`)
  for (const detail of tag.detail ?? []) parts.push(valueLabel(detail).toLocaleLowerCase())
  return `The scene: ${parts.join(', ')}.`
}

/** A short context line for the model, e.g. "[Scene: inside, cafe, night]". */
export function sceneContextLine(tag: SceneTag | undefined): string | null {
  if (!tag) return null
  const parts = [tag.setting, tag.subject, tag.time, tag.weather && tag.weather !== 'clear' ? tag.weather : undefined, tag.season, ...(tag.detail ?? [])].filter(Boolean)
  return parts.length ? `[Scene: ${parts.join(', ')}]` : null
}

export function isIndoorSetting(setting: SceneSetting | undefined): boolean {
  return Boolean(setting && INDOOR_SETTINGS.has(setting))
}

/** Meteorological season for a date and latitude (southern hemisphere is shifted by six months). */
export function seasonFor(date: Date, latitude: number): SceneSeason {
  const month = date.getUTCMonth()
  const north: SceneSeason[] = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter']
  const season = north[month]
  if (latitude >= 0) return season
  return ({ winter: 'summer', spring: 'autumn', summer: 'winter', autumn: 'spring' } as const)[season]
}

/** WMO weather code (Open-Meteo) to the scene's weather values. */
export function weatherFromCode(code: number | undefined): SceneWeather | undefined {
  if (code === undefined) return undefined
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow'
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || (code >= 95 && code <= 99)) return 'rain'
  return 'clear'
}
