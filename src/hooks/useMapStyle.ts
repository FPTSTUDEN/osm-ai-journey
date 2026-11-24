import { useCallback, useMemo } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { resolveMapStyle, type CompanionMarker, type LabelDensity, type LabelLanguage, type MapStyleTheme, type PlaceIconStyle, type RoadEmphasis, type RouteColor, type RouteStyle, type TravellerMarker, type VisitedMarkers } from '../providers/mapStyle'
import type { UserSettings } from '../types/domain'

/** Shared map-style choices for Settings and the map's Style tab. */
export function useMapStyle(settings: UserSettings, setSettings: Dispatch<SetStateAction<UserSettings>>) {
  const style = useMemo(() => resolveMapStyle(settings.mapStyle), [settings.mapStyle])
  const themeDefaults = useMemo(() => resolveMapStyle({ theme: style.theme }), [style.theme])
  const changed = (keys: readonly (keyof typeof style)[]) => keys.some((key) => style[key] !== themeDefaults[key])
  const themeCustomised = Boolean(settings.mapStyle && Object.keys(settings.mapStyle).some((key) => key !== 'theme' && style[key as keyof typeof style] !== themeDefaults[key as keyof typeof themeDefaults]))
  const applyTheme = useCallback((theme: MapStyleTheme) => {
    setSettings((current) => ({ ...current, mapLook: undefined, mapStyle: { theme } }))
  }, [setSettings])
  const resetTheme = useCallback(() => {
    setSettings((current) => ({ ...current, mapLook: undefined, mapStyle: { theme: resolveMapStyle(current.mapStyle).theme } }))
  }, [setSettings])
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
  const setVisitedMarkers = useCallback((visitedMarkers: VisitedMarkers) => {
    setSettings((current) => ({ ...current, mapStyle: { ...current.mapStyle, visitedMarkers } }))
  }, [setSettings])
  const setPlaceIcons = useCallback((placeIcons: PlaceIconStyle) => {
    setSettings((current) => ({ ...current, mapStyle: { ...current.mapStyle, placeIcons } }))
  }, [setSettings])
  const setLabelLanguage = useCallback((labelLanguage: LabelLanguage) => {
    setSettings((current) => ({ ...current, mapStyle: { ...current.mapStyle, labelLanguage } }))
  }, [setSettings])
  const setLabelDensity = useCallback((labelDensity: LabelDensity) => {
    setSettings((current) => ({ ...current, mapStyle: { ...current.mapStyle, labelDensity } }))
  }, [setSettings])
  const setFogOfWar = useCallback((fogOfWar: boolean) => {
    setSettings((current) => ({ ...current, mapStyle: { ...current.mapStyle, fogOfWar } }))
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
  const resetChoice = useCallback((keys: readonly (keyof NonNullable<UserSettings['mapStyle']>)[]) => {
    setSettings((current) => {
      if (!current.mapStyle) return current
      const remaining = { ...current.mapStyle }
      keys.forEach((key) => { delete remaining[key] })
      return { ...current, mapStyle: Object.keys(remaining).length ? remaining : undefined }
    })
  }, [setSettings])
  const resetVisitedMarkers = useCallback(() => resetChoice(['visitedMarkers']), [resetChoice])
  const resetPlaceIcons = useCallback(() => resetChoice(['placeIcons']), [resetChoice])
  const resetLabels = useCallback(() => resetChoice(['labelLanguage', 'labelDensity']), [resetChoice])
  const resetFogOfWar = useCallback(() => resetChoice(['fogOfWar']), [resetChoice])
  const travellerMarkerCustomised = changed(['travellerMarker'])
  const companionMarkerCustomised = changed(['companionMarker'])
  const routeStyleCustomised = changed(['routeStyle', 'routeColor'])
  const roadStyleCustomised = changed(['walkedRoads', 'roadEmphasis'])
  const visitedMarkersCustomised = changed(['visitedMarkers'])
  const placeIconsCustomised = changed(['placeIcons'])
  const labelsCustomised = changed(['labelLanguage', 'labelDensity'])
  const fogOfWarCustomised = changed(['fogOfWar'])

  return { style, themeCustomised, applyTheme, resetTheme, setTravellerMarker, resetTravellerMarker, travellerMarkerCustomised, setCompanionMarker, resetCompanionMarker, companionMarkerCustomised, setRouteStyle, setRouteColor, resetRouteStyle, routeStyleCustomised, setWalkedRoads, setRoadEmphasis, resetRoadStyle, roadStyleCustomised, setVisitedMarkers, resetVisitedMarkers, visitedMarkersCustomised, setPlaceIcons, resetPlaceIcons, placeIconsCustomised, setLabelLanguage, setLabelDensity, resetLabels, labelsCustomised, setFogOfWar, resetFogOfWar, fogOfWarCustomised }
}

export type MapStyleState = ReturnType<typeof useMapStyle>
