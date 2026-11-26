import type { SceneTag, SceneSetting, SceneTime, SceneWeather, SceneSeason } from '../types/domain'

export type SceneVocabulary = {
  settings: SceneSetting[]
  details: string[]
}

/** Fixed keyword lists per tag value, matched as whole words or phrases in the user's latest message. */
export const SCENE_KEYWORDS: Record<string, string[]> = {
  outside: ['outside', 'outdoors', 'out in the open', 'street'],
  inside: ['inside', 'indoors', 'enter', 'step in', 'go in'],
  'rooftop-or-view': ['rooftop', 'view', 'overlook', 'panorama'],
  'garden-or-courtyard': ['garden', 'courtyard'],
  'platform-or-hall': ['platform', 'hall'],
  dawn: ['dawn', 'daybreak', 'early morning'],
  sunrise: ['sunrise', 'sun coming up'],
  day: ['day', 'daytime', 'broad daylight'],
  sunset: ['sunset', 'sundown', 'golden hour', 'evening'],
  dusk: ['dusk', 'twilight'],
  night: ['night', 'tonight', 'after dark', 'at night'],
  clear: ['clear', 'sunny', 'fine'],
  rain: ['rain', 'rainy', 'shower'],
  snow: ['snow', 'snowy'],
  spring: ['spring'],
  summer: ['summer'],
  autumn: ['autumn', 'fall'],
  winter: ['winter'],
  coffee: ['coffee', 'cafe', 'café'],
  pastry: ['pastry', 'cake', 'baked'],
  fountain: ['fountain'],
  bench: ['bench', 'sit'],
  trees: ['trees', 'tree'],
  pond: ['pond'],
  'window seat': ['window seat'],
  counter: ['counter'],
  dish: ['dish', 'food'],
  'dining room': ['dining room'],
  kitchen: ['kitchen'],
  drinks: ['drinks'],
  'bar counter': ['bar counter'],
  gallery: ['gallery'],
  sculpture: ['sculpture'],
  nave: ['nave'],
  'stained glass': ['stained glass'],
  organ: ['organ'],
  trains: ['trains'],
  'departures board': ['departures board'],
  produce: ['produce'],
  flowers: ['flowers'],
  street: ['street'],
}

/** Vocabulary per place type: the settings it can offer and the detail words. */
export const PLACE_VOCABULARY: Record<string, SceneVocabulary> = {
  cafe: { settings: ['inside', 'terrace'], details: ['coffee', 'pastry', 'counter', 'window seat'] },
  restaurant: { settings: ['inside', 'terrace'], details: ['dish', 'dining room', 'kitchen'] },
  bar: { settings: ['inside', 'terrace'], details: ['drinks', 'bar counter'] },
  pub: { settings: ['inside', 'terrace'], details: ['drinks', 'bar counter'] },
  museum: { settings: ['inside', 'entrance'], details: ['gallery', 'hall', 'sculpture'] },
  gallery: { settings: ['inside', 'entrance'], details: ['gallery', 'sculpture'] },
  library: { settings: ['inside', 'entrance'], details: ['hall'] },
  theatre: { settings: ['inside', 'entrance'], details: ['hall'] },
  cinema: { settings: ['inside', 'entrance'], details: ['hall'] },
  church: { settings: ['inside', 'square outside'], details: ['nave', 'stained glass', 'organ'] },
  mosque: { settings: ['inside', 'square outside'], details: ['nave'] },
  temple: { settings: ['inside', 'square outside'], details: ['nave'] },
  synagogue: { settings: ['inside', 'square outside'], details: ['nave'] },
  shop: { settings: ['inside', 'entrance'], details: [] },
  market: { settings: ['stalls', 'inside'], details: ['produce', 'flowers'] },
  station: { settings: ['platform', 'hall'], details: ['trains', 'departures board'] },
  park: { settings: ['path', 'lawn'], details: ['fountain', 'bench', 'trees', 'pond'] },
  garden: { settings: ['path', 'lawn'], details: ['fountain', 'bench', 'trees', 'pond'] },
  square: { settings: ['path', 'lawn'], details: ['fountain', 'bench', 'trees', 'pond'] },
  fountain: { settings: ['path', 'lawn'], details: ['fountain'] },
  monument: { settings: ['outside', 'view'], details: [] },
  viewpoint: { settings: ['outside', 'view'], details: [] },
  bridge: { settings: ['outside', 'view'], details: [] },
  'fast food': { settings: ['inside', 'terrace'], details: ['counter'] },
  'food court': { settings: ['inside', 'terrace'], details: ['counter'] },
}

