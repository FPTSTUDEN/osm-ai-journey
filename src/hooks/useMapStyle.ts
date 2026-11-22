import { useCallback, useMemo } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { DEFAULT_MAP_STYLE, resolveMapStyle, type CompanionMarker, type TravellerMarker } from '../providers/mapStyle'
import type { UserSettings } from '../types/domain'

/** Shared map-style choices for Settings and the map's Style tab. */
export function useMapStyle(settings: UserSettings, setSettings: Dispatch<SetStateAction<UserSettings>>) {
  const style = useMemo(() => resolveMapStyle(settings.mapStyle), [settings.mapStyle])
  const setTravellerMarker = useCallback((travellerMarker: TravellerMarker) => {
    setSettings((current) => ({ ...current, mapStyle: { ...current.mapStyle, travellerMarker } }))
  }, [setSettings])
  const setCompanionMarker = useCallback((companionMarker: CompanionMarker) => {
    setSettings((current) => ({ ...current, mapStyle: { ...current.mapStyle, companionMarker } }))
  }, [setSettings])
  const resetTravellerMarker = useCallback(() => {
    setSettings((current) => {
      if (!current.mapStyle) return current
      const { travellerMarker: _travellerMarker, ...remaining } = current.mapStyle
      return { ...current, mapStyle: Object.keys(remaining).length ? remaining : undefined }
    })
  }, [setSettings])
  const resetCompanionMarker = useCallback(() => {
    setSettings((current) => {
      if (!current.mapStyle) return current
      const { companionMarker: _companionMarker, ...remaining } = current.mapStyle
      return { ...current, mapStyle: Object.keys(remaining).length ? remaining : undefined }
    })
  }, [setSettings])
  const travellerMarkerCustomised = style.travellerMarker !== DEFAULT_MAP_STYLE.travellerMarker
  const companionMarkerCustomised = style.companionMarker !== DEFAULT_MAP_STYLE.companionMarker

  return { style, setTravellerMarker, resetTravellerMarker, travellerMarkerCustomised, setCompanionMarker, resetCompanionMarker, companionMarkerCustomised }
}

export type MapStyleState = ReturnType<typeof useMapStyle>
