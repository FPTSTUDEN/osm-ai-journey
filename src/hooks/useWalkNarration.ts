import { useCallback, useEffect, useRef, useState } from 'react'
import type { Place } from '../types/domain'
import type { Hint } from '../providers/hints'
import { walkNarrationEvents, narrationTemplate, NARRATION_MIN_INTERVAL_MS, type WalkNarrationEvent } from '../providers/walkNarration'
import { metresBetween, type LngLat } from '../providers/streetGraph'

export type WalkNarrationReturn = {
  /** The current narration line to show, or null when none is active. */
  line: string | null
  /** Announce text through the polite live region (street names, hints, narration). */
  announce: (text: string) => void
  /** Callbacks fed by mapWalk while walking. */
  onHints: (hints: Hint[]) => void
  onPosition: (position: { coordinates: LngLat; bearing: number; streetName: string; neighbourhood: string | null } | null) => void
  /** Call when the traveller steps into or out of a place. */
  onStepIn: (place: Place) => void
  onStepOut: (place: Place) => void
}

/** Landmarks are places with a Wikipedia article within 60 m of the traveller. */
const LANDMARK_METRES = 60

/** How long to wait for a model rewrite before showing the template line (TODO-gameplay.md 4.2 "The model rewrites"). */
const NARRATION_REWRITE_TIMEOUT_MS = 8_000

export function useWalkNarration({
  places,
  weather,
  narrationMode,
  narrationRewrite,
}: {
  places: Place[]
  weather: string | null
  narrationMode: 'ai' | 'simple'
  /** With AI narration, sends the template line to the model for retelling; calls `onRewrite` with the result. */
  narrationRewrite?: (text: string, onRewrite: (rewritten: string) => void) => void
}): WalkNarrationReturn {
  const [hints, setHints] = useState<Hint[]>([])
  const [position, setPosition] = useState<{ coordinates: LngLat; bearing: number; streetName: string; neighbourhood: string | null } | null>(null)
  const shownHintIds = useRef<Set<string>>(new Set())
  const shownLandmarkIds = useRef<Set<string>>(new Set())
  const previousWeather = useRef<string | null>(null)
  const lastLineTime = useRef<number | null>(null)
  const lastAnnounceTime = useRef<number | null>(null)
  const previousStreetName = useRef<string | null>(null)
  const previousNeighbourhood = useRef<string | null>(null)
  const pendingEvent = useRef<WalkNarrationEvent | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const rewriteTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingRewrite = useRef<{ text: string; onRewrite: (rewritten: string) => void } | null>(null)
  const [line, setLine] = useState<string | null>(null)

  const clearTimer = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current)
      timer.current = null
    }
  }, [])

  const clearRewriteTimer = useCallback(() => {
    if (rewriteTimer.current) {
      clearTimeout(rewriteTimer.current)
      rewriteTimer.current = null
    }
  }, [])

  const announce = useCallback((text: string) => {
    const now = performance.now()
    if (lastAnnounceTime.current !== null && now - lastAnnounceTime.current < 5000) return
    lastAnnounceTime.current = now
    const region = document.getElementById('walk-narration-live-region')
    if (region) {
      region.textContent = ''
      void region.offsetHeight
      region.textContent = text
    }
  }, [])

  const narrate = useCallback((event: WalkNarrationEvent, template: string) => {
    clearTimer()
    clearRewriteTimer()
    lastLineTime.current = performance.now()
    if (event.type === 'hint-first-seen') shownHintIds.current.add(event.place.id)
    if (event.type === 'landmark') shownLandmarkIds.current.add(event.place.id)
    previousWeather.current = weather
    setLine(template)
    announce(template)
    // With AI narration, send the template to the model for retelling; the rewrite replaces the template in place.
    if (narrationMode === 'ai' && narrationRewrite) {
      pendingRewrite.current = { text: template, onRewrite: (rewritten: string) => {
        clearRewriteTimer()
        pendingRewrite.current = null
        setLine(rewritten)
        announce(rewritten)
        timer.current = setTimeout(() => setLine(null), 8000)
      } }
      narrationRewrite(template, pendingRewrite.current.onRewrite)
      rewriteTimer.current = setTimeout(() => {
        if (pendingRewrite.current) {
          pendingRewrite.current = null
        }
      }, NARRATION_REWRITE_TIMEOUT_MS)
    } else {
      timer.current = setTimeout(() => setLine(null), 8000)
    }
  }, [clearTimer, clearRewriteTimer, announce, weather, narrationMode, narrationRewrite])

  const canNarrateNow = useCallback(() => {
    const now = performance.now()
    return lastLineTime.current === null || now - lastLineTime.current >= NARRATION_MIN_INTERVAL_MS
  }, [])

  const startNarrationTimer = useCallback(() => {
    clearTimer()
    const now = performance.now()
    const wait = lastLineTime.current === null ? 0 : NARRATION_MIN_INTERVAL_MS - (now - lastLineTime.current)
    timer.current = setTimeout(() => {
      if (pendingEvent.current) {
        narrate(pendingEvent.current, narrationTemplate(pendingEvent.current))
        pendingEvent.current = null
      }
    }, Math.max(0, wait))
  }, [clearTimer, narrate])

  const onStepIn = useCallback((place: Place) => {
    pendingEvent.current = { type: 'step-in', place }
    if (canNarrateNow()) {
      narrate(pendingEvent.current, narrationTemplate(pendingEvent.current))
      pendingEvent.current = null
    } else {
      startNarrationTimer()
    }
  }, [canNarrateNow, narrate, startNarrationTimer])

  const onStepOut = useCallback((place: Place) => {
    pendingEvent.current = { type: 'step-out', place }
    if (canNarrateNow()) {
      narrate(pendingEvent.current, narrationTemplate(pendingEvent.current))
      pendingEvent.current = null
    } else {
      startNarrationTimer()
    }
  }, [canNarrateNow, narrate, startNarrationTimer])

  const onHints = useCallback((newHints: Hint[]) => {
    setHints(newHints)
  }, [])

  const onPosition = useCallback((newPosition: { coordinates: LngLat; bearing: number; streetName: string; neighbourhood: string | null } | null) => {
    setPosition(newPosition)
  }, [])

  // Detect events whenever hints or position change.
  useEffect(() => {
    const landmarks = position
      ? places.filter((place) => place.wikipediaTitle && metresBetween(position.coordinates, place.coordinates) < LANDMARK_METRES)
      : []
    const neighbourhood = position?.neighbourhood ?? null
    const events = walkNarrationEvents({
      hints,
      shownHintIds: shownHintIds.current,
      landmarks,
      shownLandmarkIds: shownLandmarkIds.current,
      weather,
      previousWeather: previousWeather.current,
      stepIn: null,
      stepOut: null,
      neighbourhood,
      previousNeighbourhood: previousNeighbourhood.current,
    })
    previousNeighbourhood.current = neighbourhood
    if (events.length > 0) {
      pendingEvent.current = events[0]
      if (canNarrateNow()) {
        narrate(pendingEvent.current, narrationTemplate(pendingEvent.current))
        pendingEvent.current = null
      } else {
        startNarrationTimer()
      }
    }

    // Announce street name changes through the polite live region (TODO-gameplay.md 4.2 "Screen readers").
    if (position?.streetName && position.streetName !== previousStreetName.current) {
      previousStreetName.current = position.streetName
      announce(`On ${position.streetName}`)
    }
  }, [hints, position, weather, places, canNarrateNow, narrate, startNarrationTimer, announce])

  return { line, announce, onHints, onPosition, onStepIn, onStepOut }
}