const DEFAULT_VOCABULARY: SceneVocabulary = { settings: ['outside', 'view'], details: [] }

/** Map Commons category words to vocabulary detail words. Categories that match no vocabulary word are ignored. */
export const CATEGORY_TO_DETAIL: Record<string, string> = {
  fountain: 'fountain',
  fountains: 'fountain',
  bench: 'bench',
  benches: 'bench',
  coffee: 'coffee',
  cafe: 'coffee',
  cafes: 'coffee',
  restaurant: 'dish',
  museums: 'gallery',
  museum: 'gallery',
  gallery: 'gallery',
  galleries: 'gallery',
  church: 'nave',
  cathedral: 'nave',
  park: 'trees',
  gardens: 'trees',
  garden: 'trees',
  square: 'bench',
  trains: 'trains',
  station: 'trains',
  market: 'produce',
  markets: 'produce',
}

/** Settings that describe being indoors, used to pick "inside" vs "outside". */
const INDOOR_SETTINGS = new Set(['inside', 'entrance', 'platform', 'hall', 'garden-or-courtyard', 'rooftop-or-view'])

export function vocabularyForPlace(place: { category?: string; subcategory?: string }): SceneVocabulary {
  const type = (place.subcategory ?? place.category ?? '').toLocaleLowerCase().replace(/_/g, ' ')
  return PLACE_VOCABULARY[type] ?? DEFAULT_VOCABULARY
}

function matchKeywords(text: string, keywords: string[]): boolean {
  const lowered = text.toLocaleLowerCase()
  return keywords.some((keyword) => lowered.includes(keyword.toLocaleLowerCase()))
}

/** Build a scene tag from the place type, the current day phase, the weather and the season. */
export function tagFromPlaceFacts(place: { category?: string; subcategory?: string }, dayPhase: SceneTime, weather: SceneWeather, season: SceneSeason): SceneTag {
  const vocab = vocabularyForPlace(place)
  const setting = vocab.settings.includes('inside') ? 'inside' : (vocab.settings[0] ?? 'outside')
  return { setting, subject: place.subcategory ?? place.category ?? undefined, time: dayPhase, weather, season }
}

/** Extract scene tag values from the user's latest message using fixed keyword lists. */
export function tagFromKeywords(message: string): SceneTag {
  const tag: SceneTag = {}
  for (const [value, keywords] of Object.entries(SCENE_KEYWORDS)) {
    if (!matchKeywords(message, keywords)) continue
    if (['outside', 'inside', 'rooftop-or-view', 'garden-or-courtyard', 'platform-or-hall'].includes(value)) tag.setting = value as SceneSetting
    else if (['dawn', 'sunrise', 'day', 'sunset', 'dusk', 'night'].includes(value)) tag.time = value as SceneTime
    else if (['clear', 'rain', 'snow'].includes(value)) tag.weather = value as SceneWeather
    else if (['spring', 'summer', 'autumn', 'winter'].includes(value)) tag.season = value as SceneSeason
    else tag.detail = [...(tag.detail ?? []), value]
  }
  return tag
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

/** Summarise a scene tag into a short label for the scene label button. */
export function sceneLabel(tag: SceneTag | undefined): string {
  const parts: string[] = []
  if (tag?.setting) parts.push(tag.setting.replace(/-/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase()))
  if (tag?.time) parts.push(tag.time.charAt(0).toUpperCase() + tag.time.slice(1))
  if (tag?.weather && tag.weather !== 'clear') parts.push(tag.weather.charAt(0).toUpperCase() + tag.weather.slice(1))
  return parts.length ? parts.join(' · ') : 'Outside · Day'
}

/** Whether a setting value describes being indoors. */
export function isIndoorSetting(setting: SceneSetting | undefined): boolean {
  return Boolean(setting && INDOOR_SETTINGS.has(setting))
}
