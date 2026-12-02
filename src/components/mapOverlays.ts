/**
 * Overlay layer helpers: highlights, saved places, and the shared utilities they both use.
 *
 * "Overlays" are GeoJSON layers drawn on top of the map style to represent known `Place` objects
 * (highlights a companion or the user picked, "want to go" saved places). They are distinct from
 * the map style's own POI icons.
 */
import type { DataDrivenPropertyValueSpecification, ExpressionSpecification, Map as MapLibreMap } from 'maplibre-gl'
import type { Place } from '../types/domain'
import { labelTextFieldExpression } from './mapStyleEffects'
import type { LabelLanguage } from '../providers/mapStyle'

export type OverlayKind = 'highlight' | 'saved' | 'visited'

export const HIGHLIGHT_SOURCE = 'place-highlights'
export const HIGHLIGHT_LAYERS = ['place-highlights-halo', 'place-highlights-dot', 'place-highlights-label'] as const

/** The style's own POI icons are faded while a highlight is active, so the matches stand out. */
export const DIMMED_OPACITY = 0.3

export const SAVED_SOURCE = 'saved-places'
export const SAVED_LAYERS = ['saved-places-ring', 'saved-places-dot', 'saved-places-label'] as const
export const SAVED_COLOR = '#f2c46d'

/** The style's label font, if it has glyphs. Local archive styles have none, so overlays there get no labels. */
export function styleFont(map: MapLibreMap): string[] | undefined {
  const style = map.getStyle()
  if (!style.glyphs) return undefined
  return style.layers.flatMap((layer) =>
    layer.type === 'symbol' && Array.isArray(layer.layout?.['text-font'])
      ? [layer.layout['text-font'] as string[]]
      : [],
  )[0]
}

export function overlayCollection(places: Place[], kind: OverlayKind, focusId: string | null) {
  return {
    type: 'FeatureCollection' as const,
    features: places.map((place) => ({
      type: 'Feature' as const,
      properties: {
        overlay: kind,
        placeId: place.id,
        name: place.name,
        'name:en': place.englishName ?? '',
        name_int: place.internationalName ?? '',
        focus: place.id === focusId,
      },
      geometry: { type: 'Point' as const, coordinates: place.coordinates },
    })),
  }
}

