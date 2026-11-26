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

/** NOAA solar approximation: sunrise/sunset (local minutes from midnight) for a date and coordinates. */
function solarTimes(date: Date, coordinates: [number, number]): { sunrise: number; sunset: number } | null {
  const [longitude, latitude] = coordinates
  const dayOfYear = Math.floor((date.getTime() - new Date(date.getFullYear(), 0, 0).getTime()) / 86400000)
  const hourAngle = 0.01720279239 * (dayOfYear - 1 + (12 - longitude / 15) / 24)
  const meanAnomaly = 0.0334236 * Math.sin(hourAngle - 0.048869)
  const eclipticLongitude = hourAngle + 0.0334236 * Math.sin(hourAngle - 0.048869) + 0.0034907 * Math.sin(2 * hourAngle - 0.057625)
  const declination = Math.asin(0.39779 * Math.sin(eclipticLongitude - 0.0034907 * Math.sin(2 * hourAngle - 0.057625)))
  const equationOfTime = 0.00286 - 0.04849 * Math.cos(hourAngle) - 0.003839 * Math.sin(hourAngle) - 0.002042 * Math.cos(2 * hourAngle) - 0.000823 * Math.sin(2 * hourAngle)
  const solarNoon = 720 - 4 * longitude - equationOfTime * 229.18
  const hourAngleSunrise = Math.acos(-Math.tan((latitude * Math.PI) / 180) * Math.tan(declination)) * (180 / Math.PI)
  const isPolar = Number.isNaN(hourAngleSunrise)
  if (isPolar) return null
  const sunrise = solarNoon - hourAngleSunrise * 4
  const sunset = solarNoon + hourAngleSunrise * 4
  return { sunrise, sunset }
}

/**
 * Day phase from the local date and coordinates, using sunrise/sunset. Dawn starts 30 minutes before
 * sunrise and ends 1 hour after; dusk starts 1 hour before sunset and ends 30 minutes after. Polar day
 * and night fall back to fixed hours.
 */
export function dayPhaseFor(date: Date, coordinates: [number, number]): DayPhase {
  const [longitude] = coordinates
  const times = solarTimes(date, coordinates)
  if (!times) return dayPhase(date.getHours())
  const minutes = date.getHours() * 60 + date.getMinutes()
  const dawnStart = times.sunrise - 30
  const dawnEnd = times.sunrise + 60
  const duskStart = times.sunset - 60
  const duskEnd = times.sunset + 30
  if (minutes >= dawnStart && minutes < dawnEnd) return 'dawn'
  if (minutes >= dawnEnd && minutes < duskStart) return 'day'
  if (minutes >= duskStart && minutes < duskEnd) return 'dusk'
  return 'night'
}
