import type { ChatEntry, JourneyActionType, Place } from '../types/domain'

export type DoAction = {
  type: JourneyActionType
  label: string
  text: string
  requestsReply: boolean
  /** Shown pressed (Walk while walking). */
  active?: boolean
}

/**
 * How the Walk button behaves: `off` and `on` toggle walk mode; `open-map` only opens the map (devices without a
 * keyboard, until tap-to-walk exists); undefined hides it (the map is open on such a device, or no map is available).
 */
export type WalkActionState = 'off' | 'on' | 'open-map'

const ENTERABLE_PLACES = new Set([
  'cafe', 'restaurant', 'bar', 'pub', 'fast food', 'food court',
  'museum', 'gallery', 'library', 'theatre', 'cinema',
  'church', 'mosque', 'temple', 'synagogue',
  'shop', 'market', 'marketplace', 'station', 'railway station', 'bus station', 'mall', 'supermarket',
])

const SEATABLE_PLACES = new Set([
  'cafe', 'restaurant', 'bar', 'pub', 'park', 'garden', 'square', 'fountain', 'bench',
])

function placeTypes(place: Place) {
  return [place.category, place.subcategory]
    .filter((value): value is string => Boolean(value))
    .map((value) => value.toLocaleLowerCase().replace(/_/g, ' '))
}

function hasType(place: Place, types: Set<string>) {
  return placeTypes(place).some((value) => types.has(value))
}

export function availableDoActions(place: Place | null, state: { inside: boolean; sitting: boolean; walk?: WalkActionState }): DoAction[] {
  const actions: DoAction[] = []

  if (place) {
    const enterable = hasType(place, ENTERABLE_PLACES)
    const sitable = hasType(place, SEATABLE_PLACES)
    if (state.inside) {
      actions.push({ type: 'step-out', label: 'Step out', text: `You step back outside ${place.name}.`, requestsReply: true })
    } else if (enterable) {
      actions.push({ type: 'step-in', label: 'Step in', text: `You step into ${place.name}.`, requestsReply: true })
    }

    actions.push({ type: 'look-around', label: 'Look around', text: `You look around ${place.name}.`, requestsReply: true })

    if (state.sitting) {
      actions.push({ type: 'stand-up', label: 'Stand up', text: `You stand up at ${place.name}.`, requestsReply: false })
    } else if (sitable) {
      const text = hasType(place, new Set(['park', 'garden', 'square', 'fountain']))
        ? `You sit by ${place.name}.`
        : `You sit down at ${place.name}.`
      actions.push({ type: 'sit-down', label: 'Sit down', text, requestsReply: true })
    }
    actions.push({ type: 'wait', label: 'Wait until…', text: '', requestsReply: false })
  }

  // Walk starts or stops walk mode (TODO-gameplay.md 4.2). It adds no story entry: the walk itself is the story.
  if (state.walk) actions.push({ type: 'walk', label: 'Walk', text: '', requestsReply: false, active: state.walk === 'on' })
  return actions
}

/**
 * Returns true when the Walk action should be hidden (map panel is open on a phone-sized screen).
 * Matches the TODO-gameplay.md rule: "Walk only opens the map to choose a place ... and is hidden while the map is open."
 */
export function walkActionHiddenOnPhone(mapOpen: boolean, viewportWidth: number): boolean {
  return mapOpen && viewportWidth <= 520
}

export function recordJourneyAction(entries: ChatEntry[], action: ChatEntry): ChatEntry[] {
  const previous = entries.at(-1)
  const age = previous?.role === 'action' ? Date.parse(action.createdAt) - Date.parse(previous.createdAt) : Number.POSITIVE_INFINITY
  if (previous?.role === 'action' && previous.actionType === action.actionType && previous.placeId === action.placeId && age >= 0 && age <= 30_000) {
    return [...entries.slice(0, -1), { ...action, id: previous.id }]
  }
  return [...entries, action]
}

export function currentPlaceActivity(entries: ChatEntry[], placeId: string | undefined) {
  if (!placeId) return { inside: false, sitting: false }
  let startIndex = 0
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    if (entries[index].role === 'event' && entries[index].placeId === placeId) {
      startIndex = index + 1
      break
    }
  }

  const state = { inside: false, sitting: false }
  for (const entry of entries.slice(startIndex)) {
    if (entry.role !== 'action' || entry.placeId !== placeId) continue
    if (entry.actionType === 'step-in') {
      state.inside = true
      state.sitting = false
    } else if (entry.actionType === 'step-out') {
      state.inside = false
      state.sitting = false
    } else if (entry.actionType === 'sit-down') {
      state.sitting = true
    } else if (entry.actionType === 'stand-up') {
      state.sitting = false
    }
  }
  return state
}
