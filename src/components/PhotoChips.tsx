import { TagChip } from './TagChip'
import type { SceneState } from '../hooks/useScene'
import { WaitUntilMenu } from './WaitUntilMenu'
import type { WaitTarget } from '../providers/storyClock'

type PhotoChipsProps = {
  scene: SceneState
  onMore: () => void
  onWaitUntil: (target: WaitTarget) => void
  companionColor?: string
}

/** The top scene chips along the photo, just above the dialogue box. One click changes the scene. */
export function PhotoChips({ scene, onMore, onWaitUntil, companionColor }: PhotoChipsProps) {
  if (!scene.photoChips.length && !scene.notice) return null
  return (
    <div className="photo-chips" role="group" aria-label="Change scene">
      {scene.photoChips.map((chip) => <span className="photo-chip-wrap" key={`${chip.kind}-${chip.value}`}>
        <TagChip chip={chip} variant="photo" onSelect={scene.pickPhotoChip} companionColor={companionColor} />
        {chip.value === 'sunset' && <WaitUntilMenu label="Sunset options" targets={['sunset']} icon="more" buttonClassName="photo-chip wait-until-photo-trigger" onSelect={onWaitUntil} />}
      </span>)}
      {scene.photoChips.length > 0 && <button type="button" className="photo-chip photo-chip-more" onClick={onMore}>More…</button>}
      {scene.notice && <p className="photo-chips-notice" role="status">{scene.notice}</p>}
    </div>
  )
}
