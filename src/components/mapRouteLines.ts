/**
 * Route line paint helpers shared between the walking route, journey legs, and the travel animation.
 */
import type { Map as MapLibreMap } from 'maplibre-gl'
import { routeLineAppearance } from '../providers/mapStyle'

/** Camera tilt on arrival when 3D buildings are on. */
export const ARRIVAL_PITCH = 50

/** Layer id for the flowing-route animation overlay. */
export const FLOW_LAYER_ID = 'look-flow-line'

export function applyRouteLinePaint(
  map: MapLibreMap,
  lineId: string,
  underlayId: string,
  appearance: ReturnType<typeof routeLineAppearance>,
) {
  if (map.getLayer(lineId)) {
    map.setPaintProperty(lineId, 'line-color', appearance.color)
    map.setPaintProperty(lineId, 'line-width', appearance.width)
    map.setPaintProperty(lineId, 'line-opacity', appearance.opacity)
    map.setPaintProperty(lineId, 'line-blur', appearance.blur ?? 0)
    map.setPaintProperty(lineId, 'line-dasharray', appearance.dasharray)
  }
  if (map.getLayer(underlayId)) {
    map.setPaintProperty(underlayId, 'line-color', appearance.underlay?.color ?? appearance.color)
    map.setPaintProperty(underlayId, 'line-width', appearance.underlay?.width ?? 0)
    map.setPaintProperty(underlayId, 'line-opacity', appearance.underlay?.opacity ?? 0)
    map.setPaintProperty(underlayId, 'line-blur', appearance.underlay?.blur ?? 0)
  }
}
