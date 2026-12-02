/**
 * Visited-place marker helpers for the journey legs overlay.
 *
 * Each visited place gets a small map icon whose style matches the user's "visited markers" setting:
 * dots (small circle), stamps (letter badge), numbered stops, or photo thumbnails.
 */
import type { Map as MapLibreMap } from 'maplibre-gl'
import type { JourneyLeg, Place } from '../types/domain'
import type { VisitedMarkers } from '../providers/mapStyle'

export function legFeatureCollection(
  legs: JourneyLeg[],
  hiddenLegId: string | null = null,
  visitedMarkers: VisitedMarkers = 'dots',
  visitedPhotoUrls: Record<string, string> = {},
) {
  const shown = legs.filter((leg) => leg.id !== hiddenLegId)
  const lines = shown.flatMap((leg) => {
    const active = leg.id === legs.at(-1)?.id
    if (leg.routed) {
      if (!leg.geometry || leg.geometry.length < 2) return []
      return [{ type: 'Feature' as const, properties: { kind: 'routed', active }, geometry: { type: 'LineString' as const, coordinates: leg.geometry } }]
    }
    return [{ type: 'Feature' as const, properties: { kind: 'unrouted', active }, geometry: { type: 'LineString' as const, coordinates: [leg.from?.coordinates ?? leg.to.coordinates, leg.to.coordinates] } }]
  })
  const visited = new Map<string, Place>()
  const current = legs.at(-1)?.to.id
  for (const leg of legs) {
    for (const place of [leg.from, leg.to]) {
      if (place && place.id !== current && !visited.has(place.id)) visited.set(place.id, place)
    }
  }
  const pins = [...visited.values()].map((place, index) => ({
    type: 'Feature' as const,
    properties: {
      kind: 'visited',
      overlay: 'visited',
      placeId: place.id,
      name: place.name,
      markerOrder: index + 1,
      markerLetter: place.name.trim().charAt(0).toLocaleUpperCase() || '?',
      photoUrl: visitedPhotoUrls[place.id] ?? '',
      markerStyle: visitedMarkers,
    },
    geometry: { type: 'Point' as const, coordinates: place.coordinates },
  }))
  return { type: 'FeatureCollection' as const, features: [...lines, ...pins] }
}

export function visitedIconCanvas(style: VisitedMarkers, label: string, image?: HTMLImageElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  const size = style === 'dots' ? 24 : 64
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')!
  if (image) {
    context.save()
    context.beginPath()
    context.roundRect(3, 3, size - 6, size - 6, 10)
    context.clip()
    const scale = Math.max((size - 6) / image.width, (size - 6) / image.height)
    const width = image.width * scale
    const height = image.height * scale
    context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height)
    context.restore()
    context.beginPath()
    context.roundRect(3, 3, size - 6, size - 6, 10)
    context.strokeStyle = '#f4f1df'
    context.lineWidth = 4
    context.stroke()
    return canvas
  }
  if (style === 'dots') {
    context.beginPath()
    context.arc(size / 2, size / 2, 8, 0, Math.PI * 2)
    context.fillStyle = '#88a37b'
    context.fill()
    context.strokeStyle = '#12201c'
    context.lineWidth = 3
    context.stroke()
    return canvas
  }
  context.beginPath()
  context.arc(size / 2, size / 2, 27, 0, Math.PI * 2)
  context.fillStyle = style === 'stamps' ? '#e2d7b5' : '#263a31'
  context.fill()
  context.strokeStyle = style === 'stamps' ? '#e2d7b5' : '#b7c99e'
  context.lineWidth = style === 'stamps' ? 3 : 4
  if (style === 'stamps') context.setLineDash([4, 3])
  context.stroke()
  if (style === 'stamps') {
    context.beginPath()
    context.arc(size / 2, size / 2, 21, 0, Math.PI * 2)
    context.stroke()
  }
  context.fillStyle = style === 'stamps' ? '#172521' : '#f1f3e7'
  context.font = `600 ${label.length > 1 ? 23 : 29}px sans-serif`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(label, size / 2, size / 2 + 1)
  return canvas
}

export function visitedPhotoIconId(url: string): string {
  let hash = 2166136261
  for (let index = 0; index < url.length; index++) hash = Math.imul(hash ^ url.charCodeAt(index), 16777619)
  return `visited-photo-${(hash >>> 0).toString(36)}`
}

export function ensureVisitedIcon(map: MapLibreMap, id: string, style: VisitedMarkers, label: string) {
  if (map.hasImage(id)) return
  const canvas = visitedIconCanvas(style, label)
  const image = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
  map.addImage(id, { width: image.width, height: image.height, data: image.data }, { pixelRatio: 2 })
}
