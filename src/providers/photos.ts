import { readCachedValue, writeCachedValue } from '../storage/geocoderCache'
import type { Place, PlacePhoto, SceneTag, SceneTime } from '../types/domain'
import { SCENE_KEYWORDS } from './sceneTags'

type WikimediaMetadata = {
  ImageDescription?: { value?: string }
  Artist?: { value?: string }
  DateTimeOriginal?: { value?: string }
  LicenseShortName?: { value?: string }
  LicenseUrl?: { value?: string }
  AttributionRequired?: { value?: string }
}

type WikimediaPage = {
  pageid?: number
  title?: string
  imageinfo?: Array<{
    thumburl?: string
    mime?: string
    descriptionurl?: string
    extmetadata?: WikimediaMetadata
  }>
  coordinates?: Array<{ lat: number; lon: number }>
}

type WikimediaResponse = {
  query?: { pages?: Record<string, WikimediaPage> }
}

const CACHE_TTL = 7 * 24 * 60 * 60 * 1000
const SCENE_FETCH_LIMIT = 50
const SCENE_FETCH_RADIUS = 1000
const MIN_PHOTO_WIDTH = 800
const MAP_TITLE_WORDS = ['map', 'plan', 'diagram']

function cacheKey(place: Place) {
  return `photos:v3:${place.name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim()}:${place.coordinates.map((coordinate) => coordinate.toFixed(3)).join(':')}`
}

function sceneCacheKey(place: Place, tag: SceneTag) {
  const tagKey = JSON.stringify(tag)
  return `scene:v1:${cacheKey(place)}:${encodeURIComponent(tagKey)}`
}

function cleanHtml(value?: string) {
  const cleaned = value?.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  return cleaned ? cleaned.slice(0, 500) : undefined
}

function calculateDistance(coord1: [number, number], coord2: [number, number]): number {
  // Haversine formula to calculate distance between two coordinates (in meters)
  const [lon1, lat1] = coord1
  const [lon2, lat2] = coord2
  const R = 6371000 // Earth's radius in meters
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return R * c
}

function thumbnailAtWidth(url: string, width: number) {
  const parsed = new URL(url)
  const filename = parsed.pathname.split('/').pop() ?? ''
  const resized = filename.match(/^\d+px-(.+)$/)
  if (resized) parsed.pathname = parsed.pathname.replace(/\/\d+px-[^/]+$/, `/${width}px-${resized[1]}`)
  return parsed.toString()
}

export function parseWikimediaPhotos(payload: WikimediaResponse, place: Place): PlacePhoto[] {
  const photos = Object.values(payload.query?.pages ?? {}).flatMap((page): PlacePhoto[] => {
    const info = page.imageinfo?.[0]
    if (!page.pageid || !page.title || !info?.thumburl || !info.descriptionurl || !['image/jpeg', 'image/png', 'image/webp'].includes(info.mime ?? '')) return []
    const metadata = info.extmetadata

    let distanceMeters: number | undefined
    let photoCoordinates: [number, number] | undefined
    if (page.coordinates?.length) {
      photoCoordinates = [page.coordinates[0].lon, page.coordinates[0].lat]
      distanceMeters = calculateDistance(place.coordinates, photoCoordinates)
    }

    const sceneUrl = info.thumburl
    return [{
      id: String(page.pageid),
      title: page.title.replace(/^File:/, ''),
      description: cleanHtml(metadata?.ImageDescription?.value),
      author: cleanHtml(metadata?.Artist?.value),
      publishedAt: metadata?.DateTimeOriginal?.value,
      license: cleanHtml(metadata?.LicenseShortName?.value),
      licenseUrl: metadata?.LicenseUrl?.value,
      attributionRequired: metadata?.AttributionRequired?.value?.toLocaleLowerCase() === 'true',
      imageUrl: sceneUrl,
      sceneUrl,
      thumbnailUrl: thumbnailAtWidth(sceneUrl, 640),
      sourceUrl: info.descriptionurl,
      source: 'wikimedia-commons',
      distanceMeters,
      photoCoordinates,
    }]
  })

  return photos.sort((first, second) => (first.distanceMeters ?? Number.POSITIVE_INFINITY) - (second.distanceMeters ?? Number.POSITIVE_INFINITY))
}

/** Read the latest cached scene thumbnail without starting a photo lookup or network request. */
export async function readCachedPlacePhoto(place: Place): Promise<string | null> {
  const photos = await readCachedValue<PlacePhoto[]>(cacheKey(place))
  return photos?.[0]?.thumbnailUrl ?? photos?.[0]?.sceneUrl ?? null
}

