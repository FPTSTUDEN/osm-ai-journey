import type { DataDrivenPropertyValueSpecification, ExpressionSpecification, FilterSpecification, LayerSpecification, Map as MapLibreMap } from 'maplibre-gl'
import type { LabelDensity, LabelLanguage, PlaceIconStyle } from '../providers/mapStyle'
import type { Coordinates } from '../types/domain'

const categoryColors: Record<string, string> = {
  food: '#f27c65', cafe: '#cf9be8', shopping: '#e8bc60', sights: '#8fb9ee',
  parks: '#83bf79', transit: '#77c7cf', nightlife: '#d88db5', stay: '#d3a36e',
}
const categoryValues: Record<keyof typeof categoryColors, string[]> = {
  food: ['restaurant', 'fast_food', 'food_court', 'bbq'],
  cafe: ['cafe', 'ice_cream', 'bakery', 'coffee', 'tea', 'confectionery'],
  shopping: ['shop', 'grocery', 'clothing_store', 'alcohol_shop', 'mall', 'department_store', 'supermarket', 'marketplace', 'convenience', 'clothes', 'shoes', 'books', 'gift', 'jewelry'],
  sights: ['attraction', 'museum', 'art_gallery', 'gallery', 'castle', 'monument', 'memorial', 'viewpoint', 'artwork', 'ruins', 'archaeological_site', 'place_of_worship', 'theatre'],
  parks: ['park', 'garden', 'nature_reserve', 'dog_park'],
  transit: ['bus', 'bus_stop', 'railway', 'rail', 'subway', 'station', 'halt', 'tram_stop', 'subway_entrance', 'ferry_terminal', 'aerialway'],
  nightlife: ['bar', 'pub', 'beer', 'nightclub', 'biergarten'],
  stay: ['lodging', 'hotel', 'hostel', 'guest_house', 'motel', 'apartment'],
}
const CATEGORY_PROPERTIES = ['subclass', 'class', 'amenity', 'shop', 'tourism', 'leisure', 'historic', 'public_transport', 'railway']

export function placeIconColorExpression(): ExpressionSpecification {
  const cases: Array<ExpressionSpecification | string> = Object.entries(categoryValues).flatMap(([category, values]) => [
    ['any', ...CATEGORY_PROPERTIES.map((property) => ['in', ['get', property], ['literal', values]])] as ExpressionSpecification,
    categoryColors[category],
  ])
  return ['case', ...cases, '#a9b8a9'] as unknown as ExpressionSpecification
}

export function labelTextFieldExpression(language: LabelLanguage): ExpressionSpecification {
  const local: ExpressionSpecification = ['coalesce', ['get', 'name'], ['get', 'name_int']]
  const english: ExpressionSpecification = ['get', 'name:en']
  if (language === 'local') return ['get', 'name']
  if (language === 'english') return ['coalesce', english, ['get', 'name']]
  if (language === 'both') return ['case', ['all', ['has', 'name:en'], ['has', 'name'], ['!=', ['get', 'name'], english]], ['format', ['get', 'name'], {}, '\n', {}, english, { 'font-scale': 0.78 }], local]
  return local as ExpressionSpecification
}

type LayerOriginal = {
  filter?: FilterSpecification
  minzoom?: number
  maxzoom?: number
  visibility?: 'visible' | 'none'
  textField?: DataDrivenPropertyValueSpecification<string>
}
const labelOriginals = new WeakMap<MapLibreMap, Map<string, LayerOriginal>>()

function isBaseVectorLayer(layer: LayerSpecification): layer is Extract<LayerSpecification, { type: 'symbol' }> & { 'source-layer': string } {
  return layer.type === 'symbol' && 'source-layer' in layer && typeof layer['source-layer'] === 'string' && Boolean(layer['source-layer']) && 'source' in layer
}

