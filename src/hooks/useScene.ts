import { useCallback, useState } from 'react'
import type { Place, PlacePhoto, SceneChanges, SceneTag } from '../types/domain'
import { CATEGORY_TO_DETAIL, PLACE_VOCABULARY, SCENE_KEYWORDS, vocabularyForPlace } from '../providers/sceneTags'

const HIDDEN_PHOTOS_KEY = 'osm-ai-journey.hidden-photos.v1'
const HIDDEN_LIMIT = 200

function loadHiddenPhotos(): Record<string, string[]> {
  try {
    const raw = localStorage.getItem(HIDDEN_PHOTOS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Record<string, string[]>
    const result: Record<string, string[]> = {}
    for (const [placeId, ids] of Object.entries(parsed)) {
      if (Array.isArray(ids)) result[placeId] = ids.filter((id): id is string => typeof id === 'string')
    }
    return result
  } catch {
    return {}
  }
}

function saveHiddenPhotos(photos: Record<string, string[]>) {
  try {
    localStorage.setItem(HIDDEN_PHOTOS_KEY, JSON.stringify(photos))
  } catch {
    // Storage unavailable: hidden photos are not persisted this session.
  }
}

type UseSceneOptions = {
  sceneTag: SceneTag | undefined
  scenePhotoId: string | undefined
  setSceneTag: (tag: SceneTag | undefined) => void
  setScenePhotoId: (id: string | undefined) => void
  selectedPlace: Place | null
  photos: PlacePhoto[]
  sceneChanges: SceneChanges
  onSceneChangesChange: (value: SceneChanges) => void
}

type Chip = {
  kind: 'setting' | 'time' | 'weather' | 'season' | 'detail'
  value: string
  label: string
  count: number
  selected: boolean
}

type UseSceneReturn = {
  sceneTag: SceneTag | undefined
  scenePhotoId: string | undefined
  locked: boolean
  sceneChanges: SceneChanges
  chips: Chip[]
  hiddenCount: (placeId: string) => number
  isHidden: (placeId: string, photoId: string) => boolean
  pickScene: (tag: SceneTag, photoId?: string) => void
  pickChip: (chip: { kind: Chip['kind']; value: string }) => void
  lockScene: () => void
  unlockScene: () => void
  hidePhoto: (placeId: string, photoId: string) => void
  unhidePhoto: (placeId: string, photoId: string) => void
}

export function useScene({
  sceneTag,
  scenePhotoId,
  setSceneTag,
  setScenePhotoId,
  selectedPlace,
  photos,
  sceneChanges,
  onSceneChangesChange,
}: UseSceneOptions): UseSceneReturn {
  const [locked, setLocked] = useState(false)
  const [hiddenPhotos, setHiddenPhotos] = useState<Record<string, string[]>>(loadHiddenPhotos)
  const [selectedChipValues, setSelectedChipValues] = useState<Record<string, string>>({})

  const hiddenCount = useCallback((placeId: string) => (hiddenPhotos[placeId] ?? []).length, [hiddenPhotos])
  const isHidden = useCallback((placeId: string, photoId: string) => (hiddenPhotos[placeId] ?? []).includes(photoId), [hiddenPhotos])

  const hidePhoto = useCallback((placeId: string, photoId: string) => {
    setHiddenPhotos((current) => {
      const existing = current[placeId] ?? []
      if (existing.includes(photoId)) return current
      const updated = [...existing, photoId].slice(0, HIDDEN_LIMIT)
      const next = { ...current, [placeId]: updated }
      saveHiddenPhotos(next)
      return next
    })
  }, [])

  const unhidePhoto = useCallback((placeId: string, photoId: string) => {
    setHiddenPhotos((current) => {
      const existing = current[placeId] ?? []
      if (!existing.includes(photoId)) return current
      const next = { ...current, [placeId]: existing.filter((id) => id !== photoId) }
      saveHiddenPhotos(next)
      return next
    })
  }, [])

  const placeId = selectedPlace?.id ?? ''
  const visiblePhotos = photos.filter((photo) => !isHidden(placeId, photo.id))

  const chips = (() => {
    const byKind: Record<string, Chip[]> = {}
    const add = (kind: Chip['kind'], value: string, label: string) => {
      const count = visiblePhotos.filter((photo) => {
        const text = (photo.title + ' ' + (photo.description ?? '')).toLocaleLowerCase()
        const keywords = SCENE_KEYWORDS[value] ?? []
        return keywords.some((keyword) => text.includes(keyword.toLocaleLowerCase()))
      }).length
      if (count === 0) return
      if (!byKind[kind]) byKind[kind] = []
      byKind[kind].push({ kind, value, label, count, selected: selectedChipValues[kind] === value })
    }

    if (sceneTag?.time) add('time', sceneTag.time, sceneTag.time)
    if (sceneTag?.weather && sceneTag.weather !== 'clear') add('weather', sceneTag.weather, sceneTag.weather)
    if (sceneTag?.season) add('season', sceneTag.season, sceneTag.season)

    const vocab = selectedPlace ? vocabularyForPlace(selectedPlace) : { settings: [], details: [] }
    if (sceneTag?.setting) add('setting', sceneTag.setting, sceneTag.setting.replace(/-/g, ' '))
    else for (const setting of vocab.settings) add('setting', setting, setting.replace(/-/g, ' '))
    for (const detail of vocab.details) add('detail', detail, detail)

    const categoryWords = new Set<string>()
    for (const photo of visiblePhotos) {
      const text = (photo.title + ' ' + (photo.description ?? '')).toLocaleLowerCase()
      for (const [category, detail] of Object.entries(CATEGORY_TO_DETAIL)) {
        if (text.includes(category)) categoryWords.add(detail)
      }
    }
    for (const detail of categoryWords) add('detail', detail, detail)

    const ordered: Chip[] = []
    for (const kind of ['setting', 'time', 'weather', 'season', 'detail'] as const) {
      const items = byKind[kind] ?? []
      if (kind === 'detail') ordered.push(...items.slice(0, 4))
      else ordered.push(...items.slice(0, 1))
    }
    return ordered
  })()

  const pickChip = useCallback((chip: { kind: Chip['kind']; value: string }) => {
    const match = chips.find((c) => c.kind === chip.kind && c.value === chip.value)
    if (!match) return
    const existing = selectedChipValues[chip.kind]
    if (existing === chip.value) {
      setSelectedChipValues((current) => { const next = { ...current }; delete next[chip.kind]; return next })
      return
    }
    setSelectedChipValues((current) => ({ ...current, [chip.kind]: chip.value }))
  }, [chips])

  const pickScene = useCallback((tag: SceneTag, photoId?: string) => {
    setSceneTag(tag)
    if (photoId) setScenePhotoId(photoId)
    setLocked(true)
  }, [setSceneTag, setScenePhotoId])

  const lockScene = useCallback(() => setLocked(true), [])
  const unlockScene = useCallback(() => setLocked(false), [])

  return {
    sceneTag,
    scenePhotoId,
    locked,
    sceneChanges,
    chips,
    hiddenCount,
    isHidden,
    pickScene,
    pickChip,
    lockScene,
    unlockScene,
    hidePhoto,
    unhidePhoto,
  }
}