export async function fetchPlacePhotos(place: Place, force = false): Promise<{ photos: PlacePhoto[]; cached: boolean }> {
  const key = cacheKey(place)
  if (!force) {
    const cached = await readCachedValue<PlacePhoto[]>(key)
    if (cached) return { photos: cached, cached: true }
  }

  const [longitude, latitude] = place.coordinates
  const params = new URLSearchParams({
    action: 'query',
    generator: 'geosearch',
    ggsprimary: 'all',
    ggsnamespace: '6',
    ggsradius: String(SCENE_FETCH_RADIUS),
    ggslimit: String(SCENE_FETCH_LIMIT),
    ggscoord: `${latitude}|${longitude}`,
    prop: 'imageinfo|coordinates|categories',
    iiprop: 'url|extmetadata|mime',
    iiurlwidth: '1600',
    cllimit: '50',
    format: 'json',
    origin: '*',
  })
  const response = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`)
  if (!response.ok) throw new Error(`Wikimedia Commons returned HTTP ${response.status}`)
  const payload = await response.json() as WikimediaResponse
  const photos = parseWikimediaPhotos(payload, place)
  await writeCachedValue(key, photos, Date.now() + CACHE_TTL)
  return { photos, cached: false }
}

/** A photo is usable for the scene when it is an image of a usable size and not a map or diagram. */
export function isUsablePhoto(photo: PlacePhoto): boolean {
  const mime = (photo.imageUrl.match(/\.(jpg|jpeg|png|webp)(\?|$)/i) ?? []).length > 0
  if (!mime) return false
  const title = (photo.title + ' ' + (photo.description ?? '')).toLocaleLowerCase()
  return !MAP_TITLE_WORDS.some((word) => title.includes(word))
}

function photoWidthFromUrl(url: string): number | undefined {
  const match = url.match(/\/(\d{3,})px-/)
  return match ? Number(match[1]) : undefined
}

/** Drop files under 800 px wide when the width can be read from the thumbnail URL. */
export function filterUsablePhotos(photos: PlacePhoto[]): PlacePhoto[] {
  return photos.filter((photo) => {
    if (!isUsablePhoto(photo)) return false
    const width = photoWidthFromUrl(photo.thumbnailUrl) ?? photoWidthFromUrl(photo.imageUrl)
    return width === undefined || width >= MIN_PHOTO_WIDTH
  })
}

function countKeywordMatches(text: string, keywords: string[]): number {
  const lowered = text.toLocaleLowerCase()
  return keywords.filter((keyword) => lowered.includes(keyword.toLocaleLowerCase())).length
}

/** Score a photo for a scene tag: keyword matches in title/description, plus capture time for time tags. */
export function scorePhoto(photo: PlacePhoto, tag: SceneTag): number {
  const text = (photo.title + ' ' + (photo.description ?? '')).toLocaleLowerCase()
  let score = 0
  if (tag.setting) score += countKeywordMatches(text, SCENE_KEYWORDS[tag.setting] ?? []) * 3
  if (tag.subject) score += countKeywordMatches(text, [tag.subject]) * 3
  if (tag.time) score += countKeywordMatches(text, SCENE_KEYWORDS[tag.time] ?? []) * 2
  if (tag.weather) score += countKeywordMatches(text, SCENE_KEYWORDS[tag.weather] ?? []) * 2
  if (tag.season) score += countKeywordMatches(text, SCENE_KEYWORDS[tag.season] ?? []) * 2
  for (const detail of tag.detail ?? []) score += countKeywordMatches(text, SCENE_KEYWORDS[detail] ?? []) * 2
  if (tag.time === 'night') {
    const hour = captureHour(photo)
    if (hour !== undefined && (hour >= 20 || hour < 5)) score += 5
    else if (hour !== undefined) score -= 3
  }
  return score
}

function captureHour(photo: PlacePhoto): number | undefined {
  const value = photo.publishedAt
  if (!value) return undefined
  const match = value.match(/(\d{2}):(\d{2}):(\d{2})/)
  if (!match) return undefined
  return Number(match[1])
}

/** Check whether a photo's capture time fits a time tag (night = local 20:00–05:00). */
export function photoMatchesTime(photo: PlacePhoto, time: SceneTime): boolean {
  const hour = captureHour(photo)
  if (hour === undefined) return true
  if (time === 'night') return hour >= 20 || hour < 5
  if (time === 'sunrise') return hour >= 5 && hour < 7
  if (time === 'sunset') return hour >= 18 && hour < 21
  if (time === 'dawn') return hour >= 4 && hour < 7
  if (time === 'dusk') return hour >= 17 && hour < 20
  if (time === 'day') return hour >= 7 && hour < 17
  return true
}

/** Fetch and score photos for a scene tag, returning the best matches first. Results are cached per place and tag. */
export async function fetchScenePhotos(place: Place, tag: SceneTag, force = false): Promise<{ photos: PlacePhoto[]; cached: boolean }> {
  const key = sceneCacheKey(place, tag)
  if (!force) {
    const cached = await readCachedValue<PlacePhoto[]>(key)
    if (cached) return { photos: cached, cached: true }
  }

  const { photos } = await fetchPlacePhotos(place, force)
  const usable = filterUsablePhotos(photos)
  const scored = usable.map((photo) => ({ photo, score: scorePhoto(photo, tag) })).filter((item) => item.score > 0)
  scored.sort((a, b) => b.score - a.score || (a.photo.distanceMeters ?? 0) - (b.photo.distanceMeters ?? 0))
  const result = scored.map((item) => item.photo)
  await writeCachedValue(key, result, Date.now() + CACHE_TTL)
  return { photos: result, cached: false }
}
