import { TagChip } from './TagChip'
import type { SceneState } from '../hooks/useScene'

type PhotoChipsProps = {
  scene: SceneState
  onMore: () => void
}

/** The top scene chips along the photo, just above the dialogue box. One click changes the scene. */
export function PhotoChips({ scene, onMore }: PhotoChipsProps) {
  if (!scene.photoChips.length && !scene.notice) return null
  return (
    <div className="photo-chips" role="group" aria-label="Change scene">
      {scene.photoChips.map((chip) => <TagChip key={`${chip.kind}-${chip.value}`} chip={chip} variant="photo" onSelect={scene.pickPhotoChip} />)}
      {scene.photoChips.length > 0 && <button type="button" className="photo-chip photo-chip-more" onClick={onMore}>More…</button>}
      {scene.notice && <p className="photo-chips-notice" role="status">{scene.notice}</p>}
    </div>
  )
}