/** Apply highlight layers to the map. Must be called after the style is loaded. */
export function applyHighlightLayers(
  map: MapLibreMap,
  highlights: Place[],
  focusId: string | null,
  highlightColor: string,
  labelLanguage: LabelLanguage,
  dimmedRef: Map<string, { icon: DataDrivenPropertyValueSpecification<number> | undefined; text: DataDrivenPropertyValueSpecification<number> | undefined }>,
) {
  const data = overlayCollection(highlights, 'highlight', focusId)
  const existing = map.getSource(HIGHLIGHT_SOURCE) as import('maplibre-gl').GeoJSONSource | undefined
  if (existing) { existing.setData(data); return }

  map.addSource(HIGHLIGHT_SOURCE, { type: 'geojson', data })
  const font = styleFont(map)
  const focus: ExpressionSpecification = ['==', ['get', 'focus'], true]
  const layers: Array<Parameters<MapLibreMap['addLayer']>[0] & { id: string }> = [
    {
      id: 'place-highlights-halo', type: 'circle', source: HIGHLIGHT_SOURCE,
      paint: { 'circle-radius': ['case', focus, 16, 10], 'circle-color': highlightColor, 'circle-opacity': ['case', focus, 0.32, 0.16], 'circle-stroke-color': '#12201c', 'circle-stroke-width': 2.5, 'circle-stroke-opacity': 0.9 },
    },
    {
      id: 'place-highlights-dot', type: 'circle', source: HIGHLIGHT_SOURCE,
      paint: { 'circle-radius': ['case', focus, 6, 4.5], 'circle-color': highlightColor, 'circle-stroke-color': '#f4f1df', 'circle-stroke-width': 1.5 },
    },
  ]
  if (font) {
    layers.push({
      id: 'place-highlights-label', type: 'symbol', source: HIGHLIGHT_SOURCE, minzoom: 13,
      layout: { 'text-field': labelTextFieldExpression(labelLanguage), 'text-font': font, 'text-size': ['case', focus, 12.5, 11], 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-optional': true, 'text-allow-overlap': true, 'text-ignore-placement': true, 'text-max-width': 9 },
      paint: { 'text-color': '#eef4e6', 'text-halo-color': '#12201c', 'text-halo-width': 1.4 },
    } as Parameters<MapLibreMap['addLayer']>[0] & { id: string })
  }
  for (const layer of layers) if (!map.getLayer(layer.id)) map.addLayer(layer)

  for (const layer of map.getStyle().layers) {
    if (layer.type !== 'symbol' || !('source-layer' in layer) || layer['source-layer'] !== 'poi' || dimmedRef.has(layer.id)) continue
    dimmedRef.set(layer.id, { icon: map.getPaintProperty(layer.id, 'icon-opacity'), text: map.getPaintProperty(layer.id, 'text-opacity') })
    map.setPaintProperty(layer.id, 'icon-opacity', DIMMED_OPACITY)
    map.setPaintProperty(layer.id, 'text-opacity', DIMMED_OPACITY)
  }
}

export function removeHighlightLayers(
  map: MapLibreMap,
  dimmedRef: Map<string, { icon: DataDrivenPropertyValueSpecification<number> | undefined; text: DataDrivenPropertyValueSpecification<number> | undefined }>,
) {
  for (const id of HIGHLIGHT_LAYERS) if (map.getLayer(id)) map.removeLayer(id)
  if (map.getSource(HIGHLIGHT_SOURCE)) map.removeSource(HIGHLIGHT_SOURCE)
  for (const [id, original] of dimmedRef) {
    if (!map.getLayer(id)) continue
    map.setPaintProperty(id, 'icon-opacity', original.icon ?? 1)
    map.setPaintProperty(id, 'text-opacity', original.text ?? 1)
  }
}

/** Apply saved-places layers to the map. Must be called after the style is loaded. */
export function applySavedPlacesLayers(map: MapLibreMap, savedPlaces: Place[], labelLanguage: LabelLanguage) {
  const data = overlayCollection(savedPlaces, 'saved', null)
  const existing = map.getSource(SAVED_SOURCE) as import('maplibre-gl').GeoJSONSource | undefined
  if (existing) { existing.setData(data); return }

  map.addSource(SAVED_SOURCE, { type: 'geojson', data })
  const font = styleFont(map)
  const layers: Array<Parameters<MapLibreMap['addLayer']>[0] & { id: string }> = [
    { id: 'saved-places-ring', type: 'circle', source: SAVED_SOURCE, paint: { 'circle-radius': 7, 'circle-color': '#12201c', 'circle-opacity': 0.85, 'circle-stroke-color': SAVED_COLOR, 'circle-stroke-width': 2.5 } },
    { id: 'saved-places-dot', type: 'circle', source: SAVED_SOURCE, paint: { 'circle-radius': 2.5, 'circle-color': SAVED_COLOR } },
  ]
  if (font) {
    layers.push({
      id: 'saved-places-label', type: 'symbol', source: SAVED_SOURCE, minzoom: 13,
      layout: { 'text-field': labelTextFieldExpression(labelLanguage), 'text-font': font, 'text-size': 11, 'text-offset': [0, 1.2], 'text-anchor': 'top', 'text-optional': true, 'text-max-width': 9 },
      paint: { 'text-color': SAVED_COLOR, 'text-halo-color': '#12201c', 'text-halo-width': 1.4 },
    })
  }
  for (const layer of layers) if (!map.getLayer(layer.id)) map.addLayer(layer)
}

export function removeSavedPlacesLayers(map: MapLibreMap) {
  for (const id of SAVED_LAYERS) if (map.getLayer(id)) map.removeLayer(id)
  if (map.getSource(SAVED_SOURCE)) map.removeSource(SAVED_SOURCE)
}
