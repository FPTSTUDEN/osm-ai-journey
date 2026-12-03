import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { searchScenePhotos, type SceneSearchScope } from '../providers/photos'
import {
  bestPhotoFor, buildCards, buildChips, firstSceneWithPhoto, nearestPhotoWithin, nextPhoto, photoMatchesAll, rankPhotos,
  type SceneCard, type SceneChip,
} from '../providers/scenePhotos'
import {
  mergeTags, sceneLabel, tagFromKeywords, tagFromPlaceFacts, tagHasValue, tagValues, tagsForAction, TIME_VALUES, valueLabel, withValue, withoutValue,
  type SceneContext,
} from '../providers/sceneTags'
import type { JourneyActionType, Place, PlacePhoto, SceneChanges, SceneTag, SceneTime } from '../types/domain'
import type { WaitTarget } from '../providers/storyClock'
import { metresBetween, type LngLat } from '../providers/streetGraph'

const HIDDEN_PHOTOS_KEY = 'osm-ai-journey.hidden-photos.v2'
/** Hidden photos across all places; the oldest are dropped first. */
const HIDDEN_LIMIT = 200
/** At most two targeted keyword searches per scene change (TODO-gameplay.md 4.4, photo request budget). */
const SEARCHES_PER_SCENE_CHANGE = 2
/** Banners: at most one every two minutes (TODO-gameplay.md 4.4, banner timing). */
const BANNER_GAP_MS = 2 * 60 * 1000

type HiddenPhoto = { placeId: string; photoId: string }

function loadHiddenPhotos(): HiddenPhoto[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(HIDDEN_PHOTOS_KEY) ?? '[]') as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is HiddenPhoto => Boolean(item) && typeof item.placeId === 'string' && typeof item.photoId === 'string').slice(-HIDDEN_LIMIT)
  } catch {
    return []
  }
}

function saveHiddenPhotos(hidden: HiddenPhoto[]) {
  try {
    localStorage.setItem(HIDDEN_PHOTOS_KEY, JSON.stringify(hidden))
  } catch {
    // Storage unavailable: hidden photos last for this session only.
  }
}

export type SceneBannerState = {
  id: string
  icon: 'sun' | 'cloud' | 'snowflake' | 'pin'
  message: string
  acceptLabel: string
  tag: SceneTag
  photoId: string
}

type UseSceneOptions = {
  place: Place | null
  /** The broad batch of nearby photos for the place, already filtered to usable images. */
  photos: PlacePhoto[]
  sceneTag: SceneTag | undefined
  setSceneTag: (tag: SceneTag | undefined) => void
  scenePhotoId: string | undefined
  setScenePhotoId: (id: string | undefined) => void
  sceneChanges: SceneChanges
  context: SceneContext
  minutesToSunset: number | null
  /** Records a scene the user picked as a story entry (no reply is requested). */
  onScenePicked: (tag: SceneTag) => void
  /** True while walk mode is active and the traveller is between places. */
  isWalking?: boolean
  /** The traveller's current position and street name while walking. */
  walkerPosition?: { coordinates: LngLat; streetName: string } | null
  /** A validated model suggestion, scoped to the current place; it is never applied automatically. */
  modelSceneSuggestion?: SceneTag
  /** The place's Commons category from Wikidata, when available. */
  commonsCategory?: string
}

function dedupe(photos: PlacePhoto[]) {
  const seen = new Set<string>()
  return photos.filter((photo) => !seen.has(photo.id) && Boolean(seen.add(photo.id)))
}

/**
 * The one place that owns scene state: the current tag and photo, the lock, the chips selected in the Scene panel,
 * hidden photos, keyword searches and banners. The scene label, the chips on the photo and the Scene panel all read
 * from here, so they never disagree.
 */