function majorRoadFilter(): ExpressionSpecification {
  return ['any', ...['motorway', 'trunk', 'primary', 'secondary', 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link'].map((value) => ['==', ['get', 'class'], value] as ExpressionSpecification)]
}

function landmarkPoiFilter(): ExpressionSpecification {
  const classes = ['tourism', 'historic', 'place_of_worship', 'theatre']
  const values = categoryValues.sights
  return ['any', ...CATEGORY_PROPERTIES.map((property) => ['in', ['get', property], ['literal', [...values, ...classes]]] as ExpressionSpecification)]
}

/** Apply label preferences to base vector symbols while preserving their exact style values for reset. */
export function setMapLabelStyle(map: MapLibreMap, language: LabelLanguage, density: LabelDensity) {
  let originals = labelOriginals.get(map)
  if (!originals) labelOriginals.set(map, originals = new Map())
  for (const [id, original] of originals) {
    if (!map.getLayer(id)) continue
    map.setFilter(id, original.filter ?? null)
    map.setLayerZoomRange(id, original.minzoom ?? 0, original.maxzoom ?? 24)
    map.setLayoutProperty(id, 'visibility', original.visibility ?? 'visible')
    if (original.textField !== undefined) map.setLayoutProperty(id, 'text-field', original.textField)
  }
  originals.clear()

  for (const layer of map.getStyle().layers) {
    if (!isBaseVectorLayer(layer)) continue
    const sourceLayer = layer['source-layer']
    if (!['poi', 'place', 'transportation_name'].includes(sourceLayer)) continue
    const id = layer.id.toLowerCase()
    originals.set(layer.id, {
      filter: layer.filter,
      minzoom: layer.minzoom,
      maxzoom: layer.maxzoom,
      visibility: map.getLayoutProperty(layer.id, 'visibility') as 'visible' | 'none' | undefined,
      textField: map.getLayoutProperty(layer.id, 'text-field') as DataDrivenPropertyValueSpecification<string> | undefined,
    })
    if (language !== 'local' && map.getLayoutProperty(layer.id, 'text-field') != null) map.setLayoutProperty(layer.id, 'text-field', labelTextFieldExpression(language))

    if (density === 'fewer' && (sourceLayer === 'poi' || (sourceLayer === 'transportation_name' && !/major|motorway|trunk|primary/.test(id)))) {
      const minzoom = Math.max(16, layer.minzoom ?? 0)
      const maxzoom = layer.maxzoom ?? 24
      if (minzoom < maxzoom) map.setLayerZoomRange(layer.id, minzoom, maxzoom)
    }
    if (density !== 'landmarks-only') continue
    if (sourceLayer === 'place') continue
    if (sourceLayer === 'transportation_name') {
      map.setFilter(layer.id, ['all', layer.filter ?? ['==', 1, 1], majorRoadFilter()] as unknown as FilterSpecification)
      continue
    }
    map.setFilter(layer.id, ['all', layer.filter ?? ['==', 1, 1], landmarkPoiFilter()] as unknown as FilterSpecification)
  }
}

type IconOriginal = { image?: DataDrivenPropertyValueSpecification<string>; size?: DataDrivenPropertyValueSpecification<number>; color?: DataDrivenPropertyValueSpecification<string>; haloColor?: DataDrivenPropertyValueSpecification<string>; haloWidth?: DataDrivenPropertyValueSpecification<number> }
const iconOriginals = new WeakMap<MapLibreMap, Map<string, IconOriginal>>()

/** Called whenever MapLibre replaces the base style; its original layer values are no longer applicable. */
export function forgetMapStyleEffects(map: MapLibreMap) {
  labelOriginals.get(map)?.clear()
  iconOriginals.get(map)?.clear()
}

function categoryDotImage() {
  const canvas = document.createElement('canvas')
  canvas.width = 48
  canvas.height = 48
  const context = canvas.getContext('2d')!
  context.beginPath()
  context.arc(24, 24, 17, 0, Math.PI * 2)
  context.fillStyle = '#fff'
  context.fill()
  context.strokeStyle = '#fff'
  context.lineWidth = 3
  context.stroke()
  const image = context.getImageData(0, 0, canvas.width, canvas.height)
  return { width: image.width, height: image.height, data: image.data }
}

/** Replace POI artwork with SDF category dots without touching their label paint or other symbol layers. */
export function setPlaceIconStyle(map: MapLibreMap, style: PlaceIconStyle) {
  let originals = iconOriginals.get(map)
  if (!originals) iconOriginals.set(map, originals = new Map())
  for (const [id, original] of originals) {
    if (!map.getLayer(id)) continue
    map.setLayoutProperty(id, 'icon-image', original.image)
    map.setLayoutProperty(id, 'icon-size', original.size)
    map.setPaintProperty(id, 'icon-color', original.color)
    map.setPaintProperty(id, 'icon-halo-color', original.haloColor)
    map.setPaintProperty(id, 'icon-halo-width', original.haloWidth)
  }
  originals.clear()
  if (style === 'standard') return
  if (!map.hasImage('map-style-category-dot')) map.addImage('map-style-category-dot', categoryDotImage(), { sdf: true, pixelRatio: 2 })

  for (const layer of map.getStyle().layers) {
    if (!isBaseVectorLayer(layer) || layer['source-layer'] !== 'poi' || map.getLayoutProperty(layer.id, 'icon-image') == null) continue
    originals.set(layer.id, {
      image: map.getLayoutProperty(layer.id, 'icon-image'),
      size: map.getLayoutProperty(layer.id, 'icon-size'),
      color: map.getPaintProperty(layer.id, 'icon-color'),
      haloColor: map.getPaintProperty(layer.id, 'icon-halo-color'),
      haloWidth: map.getPaintProperty(layer.id, 'icon-halo-width'),
    })
    map.setLayoutProperty(layer.id, 'icon-image', 'map-style-category-dot')
    map.setLayoutProperty(layer.id, 'icon-size', 0.55)
    map.setPaintProperty(layer.id, 'icon-color', placeIconColorExpression())
    map.setPaintProperty(layer.id, 'icon-halo-color', '#12201c')
    map.setPaintProperty(layer.id, 'icon-halo-width', 1)
  }
}

/** Approximate ground distance per CSS pixel for the Web Mercator view. */
export function metersPerMapPixel(latitude: number, zoom: number) {
  return 40_075_016.686 * Math.cos(latitude * Math.PI / 180) / (512 * 2 ** zoom)
}

export type FogClearance = { id: string; coordinates: Coordinates; progress: number }
export type FogRouteClearance = { id: string; coordinates: Coordinates[]; progress: number }

/** Draw a viewport-sized paper fog image and erase feathered 300 m clearings into it. */
export function drawFogCanvas(map: MapLibreMap, canvas: HTMLCanvasElement, places: FogClearance[], routes: FogRouteClearance[]) {
  const bounds = map.getCanvas().getBoundingClientRect()
  const pixelRatio = window.devicePixelRatio || 1
  const width = Math.max(1, Math.round(bounds.width * pixelRatio))
  const height = Math.max(1, Math.round(bounds.height * pixelRatio))
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  const context = canvas.getContext('2d')!
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
  context.globalCompositeOperation = 'source-over'
  context.clearRect(0, 0, bounds.width, bounds.height)
  context.fillStyle = 'rgba(235, 227, 205, 0.78)'
  context.fillRect(0, 0, bounds.width, bounds.height)
  context.globalCompositeOperation = 'destination-out'

  for (const place of places) {
    if (place.progress <= 0) continue
    const point = map.project(place.coordinates)
    const radius = 300 / metersPerMapPixel(place.coordinates[1], map.getZoom()) * place.progress
    const feather = Math.min(18, radius * 0.2)
    const gradient = context.createRadialGradient(point.x, point.y, Math.max(0, radius - feather), point.x, point.y, radius)
    gradient.addColorStop(0, 'rgba(0,0,0,1)')
    gradient.addColorStop(1, 'rgba(0,0,0,0)')
    context.fillStyle = gradient
    context.beginPath()
    context.arc(point.x, point.y, radius, 0, Math.PI * 2)
    context.fill()
  }

  for (const route of routes) {
    if (route.progress <= 0 || route.coordinates.length < 2) continue
    const first = map.project(route.coordinates[0])
    context.beginPath()
    context.moveTo(first.x, first.y)
    for (const coordinate of route.coordinates.slice(1)) {
      const point = map.project(coordinate)
      context.lineTo(point.x, point.y)
    }
    const radius = 300 / metersPerMapPixel(route.coordinates[0][1], map.getZoom()) * route.progress
    context.lineCap = 'round'
    context.lineJoin = 'round'
    context.lineWidth = Math.max(1, radius * 2 - 14)
    context.shadowColor = '#000'
    context.shadowBlur = Math.min(14, radius * 0.12)
    context.strokeStyle = '#000'
    context.stroke()
    context.shadowBlur = 0
  }
  context.globalCompositeOperation = 'source-over'

  const corners = [[0, 0], [bounds.width, 0], [bounds.width, bounds.height], [0, bounds.height]] as const
  const coordinates = corners.map(([x, y]) => {
    const point = map.unproject([x, y])
    return [point.lng, point.lat] as Coordinates
  })
  return { coordinates, width: bounds.width, height: bounds.height }
}
