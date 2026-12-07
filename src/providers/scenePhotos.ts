import type { Place, PlacePhoto, SceneTag, SceneTime } from '../types/domain'
import { metresBetween, type LngLat } from '../providers/streetGraph'
import {
  CATEGORY_TO_DETAIL, SEASON_VALUES, kindOfValue, matchesPhrase, matchesValue, tagValues, valueLabel, vocabularyForPlace, withValue,
  mergeTags, type ChipKind, type SceneContext,
} from './sceneTags'

/**
 * Pure helpers that turn one broad batch of nearby photos into scene choices: which photos fit a scene, the tag chips
 * with their counts, and the suggestion cards. Everything here is local, so chips and cards cost no requests.
 */

export type ChipSource = 'time' | 'weather' | 'season' | 'nearby' | 'photos' | 'message' | 'companion'

export type SceneChip = {
  kind: ChipKind
  value: string
  label: string
  count: number
  selected: boolean
  source: ChipSource
  companionSuggested: boolean
}

export type SceneCard = {
  photo: PlacePhoto
  tag: SceneTag
  label: string
  source: string
}

const SOURCE_LABELS: Record<ChipSource, string> = {
  time: 'Fits the time',
  weather: 'Fits the weather',
  season: 'Fits the season',
  nearby: 'Nearby',
  photos: 'Often photographed here',
  message: 'From your message',
  companion: 'Companion suggests',
}

export function sourceLabel(source: ChipSource): string {
  return SOURCE_LABELS[source]
}

function photoText(photo: PlacePhoto) {
  return [photo.title, photo.description ?? '', ...(photo.categories ?? [])].join(' \n ')
}

/** Camera-local hour from Commons `DateTimeOriginal`, when present. */
export function captureHour(photo: PlacePhoto): number | undefined {
  // Formats: "2024:05:01 22:10:00" (EXIF) or "2024-05-01T22:10:00Z"; the time follows a space or a T.
  const match = photo.publishedAt?.match(/[ T](\d{2}):(\d{2})/)
  if (!match) return undefined
  const hour = Number(match[1])
  return hour >= 0 && hour < 24 ? hour : undefined
}

/** Whether a capture hour fits a time value. Night means 20:00 to 05:00, as in the plan. */
export function photoMatchesTime(photo: PlacePhoto, time: SceneTime): boolean {
  const hour = captureHour(photo)
  if (hour === undefined) return false
  if (time === 'night') return hour >= 20 || hour < 5
  if (time === 'sunrise' || time === 'dawn') return hour >= 5 && hour < 8
  if (time === 'sunset' || time === 'dusk') return hour >= 17 && hour < 20
  return hour >= 8 && hour < 17
}

const INDOOR_VALUES = ['inside', 'hall']

/** Whether one photo fits one scene value, by whole-word matches in its title, description and categories. */
export function photoMatchesValue(photo: PlacePhoto, value: string): boolean {
  const text = photoText(photo)
  if (value === 'outside') return matchesValue(text, 'outside') || !INDOOR_VALUES.some((indoor) => matchesValue(text, indoor))
  if (kindOfValue(value) === 'time') return matchesValue(text, value) || photoMatchesTime(photo, value as SceneTime)
  return matchesValue(text, value)
}

export function photoMatchesAll(photo: PlacePhoto, values: string[]): boolean {
  return values.every((value) => photoMatchesValue(photo, value))
}

/** The values a scene must show: what the user or an action asked for. Everything else in the tag is a preference. */
export function requiredValues(tag: SceneTag | undefined): string[] {
  if (!tag) return ['outside']
  if (tag.pinned?.length) return tag.pinned
  return [tag.setting ?? 'outside']
}

/** Photos that show the scene's required values, best first: most preferred values matched, then nearest. */
export function rankPhotos(photos: PlacePhoto[], tag: SceneTag | undefined): PlacePhoto[] {
  const required = requiredValues(tag)
  const preferred = tagValues(tag).filter((value) => !required.includes(value))
  return photos
    .filter((photo) => photoMatchesAll(photo, required))
    .map((photo, index) => ({ photo, index, score: preferred.filter((value) => photoMatchesValue(photo, value)).length }))
    .sort((first, second) => second.score - first.score || (first.photo.distanceMeters ?? Infinity) - (second.photo.distanceMeters ?? Infinity) || first.index - second.index)
    .map((item) => item.photo)
}

