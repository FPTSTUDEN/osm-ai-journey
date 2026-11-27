import { useEffect } from 'react'
import { Icon } from './Icon'
import type { SceneBannerState } from '../hooks/useScene'

type SceneBannerProps = {
  banner: SceneBannerState | null
  /** True while the Scene panel is open or a line is typing out: the banner waits and its timer does not run. */
  held: boolean
  onAccept: () => void
  onDismiss: () => void
}

/** One scene suggestion at a time. It closes after 12 s, on the next action, scene pick or message, or with Stay. */
export function SceneBanner({ banner, held, onAccept, onDismiss }: SceneBannerProps) {
  const visible = Boolean(banner) && !held
  useEffect(() => {
    if (!visible) return
    const timer = window.setTimeout(onDismiss, 12_000)
    return () => window.clearTimeout(timer)
  }, [banner?.id, onDismiss, visible])

  return (
    <div className="scene-banner-region" aria-live="polite" aria-atomic="true">
      {visible && banner && <div className="scene-banner">
        <Icon name={banner.icon} size={16} className="scene-banner-icon" />
        <span className="scene-banner-message">{banner.message}</span>
        <button type="button" className="scene-banner-accept" onClick={onAccept}>{banner.acceptLabel}</button>
        <button type="button" className="scene-banner-stay" onClick={onDismiss}>Stay</button>
      </div>}
    </div>
  )
}
