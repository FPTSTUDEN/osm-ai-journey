import { useState } from 'react'
import { Icon } from './Icon'
import type { SceneTag } from '../types/domain'
import { sceneLabel } from '../providers/sceneTags'

type SceneLabelProps = {
  sceneNumber: number
  sceneTag: SceneTag | undefined
  scenePhotoId: string | undefined
  locked: boolean
  panelOpen: boolean
  onToggle: () => void
}

export function SceneLabel({ sceneNumber, sceneTag, scenePhotoId, locked, panelOpen, onToggle }: SceneLabelProps) {
  const [hovered, setHovered] = useState(false)
  const label = sceneTag ? sceneLabel(sceneTag) : 'Outside · Day'
  return (
    <button type="button" className="scene-label" aria-expanded={panelOpen} aria-label={`Scene ${String(sceneNumber).padStart(2, '0')} · ${label}`} onClick={onToggle} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
      <span className="scene-label-number">Scene {String(sceneNumber).padStart(2, '0')}</span>
      <span className="scene-label-words">{hovered || panelOpen ? label : ''}</span>
      {locked && <Icon name="lock" size={13} className="scene-label-lock" aria-hidden="true" />}
    </button>
  )
}