export function bestPhotoFor(photos: PlacePhoto[], tag: SceneTag | undefined): PlacePhoto | null {
  return rankPhotos(photos, tag)[0] ?? null
}

/** The nearest usable photo within `maxMeters` of `position` ([lon, lat]), or null when none is close enough. */
export function nearestPhotoWithin(photos: PlacePhoto[], position: LngLat, maxMeters: number): PlacePhoto | null {
  let best: PlacePhoto | null = null
  let bestDistance = Infinity
  for (const photo of photos) {
    const coords = photo.photoCoordinates
    if (!coords) continue
    const distance = metresBetween(position, coords)
    if (distance <= maxMeters && distance < bestDistance) {
      bestDistance = distance
      best = photo
    }
  }
  return best
}

/** The first candidate scene that has a photo, with that photo. Used for actions such as Sit down. */
export function firstSceneWithPhoto(photos: PlacePhoto[], candidates: SceneTag[]): { tag: SceneTag; photo: PlacePhoto } | null {
  for (const tag of candidates) {
    const photo = bestPhotoFor(photos, tag)
    if (photo) return { tag, photo }
  }
  return null
}

type ChipCandidate = { value: string; source: ChipSource }

function contextCandidates(context: SceneContext): ChipCandidate[] {
  const out: ChipCandidate[] = []
  if (context.time === 'dusk') out.push({ value: 'sunset', source: 'time' }, { value: 'dusk', source: 'time' })
  else if (context.time === 'dawn') out.push({ value: 'sunrise', source: 'time' }, { value: 'dawn', source: 'time' })
  else if (context.time === 'sunset' || context.time === 'sunrise' || context.time === 'night') out.push({ value: context.time, source: 'time' })
  if (context.weather && context.weather !== 'clear') out.push({ value: context.weather, source: 'weather' })
  if (context.season) out.push({ value: context.season, source: 'season' })
  return out
}

/** Detail words offered because several nearby photos share a matching Commons category. */
export function categoryDetails(photos: PlacePhoto[], minimum = 3): string[] {
  const counts = new Map<string, number>()
  for (const photo of photos) {
    const details = new Set<string>()
    for (const category of photo.categories ?? []) {
      for (const [word, detail] of Object.entries(CATEGORY_TO_DETAIL)) if (matchesPhrase(category, word)) details.add(detail)
    }
    for (const detail of details) counts.set(detail, (counts.get(detail) ?? 0) + 1)
  }
  return [...counts.entries()].filter(([, count]) => count >= minimum).sort((first, second) => second[1] - first[1]).map(([detail]) => detail)
}

/**
 * Tag chips for a place, in source order: context, message words, place vocabulary, Commons categories, model values,
 * then general time/weather/season. A chip is only returned when at least one photo matches it with the selection.
 */
export function buildChips({ photos, place, context, refine, messageValues = [], modelSuggestion }: {
  photos: PlacePhoto[]
  place: Pick<Place, 'category' | 'subcategory'> | null
  context: SceneContext
  refine: SceneTag | undefined
  messageValues?: string[]
  modelSuggestion?: SceneTag
}): SceneChip[] {
  const vocabulary = place ? vocabularyForPlace(place) : { settings: [], details: [] }
  const candidates: ChipCandidate[] = [
    ...contextCandidates(context),
    ...messageValues.map((value) => ({ value, source: 'message' as const })),
    ...vocabulary.settings.map((value) => ({ value, source: 'nearby' as const })),
    ...vocabulary.details.map((value) => ({ value, source: 'nearby' as const })),
    ...categoryDetails(photos).map((value) => ({ value, source: 'photos' as const })),
    ...tagValues(modelSuggestion).slice(0, 2).map((value) => ({ value, source: 'companion' as const })),
    ...(['sunrise', 'sunset', 'night', 'rain', 'snow'] as const).map((value) => ({ value, source: 'nearby' as const })),
    ...SEASON_VALUES.map((value) => ({ value, source: 'season' as const })),
  ]
  const selectedValues = tagValues(refine)
  const companionValues = new Set(tagValues(modelSuggestion).slice(0, 2))
  const seen = new Set<string>()
  const chips: SceneChip[] = []
  for (const { value, source } of candidates) {
    if (seen.has(value)) {
      if (companionValues.has(value)) {
        const existing = chips.find((chip) => chip.value === value)
        if (existing) existing.companionSuggested = true
      }
      continue
    }
    seen.add(value)
    const selected = selectedValues.includes(value)
    const values = tagValues(selected ? refine : withValue(refine, value))
    const count = photos.filter((photo) => photoMatchesAll(photo, values)).length
    if (!count && !selected) continue
    chips.push({ kind: kindOfValue(value), value, label: valueLabel(value), count, selected, source, companionSuggested: companionValues.has(value) })
  }
  return chips
}

