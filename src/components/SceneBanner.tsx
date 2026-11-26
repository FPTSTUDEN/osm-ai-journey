import { useEffect, useState } from 'react'
import { Icon } from './Icon'

type SceneBannerProps = {
  message: string
  primaryLabel: string
  secondaryLabel: string
  onPrimary: () => void
  onSecondary: () => void
  visible: boolean
  onDismiss: () => void
}

export function SceneBanner({ message, primaryLabel, secondaryLabel, onPrimary, onSecondary, visible, onDismiss }: SceneBannerProps) {
  const [dismissTimer, setDismissTimer] = useState<number | null>(null)

  useEffect(() => {
    if (!visible) return
    const timer = window.setTimeout(onDismiss, 12_000)
    setDismissTimer(timer)
    return () => window.clearTimeout(timer)
  }, [visible, onDismiss])

  if (!visible) return null

  return (
    <div className="scene-banner" role="status" aria-live="polite" aria-atomic="true">
      <p className="scene-banner-message">{message}</p>
      <div className="scene-banner-actions">
        <button type="button" className="scene-banner-button scene-banner-button-primary" onClick={() => { onPrimary(); onDismiss() }}>{primaryLabel}</button>
        <button type="button" className="scene-banner-button scene-banner-button-secondary" onClick={() => { onSecondary(); onDismiss() }}>{secondaryLabel}</button>
        <button type="button" className="scene-banner-button scene-banner-button-dismiss" onClick={onDismiss} aria-label="Dismiss"><Icon name="stop" size={14} aria-hidden="true" /></button>
      </div>
    </div>
  )
}
