import type { Place } from '../types/domain'
import { bearingBetween, metresBetween, turnAngle, type LngLat } from './streetGraph'

/** A place the traveller could step into while walking, with how far and in which direction it lies. */
export type Hint = {
  place: Place
  /** Metres from the traveller to the place. */
  distance: number
  /** Compass bearing from the traveller to the place (0 = north). */
  bearing: number
  /** Angle from the traveller's facing direction (negative = left, positive = right). */
  angle: number
  /** The place is saved ("Want to go"), so it shows from farther away and with a gold outline. */
  saved: boolean
  /** The place has already been visited, so it shows with a small tick. */
  visited: boolean
}

/** Default radius for ordinary hints: only places within 40 m are offered. */
export const HINT_METRES = 40
/** Saved "Want to go" places show from twice as far. */
export const SAVED_HINT_METRES = 80
/** At most this many hints are shown at once, closest first. */
export const HINT_LIMIT = 5
/** Places behind the traveller (more than 90° off the facing direction) are not hints. */
export const HINT_ANGLE_DEG = 90

/**
 * Pick the places the traveller is offered as hints while walking.
 *
 * Only places ahead or to either side (within ±90° of the facing direction) qualify. Ordinary places must be
 * within `maxMetres`; saved "Want to go" places within `savedMetres`. Visited places are flagged. Results are
 * sorted by distance and capped at `limit`.
 */
export function selectHints({
  places,
  position,
  bearing,
  savedPlaces,
  visitedPlaceIds,
  maxMetres = HINT_METRES,
  savedMetres = SAVED_HINT_METRES,
  limit = HINT_LIMIT,
}: {
  places: Place[]
  position: LngLat
  bearing: number
  savedPlaces: Place[]
  visitedPlaceIds: Set<string>
  maxMetres?: number
  savedMetres?: number
  limit?: number
}): Hint[] {
  const savedById = new Map(savedPlaces.map((place) => [place.id, place]))
  const hints: Hint[] = []

  for (const place of places) {
    const distance = metresBetween(position, place.coordinates)
    const reach = savedById.has(place.id) ? savedMetres : maxMetres
    if (distance > reach) continue

    const placeBearing = bearingBetween(position, place.coordinates)
    const angle = turnAngle(bearing, placeBearing)
    if (Math.abs(angle) > HINT_ANGLE_DEG) continue

    hints.push({
      place,
      distance,
      bearing: placeBearing,
      angle,
      saved: savedById.has(place.id),
      visited: visitedPlaceIds.has(place.id),
    })
  }

  hints.sort((a, b) => a.distance - b.distance)
  return hints.slice(0, limit)
}
