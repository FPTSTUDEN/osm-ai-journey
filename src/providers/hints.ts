import type { Place } from '../types/domain'
import { bearingBetween, metresBetween, turnAngle, type LngLat } from './streetGraph'

/** A rectangle on screen: [x1, y1, x2, y2] in CSS pixels. */
export type ScreenRect = [number, number, number, number]

/** Something drawn on the map that might overlap another: a hint bubble or an edge arrow. */
export interface ScreenObject {
  id: string
  rect: ScreenRect
  /** Focused objects are never hidden. */
  focused?: boolean
  /** Edge arrows win over non-focused bubbles. */
  isEdgeArrow?: boolean
}

/** Return the ids of objects to keep on screen. Focused objects are always kept, then edge arrows, then
 * ordinary bubbles (in input order, closest first). A non-focused object that overlaps a kept object is hidden.
 */
export function resolveCollisions(objects: ScreenObject[]): string[] {
  const ranked = objects.map((object, index) => ({
    object,
    index,
    rank: object.focused ? 0 : object.isEdgeArrow ? 1 : 2,
  }))
  ranked.sort((a, b) => a.rank - b.rank || a.index - b.index)
  const keep = new Set<string>()
  const kept: ScreenObject[] = []
  for (const { object } of ranked) {
    if (kept.some((kept) => overlaps(object.rect, kept.rect))) continue
    keep.add(object.id)
    kept.push(object)
  }
  return objects.filter((object) => keep.has(object.id)).map((object) => object.id)
}

function overlaps([aX1, aY1, aX2, aY2]: ScreenRect, [bX1, bY1, bX2, bY2]: ScreenRect): boolean {
  return aX1 < bX2 && aX2 > bX1 && aY1 < bY2 && aY2 > bY1
}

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
