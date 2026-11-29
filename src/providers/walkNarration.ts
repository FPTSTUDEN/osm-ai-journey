import type { Place } from '../types/domain'
import type { Hint } from './hints'

export type WalkNarrationEvent =
  | { type: 'hint-first-seen'; place: Place; distance: number; angle: number }
  | { type: 'landmark'; place: Place; distance: number }
  | { type: 'weather'; weather: string }
  | { type: 'step-in'; place: Place }
  | { type: 'step-out'; place: Place }

/** At most one narration line every 20 s of walking (TODO-gameplay.md 4.2 "Pacing"). */
export const NARRATION_MIN_INTERVAL_MS = 20_000

/**
 * Detect the narration events that have occurred since the last check.
 *
 * Events are: the first time a hint appears for a place, reaching a landmark (a place
 * with a Wikipedia article within 60 m), weather changes, and stepping in or out.
 * Neighbourhood changes come from map tile labels and are passed in as `neighbourhood`.
 */
export function walkNarrationEvents({
  hints,
  shownHintIds,
  landmarks,
  shownLandmarkIds,
  weather,
  previousWeather,
  stepIn,
  stepOut,
}: {
  hints: Hint[]
  shownHintIds: Set<string>
  landmarks: Place[]
  shownLandmarkIds: Set<string>
  weather: string | null
  previousWeather: string | null
  stepIn: Place | null
  stepOut: Place | null
}): WalkNarrationEvent[] {
  const events: WalkNarrationEvent[] = []

  for (const hint of hints) {
    if (!shownHintIds.has(hint.place.id)) {
      events.push({ type: 'hint-first-seen', place: hint.place, distance: hint.distance, angle: hint.angle })
    }
  }

  for (const landmark of landmarks) {
    if (!shownLandmarkIds.has(landmark.id)) {
      events.push({ type: 'landmark', place: landmark, distance: 0 })
    }
  }

  if (weather && weather !== previousWeather) {
    events.push({ type: 'weather', weather })
  }

  if (stepIn) events.push({ type: 'step-in', place: stepIn })
  if (stepOut) events.push({ type: 'step-out', place: stepOut })

  return events
}

/** Build an immediate template line from data for a narration event. */
export function narrationTemplate(event: WalkNarrationEvent): string {
  switch (event.type) {
    case 'hint-first-seen': {
      const direction = event.angle < -20 ? 'on your left' : event.angle > 20 ? 'on your right' : 'ahead'
      const details = event.place.openingHours ? ` · open until ${event.place.openingHours}` : ''
      return `${direction}: ${event.place.name} · ${event.place.category ?? 'place'}${details}`
    }
    case 'landmark':
      return `Ahead: ${event.place.name}.`
    case 'weather':
      return `The weather is turning ${event.weather}.`
    case 'step-in':
      return `You step into ${event.place.name}.`
    case 'step-out':
      return `You step out of ${event.place.name}.`
  }
}

/** Whether enough time has passed since the last narration line for a new one. */
export function canNarrate(now: number, lastLineTime: number | null): boolean {
  return lastLineTime === null || now - lastLineTime >= NARRATION_MIN_INTERVAL_MS
}
