import { useEffect, useState } from 'react'
import type { WalkNotice } from '../hooks/useWalkMode'

const HELP_MS = 6000
const PROBLEM_MS = 8000

/**
 * Status pill at the top centre of the map while walking (TODO-gameplay.md 4.4 "Status pill"). The key help hides
 * after 6 s; "Finding streets…" and a pause ("Zoom in to keep walking.") stay while they apply; a problem stays 8 s. Announced politely.
 */
export function WalkStatus({ notice }: { notice: WalkNotice | null }) {
  const [dismissed, setDismissed] = useState<WalkNotice | null>(null)
  useEffect(() => {
    if (!notice || notice.kind === 'paused' || notice.kind === 'finding') return
    const timer = window.setTimeout(() => setDismissed(notice), notice.kind === 'help' ? HELP_MS : PROBLEM_MS)
    return () => window.clearTimeout(timer)
  }, [notice])
  const visible = notice && notice !== dismissed ? notice : null

  return (
    <div className="walk-status" role="status" aria-live="polite">
      {visible && <p className={`walk-status-pill walk-status-pill--${visible.kind}`}>
        {visible.kind === 'help'
          ? <><span className="walk-status-keys" aria-hidden="true"><span>Walking ·</span><span><kbd>W</kbd> walk</span><span><kbd>Shift</kbd> 2×</span><span><kbd>A</kbd><kbd>D</kbd> turn</span><span><kbd>S</kbd> turn around</span><span><kbd>E</kbd> step in</span><span><kbd>Q</kbd> next hint</span><span><kbd>Esc</kbd> stop</span></span><span className="sr-only">{visible.text}</span></>
          : visible.text}
      </p>}
    </div>
  )
}
