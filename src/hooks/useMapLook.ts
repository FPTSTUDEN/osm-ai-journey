import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { dayPhase, dayPhaseFor, minutesToSunset, resolveMapLook, type DayPhase, type MapLookEffect } from '../providers/mapLook'
import type { UserSettings } from '../types/domain'

const PHONE_QUERY = '(max-width: 520px)'

export type PlacePhase = { phase: DayPhase; minutesToSunset: number | null }

function readPhase(coordinates: [number, number] | null | undefined): PlacePhase {
  const now = new Date()
  if (!coordinates) return { phase: dayPhase(now.getHours()), minutesToSunset: null }
  return { phase: dayPhaseFor(now, coordinates), minutesToSunset: minutesToSunset(now, coordinates) }
}

/**
 * Day phase at a place from its sunrise and sunset, rechecked every minute. Without a place it falls back to the
 * device clock's fixed hours. Shared by the map's time tint and the scene, so they always agree.
 */
export function usePlacePhase(coordinates: [number, number] | null | undefined): PlacePhase {
  const longitude = coordinates?.[0]
  const latitude = coordinates?.[1]
  const [state, setState] = useState(() => readPhase(coordinates))
  useEffect(() => {
    const point: [number, number] | null = longitude === undefined || latitude === undefined ? null : [longitude, latitude]
    const update = () => setState((current) => {
      const next = readPhase(point)
      return next.phase === current.phase && next.minutesToSunset === current.minutesToSunset ? current : next
    })
    update()
    const timer = window.setInterval(update, 60 * 1000)
    return () => window.clearInterval(timer)
  }, [latitude, longitude])
  return state
}

/** Map look switches shared by Settings and the map's Layers popover. */
export function useMapLook(settings: UserSettings, setSettings: Dispatch<SetStateAction<UserSettings>>, motionEnabled: boolean, localArchive: boolean, placePhase: DayPhase) {
  // Decided once per session: the default for 3D buildings should not flip while a window is resized.
  const [isPhone] = useState(() => window.matchMedia(PHONE_QUERY).matches)
  const theme = settings.mapStyle?.theme ?? 'field-notes'
  const look = useMemo(() => resolveMapLook(settings.mapLook, isPhone, theme), [isPhone, settings.mapLook, theme])
  const phase = theme === 'night-city' && look.timeTint ? 'night' : placePhase
  const context = useMemo(() => ({ motionEnabled, localArchive }), [localArchive, motionEnabled])
  const set = useCallback((effect: MapLookEffect, on: boolean) => {
    setSettings((current) => ({ ...current, mapLook: { ...current.mapLook, [effect]: on } }))
  }, [setSettings])
  const reset = useCallback(() => setSettings((current) => ({ ...current, mapLook: undefined })), [setSettings])
  const themeDefaults = resolveMapLook(undefined, isPhone, theme)
  const customised = Boolean(settings.mapLook && Object.entries(settings.mapLook).some(([key, value]) => themeDefaults[key as MapLookEffect] !== value))
  return { look, phase, context, set, reset, customised }
}

export type MapLookState = ReturnType<typeof useMapLook>
