import type { JourneyLeg } from '../types/domain'
import { MAP_STYLE_THEMES, MAP_STYLE_THEME_DEFINITIONS } from './mapStyleThemes'
import type { MapStyleTheme, MapStyleThemeDefinition } from './mapStyleThemes'

export { MAP_STYLE_THEMES, MAP_STYLE_THEME_DEFINITIONS }
export type { MapStyleTheme, MapStyleThemeDefinition }

export const TRAVELLER_MARKERS = ['pin', 'pulsing-dot', 'initial-token', 'direction-arrow'] as const
export type TravellerMarker = (typeof TRAVELLER_MARKERS)[number]

export const COMPANION_MARKERS = ['hidden', 'badge', 'walking-beside'] as const
export type CompanionMarker = (typeof COMPANION_MARKERS)[number]
export const ROUTE_STYLES = ['solid', 'footsteps', 'inked', 'glow'] as const
export type RouteStyle = (typeof ROUTE_STYLES)[number]
export const ROUTE_COLORS = ['theme', 'companion'] as const
export type RouteColor = (typeof ROUTE_COLORS)[number]
export const ROAD_EMPHASIS = ['normal', 'footpaths', 'focus-route'] as const
export type RoadEmphasis = (typeof ROAD_EMPHASIS)[number]
export const VISITED_MARKERS = ['dots', 'numbered-stops', 'stamps', 'photo-thumbnails'] as const
export type VisitedMarkers = (typeof VISITED_MARKERS)[number]
export const PLACE_ICON_STYLES = ['standard', 'category-dots'] as const
export type PlaceIconStyle = (typeof PLACE_ICON_STYLES)[number]
export const LABEL_LANGUAGES = ['local', 'english', 'both'] as const
export type LabelLanguage = (typeof LABEL_LANGUAGES)[number]
export const LABEL_DENSITIES = ['all', 'fewer', 'landmarks-only'] as const
export type LabelDensity = (typeof LABEL_DENSITIES)[number]

export type MapStyleChoices = Partial<{
  theme: MapStyleTheme
  travellerMarker: TravellerMarker
  companionMarker: CompanionMarker
  routeStyle: RouteStyle
  routeColor: RouteColor
  walkedRoads: boolean
  roadEmphasis: RoadEmphasis
  visitedMarkers: VisitedMarkers
  placeIcons: PlaceIconStyle
  labelLanguage: LabelLanguage
  labelDensity: LabelDensity
  fogOfWar: boolean
}>

export type MapStyle = {
  [Key in keyof MapStyleChoices]-?: NonNullable<MapStyleChoices[Key]>
}

export type RouteLineAppearance = {
  color: string
  width: number
  opacity: number
  dasharray?: number[]
  blur?: number
  underlay?: { color: string; width: number; opacity: number; blur?: number }
}

export function routeLineAppearance(style: RouteStyle, color: string, width: number, opacity: number): RouteLineAppearance {
  const line: RouteLineAppearance = { color, width, opacity }
  if (style === 'footsteps') line.dasharray = [0.15, 2.1]
  if (style === 'inked') line.underlay = { color: '#172521', width: width + 3, opacity }
  if (style === 'glow') {
    line.width = Math.max(2, width - 1)
    line.underlay = { color, width: width + 6, opacity: opacity * 0.38, blur: 4 }
  }
  return line
}

export const DEFAULT_MAP_STYLE: MapStyle = {
  theme: 'field-notes',
  travellerMarker: 'pin',
  companionMarker: 'hidden',
  routeStyle: 'solid',
  routeColor: 'theme',
  walkedRoads: false,
  roadEmphasis: 'normal',
  visitedMarkers: 'dots',
  placeIcons: 'standard',
  labelLanguage: 'local',
  labelDensity: 'all',
  fogOfWar: false,
}

/** Resolve absent choices to today's map appearance and drop malformed or newer unsupported values on load. */
export function normalizeMapStyleChoices(value: unknown): MapStyleChoices | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const saved = value as Record<string, unknown>
  const choices: MapStyleChoices = {}
  const enumChoice = <T extends string>(key: string, options: readonly T[]): T | undefined => {
    const candidate = saved[key]
    return typeof candidate === 'string' && options.includes(candidate as T) ? candidate as T : undefined
  }

  const theme = enumChoice('theme', MAP_STYLE_THEMES)
  const travellerMarker = enumChoice('travellerMarker', TRAVELLER_MARKERS)
  const companionMarker = enumChoice('companionMarker', COMPANION_MARKERS)
  const routeStyle = enumChoice('routeStyle', ROUTE_STYLES)
  const routeColor = enumChoice('routeColor', ROUTE_COLORS)
  const roadEmphasis = enumChoice('roadEmphasis', ROAD_EMPHASIS)
  const visitedMarkers = enumChoice('visitedMarkers', VISITED_MARKERS)
  const placeIcons = enumChoice('placeIcons', PLACE_ICON_STYLES)
  const labelLanguage = enumChoice('labelLanguage', LABEL_LANGUAGES)
  const labelDensity = enumChoice('labelDensity', LABEL_DENSITIES)

  if (theme) choices.theme = theme
  if (travellerMarker) choices.travellerMarker = travellerMarker
  if (companionMarker) choices.companionMarker = companionMarker
  if (routeStyle) choices.routeStyle = routeStyle
  if (routeColor) choices.routeColor = routeColor
  if (typeof saved.walkedRoads === 'boolean') choices.walkedRoads = saved.walkedRoads
  if (roadEmphasis) choices.roadEmphasis = roadEmphasis
  if (visitedMarkers) choices.visitedMarkers = visitedMarkers
  if (placeIcons) choices.placeIcons = placeIcons
  if (labelLanguage) choices.labelLanguage = labelLanguage
  if (labelDensity) choices.labelDensity = labelDensity
  if (typeof saved.fogOfWar === 'boolean') choices.fogOfWar = saved.fogOfWar

  return Object.keys(choices).length ? choices : undefined
}

export function resolveMapStyle(choices: MapStyleChoices | undefined): MapStyle {
  const theme = choices?.theme ?? 'field-notes'
  return { ...DEFAULT_MAP_STYLE, ...MAP_STYLE_THEME_DEFINITIONS[theme].mapStyle, ...(choices ?? {}), theme }
}

/** Return the final direction of the latest leg, or north before the first move. */
export function travellerMarkerBearing(legs: readonly JourneyLeg[] | undefined): number {
  const leg = legs?.at(-1)
  if (!leg) return 0
  const points = leg.geometry && leg.geometry.length > 1
    ? leg.geometry
    : leg.from ? [leg.from.coordinates, leg.to.coordinates] : []
  if (points.length < 2) return 0

  const [fromLng, fromLat] = points[points.length - 2]
  const [toLng, toLat] = points[points.length - 1]
  const fromLatitude = fromLat * Math.PI / 180
  const toLatitude = toLat * Math.PI / 180
  const longitudeDelta = (toLng - fromLng) * Math.PI / 180
  const y = Math.sin(longitudeDelta) * Math.cos(toLatitude)
  const x = Math.cos(fromLatitude) * Math.sin(toLatitude) - Math.sin(fromLatitude) * Math.cos(toLatitude) * Math.cos(longitudeDelta)
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360
}
