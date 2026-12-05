import { useCallback, useMemo, useState } from 'react'

/**
 * Walk mode on/off and the line shown in the map's status pill (TODO-gameplay.md 4.2). Called once in App.tsx;
 * the map header, the Do row and MapCanvas get the result as props.
 */
/** `finding` and `paused` stay until replaced; `help` hides after 6 s and `problem` after 8 s (WalkStatus). */
export type WalkNotice = { kind: 'finding' | 'help' | 'paused' | 'problem'; text: string }

export const WALK_FINDING = 'Finding streets…'
export const WALK_HELP = 'Walking · W or ↑ to walk · Shift for 2× · A/D or ←/→ to turn at junctions · S or ↓ to turn around · E to step in · Q to focus next hint · Esc to stop'

export function useWalkMode() {
  const [walking, setWalking] = useState(false)
  const [notice, setNotice] = useState<WalkNotice | null>(null)

  const start = useCallback(() => {
    setWalking(true)
    // MapCanvas swaps this for the key help once the traveller is on a street.
    setNotice({ kind: 'finding', text: WALK_FINDING })
  }, [])

  /** Stop walking. A problem notice (for example "No walkable streets here yet") stays so the user sees why. */
  const stop = useCallback((problem?: string) => {
    setWalking(false)
    setNotice(problem ? { kind: 'problem', text: problem } : null)
  }, [])

  const toggle = useCallback(() => {
    if (walking) stop()
    else start()
  }, [start, stop, walking])

  return useMemo(() => ({ walking, notice, setNotice, start, stop, toggle }), [notice, start, stop, toggle, walking])
}

export type WalkModeState = ReturnType<typeof useWalkMode>
