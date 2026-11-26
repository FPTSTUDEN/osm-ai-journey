import { MAP_STYLE_THEME_DEFINITIONS } from './mapStyleThemes'
import type { MapStyleTheme } from './mapStyleThemes'

/**
 * Optional map effects. Each one is switched on or off by itself (Settings → Map look, or the Layers button on
 * the map); none depends on another. Only the user's explicit choices are saved, so changing a default later
 * reaches everyone who never touched that switch.
 */
export const MAP_LOOK_EFFECTS = ['palette', 'vignette', 'exploredGlow', 'buildings3d', 'globe', 'timeTint', 'flowingRoutes', 'hillshade'] as const
export type MapLookEffect = (typeof MAP_LOOK_EFFECTS)[number]
export type MapLookChoices = Partial<Record<MapLookEffect, boolean>>
export type MapLook = Record<MapLookEffect, boolean>

export const MAP_LOOK_INFO: Record<MapLookEffect, { label: string; description: string; animated?: boolean; online?: string }> = {
  palette: { label: 'App colours', description: 'Recolours water, parks, roads and buildings to match the app.' },
  vignette: { label: 'Vignette and grain', description: 'Darker edges and a faint paper texture over the map.' },
  exploredGlow: { label: 'Explored glow', description: 'A soft light around places you have visited; the rest of the map is slightly dimmed.' },
  buildings3d: { label: '3D buildings', description: 'Raised buildings from zoom 14, and a gentle tilt when you arrive somewhere.', animated: true },
  globe: { label: 'Globe when zoomed out', description: 'Shows the Earth as a globe with an atmosphere below zoom 5, so long journeys curve over it.' },
  timeTint: { label: 'Time-of-day tint', description: 'Shifts the map with your device clock: warm at dawn and dusk, blue at night. Never the photo.' },
  flowingRoutes: { label: 'Flowing route lines', description: 'A slow light moving along walking routes, towards the destination.', animated: true },
  hillshade: { label: 'Hill shading', description: 'Shaded relief for hilly places.', online: 'Downloads elevation tiles from Amazon’s public terrain dataset.' },
}

/** 3D buildings cost frame rate on small, weak devices, so phones start with them off. */
export function defaultMapLook(isPhone: boolean): MapLook {
  return { palette: true, vignette: true, exploredGlow: true, buildings3d: !isPhone, globe: true, timeTint: false, flowingRoutes: false, hillshade: false }
}

export function resolveMapLook(choices: MapLookChoices | undefined, isPhone: boolean, theme: MapStyleTheme = 'field-notes'): MapLook {
  return { ...defaultMapLook(isPhone), ...MAP_STYLE_THEME_DEFINITIONS[theme].mapLook, ...(choices ?? {}) }
}

/** Keeps known effects with boolean values; drops anything else from saved settings. */
export function normalizeMapLookChoices(value: unknown): MapLookChoices | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const choices: MapLookChoices = {}
  for (const effect of MAP_LOOK_EFFECTS) {
    const choice = (value as Record<string, unknown>)[effect]
    if (typeof choice === 'boolean') choices[effect] = choice
  }
  return Object.keys(choices).length ? choices : undefined
}

export type MapLookContext = { motionEnabled: boolean; localArchive: boolean }

/** Why an effect that is switched on is not (fully) showing right now, or null. */
export function mapLookNotice(effect: MapLookEffect, context: MapLookContext): string | null {
  if (context.localArchive && effect === 'palette') return 'Unavailable with a local map archive: it uses its own colours.'
  if (context.localArchive && effect === 'buildings3d') return 'Unavailable with a local map archive: it has no building heights.'
  if (!context.motionEnabled && effect === 'flowingRoutes') return 'Paused: motion is off.'
  if (!context.motionEnabled && effect === 'buildings3d') return 'Buildings show; the arrival tilt is paused because motion is off.'
  return null
}

export type DayPhase = 'dawn' | 'day' | 'dusk' | 'night'

export function dayPhase(hour: number): DayPhase {
  if (hour >= 5 && hour < 8) return 'dawn'
  if (hour >= 8 && hour < 17) return 'day'
  if (hour >= 17 && hour < 20) return 'dusk'
  return 'night'
}

/**
 * Sunrise and sunset for a date and place, in minutes after midnight UTC (NOAA approximation, no network).
 * Returns null during polar day or night. Values can fall outside 0–1440; callers compare them on a 24-hour circle.
 */
export function solarTimes(date: Date, coordinates: [number, number]): { sunrise: number; sunset: number } | null {
  const [longitude, latitude] = coordinates
  const startOfYear = Date.UTC(date.getUTCFullYear(), 0, 0)
  const dayOfYear = Math.floor((date.getTime() - startOfYear) / 86_400_000)
  const gamma = (2 * Math.PI / 365) * (dayOfYear - 1 + (date.getUTCHours() - 12) / 24)
  const equationOfTime = 229.18 * (0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma) - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma))
  const declination = 0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma) - 0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma) - 0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma)
  const latitudeRad = latitude * Math.PI / 180
  const cosHourAngle = Math.cos(90.833 * Math.PI / 180) / (Math.cos(latitudeRad) * Math.cos(declination)) - Math.tan(latitudeRad) * Math.tan(declination)
  if (cosHourAngle < -1 || cosHourAngle > 1) return null
  const hourAngle = Math.acos(cosHourAngle) * 180 / Math.PI
  const solarNoon = 720 - 4 * longitude - equationOfTime
  return { sunrise: solarNoon - 4 * hourAngle, sunset: solarNoon + 4 * hourAngle }
}

/** Minutes from `from` forward to `to` on a 24-hour circle (0 to 1439). */
function minutesUntil(from: number, to: number) {
  return (((to - from) % 1440) + 1440) % 1440
}

function utcMinutes(date: Date) {
  return date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60
}

/** Minutes until sunset at the place, or null in polar day or night. */
export function minutesToSunset(date: Date, coordinates: [number, number]): number | null {
  const times = solarTimes(date, coordinates)
  return times ? minutesUntil(utcMinutes(date), times.sunset) : null
}

/**
 * Day phase at a place from its sunrise and sunset. Dawn runs from 30 minutes before sunrise to 1 hour after; dusk
 * from 1 hour before sunset to 30 minutes after. The comparison is in UTC, so it is right for any device time zone.
 * Polar day and night fall back to the fixed hours of the device clock.
 */
export function dayPhaseFor(date: Date, coordinates: [number, number]): DayPhase {
  const times = solarTimes(date, coordinates)
  if (!times) return dayPhase(date.getHours())
  const now = utcMinutes(date)
  const sinceDawn = minutesUntil(times.sunrise - 30, now)
  const dawnLength = 90
  const dayLength = minutesUntil(times.sunrise + 60, times.sunset - 60)
  const duskLength = 90
  if (sinceDawn < dawnLength) return 'dawn'
  if (sinceDawn < dawnLength + dayLength) return 'day'
  if (sinceDawn < dawnLength + dayLength + duskLength) return 'dusk'
  return 'night'
}
