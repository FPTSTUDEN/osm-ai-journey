import { Icon } from './Icon'

type SceneLabelProps = {
  sceneNumber: number
  /** Scene summary such as "Outside · Night" or "Sunset look". */
  label: string
  locked: boolean
  panelOpen: boolean
  onToggle: () => void
}

/** Replaces the static "Scene 03" tag in the dialogue heading. It opens and closes the Scene panel. */
export function SceneLabel({ sceneNumber, label, locked, panelOpen, onToggle }: SceneLabelProps) {
  const number = `Scene ${String(sceneNumber).padStart(2, '0')}`
  return (
    <button type="button" className="scene-label-button" aria-expanded={panelOpen} aria-controls="scene-panel" aria-label={`${number}, ${label}${locked ? ', locked' : ''}. ${panelOpen ? 'Close' : 'Open'} scene panel`} onClick={onToggle}>
      <span className="scene-label-number">{number}</span>
      <span className="scene-label-words" aria-hidden="true">· {label}</span>
      {locked && <Icon name="lock" size={12} className="scene-label-lock" />}
      <svg className="scene-label-chevron" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="M7 10l5 5 5-5" /></svg>
    </button>
  )
}