/** Card label for a scene value, e.g. "Inside Café Marlette", "At sunset", "In the rain", "Fountain". */
export function cardLabel(value: string, placeName?: string): string {
  const kind = kindOfValue(value)
  if (value === 'inside') return placeName ? `Inside ${placeName}` : 'Inside'
  if (value === 'outside') return placeName ? `Outside ${placeName}` : 'Outside'
  if (kind === 'setting') return `The ${valueLabel(value).toLocaleLowerCase()}`
  if (kind === 'time') return value === 'night' ? 'At night' : value === 'day' ? 'By day' : `At ${value}`
  if (kind === 'weather') return value === 'rain' ? 'In the rain' : value === 'snow' ? 'In the snow' : 'Clear skies'
  if (kind === 'season') return `In ${value}`
  return valueLabel(value)
}

/**
 * Suggestion cards: ready-made scenes that each already have a photo. With nothing selected, each card is one chip's
 * best photo. With chips selected, the first card is the best photo for the selection and the rest add one more chip.
 */
export function buildCards({ photos, chips, refine, placeName, limit = 4, modelSuggestion }: {
  photos: PlacePhoto[]
  chips: SceneChip[]
  refine: SceneTag | undefined
  placeName?: string
  limit?: number
  modelSuggestion?: SceneTag
}): SceneCard[] {
  const cards: SceneCard[] = []
  const used = new Set<string>()
  const add = (tag: SceneTag, label: string, source: string) => {
    if (cards.length >= limit) return
    const photo = rankPhotos(photos, tag).find((candidate) => !used.has(candidate.id))
    if (!photo) return
    used.add(photo.id)
    cards.push({ photo, tag, label, source })
  }
  const selected = tagValues(refine)
  if (selected.length) {
    const tag = { ...(refine ?? {}), pinned: selected }
    add(tag, selected.map((value) => cardLabel(value, placeName)).join(' · '), 'Your choice')
  }
  const suggestedValues = tagValues(modelSuggestion).slice(0, 2)
  if (modelSuggestion && suggestedValues.length && !suggestedValues.every((value) => selected.includes(value))) {
    const tag = mergeTags(refine ?? {}, modelSuggestion)
    tag.pinned = tagValues(tag)
    add(tag, suggestedValues.map((value) => cardLabel(value, placeName)).join(' · '), sourceLabel('companion'))
  }
  for (const chip of chips) {
    if (chip.selected) continue
    const tag = withValue(refine, chip.value)
    add({ ...tag, pinned: tagValues(tag) }, selected.length ? `${selected.map((value) => cardLabel(value, placeName)).join(' · ')} · ${cardLabel(chip.value)}` : cardLabel(chip.value, placeName), sourceLabel(chip.source))
  }
  return cards
}

/** The next photo for the same scene after the current one, cycling back to the first. */
export function nextPhoto(photos: PlacePhoto[], tag: SceneTag | undefined, currentId: string | undefined): PlacePhoto | null {
  const ranked = rankPhotos(photos, tag)
  const pool = ranked.length ? ranked : photos
  if (!pool.length) return null
  const index = pool.findIndex((photo) => photo.id === currentId)
  return pool[(index + 1) % pool.length] ?? null
}
