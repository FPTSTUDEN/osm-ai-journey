import { readCachedValue, writeCachedValue } from '../storage/geocoderCache'
import type { Place, PlacePhoto } from '../types/domain'
import { matchesPhrase } from './sceneTags'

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
  ns?: number
  title?: string
  imageinfo?: Array<{
    thumburl?: string
    mime?: string
    descriptionurl?: string
    extmetadata?: WikimediaMetadata
  }>
  coordinates?: Array<{ lat: number; lon: number }>
  categories?: Array<{ title?: string }>
}

type WikimediaResponse = {
  query?: { pages?: Record<string, WikimediaPage> }
}

const CACHE_TTL = 7 * 24 * 60 * 60 * 1000
const SCENE_FETCH_LIMIT = 50
const SCENE_FETCH_RADIUS = 1000
const MIN_PHOTO_WIDTH = 800
const MAP_TITLE_WORDS = ['map', 'plan', 'diagram', 'floor plan', 'chart']
const SEARCH_LIMIT = 12

function cacheKey(place: Place) {
  return `photos:v5:${place.name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim()}:${place.coordinates.map((coordinate) => coordinate.toFixed(3)).join(':')}`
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

/**
 * Thumbnail widths Wikimedia serves. Since 2025 other widths (such as 640 or 1600) return HTTP 400, so a rewritten
 * thumbnail URL must use one of these. Checked against thumb.wikimedia.org in November 2026.
 */
export const WIKIMEDIA_THUMB_WIDTHS = [20, 40, 60, 120, 250, 330, 500, 960, 1280, 1920, 3840] as const

/** The smallest served width at or above the one wanted (the largest if none is big enough). */
export function servedThumbWidth(width: number): number {
  return WIKIMEDIA_THUMB_WIDTHS.find((served) => served >= width) ?? WIKIMEDIA_THUMB_WIDTHS[WIKIMEDIA_THUMB_WIDTHS.length - 1]
}

/**
 * The same Commons thumbnail at another served width. Never wider than the URL it starts from, because a thumbnail
 * cannot be larger than the original file; URLs for original files (no "NNNpx-" part) are returned unchanged.
 */
export function thumbnailAtWidth(url: string, width: number) {
  const parsed = new URL(url)
  const filename = parsed.pathname.split('/').pop() ?? ''
  const resized = filename.match(/^(\d+)px-(.+)$/)
  if (!resized) return url
  const target = Math.min(servedThumbWidth(width), Number(resized[1]))
  parsed.pathname = parsed.pathname.replace(/\/\d+px-[^/]+$/, `/${target}px-${resized[2]}`)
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
    const categories = (page.categories ?? []).map((category) => category.title?.replace(/^Category:/, '').trim()).filter((title): title is string => Boolean(title))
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
      // 500 px covers the panel previews (about 170 px wide) at 2x and 3x screen density.
      thumbnailUrl: thumbnailAtWidth(sceneUrl, 500),
      sourceUrl: info.descriptionurl,
      source: 'wikimedia-commons',
      distanceMeters,
      photoCoordinates,
      ...(categories.length ? { categories } : {}),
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
    iiurlwidth: '1920',
    // cllimit counts categories across the whole batch, not per file; hidden maintenance categories are skipped.
    cllimit: 'max',
    clshow: '!hidden',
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

/** A photo is usable for the scene when it is a JPEG, PNG or WebP and not a map, plan or diagram (whole words only). */
export function isUsablePhoto(photo: PlacePhoto): boolean {
  if (!/\.(jpe?g|png|webp)(\?|$)/i.test(photo.imageUrl)) return false
  const text = `${photo.title} ${photo.description ?? ''}`
  return !MAP_TITLE_WORDS.some((word) => matchesPhrase(text, word))
}

function photoWidthFromUrl(url: string): number | undefined {
  const match = url.match(/\/(\d{3,})px-/)
  return match ? Number(match[1]) : undefined
}

/**
 * Drop files under 800 px wide when the width can be read from the scene image URL. Commons returns a 1920 px
 * rendition, or the original when it is smaller; the 500 px thumbnail says nothing about the file's size.
 */
export function filterUsablePhotos(photos: PlacePhoto[]): PlacePhoto[] {
  return photos.filter((photo) => {
    if (!isUsablePhoto(photo)) return false
    const width = photoWidthFromUrl(photo.sceneUrl ?? photo.imageUrl)
    return width === undefined || width >= MIN_PHOTO_WIDTH
  })
}

export type SceneSearchScope = 'here' | 'nearby' | 'area'

export const SCENE_SEARCH_RADIUS: Record<SceneSearchScope, number> = { here: 500, nearby: 2000, area: 15000 }

/** The Commons search text for words near a place, e.g. "cafe interior nearcoord:500m,48.85,2.35". */
export function sceneSearchQuery(words: string, place: Place, scope: SceneSearchScope, radius = SCENE_SEARCH_RADIUS[scope]): string {
  if (scope === 'area' && place.city) {
    const placeType = place.subcategory ?? place.category
    return [...new Set([words.trim(), placeType, place.city].filter((value): value is string => Boolean(value?.trim())))].join(' ')
  }
  const [longitude, latitude] = place.coordinates
  const distance = radius >= 1000 ? `${radius / 1000}km` : `${radius}m`
  return `${words.trim()} nearcoord:${distance},${latitude.toFixed(5)},${longitude.toFixed(5)}`
}

type SceneSearchResult = { photos: PlacePhoto[]; cached: boolean; requestCount: number; interiorCategory?: string }
type CachedSceneSearch = { photos: PlacePhoto[]; interiorCategory?: string }

async function requestScenePhotos(place: Place, params: URLSearchParams, key: string): Promise<SceneSearchResult> {
  const cached = await readCachedValue<CachedSceneSearch>(key)
  if (cached) return { photos: cached.photos, cached: true, requestCount: 0, ...(cached.interiorCategory ? { interiorCategory: cached.interiorCategory } : {}) }
  const response = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`)
  if (!response.ok) throw new Error(`Wikimedia Commons returned HTTP ${response.status}`)
  const payload = await response.json() as WikimediaResponse
  const photos = filterUsablePhotos(parseWikimediaPhotos(payload, place))
  const interiorCategory = Object.values(payload.query?.pages ?? {}).find((page) => page.ns === 14 && /interior|inside/i.test(page.title ?? ''))?.title?.replace(/^Category:/i, '')
  await writeCachedValue(key, { photos, ...(interiorCategory ? { interiorCategory } : {}) }, Date.now() + CACHE_TTL)
  return { photos, cached: false, requestCount: 1, ...(interiorCategory ? { interiorCategory } : {}) }
}

function photoSearchParams(query: string) {
  return new URLSearchParams({
    action: 'query',
    generator: 'search',
    gsrsearch: query,
    gsrnamespace: '6',
    gsrlimit: String(SEARCH_LIMIT),
    prop: 'imageinfo|coordinates|categories',
    iiprop: 'url|extmetadata|mime',
    iiurlwidth: '1920',
    cllimit: 'max',
    clshow: '!hidden',
    format: 'json',
    origin: '*',
  })
}

function categorySearchParams(category: string) {
  return new URLSearchParams({
    action: 'query',
    generator: 'categorymembers',
    gcmtitle: `Category:${category.replace(/^Category:/i, '').trim()}`,
    gcmtype: 'file|subcat',
    gcmnamespace: '6|14',
    gcmlimit: String(SEARCH_LIMIT),
    prop: 'imageinfo|coordinates|categories',
    iiprop: 'url|extmetadata|mime',
    iiurlwidth: '1920',
    cllimit: 'max',
    clshow: '!hidden',
    format: 'json',
    origin: '*',
  })
}

/**
 * Search a scene through its place category and then bounded keyword radii. Results are cached per place and query;
 * `maxRequests` keeps category and keyword steps inside the per-scene request budget.
 */
export async function searchScenePhotos(place: Place, words: string, scope: SceneSearchScope, options: {
  commonsCategory?: string
  setting?: string
  maxRequests?: number
} = {}): Promise<SceneSearchResult> {
  let requestCount = 0
  let cachedOnly = true
  let photos: PlacePhoto[] = []
  const maxRequests = Math.max(0, options.maxRequests ?? 2)
  const request = async (params: URLSearchParams, key: string) => {
    if (requestCount >= maxRequests) return null
    const result = await requestScenePhotos(place, params, key)
    requestCount += result.requestCount
    cachedOnly &&= result.cached
    return result
  }

  // Source 1: the place's own Commons category from Wikidata. If this is an interior scene,
  // include the first explicitly named interior subcategory within the same two-request budget.
  if (options.commonsCategory && maxRequests > 0) {
    const categoryKey = `scene-category:v1:${cacheKey(place)}:${encodeURIComponent(options.commonsCategory.toLocaleLowerCase())}`
    const category = await request(categorySearchParams(options.commonsCategory), categoryKey)
    if (category) {
      photos.push(...category.photos)
      if (options.setting === 'inside' && requestCount < maxRequests) {
        if (category.interiorCategory) {
          const subcategory = category.interiorCategory
          const subcategoryKey = `${categoryKey}:interior:${encodeURIComponent(subcategory.toLocaleLowerCase())}`
          const nested = await request(categorySearchParams(subcategory), subcategoryKey)
          if (nested) photos.push(...nested.photos)
        }
      }
      const unique = [...new Map(photos.map((photo) => [photo.id, photo])).values()]
      if (unique.length) return { photos: unique, cached: cachedOnly, requestCount }
    }
  }

  // Source 2: Here stays at 500 m. Nearby widens from 1 km to 2 km; each actual
  // request consumes the shared per-scene budget, including the category lookup above.
  const radii = scope === 'nearby' ? [1000, 2000] : scope === 'here' ? [500] : [SCENE_SEARCH_RADIUS.area]
  for (const radius of radii) {
    if (requestCount >= maxRequests) break
    const query = sceneSearchQuery(words, place, scope, radius)
    const key = `scene-search:v3:${cacheKey(place)}:${scope}:${radius}:${encodeURIComponent(words.trim().toLocaleLowerCase())}:${place.city ?? ''}`
    const result = await request(photoSearchParams(query), key)
    if (!result) break
    photos.push(...result.photos)
    if (result.photos.length) break
  }
  return { photos: [...new Map(photos.map((photo) => [photo.id, photo])).values()], cached: cachedOnly, requestCount }
}