export function useScene({ place, photos, sceneTag, setSceneTag, scenePhotoId, setScenePhotoId, sceneChanges, context, minutesToSunset, onScenePicked, isWalking = false, walkerPosition = null, modelSceneSuggestion, commonsCategory }: UseSceneOptions) {
  const placeId = place?.id ?? ''
  const [locked, setLocked] = useState(false)
  const [refine, setRefine] = useState<SceneTag | undefined>(undefined)
  const [hidden, setHidden] = useState<HiddenPhoto[]>(loadHiddenPhotos)
  const [undo, setUndo] = useState<HiddenPhoto | null>(null)
  const [extraPhotos, setExtraPhotos] = useState<{ placeId: string; photos: PlacePhoto[] }>({ placeId: '', photos: [] })
  const [messageValues, setMessageValues] = useState<string[]>([])
  const [notice, setNotice] = useState<string | null>(null)
  const [banner, setBanner] = useState<SceneBannerState | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchScope, setSearchScope] = useState<SceneSearchScope>('here')
  const [search, setSearch] = useState<{ state: 'idle' | 'loading' | 'ready' | 'error' | 'offline'; results: PlacePhoto[]; words: string; message?: string }>({ state: 'idle', results: [], words: '' })
  const searchesUsed = useRef(0)
  const searchBudgetEpoch = useRef(0)
  const refinementRun = useRef(0)
  const [pendingRefinement, setPendingRefinement] = useState<{ value: string; cards: SceneCard[] } | null>(null)
  const lastBannerAt = useRef(0)
  const shownBanners = useRef(new Set<string>())
  /** Street scene between places: last street name, position and refresh time used for throttling. */
  const lastStreetName = useRef<string>('')
  const lastScenePosition = useRef<LngLat | null>(null)
  const lastSceneRefresh = useRef(0)

  const isHidden = useCallback((photoId: string) => hidden.some((item) => item.placeId === placeId && item.photoId === photoId), [hidden, placeId])
  const pool = useMemo(() => dedupe([...photos, ...(extraPhotos.placeId === placeId ? extraPhotos.photos : [])]).filter((photo) => !isHidden(photo.id)), [extraPhotos, isHidden, photos, placeId])

  /**
   * The scene as shown: what was chosen, filled in with the place facts (time, weather, season) that nobody chose.
   * Facts are the lowest-priority source, so a chosen "Sunset" wins over the real time and reads "Sunset look".
   */
  const withFacts = useCallback((tag: SceneTag | undefined): SceneTag | undefined => {
    if (!tag || !place) return tag
    return { ...mergeTags(tag, tagFromPlaceFacts(place, context)), ...(tag.pinned ? { pinned: tag.pinned } : {}), ...(tag.custom ? { custom: tag.custom } : {}), ...(tag.placeId ? { placeId: tag.placeId } : {}) }
  }, [context, place])
  const shownTag = withFacts(sceneTag)
  const explicitPhoto = scenePhotoId ? pool.find((photo) => photo.id === scenePhotoId) ?? null : null
  let photo: PlacePhoto | null
  if (shownTag?.setting === 'street') {
    photo = explicitPhoto ?? (walkerPosition ? nearestPhotoWithin(pool, walkerPosition.coordinates, 300) : null) ?? null
  } else {
    photo = explicitPhoto ?? bestPhotoFor(pool, shownTag) ?? pool[0] ?? null
  }
  const label = sceneTag?.custom ? `Custom: ${sceneTag.custom}` : shownTag?.setting === 'street' ? `Walking ${walkerPosition?.streetName ?? 'the street'}` : sceneLabel(shownTag, context.time)

  const addExtraPhotos = useCallback((found: PlacePhoto[]) => {
    setExtraPhotos((current) => ({ placeId, photos: dedupe([...(current.placeId === placeId ? current.photos : []), ...found]) }))
  }, [placeId])

  const newSceneChange = useCallback(() => {
    searchBudgetEpoch.current += 1
    refinementRun.current += 1
    setPendingRefinement(null)
    searchesUsed.current = 0
    setBanner(null)
    setNotice(null)
  }, [])

  // Arrival: a new place gets a fresh scene from place facts. A restored journey or checkpoint keeps its scene,
  // because its tag already belongs to this place.
  useEffect(() => {
    if (!place || sceneTag?.placeId === place.id) return
    const wasLocked = locked
    setLocked(false)
    setRefine(undefined)
    setMessageValues([])
    newSceneChange()
    // Only the setting is stored; time, weather and season are filled in from the live place facts (see withFacts).
    const subject = tagFromPlaceFacts(place, context).subject
    setSceneTag({ placeId: place.id, setting: 'outside', ...(subject ? { subject } : {}), ...(sceneChanges === 'only-when-i-choose' ? {} : { pinned: ['outside'] }) })
    setScenePhotoId(undefined)
    if (wasLocked) setNotice('New place, scene unlocked')
  // Only a change of place starts a new scene; the other values are read at that moment.
  }, [place?.id])

  // Street scene between places: refresh the photo when the street name changes or after 150 m of walking,
  // at most once every 30 s. Walking is the user's own action, so the scene changes automatically unless locked.
  useEffect(() => {
    if (!isWalking || !walkerPosition || locked) return
    const now = Date.now()
    const { coordinates, streetName } = walkerPosition
    const streetPhoto = nearestPhotoWithin(pool, coordinates, 300)
    if (!streetPhoto) return
    const distanceMoved = lastScenePosition.current ? metresBetween(lastScenePosition.current, coordinates) : 0
    const streetChanged = streetName !== lastStreetName.current
    const farEnough = distanceMoved > 150
    const timePassed = now - lastSceneRefresh.current > 30_000
    if ((streetChanged || farEnough) && timePassed) {
      lastStreetName.current = streetName
      lastScenePosition.current = coordinates
      lastSceneRefresh.current = now
      setSceneTag({ setting: 'street' })
      setScenePhotoId(streetPhoto.id)
    }
  // walkerPosition changes each frame; the 30 s throttle inside keeps this cheap.
  }, [isWalking, walkerPosition, pool, locked, setSceneTag, setScenePhotoId])

  // Once the first photo for a new scene is known, keep it: later clock or weather changes must not swap it
  // silently. They go through the rules below (a banner in "Ask me", a change in "Automatic").
  useEffect(() => {
    if (!scenePhotoId && photo && sceneTag?.placeId === placeId) setScenePhotoId(photo.id)
  }, [photo, placeId, sceneTag?.placeId, scenePhotoId, setScenePhotoId])

  /** Apply a scene chosen by a rule (action, keywords, clock, weather). Keeps the current photo if none fits. */
  const applyScene = useCallback((tag: SceneTag): boolean => {
    const next = { ...tag, placeId }
    const best = bestPhotoFor(pool, withFacts(next))
    setSceneTag(next)
    setScenePhotoId(best?.id ?? photo?.id)
    return Boolean(best)
  }, [photo?.id, placeId, pool, setSceneTag, setScenePhotoId, withFacts])

  /** A scene the user picked by hand: it locks, and it becomes a story entry. */
  const pickScene = useCallback((tag: SceneTag, chosen: PlacePhoto) => {
    newSceneChange()
    const next = { ...tag, placeId }
    setSceneTag(next)
    setScenePhotoId(chosen.id)
    setLocked(true)
    onScenePicked(next)
  }, [newSceneChange, onScenePicked, placeId, setSceneTag, setScenePhotoId])

  const runSearch = useCallback(async (words: string, scope: SceneSearchScope, setting = sceneTag?.setting) => {
    if (!place || !words.trim()) return []
    if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('offline')
    const maxRequests = SEARCHES_PER_SCENE_CHANGE - searchesUsed.current
    if (maxRequests <= 0) return []
    const epoch = searchBudgetEpoch.current
    const budgetStart = searchesUsed.current
    searchesUsed.current += maxRequests
    // Reserve the remaining budget before awaiting so concurrent scene actions cannot exceed it.
    const result = await searchScenePhotos(place, words, scope, { commonsCategory, setting, maxRequests })
    if (epoch === searchBudgetEpoch.current) searchesUsed.current = Math.min(SEARCHES_PER_SCENE_CHANGE, budgetStart + result.requestCount)
    const found = result.photos
    const visible = found.filter((item) => !isHidden(item.id))
    addExtraPhotos(visible)
    return visible
  }, [addExtraPhotos, commonsCategory, isHidden, place, sceneTag?.setting])

  /** Do actions change the scene straight away: they are the user's own choice, even when the scene is locked. */
  const applyAction = useCallback(async (type: JourneyActionType) => {
    const candidates = tagsForAction(type, place, sceneTag).map((tag) => ({ ...tag, pinned: tagValues({ setting: tag.setting, detail: tag.detail }) }))
    if (!candidates.length || !place) return
    newSceneChange()
    let found = firstSceneWithPhoto(pool, candidates)
    let searchError: string | undefined
    if (!found && searchesUsed.current < SEARCHES_PER_SCENE_CHANGE) {
      try {
        const words = `${place.name} ${candidates[0].setting === 'inside' ? 'interior' : valueLabel(candidates[0].setting ?? 'outside')}`
        const extra = await runSearch(words, 'here', candidates[0].setting)
        found = firstSceneWithPhoto(dedupe([...pool, ...extra]), candidates)
      } catch (error) {
        searchError = error instanceof Error ? error.message : 'Photo search failed'
      }
    }
    if (found) {
      setSceneTag({ ...found.tag, placeId })
      setScenePhotoId(found.photo.id)
    } else {
      setSceneTag({ ...candidates[0], placeId })
      setScenePhotoId(photo?.id)
      setNotice(searchError
        ? `Couldn’t search for a matching scene: ${searchError}`
        : `No photo of ${candidates[0].setting === 'inside' ? 'the inside' : valueLabel(candidates[0].setting ?? 'this').toLocaleLowerCase()} nearby; keeping this one.`)
    }
  }, [newSceneChange, photo?.id, place, placeId, pool, runSearch, sceneTag, setSceneTag, setScenePhotoId])

  const waitUntil = useCallback((target: WaitTarget) => {
    if (!place) return
    const time: SceneTime = target === 'morning' ? 'day' : target
    const setting = sceneTag?.setting ?? 'outside'
    const pinned = (sceneTag?.pinned ?? []).filter((value) => !TIME_VALUES.includes(value as SceneTime))
    const tag: SceneTag = {
      ...(sceneTag ?? {}),
      setting,
      time,
      placeId,
      pinned: [...new Set([...pinned, setting, time])],
    }
    const matchingPhoto = bestPhotoFor(pool, tag)
    newSceneChange()
    setSceneTag(tag)
    setScenePhotoId(matchingPhoto?.id ?? photo?.id)
    if (!matchingPhoto) setNotice(`No ${target} photo nearby; keeping this one.`)
  }, [newSceneChange, place, placeId, photo?.id, pool, sceneTag, setNotice, setScenePhotoId, setSceneTag])

  const showBanner = useCallback((next: SceneBannerState) => {
    if (sceneChanges !== 'ask-me' || locked) return
    if (shownBanners.current.has(next.id)) return
    if (Date.now() - lastBannerAt.current < BANNER_GAP_MS) return
    shownBanners.current.add(next.id)
    lastBannerAt.current = Date.now()
    setBanner(next)
  }, [locked, sceneChanges])

  /** Keywords in the user's message: a suggestion in "Ask me", a change in "Automatic", nothing otherwise. */
  const noteMessage = useCallback((text: string) => {
    const fromMessage = tagFromKeywords(text)
    const values = tagValues(fromMessage).filter((value) => !tagHasValue(sceneTag, value))
    setMessageValues(values)
    if (!values.length || locked || sceneChanges === 'only-when-i-choose') return
    let tag: SceneTag = { ...(sceneTag ?? {}) }
    for (const value of values) tag = withValue(tag, value)
    tag.pinned = [...new Set([tag.setting ?? 'outside', ...values])]
    const best = bestPhotoFor(pool, tag)
    if (!best) return
    if (sceneChanges === 'automatic') {
      newSceneChange()
      applyScene(tag)
      return
    }
    showBanner({ id: `message:${placeId}:${values.join('+')}:${Date.now()}`, icon: 'pin', message: `Show ${values.map((value) => valueLabel(value).toLocaleLowerCase()).join(', ')}?`, acceptLabel: 'Show it', tag, photoId: best.id })
  }, [applyScene, locked, newSceneChange, placeId, pool, sceneChanges, sceneTag, showBanner])

  // Sunset soon: one suggestion per place and day, within 30 minutes before sunset.
  useEffect(() => {
    if (!place || minutesToSunset === null || minutesToSunset <= 0 || minutesToSunset > 30) return
    const tag: SceneTag = { ...withValue(sceneTag, 'sunset'), pinned: [...new Set([sceneTag?.setting ?? 'outside', 'sunset'])] }
    const best = bestPhotoFor(pool, tag)
    if (!best) return
    showBanner({ id: `sunset:${place.id}:${new Date().toDateString()}`, icon: 'sun', message: `Sunset in ${Math.round(minutesToSunset)} min`, acceptLabel: 'Show sunset look', tag, photoId: best.id })
  // Re-evaluated when the minutes change or photos arrive; the scene tag is read at that moment.
  }, [minutesToSunset, place?.id, pool])

  // Weather turns to rain or snow at the place: a suggestion, or a change in "Automatic".
  const lastWeather = useRef(context.weather)
  useEffect(() => {
    const previous = lastWeather.current
    lastWeather.current = context.weather
    if (!place || !context.weather || context.weather === 'clear' || context.weather === previous || locked) return
    const tag: SceneTag = { ...withValue(sceneTag, context.weather), pinned: [...new Set([sceneTag?.setting ?? 'outside', context.weather])] }
    const best = bestPhotoFor(pool, tag)
    if (!best) return
    if (sceneChanges === 'automatic') applyScene(tag)
    else showBanner({ id: `weather:${place.id}:${context.weather}`, icon: context.weather === 'snow' ? 'snowflake' : 'cloud', message: context.weather === 'snow' ? 'It’s snowing' : 'It’s raining', acceptLabel: context.weather === 'snow' ? 'Show snow' : 'Show rain', tag, photoId: best.id })
  }, [context.weather])

  // The clock moves on (day to dusk, dusk to night): in "Automatic" the photo follows, unless locked.
  const lastTime = useRef(context.time)
  useEffect(() => {
    const previous = lastTime.current
    lastTime.current = context.time
    if (!place || context.time === previous || locked || sceneChanges !== 'automatic' || !sceneTag || sceneTag.time) return
    applyScene(sceneTag)
  }, [context.time])

  const acceptBanner = useCallback(() => {
    if (!banner) return
    const chosen = pool.find((item) => item.id === banner.photoId)
    setBanner(null)
    if (chosen) pickScene(banner.tag, chosen)
  }, [banner, pickScene, pool])

  const dismissBanner = useCallback(() => setBanner(null), [])
  /** The next action, scene pick or message closes a banner and clears notices. */
  const notifyActivity = useCallback(() => {
    setBanner(null)
    setNotice(null)
  }, [])

  // Chips and cards, all worked out locally from the photo pool.
  const currentModelSuggestion = modelSceneSuggestion?.placeId === placeId ? modelSceneSuggestion : undefined
  const chips = useMemo(() => buildChips({ photos: pool, place, context, refine, messageValues, modelSuggestion: currentModelSuggestion }), [context, currentModelSuggestion, messageValues, place, pool, refine])
  const cards = useMemo(() => buildCards({ photos: pool, chips, refine, placeName: place?.name, modelSuggestion: currentModelSuggestion }), [chips, currentModelSuggestion, place?.name, pool, refine])
  const visibleCards = pendingRefinement?.cards ?? cards
  /** Chips on the photo: the top ones that would change the current scene. */
  const photoChips = useMemo(() => buildChips({ photos: pool, place, context, refine: undefined, messageValues })
    .filter((chip) => !tagHasValue(sceneTag, chip.value) && !(chip.value === 'outside' && !sceneTag?.setting))
    .slice(0, 4), [context, messageValues, place, pool, sceneTag])

  const toggleRefine = useCallback((value: string) => {
    const next = tagHasValue(refine, value) ? withoutValue(refine, value) : withValue(refine, value)
    const values = tagValues(next)
    const needsSearch = Boolean(place && values.length && searchesUsed.current < SEARCHES_PER_SCENE_CHANGE
      && pool.filter((item) => photoMatchesAll(item, values)).length < 3)
    const run = ++refinementRun.current
    setRefine(next)
    if (!needsSearch || !place) {
      setPendingRefinement(null)
      return
    }

    setPendingRefinement({ value, cards })
    void runSearch(`${place.subcategory ?? place.category ?? place.name} ${values.join(' ')}`, 'here', next.setting)
      .then((found) => {
        if (run === refinementRun.current && !found.length) setNotice('No more nearby photos found; keeping the current suggestions.')
      })
      .catch((error: unknown) => {
        if (run === refinementRun.current) setNotice(error instanceof Error ? `Couldn’t search for more photos: ${error.message}` : 'Couldn’t search for more photos.')
      })
      .finally(() => {
        if (run === refinementRun.current) setPendingRefinement(null)
      })
  }, [cards, place, pool, refine, runSearch])

  const pickCard = useCallback((card: SceneCard) => {
    pickScene(card.tag, card.photo)
    setRefine(undefined)
  }, [pickScene])

  /** A chip on the photo switches straight to its best photo, keeping the current setting when a photo fits both. */
  const pickPhotoChip = useCallback((chip: SceneChip) => {
    const tag = withValue(sceneTag, chip.value)
    const keepSetting = chip.kind !== 'setting' && sceneTag?.setting ? [sceneTag.setting] : []
    const strict: SceneTag = { ...tag, pinned: [...keepSetting, chip.value] }
    const loose: SceneTag = { ...tag, pinned: [chip.value] }
    const best = bestPhotoFor(pool, strict)
    if (best) pickScene(strict, best)
    else {
      const fallback = bestPhotoFor(pool, loose)
      if (fallback) pickScene(loose, fallback)
    }
  }, [pickScene, pool, sceneTag])

  /** A photo picked by hand (gallery, search result) becomes the scene and locks it. */
  const pickPhoto = useCallback((chosen: PlacePhoto, tag?: SceneTag) => {
    addExtraPhotos([chosen])
    pickScene(tag ?? { ...(sceneTag ?? {}), pinned: [] }, chosen)
  }, [addExtraPhotos, pickScene, sceneTag])

  const anotherPhoto = useCallback(() => {
    const next = nextPhoto(pool, shownTag, photo?.id)
    if (next && next.id !== photo?.id) {
      setScenePhotoId(next.id)
      setLocked(true)
    }
  }, [photo?.id, pool, setScenePhotoId, shownTag])

  const hideCurrent = useCallback(() => {
    if (!photo || !placeId) return
    const entry = { placeId, photoId: photo.id }
    const rest = pool.filter((item) => item.id !== photo.id)
    const next = rankPhotos(rest, shownTag)[0] ?? rest[0]
    setHidden((current) => {
      const updated = [...current.filter((item) => !(item.placeId === placeId && item.photoId === photo.id)), entry].slice(-HIDDEN_LIMIT)
      saveHiddenPhotos(updated)
      return updated
    })
    setUndo(entry)
    setScenePhotoId(next?.id)
  }, [photo, placeId, pool, setScenePhotoId, shownTag])

  const undoHide = useCallback(() => {
    if (!undo) return
    setHidden((current) => {
      const updated = current.filter((item) => !(item.placeId === undo.placeId && item.photoId === undo.photoId))
      saveHiddenPhotos(updated)
      return updated
    })
    if (undo.placeId === placeId) setScenePhotoId(undo.photoId)
    setUndo(null)
  }, [placeId, setScenePhotoId, undo])

  const describe = useCallback(async () => {
    const words = searchQuery.trim()
    if (!place || !words) return
    const local = rankPhotos(pool, { ...tagFromKeywords(words), pinned: tagValues(tagFromKeywords(words)) })
    const localMatches = tagValues(tagFromKeywords(words)).length ? local : []
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setSearch({ state: localMatches.length ? 'ready' : 'offline', results: localMatches.slice(0, 12), words, message: 'Searching needs a connection; showing photos already loaded.' })
      return
    }
    setSearch({ state: 'loading', results: localMatches.slice(0, 12), words })
    try {
      const found = await runSearch(words, searchScope, tagFromKeywords(words).setting ?? sceneTag?.setting)
      setSearch({ state: 'ready', results: dedupe([...localMatches, ...found]).slice(0, 12), words })
    } catch (error) {
      setSearch({ state: 'error', results: localMatches.slice(0, 12), words, message: error instanceof Error ? error.message : 'Search failed' })
    }
  }, [place, pool, runSearch, searchQuery, searchScope])

  const pickSearchResult = useCallback((chosen: PlacePhoto) => {
    const fromWords = tagFromKeywords(search.words)
    const values = tagValues(fromWords)
    const tag: SceneTag = { ...(sceneTag ?? {}), ...fromWords, pinned: values, ...(values.length ? {} : { custom: search.words }) }
    if (values.length) delete tag.custom
    pickPhoto(chosen, tag)
  }, [pickPhoto, sceneTag, search.words])

  return {
    photo, pool, sceneTag: shownTag, label, locked, notice, banner, undo, chips, photoChips, cards: visibleCards, refine,
    loadingChip: pendingRefinement?.value ?? null,
    refinementLoading: pendingRefinement !== null,
    search, searchQuery, setSearchQuery, searchScope, setSearchScope,
    toggleLock: () => setLocked((current) => !current),
    unlock: () => setLocked(false),
    toggleRefine, pickCard, pickPhotoChip, pickPhoto, pickSearchResult, anotherPhoto, hideCurrent, undoHide,
    clearUndo: () => setUndo(null), describe, applyAction, waitUntil, noteMessage, acceptBanner, dismissBanner, notifyActivity,
    streetName: walkerPosition?.streetName ?? '',
    isStreetScene: shownTag?.setting === 'street',
  }
}

export type SceneState = ReturnType<typeof useScene>
