import { useMemo } from 'react'
import { TagChip } from './TagChip'
import { useScene } from '../hooks/useScene'
import type { Place, PlacePhoto, SceneTag } from '../types/domain'

type PhotoChipsProps = {
  sceneTag: SceneTag | undefined
  setSceneTag: (tag: SceneTag | undefined) => void
  setScenePhotoId: (id: string | undefined) => void
  selectedPlace: Place | null
  photos: PlacePhoto[]
  scenePhotoId: string | undefined
}

export function PhotoChips({ sceneTag, setSceneTag, setScenePhotoId, selectedPlace, photos, scenePhotoId }: PhotoChipsProps) {
  const { chips, pickChip, isHidden, pickScene } = useScene({
    sceneTag,
    scenePhotoId,
    setSceneTag,
    setScenePhotoId,
    selectedPlace,
    photos,
    sceneChanges: 'ask-me',
    onSceneChangesChange: () => {},
  })
  const placeId = selectedPlace?.id ?? ''
  const visibleChips = useMemo(() => chips.filter((chip) => !isHidden(placeId, chip.value)), [chips, placeId, isHidden])
  return (
    <div className="photo-chips" aria-label="Scene chips">
      {visibleChips.slice(0, 4).map((chip) => (
        <TagChip key={`${chip.kind}-${chip.value}`} kind={chip.kind} value={chip.value} label={chip.label} count={chip.count} selected={chip.selected} onSelect={pickChip} />
      ))}
      {visibleChips.length > 4 && (
        <button type="button" className="tag-chip tag-chip-more" onClick={() => pickScene({})} aria-label="More scenes">More</button>
      )}
    </div>
  )
}
