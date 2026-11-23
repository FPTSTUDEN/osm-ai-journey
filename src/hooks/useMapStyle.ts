import { useCallback, useMemo } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { DEFAULT_MAP_STYLE, resolveMapStyle, type CompanionMarker, type RoadEmphasis, type RouteColor, type RouteStyle, type TravellerMarker } from '../providers/mapStyle'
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
  const setRouteStyle = useCallback((routeStyle: RouteStyle) => {
    setSettings((current) => ({ ...current, mapStyle: { ...current.mapStyle, routeStyle } }))
  }, [setSettings])
  const setRouteColor = useCallback((routeColor: RouteColor) => {
    setSettings((current) => ({ ...current, mapStyle: { ...current.mapStyle, routeColor } }))
  }, [setSettings])
  const setWalkedRoads = useCallback((walkedRoads: boolean) => {
    setSettings((current) => ({ ...current, mapStyle: { ...current.mapStyle, walkedRoads } }))
  }, [setSettings])
  const setRoadEmphasis = useCallback((roadEmphasis: RoadEmphasis) => {
    setSettings((current) => ({ ...current, mapStyle: { ...current.mapStyle, roadEmphasis } }))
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
  const resetRouteStyle = useCallback(() => {
    setSettings((current) => {
      if (!current.mapStyle) return current
      const { routeStyle: _routeStyle, routeColor: _routeColor, ...remaining } = current.mapStyle
      return { ...current, mapStyle: Object.keys(remaining).length ? remaining : undefined }
    })
  }, [setSettings])
  const resetRoadStyle = useCallback(() => {
    setSettings((current) => {
      if (!current.mapStyle) return current
      const { walkedRoads: _walkedRoads, roadEmphasis: _roadEmphasis, ...remaining } = current.mapStyle
      return { ...current, mapStyle: Object.keys(remaining).length ? remaining : undefined }
    })
  }, [setSettings])
  const travellerMarkerCustomised = style.travellerMarker !== DEFAULT_MAP_STYLE.travellerMarker
  const companionMarkerCustomised = style.companionMarker !== DEFAULT_MAP_STYLE.companionMarker
  const routeStyleCustomised = style.routeStyle !== DEFAULT_MAP_STYLE.routeStyle || style.routeColor !== DEFAULT_MAP_STYLE.routeColor
  const roadStyleCustomised = style.walkedRoads !== DEFAULT_MAP_STYLE.walkedRoads || style.roadEmphasis !== DEFAULT_MAP_STYLE.roadEmphasis

  return { style, setTravellerMarker, resetTravellerMarker, travellerMarkerCustomised, setCompanionMarker, resetCompanionMarker, companionMarkerCustomised, setRouteStyle, setRouteColor, resetRouteStyle, routeStyleCustomised, setWalkedRoads, setRoadEmphasis, resetRoadStyle, roadStyleCustomised }
}

export type MapStyleState = ReturnType<typeof useMapStyle>
