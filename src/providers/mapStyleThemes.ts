import type { MapLookChoices } from './mapLook'
import type { MapStyleChoices } from './mapStyle'

export const MAP_STYLE_THEMES = ['field-notes', 'night-city', 'storybook', 'atlas', 'plain'] as const
export type MapStyleTheme = (typeof MAP_STYLE_THEMES)[number]

export type MapStyleThemeDefinition = {
  label: string
  mapLook: MapLookChoices
  mapStyle: Omit<MapStyleChoices, 'theme'>
  spriteStyle: 'classic' | 'anime' | 'watercolor' | 'ink'
}

export const MAP_STYLE_THEME_DEFINITIONS: Record<MapStyleTheme, MapStyleThemeDefinition> = {
  'field-notes': {
    label: 'Field notes',
    mapLook: { palette: true, vignette: true, exploredGlow: true },
    mapStyle: { travellerMarker: 'pin', companionMarker: 'hidden', routeStyle: 'solid', visitedMarkers: 'dots', labelLanguage: 'local' },
    spriteStyle: 'classic',
  },
  'night-city': {
    label: 'Night city',
    mapLook: { palette: true, exploredGlow: true, timeTint: true },
    mapStyle: { travellerMarker: 'pulsing-dot', companionMarker: 'badge', routeStyle: 'glow', visitedMarkers: 'numbered-stops', labelDensity: 'fewer' },
    spriteStyle: 'anime',
  },
  storybook: {
    label: 'Storybook',
    mapLook: { palette: true, vignette: true, buildings3d: false },
    mapStyle: { travellerMarker: 'initial-token', companionMarker: 'walking-beside', routeStyle: 'footsteps', visitedMarkers: 'stamps', labelLanguage: 'both' },
    spriteStyle: 'watercolor',
  },
  atlas: {
    label: 'Atlas',
    mapLook: { palette: false, hillshade: true },
    mapStyle: { travellerMarker: 'direction-arrow', companionMarker: 'hidden', routeStyle: 'inked', visitedMarkers: 'numbered-stops', labelDensity: 'landmarks-only' },
    spriteStyle: 'ink',
  },
  plain: {
    label: 'Plain',
    mapLook: { palette: false, vignette: false, exploredGlow: false, buildings3d: false, globe: false, timeTint: false, flowingRoutes: false, hillshade: false },
    mapStyle: { travellerMarker: 'pin', companionMarker: 'hidden', routeStyle: 'solid', visitedMarkers: 'dots', labelLanguage: 'local', labelDensity: 'all' },
    spriteStyle: 'classic',
  },
}
