import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

const place = { osm_type: 'node', osm_id: 314, name: 'Test Destination', display_name: 'Test Destination, Test City', type: 'museum', lat: '35.6762', lon: '139.6503' }
const portraitPng = readFileSync(new URL('../src/assets/sprites/aurelio-sprite-classic.png', import.meta.url))

async function waitForApplicationReady(page) {
  await expect(page.locator('.topbar h1')).toHaveText('Osm AI Journey', { timeout: 75_000 })
  await expect(page.getByRole('dialog', { name: 'Osm AI Journey' })).toHaveCount(0, { timeout: 15_000 })
}

async function resetBrowser(page) {
  test.setTimeout(120_000)
  await page.route('**/reset-browser-fixture', (route) => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><html><body></body></html>',
  }))
  await page.goto('/reset-browser-fixture', { waitUntil: 'commit' })
  await page.evaluate(async () => {
    localStorage.clear()
    await new Promise((resolve, reject) => {
      const request = indexedDB.deleteDatabase('osm-ai-journey')
      request.onsuccess = resolve
      request.onerror = () => reject(request.error)
      request.onblocked = () => reject(new Error('Journey database deletion was blocked'))
    })
  })
  await page.goto('/', { waitUntil: 'commit' })
  await waitForApplicationReady(page)
}

async function mockSearch(page) {
  await page.route('https://nominatim.openstreetmap.org/search**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([place]) }))
}

async function mockPhotos(page, imageHandler = (route) => route.fulfill({ status: 200, contentType: 'image/png', body: portraitPng })) {
  await page.route('https://images.test/**', imageHandler)
  await page.route('https://commons.wikimedia.org/w/api.php**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ query: { pages: {
      '123': {
        pageid: 123,
        title: 'File:Test scene.jpg',
        imageinfo: [{
          thumburl: 'https://images.test/thumb/1600px-Test_scene.jpg',
          url: 'https://images.test/full.jpg',
          mime: 'image/jpeg',
          descriptionurl: 'https://commons.wikimedia.org/wiki/File:Test_scene.jpg',
          extmetadata: { ImageDescription: { value: 'Test scene description' } },
        }],
        coordinates: [{ lat: 35.6762, lon: 139.6503 }],
      },
      '124': {
        pageid: 124,
        title: 'File:Adjacent scene.jpg',
        imageinfo: [{
          thumburl: 'https://images.test/thumb/1600px-Adjacent_scene.jpg',
          url: 'https://images.test/adjacent-full.jpg',
          mime: 'image/jpeg',
          descriptionurl: 'https://commons.wikimedia.org/wiki/File:Adjacent_scene.jpg',
          extmetadata: { ImageDescription: { value: 'Adjacent scene description' } },
        }],
        coordinates: [{ lat: 35.6802, lon: 139.6523 }],
      },
    } } }),
  }))
}

async function chooseOnlinePlace(page) {
  await page.locator('.story-dock button').nth(0).click()
  const search = page.getByPlaceholder('Search places')
  await search.fill('test destination')
  await page.getByRole('button', { name: 'Search online' }).click()
  await page.getByRole('button', { name: /Test Destination/ }).click()
}

async function readActiveMapViewport(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('osm-ai-journey')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const database = request.result
      const getJourney = database.transaction('journeys', 'readonly').objectStore('journeys').get('active')
      getJourney.onsuccess = () => {
        database.close()
        resolve(getJourney.result?.mapViewport ?? null)
      }
      getJourney.onerror = () => {
        database.close()
        reject(getJourney.error)
      }
    }
  }))
}

async function waitForDialogueLayout(page) {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve())))
  await page.waitForFunction(() => {
    const dialogue = document.querySelector('.dialogue-panel')
    return dialogue && dialogue.getAnimations().every((animation) => animation.playState !== 'running')
  })
}

test('upgrades a v3 journey database without losing its stores or records', async ({ page }) => {
  test.setTimeout(120_000)
  await page.route('**/database-migration-fixture', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body></body></html>' }))
  await page.goto('/database-migration-fixture')
  await page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('osm-ai-journey', 3)
    request.onupgradeneeded = () => {
      const database = request.result
      database.createObjectStore('geocoder-results', { keyPath: 'key' })
      database.createObjectStore('journeys', { keyPath: 'id' })
      database.createObjectStore('live-data', { keyPath: 'key' })
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const database = request.result
      const transaction = database.transaction('journeys', 'readwrite')
      transaction.objectStore('journeys').put({
        id: 'active',
        currentDestination: null,
        mapViewport: null,
        destinationHistory: [],
        currentScene: 3,
        messages: ['A saved traveler message'],
        knownPeople: [],
        knownEntities: [],
        userFacts: [],
        narrativeEvents: [],
      })
      transaction.oncomplete = () => { database.close(); resolve() }
      transaction.onerror = () => reject(transaction.error)
    }
  }))

  const upgraded = await page.evaluate(async () => {
    const { getDb } = await import('/src/storage/db.ts')
    const database = await getDb()
    return new Promise((resolve, reject) => {
      const transaction = database.transaction('journeys', 'readonly')
      const getJourney = transaction.objectStore('journeys').get('active')
      transaction.oncomplete = () => {
        const result = {
          version: database.version,
          stores: Array.from(database.objectStoreNames),
          journey: getJourney.result,
        }
        database.close()
        resolve(result)
      }
      transaction.onerror = () => { database.close(); reject(transaction.error) }
    })
  })
  expect(upgraded.version).toBe(5)
  expect(upgraded.stores).toEqual(expect.arrayContaining(['geocoder-results', 'journeys', 'live-data', 'companion-art', 'offline-zones']))
  expect(upgraded.journey.currentScene).toBe(3)
  expect(upgraded.journey.messages.map((message) => typeof message === 'string' ? message : message.text)).toEqual(['A saved traveler message'])
})

test('offline place index survives an application reload', async ({ page }) => {
  await resetBrowser(page)
  const zone = {
    id: 'test-zone',
    label: 'Test zone',
    bounds: [2, 48, 3, 49],
    maxZoom: 12,
    createdAt: new Date().toISOString(),
    cachedBytes: 1,
    status: 'ready',
  }
  const saved = await page.evaluate(async (offlineZone) => {
    const { writeOfflineIndex, searchOfflineIndex } = await import('/src/providers/offlineIndex.ts')
    const { saveZone } = await import('/src/storage/offlineZones.ts')
    await saveZone(offlineZone)
    await writeOfflineIndex(offlineZone, [{
      id: 'offline-place',
      name: 'Offline Library',
      category: 'library',
      coordinates: [2.5, 48.5],
      source: 'map',
    }, {
      id: 'outside-place',
      name: 'Outside Place',
      coordinates: [5, 5],
      source: 'map',
    }])
    return searchOfflineIndex(offlineZone, '')
  }, zone)
  expect(saved.places.map((item) => item.name)).toEqual(['Offline Library'])

  await page.reload()
  await waitForApplicationReady(page)
  const restored = await page.evaluate(async (offlineZone) => {
    const { searchOfflineIndex } = await import('/src/providers/offlineIndex.ts')
    const { loadZone } = await import('/src/storage/offlineZones.ts')
    return { search: await searchOfflineIndex(offlineZone, ''), zone: await loadZone() }
  }, zone)
  expect(restored.search.places.map((item) => item.name)).toEqual(['Offline Library'])
  expect(restored.zone.bounds).toEqual(zone.bounds)
})

test('offline tile cache reuses shared tiles and preserves saved-zone manifests', async ({ page }) => {
  await page.route('**/tile-cache-fixture', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body></body></html>' }))
  await page.goto('/tile-cache-fixture')
  const result = await page.evaluate(async () => {
    const { beginOfflineTileCache, MAP_RESOURCE_CACHE_NAME, OFFLINE_TILE_CACHE_NAME } = await import('/src/providers/offlineTileCache.ts')
    const { listZones } = await import('/src/storage/offlineZones.ts')
    const { writeOfflineIndex, searchOfflineIndex } = await import('/src/providers/offlineIndex.ts')
    const zone = (id) => ({ id, label: id, bounds: [0, 0, 1, 1], maxZoom: 1, createdAt: new Date().toISOString(), cachedBytes: 0, status: 'idle' })
    const first = await beginOfflineTileCache(zone('zone-a'), ['https://tiles.test/shared', 'https://tiles.test/a'])
    let firstFetches = 0
    for (const url of ['https://tiles.test/shared', 'https://tiles.test/a']) {
      await first.readOrFetch(url, new AbortController().signal, async () => {
        firstFetches += 1
        return new Response(new Uint8Array([1, 2, 3]))
      })
    }
    await first.commit(zone('zone-a'), 'generation-a', 1)
    const indexZone = { ...zone('zone-a'), cacheGeneration: 'generation-a' }
    await writeOfflineIndex(indexZone, [{ id: 'offline-place', name: 'Offline Place', coordinates: [0.5, 0.5], source: 'map' }], 'generation-a')

    const second = await beginOfflineTileCache(zone('zone-b'), ['https://tiles.test/shared', 'https://tiles.test/b'])
    let sharedFetches = 0
    await second.readOrFetch('https://tiles.test/shared', new AbortController().signal, async () => {
      sharedFetches += 1
      return new Response(new Uint8Array([4]))
    })
    await second.readOrFetch('https://tiles.test/b', new AbortController().signal, async () => new Response(new Uint8Array([5])))
    await second.commit(zone('zone-b'), 'generation-b', 1)

    const mapCache = await caches.open(MAP_RESOURCE_CACHE_NAME)
    await mapCache.put('https://tiles.test/style-resource', new Response('map style'))
    const cache = await caches.open(OFFLINE_TILE_CACHE_NAME)
    const cachedUrls = (await cache.keys()).map((request) => request.url).sort()
    const { clearOfflineMapCache } = await import('/src/storage/offlineCache.ts')
    await clearOfflineMapCache()
    const clearedZones = await listZones()
    return {
      firstFetches,
      sharedFetches,
      urls: cachedUrls,
      savedZoneIds: (await listZones()).map((saved) => saved.id).sort(),
      clearedZoneStatuses: clearedZones.map((saved) => saved.status).sort(),
      remainingTileUrls: clearedZones.flatMap((saved) => saved.cachedTileUrls ?? []),
      clearedIndex: await searchOfflineIndex(indexZone, '').then((result) => result.source),
      remainingMapCacheNames: (await caches.keys()).filter((name) => name.includes('map-v1') || name.includes('offline-tiles-v1')),
      clearedFeatureCounts: clearedZones.map((saved) => saved.indexedFeatureCount),
    }
  })
  expect(result.firstFetches).toBe(2)
  expect(result.sharedFetches).toBe(0)
  expect(result.urls).toEqual(['https://tiles.test/a', 'https://tiles.test/b', 'https://tiles.test/shared'])
  expect(result.savedZoneIds).toEqual(['zone-a', 'zone-b'])
  expect(result.clearedZoneStatuses).toEqual(['partial', 'partial'])
  expect(result.remainingTileUrls).toEqual([])
  expect(result.clearedIndex).toBe('not-indexed')
  expect(result.remainingMapCacheNames).toEqual([])
  expect(result.clearedFeatureCounts).toEqual([undefined, undefined])
})

test('field notes reuse the full place details view', async ({ page }) => {
  await mockSearch(page)
  await resetBrowser(page)
  await chooseOnlinePlace(page)
  await page.locator('.story-dock button').nth(1).click()
  await page.getByRole('button', { name: 'Open field notes' }).click()
  const fieldNotes = page.locator('.field-notes')
  await expect(fieldNotes.locator('.place-facts')).toBeVisible()
  await expect(fieldNotes.locator('.weather-panel')).toHaveCount(2)
  await expect(fieldNotes.locator('.place-photos')).toBeVisible()
})

test('opening hours and nearby stops are requested only after the user asks', async ({ page }) => {
  let overpassRequests = 0
  await mockSearch(page)
  await page.route('https://overpass-api.de/api/interpreter', async (route) => {
    overpassRequests += 1
    expect(route.request().method()).toBe('POST')
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ elements: [
        { type: 'node', lat: 35.6763, lon: 139.6503, tags: { name: 'Museum Stop', highway: 'bus_stop' } },
        { type: 'node', lat: 35.6762, lon: 139.6503, tags: { name: 'Test Destination', opening_hours: 'Mo-Su 09:00-17:00' } },
      ] }),
    })
  })
  await resetBrowser(page)
  await page.getByRole('button', { name: 'Toggle settings' }).click()
  await page.getByLabel('Enable optional live data').check()
  await page.getByRole('button', { name: 'Close settings' }).click()
  await chooseOnlinePlace(page)
  await page.locator('.story-dock button').nth(1).click()
  await page.getByRole('button', { name: 'Open field notes' }).click()
  expect(overpassRequests).toBe(0)
  await page.getByRole('button', { name: 'Check hours & nearby stops' }).click()
  const fieldNotes = page.locator('.field-notes')
  await expect(fieldNotes.getByText('Mo-Su 09:00-17:00')).toBeVisible()
  await expect(fieldNotes.getByText('Museum Stop · bus stop')).toBeVisible()
  expect(overpassRequests).toBe(1)
})

test('a local PMTiles picker rejects files without a pmtiles extension', async ({ page }) => {
  await resetBrowser(page)
  await page.getByRole('button', { name: 'Toggle settings' }).click()
  const archiveInput = page.getByLabel('Choose a .pmtiles archive')
  await archiveInput.setInputFiles({
    name: 'not-a-map.txt',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('not a PMTiles archive'),
  })
  await expect(page.getByRole('alert')).toContainText('Choose a file with the .pmtiles extension')
  await archiveInput.setInputFiles({
    name: 'broken.pmtiles',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('invalid archive contents'),
  })
  await expect(page.getByRole('alert')).not.toBeEmpty()
})

test('offline cache status ignores unrelated origin caches and clearing leaves them intact', async ({ page }) => {
  await resetBrowser(page)
  await page.evaluate(async () => {
    const { MAP_RESOURCE_CACHE_NAME, OFFLINE_TILE_CACHE_NAME } = await import('/src/providers/offlineTileCache.ts')
    const appCache = await caches.open('osm-ai-journey-shell-test')
    await appCache.put('https://app.test/app.js', new Response('app'))
    const tileCache = await caches.open(OFFLINE_TILE_CACHE_NAME)
    await tileCache.put('https://tiles.test/one', new Response('tile'))
    const mapCache = await caches.open(MAP_RESOURCE_CACHE_NAME)
    await mapCache.put('https://tiles.test/style', new Response('map resource'))
    await caches.open('unrelated-cache')
  })
  await page.getByRole('button', { name: 'Toggle settings' }).click()
  await expect(page.locator('.storage-overview')).toContainText('App resources: 1 item')
  await expect(page.locator('.storage-overview')).toContainText('1 unique tiles')
  await expect(page.locator('.storage-overview')).toContainText('1 map resources')
  page.once('dialog', (dialog) => dialog.accept())
  await page.locator('.storage-cache-row').filter({ hasText: 'App resources' }).getByRole('button', { name: 'Clear' }).click()
  await expect.poll(() => page.evaluate(() => caches.keys())).toContain('unrelated-cache')
  await expect.poll(() => page.evaluate(async () => {
    const { OFFLINE_TILE_CACHE_NAME } = await import('/src/providers/offlineTileCache.ts')
    return (await caches.keys()).includes(OFFLINE_TILE_CACHE_NAME)
  })).toBe(true)
})

test('map cache controls clear map tiles and indexes without clearing the app cache', async ({ page }) => {
  await resetBrowser(page)
  await page.evaluate(async () => {
    const { MAP_RESOURCE_CACHE_NAME, OFFLINE_TILE_CACHE_NAME } = await import('/src/providers/offlineTileCache.ts')
    const { saveZoneStrict } = await import('/src/storage/offlineZones.ts')
    const { writeOfflineIndex } = await import('/src/providers/offlineIndex.ts')
    const zone = {
      id: 'settings-map-zone',
      label: 'Settings test zone',
      bounds: [0, 0, 1, 1],
      maxZoom: 14,
      createdAt: new Date().toISOString(),
      cachedBytes: 4,
      cachedTileCount: 1,
      cachedTileUrls: ['https://tiles.test/offline'],
      cacheGeneration: 'settings-generation',
      indexedFeatureCount: 1,
      status: 'ready',
    }
    await saveZoneStrict(zone)
    await writeOfflineIndex(zone, [{ id: 'place', name: 'Saved Place', coordinates: [0.5, 0.5], source: 'map' }], zone.cacheGeneration)
    await (await caches.open(OFFLINE_TILE_CACHE_NAME)).put('https://tiles.test/offline', new Response('tile'))
    await (await caches.open(MAP_RESOURCE_CACHE_NAME)).put('https://tiles.test/style', new Response('map'))
    await (await caches.open('osm-ai-journey-shell-test')).put('https://app.test/app.js', new Response('app'))
  })
  await page.getByRole('button', { name: 'Toggle settings' }).click()
  await expect(page.locator('.storage-entry')).toContainText('1 tiles · 1 indexed places')
  await expect(page.locator('.storage-overview')).toContainText('1 unique tiles')
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Clear all map data' }).click()
  await expect(page.locator('.storage-overview')).toContainText('0 unique tiles')
  await expect(page.locator('.storage-entry')).toContainText('0 tiles · 0 indexed places')
  const result = await page.evaluate(async () => {
    const { OFFLINE_TILE_CACHE_NAME } = await import('/src/providers/offlineTileCache.ts')
    const { loadZone } = await import('/src/storage/offlineZones.ts')
    const { searchOfflineIndex } = await import('/src/providers/offlineIndex.ts')
    const zone = await loadZone()
    return {
      tileCacheExists: (await caches.keys()).includes(OFFLINE_TILE_CACHE_NAME),
      appCacheExists: (await caches.keys()).includes('osm-ai-journey-shell-test'),
      status: zone?.status,
      indexedFeatureCount: zone?.indexedFeatureCount,
      indexState: zone ? (await searchOfflineIndex(zone, '')).source : 'missing-zone',
    }
  })
  expect(result).toEqual({ tileCacheExists: false, appCacheExists: true, status: 'partial', indexedFeatureCount: undefined, indexState: 'not-indexed' })
})

test('storage overview hides message text and removes only unshared tiles with a selected zone', async ({ page }) => {
  await resetBrowser(page)
  await page.evaluate(async () => {
    const { OFFLINE_TILE_CACHE_NAME } = await import('/src/providers/offlineTileCache.ts')
    const { saveZoneStrict } = await import('/src/storage/offlineZones.ts')
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open('osm-ai-journey')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    await new Promise((resolve, reject) => {
      const transaction = database.transaction('journeys', 'readwrite')
      transaction.objectStore('journeys').put({
        id: 'active',
        currentDestination: null,
        mapViewport: null,
        destinationHistory: [],
        currentScene: 1,
        messages: [{ id: 'private', role: 'user', text: 'private message text', createdAt: new Date().toISOString() }],
        knownPeople: [],
        knownEntities: [],
        userFacts: [],
        narrativeEvents: [],
      })
      transaction.oncomplete = () => { database.close(); resolve() }
      transaction.onerror = () => reject(transaction.error)
    })
    const first = {
      id: 'zone-a', label: 'Zone A', bounds: [0, 0, 1, 1], maxZoom: 1, createdAt: new Date().toISOString(),
      cachedBytes: 0, cachedTileCount: 2, cachedTileUrls: ['https://tiles.test/shared', 'https://tiles.test/a'],
      cacheGeneration: 'generation-a', indexedFeatureCount: 1, status: 'ready',
    }
    const second = {
      ...first, id: 'zone-b', label: 'Zone B', cachedTileCount: 1,
      cachedTileUrls: ['https://tiles.test/shared'], cacheGeneration: 'generation-b',
    }
    await saveZoneStrict(first)
    await saveZoneStrict(second)
    const tileCache = await caches.open(OFFLINE_TILE_CACHE_NAME)
    await tileCache.put('https://tiles.test/shared', new Response('shared'))
    await tileCache.put('https://tiles.test/a', new Response('zone a'))
  })
  await page.reload()
  await waitForApplicationReady(page)
  await page.getByRole('button', { name: 'Toggle settings' }).click()
  const overview = page.locator('.storage-overview')
  await expect(overview).toContainText('1 messages')
  await expect(overview).not.toContainText('private message text')
  await expect(overview.locator('.storage-entry').filter({ hasText: 'Zone A' })).toContainText('2 tiles')
  page.once('dialog', (dialog) => dialog.accept())
  await overview.locator('.storage-entry').filter({ hasText: 'Zone A' }).getByRole('button', { name: 'Remove zone' }).click()
  await expect(overview.locator('.storage-entry').filter({ hasText: 'Zone A' })).toHaveCount(0)
  const remaining = await page.evaluate(async () => {
    const { OFFLINE_TILE_CACHE_NAME } = await import('/src/providers/offlineTileCache.ts')
    const { listZones } = await import('/src/storage/offlineZones.ts')
    return {
      zones: (await listZones()).map((zone) => zone.id).sort(),
      tiles: (await (await caches.open(OFFLINE_TILE_CACHE_NAME)).keys()).map((request) => request.url).sort(),
    }
  })
  expect(remaining).toEqual({ zones: ['zone-b'], tiles: ['https://tiles.test/shared'] })
  let confirmation = ''
  page.once('dialog', async (dialog) => {
    confirmation = dialog.message()
    await dialog.accept()
  })
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    overview.getByRole('button', { name: 'Export & delete journey' }).click(),
  ])
  expect(download.suggestedFilename()).toBe('osm-ai-journey.json')
  expect(confirmation).toContain('A journey export has been downloaded')
})

test('caches and searches real OpenFreeMap places for a high-zoom zone', async ({ page }) => {
  test.setTimeout(180_000)
  await resetBrowser(page)
  test.setTimeout(180_000)
  await page.evaluate(async () => {
    const { saveZoneStrict } = await import('/src/storage/offlineZones.ts')
    await saveZoneStrict({
      id: 'live-high-zoom-zone',
      label: 'Louvre test zone',
      bounds: [2.331, 48.861, 2.34, 48.864],
      maxZoom: 16,
      createdAt: new Date().toISOString(),
      cachedBytes: 0,
      status: 'idle',
    })
  })
  await page.reload()
  await waitForApplicationReady(page)
  await page.locator('.story-dock button').first().click()
  const zoneControls = page.locator('.zone-controls')
  await zoneControls.locator('summary').click()
  await expect(zoneControls.locator('.zone-zoom-control')).toContainText('Maximum zoom · 16')
  await zoneControls.getByRole('button', { name: 'Cache this zone' }).click()
  await expect(zoneControls.locator('.zone-progress-label')).toContainText(/\d+ tiles fetched · [1-9]\d* places indexed/, { timeout: 150_000 })

  const result = await page.evaluate(async () => {
    const { loadZone } = await import('/src/storage/offlineZones.ts')
    const { searchOfflineIndex } = await import('/src/providers/offlineIndex.ts')
    const zone = await loadZone()
    if (!zone) throw new Error('The cached zone was not saved')
    return { zone, search: await searchOfflineIndex(zone, 'Louvre') }
  })
  expect(result.zone.status).toBe('ready')
  expect(result.zone.indexedFeatureCount).toBeGreaterThan(0)
  expect(result.search.source).toBe('offline-index')
  expect(result.search.places.some((place) => /louvre/i.test(place.name))).toBe(true)

  const searchBox = page.getByPlaceholder('Search places')
  await searchBox.fill('Louvre')
  // Loaded map tiles are searched first and also contain the Louvre; the offline index itself is checked above.
  await expect(page.locator('.result-label').first()).toHaveText(/^From (loaded map data|offline index)$/)
  await expect(page.locator('.search-results')).toContainText('Louvre')
})

test('switches from a saved Paris cache to an uncached destination view', async ({ page }) => {
  await mockSearch(page)
  await resetBrowser(page)
  await page.evaluate(async () => {
    const { newZoneFromViewport, saveZoneStrict } = await import('/src/storage/offlineZones.ts')
    const { beginOfflineTileCache } = await import('/src/providers/offlineTileCache.ts')
    const { writeOfflineIndex } = await import('/src/providers/offlineIndex.ts')
    const parisZone = newZoneFromViewport([2.3522, 48.8566], 11.5)
    const tileUrl = 'https://tiles.test/paris'
    const cache = await beginOfflineTileCache(parisZone, [tileUrl])
    await cache.readOrFetch(tileUrl, new AbortController().signal, async () => new Response('Paris tile'))
    await writeOfflineIndex(parisZone, [{ id: 'paris-place', name: 'Paris Place', coordinates: [2.3522, 48.8566], source: 'map' }], 'paris-generation')
    await cache.commit(parisZone, 'paris-generation', 1)
  })
  await page.reload()
  await waitForApplicationReady(page)
  await chooseOnlinePlace(page)

  const zoneControls = page.locator('.zone-controls')
  await expect(zoneControls.locator('.zone-controls-summary')).toContainText('139.6503°, 35.6762°', { timeout: 15_000 })
  await expect(zoneControls.locator('.zone-controls-content')).toBeVisible()
  await expect(zoneControls.getByRole('status')).toContainText('This view is not cached yet')
  await expect(zoneControls.getByRole('button', { name: 'Cache this zone' })).toBeVisible()

  const result = await page.evaluate(async () => {
    const { listZones, loadZone } = await import('/src/storage/offlineZones.ts')
    const { searchOfflineIndex } = await import('/src/providers/offlineIndex.ts')
    const activeZone = await loadZone()
    if (!activeZone) throw new Error('The active cache zone was not saved')
    const zones = await listZones()
    return {
      activeZone,
      savedParisZone: zones.find((zone) => zone.label === 'Current view' && zone.bounds[0] < 3),
      currentSearch: await searchOfflineIndex(activeZone, 'Paris Place'),
    }
  })
  expect(result.activeZone.status).toBe('idle')
  expect(result.activeZone.bounds[0]).toBeGreaterThan(100)
  expect(result.savedParisZone?.status).toBe('ready')
  expect(result.currentSearch.source).toBe('not-indexed')
})

test('map panel is larger and offline-zone tools stay collapsed until opened', async ({ page }) => {
  await resetBrowser(page)
  await page.locator('.story-dock button').first().click()
  const mapPanel = page.locator('.map-panel--compact')
  await expect(mapPanel).toBeVisible()
  const panelHeight = await mapPanel.evaluate((element) => element.getBoundingClientRect().height)
  expect(panelHeight).toBeGreaterThanOrEqual(300)
  const zoneControls = page.locator('.zone-controls')
  await expect(zoneControls.locator('summary')).toBeVisible()
  await expect(zoneControls.locator('.zone-controls-content')).toBeHidden()
  await zoneControls.locator('summary').click()
  await expect(zoneControls.locator('.zone-controls-content')).toBeVisible()
})

test('traveller marker choices stay in sync between Settings and the map Style tab', async ({ page }) => {
  await mockSearch(page)
  await resetBrowser(page)
  await chooseOnlinePlace(page)

  await page.getByRole('button', { name: 'Map style' }).click()
  await page.getByRole('tab', { name: 'Style' }).click()
  const popoverPicker = page.locator('.map-layers-popover .map-style-picker').nth(1)
  await popoverPicker.locator('.map-style-choice').filter({ hasText: 'Pulsing dot' }).click()
  const pulsingOption = page.getByRole('radio', { name: 'Traveller marker: Pulsing dot' })
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('radio', { name: 'Traveller marker: Initial token' })).toBeChecked()
  await page.keyboard.press('ArrowLeft')
  await expect(pulsingOption).toBeChecked()
  const marker = page.locator('.map-canvas .maplibregl-marker')
  await expect(marker).toHaveClass(/traveller-map-marker--pulsing-dot/)
  await expect(marker).toHaveAttribute('aria-label', 'You are here: Test Destination')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.getByText('Paused: motion is off.')).toBeVisible()
  await expect(marker).toHaveAttribute('data-motion-enabled', 'false')
  expect(await marker.evaluate((element) => getComputedStyle(element.querySelector('.traveller-marker-dot'), '::before').animationName)).toBe('none')

  await page.getByRole('button', { name: 'Toggle settings' }).click()
  const settingsStyle = page.locator('.map-style-settings')
  await expect(settingsStyle.getByRole('radio', { name: 'Traveller marker: Pulsing dot' })).toBeChecked()
  await settingsStyle.locator('.map-style-choice').filter({ hasText: 'Direction arrow' }).click()
  await expect(marker).toHaveClass(/traveller-map-marker--direction-arrow/)

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('osm-ai-journey.settings.v1') || '{}'))
  expect(saved.mapStyle).toEqual({ travellerMarker: 'direction-arrow' })
  await page.getByRole('button', { name: 'Toggle settings' }).click()
  await page.getByRole('button', { name: 'Map style' }).click()
  await page.getByRole('tab', { name: 'Style' }).click()
  await expect(page.getByRole('radio', { name: 'Traveller marker: Direction arrow' })).toBeChecked()
})

test('route style and colour stay in sync between Settings and the map Style tab', async ({ page }) => {
  await mockSearch(page)
  await resetBrowser(page)
  await chooseOnlinePlace(page)

  await page.getByRole('button', { name: 'Map style' }).click()
  await page.getByRole('tab', { name: 'Style' }).click()
  const popover = page.locator('.map-layers-popover')
  await popover.locator('.map-route-style-picker .map-style-choice').filter({ hasText: 'Glow' }).click()
  await popover.locator('.map-style-segmented label').filter({ hasText: 'Companion' }).click()
  await popover.getByRole('switch', { name: 'Walked roads' }).check()
  await popover.locator('.map-road-emphasis label').filter({ hasText: 'Focus route' }).click()
  await expect(popover.getByRole('radio', { name: 'Route style: Glow' })).toBeChecked()
  await expect(popover.getByRole('radio', { name: 'Route colour: Companion' })).toBeChecked()
  await expect(popover.getByRole('switch', { name: 'Walked roads' })).toBeChecked()
  await expect(popover.getByRole('radio', { name: 'Road emphasis: Focus route' })).toBeChecked()

  let saved = await page.evaluate(() => JSON.parse(localStorage.getItem('osm-ai-journey.settings.v1') || '{}'))
  expect(saved.mapStyle).toMatchObject({ routeStyle: 'glow', routeColor: 'companion', walkedRoads: true, roadEmphasis: 'focus-route' })

  await page.getByRole('button', { name: 'Map style' }).click()
  await page.getByRole('button', { name: 'Toggle settings' }).click()
  const settingsStyle = page.locator('.map-style-settings')
  await expect(settingsStyle.getByRole('radio', { name: 'Route style: Glow' })).toBeChecked()
  await expect(settingsStyle.getByRole('radio', { name: 'Route colour: Companion' })).toBeChecked()
  await expect(settingsStyle.getByRole('switch', { name: 'Walked roads' })).toBeChecked()
  await expect(settingsStyle.getByRole('radio', { name: 'Road emphasis: Focus route' })).toBeChecked()
  await settingsStyle.getByRole('button', { name: 'Reset to defaults' }).last().click()
  await settingsStyle.getByRole('button', { name: 'Reset to defaults' }).last().click()

  saved = await page.evaluate(() => JSON.parse(localStorage.getItem('osm-ai-journey.settings.v1') || '{}'))
  expect(saved.mapStyle).toBeUndefined()
})

test('Batch 3 map settings stay synced, persist, and do not reload the map', async ({ page }) => {
  await resetBrowser(page)
  await page.locator('.story-dock button').nth(0).click()
  const mapCanvas = page.locator('.map-canvas canvas')
  await expect(mapCanvas).toBeVisible({ timeout: 20_000 })
  await page.evaluate(() => { window.__batch3MapCanvas = document.querySelector('.maplibregl-canvas') })
  await page.getByRole('button', { name: 'Map style' }).click()
  await page.getByRole('tab', { name: 'Style' }).click()
  const popover = page.locator('.map-layers-popover')
  await popover.locator('.map-style-choice-group').filter({ hasText: 'Visited places' }).locator('label').filter({ hasText: 'Numbered stops' }).click()
  await popover.locator('.map-style-choice-group').filter({ hasText: 'Place icons' }).locator('label').filter({ hasText: 'Category dots' }).click()
  await popover.getByRole('radio', { name: 'Label language: English' }).check({ force: true })
  await popover.getByRole('radio', { name: 'Label density: Fewer' }).check({ force: true })
  await popover.getByRole('switch', { name: 'Fog of war' }).check()
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('osm-ai-journey.settings.v1') || '{}'))
  expect(saved.mapStyle).toMatchObject({ visitedMarkers: 'numbered-stops', placeIcons: 'category-dots', labelLanguage: 'english', labelDensity: 'fewer', fogOfWar: true })
  expect(await page.evaluate(() => document.querySelector('.maplibregl-canvas') === window.__batch3MapCanvas)).toBe(true)

  await page.getByRole('tab', { name: 'Look' }).click()
  await expect(popover.getByText('Included in Fog of war.')).toBeVisible()
  await page.getByRole('button', { name: 'Map style' }).click()
  await page.getByRole('button', { name: 'Toggle settings' }).click()
  const settings = page.locator('.map-style-settings')
  await expect(settings.getByRole('radio', { name: 'Label language: English' })).toBeChecked()
  await expect(settings.getByRole('radio', { name: 'Label density: Fewer' })).toBeChecked()
  await expect(settings.getByRole('switch', { name: 'Fog of war' })).toBeChecked()
})

test('map themes apply, confirm replacing custom choices, and reset to the selected theme', async ({ page }) => {
  await mockSearch(page)
  await resetBrowser(page)
  await chooseOnlinePlace(page)
  await page.evaluate(() => { window.__themeCanvas = document.querySelector('.maplibregl-canvas') })
  await page.getByRole('button', { name: 'Map style' }).click()
  await page.getByRole('tab', { name: 'Style' }).click()
  const popover = page.locator('.map-layers-popover')
  const themes = popover.locator('.map-style-theme-picker')
  await themes.locator('.map-style-choice').filter({ hasText: 'Night city' }).click()
  await expect(popover.getByRole('radio', { name: 'Theme: Night city' })).toBeChecked()
  await expect(popover.getByRole('radio', { name: 'Traveller marker: Pulsing dot' })).toBeChecked()
  await expect(popover.getByRole('radio', { name: 'Label density: Fewer' })).toBeChecked()
  await expect(page.locator('.map-canvas .companion-map-token img')).toHaveAttribute('src', /aurelio-sprite-anime/)
  await page.getByRole('tab', { name: 'Look' }).click()
  await expect(popover.getByRole('switch', { name: 'Time-of-day tint' })).toBeChecked()
  await expect(page.locator('.map-look-tint')).toHaveAttribute('data-phase', 'night')
  await page.getByRole('tab', { name: 'Style' }).click()

  const travellerPicker = popover.locator('.map-style-picker').nth(1)
  await travellerPicker.locator('.map-style-choice').filter({ hasText: 'Pin' }).click()
  await expect(popover.locator('.map-style-theme-group')).toContainText('Customised')
  let saved = await page.evaluate(() => JSON.parse(localStorage.getItem('osm-ai-journey.settings.v1') || '{}'))
  expect(saved.mapStyle).toMatchObject({ theme: 'night-city', travellerMarker: 'pin' })
  await themes.locator('.map-style-choice').filter({ hasText: 'Atlas' }).click()
  const confirmation = popover.getByRole('group', { name: 'Confirm theme change' })
  await expect(confirmation).toContainText('This replaces your custom map style.')
  await confirmation.getByRole('button', { name: 'Cancel' }).click()
  await expect(popover.getByRole('radio', { name: 'Theme: Night city' })).toBeChecked()

  await themes.locator('.map-style-choice').filter({ hasText: 'Atlas' }).click()
  await popover.getByRole('group', { name: 'Confirm theme change' }).getByRole('button', { name: 'Apply' }).click()
  await expect(popover.getByRole('radio', { name: 'Theme: Atlas' })).toBeChecked()
  await expect(popover.getByRole('radio', { name: 'Traveller marker: Direction arrow' })).toBeChecked()
  await expect(popover.getByRole('radio', { name: 'Label density: Landmarks only' })).toBeChecked()
  saved = await page.evaluate(() => JSON.parse(localStorage.getItem('osm-ai-journey.settings.v1') || '{}'))
  expect(saved.mapStyle).toEqual({ theme: 'atlas' })
  expect(saved.mapLook).toBeUndefined()
  expect(await page.evaluate(() => document.querySelector('.maplibregl-canvas') === window.__themeCanvas)).toBe(true)

  const atlasTravellerPicker = popover.locator('.map-style-picker').nth(1)
  await atlasTravellerPicker.locator('.map-style-choice').filter({ hasText: 'Pin' }).click()
  await popover.getByRole('button', { name: 'Reset to Atlas' }).click()
  await expect(popover.getByRole('radio', { name: 'Traveller marker: Direction arrow' })).toBeChecked()
  await expect(popover.locator('.map-style-theme-group')).not.toContainText('Customised')
})

test('companion marker uses the persona colour, follows the traveller, and exposes its card actions', async ({ page }) => {
  await mockSearch(page)
  await resetBrowser(page)

  await page.getByRole('button', { name: 'Toggle settings' }).click()
  const settings = page.getByRole('dialog', { name: 'Journey settings' })
  await settings.getByRole('radio', { name: 'Companion colour: Ember' }).check()
  await expect(page.locator('.dialogue-nameplate .persona-color-dot')).toHaveCSS('background-color', 'rgb(255, 114, 94)')
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('osm-ai-journey.settings.v1') || '{}'))
  expect(saved.personaProfiles.find((profile) => profile.id === 'wayfinder').color).toBe('#ff725e')
  await page.getByRole('button', { name: 'Toggle settings' }).click()

  await chooseOnlinePlace(page)
  await expect(page.locator('.map-canvas .companion-map-token')).toHaveCount(0)

  await page.getByRole('button', { name: 'Map style' }).click()
  await page.getByRole('tab', { name: 'Style' }).click()
  const picker = page.locator('.map-layers-popover .map-style-picker').nth(2)
  await picker.locator('.map-style-choice').filter({ hasText: 'Badge' }).click()
  const companion = page.locator('.map-canvas .companion-map-token')
  await expect(companion).toHaveAttribute('aria-label', 'Companion: The Wayfinder')
  await expect(companion.locator('img')).toHaveAttribute('src', /aurelio-sprite-classic/)
  await expect(companion.evaluate((element) => getComputedStyle(element).getPropertyValue('--companion-color').trim())).resolves.toBe('#ff725e')
  await page.getByRole('button', { name: 'Map style' }).click()

  await companion.click()
  const card = page.getByRole('dialog', { name: 'Companion card for The Wayfinder' })
  await expect(card).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(card).toBeHidden()

  await page.getByRole('button', { name: 'Map style' }).click()
  await page.getByRole('tab', { name: 'Style' }).click()
  await page.locator('.map-layers-popover .map-style-picker').nth(2).locator('.map-style-choice').filter({ hasText: 'Walking beside' }).click()
  const walkingMarker = page.locator('.map-canvas .companion-marker-anchor')
  await expect(walkingMarker).toHaveClass(/companion-marker-anchor--walking-beside/)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.getByText('Paused: motion is off.')).toBeVisible()
  await expect(walkingMarker).toHaveAttribute('data-motion-enabled', 'false')
  await page.getByRole('button', { name: 'Map style' }).click()
  await companion.click()
  await card.getByRole('button', { name: 'Talk' }).click()
  await expect(page.locator('.composer textarea')).toBeFocused()

  await companion.click()
  await page.locator('.map-header-title').click()
  await expect(card).toBeHidden()
  await companion.click()
  await card.getByRole('button', { name: 'Hide companion on map' }).click()
  await expect(companion).toHaveCount(0)
})

test('completes and restores an online destination journey', async ({ page }) => {
  test.setTimeout(60000)
  await mockSearch(page)
  await resetBrowser(page)
  await chooseOnlinePlace(page)
  await page.locator('.story-dock button').nth(1).click()
  await expect(page.getByRole('complementary', { name: 'Destination panel' }).getByRole('heading', { name: 'Test Destination' })).toBeVisible()
  await expect.poll(() => page.locator('.map-canvas').evaluate((map) => {
    const marker = map.querySelector('.maplibregl-marker')
    if (!marker) return Number.POSITIVE_INFINITY
    const mapBounds = map.getBoundingClientRect()
    const markerBounds = marker.getBoundingClientRect()
    return Math.hypot(
      markerBounds.left + markerBounds.width / 2 - (mapBounds.left + mapBounds.width / 2),
      markerBounds.top + markerBounds.height / 2 - (mapBounds.top + mapBounds.height / 2),
    )
  }), { timeout: 15000 }).toBeLessThan(30)
  await page.addInitScript(() => {
    window.__restoredMapMarkerOffset = null
    const captureInitialMarkerPosition = () => {
      const map = document.querySelector('.map-canvas')
      const marker = map?.querySelector('.maplibregl-marker')
      if (map && marker) {
        const mapBounds = map.getBoundingClientRect()
        const markerBounds = marker.getBoundingClientRect()
        window.__restoredMapMarkerOffset = Math.hypot(
          markerBounds.left + markerBounds.width / 2 - (mapBounds.left + mapBounds.width / 2),
          markerBounds.top + markerBounds.height / 2 - (mapBounds.top + mapBounds.height / 2),
        )
        return
      }
      requestAnimationFrame(captureInitialMarkerPosition)
    }
    requestAnimationFrame(captureInitialMarkerPosition)
  })
  await page.reload()
  await page.locator('.story-dock button').nth(0).click()
  await expect(page.locator('.map-canvas canvas')).toBeVisible({ timeout: 15000 })
  await page.locator('.story-dock button').nth(1).click()
  await expect(page.getByRole('complementary', { name: 'Destination panel' }).getByRole('heading', { name: 'Test Destination' })).toBeVisible()
  await expect(page.getByText(/1 destination/)).toBeVisible()
  await expect.poll(() => page.evaluate(() => window.__restoredMapMarkerOffset), { timeout: 15000 }).not.toBeNull()
  expect(await page.evaluate(() => window.__restoredMapMarkerOffset)).toBeLessThan(30)
})

test('restores the last explored map viewport when no destination is selected', async ({ page }) => {
  test.setTimeout(60000)
  await resetBrowser(page)
  await page.locator('.story-dock button').nth(0).click()
  const map = page.locator('.map-canvas')
  await expect(map.locator('canvas')).toBeVisible({ timeout: 15000 })
  await expect.poll(() => readActiveMapViewport(page), { timeout: 15000 }).not.toBeNull()
  await expect(page.locator('.zone-controls-summary')).toContainText('2.3522°, 48.8566°')
  const bounds = await map.boundingBox()
  expect(bounds).not.toBeNull()
  const startX = bounds.x + bounds.width * 0.85
  const startY = bounds.y + bounds.height / 2
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX + 40, startY + 40, { steps: 6 })
  await page.mouse.up()

  await expect.poll(async () => {
    const viewport = await readActiveMapViewport(page)
    if (!viewport) return 0
    return Math.hypot(viewport.center[0] - 2.3522, viewport.center[1] - 48.8566)
  }, { timeout: 15000 }).toBeGreaterThan(0.01)
  await expect(page.locator('.zone-controls-summary')).not.toContainText('2.3522°, 48.8566°')
  const savedViewport = await readActiveMapViewport(page)
  expect(savedViewport).not.toBeNull()

  await page.reload()
  await page.locator('.story-dock button').nth(0).click()
  await expect(page.locator('.map-canvas canvas')).toBeVisible({ timeout: 15000 })
  await expect.poll(async () => {
    const viewport = await readActiveMapViewport(page)
    if (!viewport) return Number.POSITIVE_INFINITY
    const centerDifference = Math.hypot(
      viewport.center[0] - savedViewport.center[0],
      viewport.center[1] - savedViewport.center[1],
    )
    return Math.max(centerDifference, Math.abs(viewport.zoom - savedViewport.zoom))
  }, { timeout: 15000 }).toBeLessThan(0.001)
})

test('shows a provider failure without breaking normal chat UI', async ({ page }) => {
  await page.route('http://localhost:11434/v1/chat/completions', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { message: 'Local model is offline' } }) }))
  await resetBrowser(page)
  const composer = page.getByPlaceholder(/Speak freely/)
  await composer.fill('Hello without a destination')
  await page.getByRole('button', { name: 'Send message' }).click()
  await expect(page.getByText('Provider error: Local model is offline')).toBeVisible()
  await expect(composer).toBeVisible()
})

test('supports keyboard journey memory and accessible controls', async ({ page }) => {
  await resetBrowser(page)
  await page.getByRole('button', { name: 'Toggle settings' }).click()
  await expect(page.getByRole('dialog', { name: 'Journey settings' })).toBeVisible()
  const people = page.getByPlaceholder('Add user-created people')
  await people.fill('Ada')
  await people.press('Enter')
  await expect(page.getByText('Ada', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Test connection' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Toggle settings' })).toHaveAttribute('aria-label', 'Toggle settings')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: 'Journey settings' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Toggle settings' })).toBeFocused()
})

test('motion preference overrides or follows system reduced motion and persists', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await resetBrowser(page)
  await page.getByRole('button', { name: 'Toggle settings' }).click()
  const motionOptions = page.getByRole('radiogroup', { name: 'Animations and effects' })
  await expect(motionOptions.getByRole('radio', { name: 'Auto' })).toBeChecked()
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.motionPreference)).toBe('auto')
  await motionOptions.getByRole('radio', { name: 'On' }).check()
  await page.getByRole('button', { name: 'Close settings' }).click()
  await page.locator('.story-dock button').nth(0).click()
  await expect.poll(() => page.locator('.map-layout').evaluate((element) => getComputedStyle(element).animationName)).toBe('story-map-enter')

  await page.getByRole('button', { name: 'Toggle settings' }).click()
  await motionOptions.getByRole('radio', { name: 'Off' }).check()
  await page.getByRole('button', { name: 'Close settings' }).click()
  await expect(page.locator('.map-layout')).toHaveCSS('animation-name', 'none')

  await page.getByRole('button', { name: 'Toggle settings' }).click()
  await motionOptions.getByRole('radio', { name: 'Auto' }).check()
  await page.getByRole('button', { name: 'Close settings' }).click()
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.motionPreference)).toBe('auto')
  await expect(page.locator('.map-layout')).toHaveCSS('animation-name', 'none')

  await page.reload()
  await page.getByRole('button', { name: 'Toggle settings' }).click()
  await expect(page.getByRole('radiogroup', { name: 'Animations and effects' }).getByRole('radio', { name: 'Auto' })).toBeChecked()
})

test('does not overflow a narrow mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await resetBrowser(page)
  const dimensions = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, viewport: window.innerWidth }))
  expect(dimensions.width).toBeLessThanOrEqual(dimensions.viewport)
})

test('opening hero, dialogue, and mobile dock do not overlap', async ({ page }) => {
  for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    await resetBrowser(page)
    const layout = await page.evaluate(() => {
      const opening = document.querySelector('.opening-screen').getBoundingClientRect()
      const dialogue = document.querySelector('.dialogue-panel').getBoundingClientRect()
      const dock = document.querySelector('.story-dock').getBoundingClientRect()
      return { heroDialogueGap: dialogue.top - opening.bottom, dialogueDockGap: dock.top - dialogue.bottom }
    })
    expect(layout.heroDialogueGap).toBeGreaterThanOrEqual(0)
    if (viewport.width <= 520) expect(layout.dialogueDockGap).toBeGreaterThanOrEqual(0)
  }
})

test('story panels open independently and ignore keyboard focus changes', async ({ page }) => {
  await resetBrowser(page)
  const dockButtons = page.locator('.story-dock button')
  const mapToggle = dockButtons.nth(0)
  const placeToggle = dockButtons.nth(1)
  const journalToggle = dockButtons.nth(2)
  const composer = page.getByPlaceholder(/Speak freely/)
  await expect(page.locator('.conversation')).toHaveCSS('pointer-events', 'auto')
  await expect(page.locator('.conversation')).toHaveCSS('overflow-y', 'auto')

  await composer.focus()
  await expect(mapToggle).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('.map-panel')).toHaveCount(0)
  await expect(page.locator('.map-canvas')).toHaveCount(0)

  await mapToggle.click()
  await expect(mapToggle).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('complementary', { name: 'Map navigation panel' })).toBeVisible()
  await expect(page.locator('.map-canvas')).toBeVisible()
  const compactMapWidth = await page.locator('.map-panel').evaluate((map) => map.getBoundingClientRect().width)
  await composer.fill('Focus should not change the map layout')
  expect(await page.locator('.map-panel').evaluate((map) => map.getBoundingClientRect().width)).toBe(compactMapWidth)

  await expect(placeToggle).toBeDisabled()
  await expect(page.getByRole('complementary', { name: 'Destination panel' })).toHaveCount(0)
  await expect(page.getByRole('complementary', { name: 'Map navigation panel' })).toBeVisible()

  await mapToggle.click()
  await expect(mapToggle).toHaveAttribute('aria-pressed', 'false')
  await journalToggle.click()
  await expect(page.getByRole('complementary', { name: 'Journal panel' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('complementary', { name: 'Journal panel' })).toHaveCount(0)
  await expect(journalToggle).toBeFocused()
})

test('shows an immediate loading shell before the app modules finish loading', async ({ page }) => {
  let releaseMain
  let markMainRequested
  const mainRequested = new Promise((resolve) => { markMainRequested = resolve })
  await page.route('**/src/main.tsx', async (route) => {
    markMainRequested()
    await new Promise((resolve) => { releaseMain = resolve })
    await route.continue()
  })
  await page.goto('/', { waitUntil: 'commit' })
  await mainRequested
  await expect(page.getByRole('status').filter({ hasText: 'Loading application modules' })).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new ErrorEvent('error', { message: 'Failed at https://example.test/start?token=private' })))
  await expect(page.getByRole('alert')).toContainText('The application could not start')
  await page.getByText('Technical details').click()
  await expect(page.locator('#startup-diagnostic')).toContainText('[URL redacted]')
  await expect(page.locator('#startup-diagnostic')).not.toContainText('private')
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible()
  releaseMain()
})


test('opening screen makes no provider request until an explicit shortcut is selected', async ({ page }) => {
  const providerRequests = []
  page.on('request', (request) => {
    if (!request.url().startsWith('http://127.0.0.1') && !request.url().startsWith('http://localhost')) providerRequests.push(request.url())
  })
  await mockSearch(page)
  await resetBrowser(page)
  await expect(page.getByRole('heading', { name: 'Every place on Earth is a doorway into a story.' })).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Story presentation' })).toHaveValue('novel')
  await expect(page.locator('.story-dock button').nth(1)).toBeDisabled()
  expect(providerRequests).toEqual([])

  await page.getByRole('button', { name: 'Trevi Fountain' }).click()
  await expect.poll(() => providerRequests.some((url) => url.includes('nominatim.openstreetmap.org/search'))).toBe(true)
  // Other status messages (a scene notice or suggestion) can appear too; this checks the arrival card's.
  await expect(page.locator('.arrival-card')).toContainText('You arrive at Test Destination')
})

test('creates, switches, deletes, and restores separate conversations', async ({ page }) => {
  let replyIndex = 0
  await page.route('http://localhost:11434/v1/chat/completions', (route) => {
    const reply = ['First reply stays here.', 'Second reply stays separate.'][replyIndex++]
    return route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: `data: ${JSON.stringify({ choices: [{ delta: { content: reply } }] })}\n\ndata: [DONE]\n\n`,
    })
  })
  await resetBrowser(page)
  const composer = page.getByPlaceholder(/Speak freely/)
  const send = page.getByRole('button', { name: 'Send message' })
  await composer.fill('First conversation prompt')
  await send.click()
  await expect(page.locator('.conversation')).toContainText('First reply stays here.')

  await page.getByRole('button', { name: /Conversations/ }).click()
  await page.getByRole('button', { name: 'New conversation' }).click()
  await composer.fill('Second conversation prompt')
  await send.click()
  await expect(page.locator('.conversation')).toContainText('Second reply stays separate.')

  await page.getByRole('button', { name: /Conversations/ }).click()
  const manager = page.getByRole('dialog', { name: 'Manage conversations' })
  await expect(manager.getByRole('listitem')).toHaveCount(2)
  await manager.locator('.conversation-manager-select').filter({ hasText: 'First conversation prompt' }).click()
  await expect(page.locator('.conversation')).toContainText('First reply stays here.')
  await expect(page.locator('.conversation')).not.toContainText('Second reply stays separate.')

  await page.getByRole('button', { name: /Conversations/ }).click()
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('dialog', { name: 'Manage conversations' }).getByRole('button', { name: 'Delete Second conversation prompt' }).click()
  await expect(page.getByRole('dialog', { name: 'Manage conversations' }).getByRole('listitem')).toHaveCount(1)
  await page.waitForTimeout(500)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: /Conversations/ }).click()
  const restoredManager = page.getByRole('dialog', { name: 'Manage conversations' })
  await expect(restoredManager.getByRole('listitem')).toHaveCount(1)
  await expect(restoredManager).toContainText('First conversation prompt')
  await expect(restoredManager.getByRole('button', { name: 'Delete First conversation prompt' })).toBeDisabled()
})

test('renders structured story turns with subtle response effects', async ({ page }) => {
  const content = JSON.stringify({ blocks: [
    { type: 'narration', text: 'Rain begins to fall.' },
    { type: 'scene', text: 'The scene shifts beneath an awning.' },
    { type: 'dialogue', speaker: 'Mira', text: 'Let’s find shelter.' },
  ] })
  await resetBrowser(page)
  await page.getByRole('combobox', { name: 'Story presentation' }).selectOption('chat')
  await page.getByPlaceholder(/Speak freely/).fill('What happens next?')
  await page.route('http://localhost:11434/v1/chat/completions', (route) => route.fulfill({
    status: 200,
    contentType: 'text/event-stream',
    body: `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\ndata: [DONE]\n\n`,
  }))
  await page.getByRole('button', { name: 'Send message' }).click()
  const conversation = page.locator('.conversation')
  await expect(conversation).toContainText('Rain begins to fall.')
  await expect(conversation).toContainText('Mira')
  await expect(conversation).toContainText('Let’s find shelter.')
  await expect(conversation.locator('.chat-line-user.story-entry-arrive')).toContainText('What happens next?')
  await expect(conversation.locator('.scene-transition')).toContainText('The scene shifts beneath an awning.')
  await expect(conversation.locator('.speaker-focus')).toContainText('Let’s find shelter.')
  await expect(conversation).not.toContainText('"blocks"')
})

test('plain-text model replies remain readable when switching between all presentation modes', async ({ page }) => {
  const reply = 'A quiet street stretches toward the station.'
  await page.route('http://localhost:11434/v1/chat/completions', (route) => route.fulfill({
    status: 200,
    contentType: 'text/event-stream',
    body: `data: ${JSON.stringify({ choices: [{ delta: { content: reply } }] })}\n\ndata: [DONE]\n\n`,
  }))
  await resetBrowser(page)
  const mode = page.getByRole('combobox', { name: 'Story presentation' })
  await mode.selectOption('visual-novel')
  await page.getByPlaceholder(/Speak freely/).fill('Continue')
  await page.getByRole('button', { name: 'Send message' }).click()
  await expect(page.locator('.vn-dialogue')).toContainText(reply)
  await mode.selectOption('chat')
  await expect(page.locator('.chat-assistant-turn .chat-bubble').last()).toContainText(reply)
  await mode.selectOption('novel')
  await expect(page.locator('.story-conversation-novel .message')).toContainText(reply)
})

test('Visual novel navigation is visible and explains when a story has not started', async ({ page }) => {
  await resetBrowser(page)
  await page.getByRole('combobox', { name: 'Story presentation' }).selectOption('visual-novel')
  const controls = page.locator('.story-progress-controls')
  await expect(controls).toBeVisible()
  await expect(controls.getByRole('button', { name: 'Previous story block' })).toBeDisabled()
  await expect(controls.getByRole('button', { name: 'Next story block' })).toBeDisabled()
  await expect(controls).toContainText('Send a message to start')
})

test('keeps VN navigation available when the latest history entry is from the user', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const turn = JSON.stringify({ blocks: [
    { type: 'dialogue', speaker: 'The Wayfinder', text: 'The gate opens.' },
    { type: 'dialogue', speaker: 'The Wayfinder', text: 'A lantern lights the path.' },
  ] })
  const responseBody = `data: ${JSON.stringify({ choices: [{ delta: { content: turn } }] })}\n\ndata: [DONE]\n\n`
  let requestCount = 0
  let releaseSecondResponse
  let resolveSecondRequest
  const secondRequestStarted = new Promise((resolve) => { resolveSecondRequest = resolve })
  await page.route('http://localhost:11434/v1/chat/completions', async (route) => {
    requestCount += 1
    if (requestCount === 2) {
      resolveSecondRequest()
      await new Promise((resolve) => {
        releaseSecondResponse = async () => { await route.fulfill({ status: 200, contentType: 'text/event-stream', body: responseBody }); resolve() }
      })
      return
    }
    await route.fulfill({ status: 200, contentType: 'text/event-stream', body: responseBody })
  })
  await resetBrowser(page)
  await page.getByRole('combobox', { name: 'Story presentation' }).selectOption('visual-novel')
  await page.getByPlaceholder(/Speak freely/).fill('Start the story')
  await page.getByRole('button', { name: 'Send message' }).click()
  await expect(page.locator('.vn-dialogue')).toContainText('The gate opens.')
  await page.getByRole('button', { name: 'Next story block' }).click()
  await expect(page.locator('.vn-dialogue')).toContainText('A lantern lights the path.')

  await page.getByPlaceholder(/Speak freely/).fill('Continue')
  await page.getByRole('button', { name: 'Send message' }).click()
  await secondRequestStarted
  const controls = page.locator('.story-progress-controls')
  await expect(controls).toContainText('2/2')
  await expect(controls.getByRole('button', { name: 'Previous story block' })).toBeEnabled()
  await expect(controls.getByRole('button', { name: 'Next story block' })).toBeDisabled()
  await expect(controls).not.toContainText('Send a message to start')
  releaseSecondResponse()
})

test('switches between novel, visual novel, and chat renderers with the same structured turn', async ({ page }) => {
  const structuredTurn = JSON.stringify({ blocks: [
    { type: 'narration', text: 'Rain begins to fall.' },
    { type: 'dialogue', speaker: 'The Wayfinder', text: 'Let’s find shelter.' },
    { type: 'scene', text: 'The station lights flicker.' },
  ] })
  await resetBrowser(page)
  const mode = page.getByRole('combobox', { name: 'Story presentation' })
  await page.getByPlaceholder(/Speak freely/).fill('What happens next?')
  await page.route('http://localhost:11434/v1/chat/completions', (route) => route.fulfill({
    status: 200,
    contentType: 'text/event-stream',
    body: `data: ${JSON.stringify({ choices: [{ delta: { content: structuredTurn } }] })}\n\ndata: [DONE]\n\n`,
  }))
  await page.getByRole('button', { name: 'Send message' }).click()
  await expect(page.locator('.story-conversation')).toContainText('Let’s find shelter.')

  await mode.selectOption('chat')
  await expect(page.locator('.chat-line-user')).toContainText('What happens next?')
  await expect(page.locator('.chat-narration:not(.chat-narration-scene)')).toContainText('Rain begins to fall.')
  await expect(page.locator('.chat-narration-scene')).toContainText('The station lights flicker.')
  await expect(page.getByText('Let’s find shelter.', { exact: true })).toBeVisible()

  await mode.selectOption('visual-novel')
  await expect(page.locator('.vn-character-right')).toHaveCount(0)
  await expect(page.locator('.vn-character-left')).toContainText('The Wayfinder')
  await expect(page.locator('.vn-narration')).toHaveClass(/story-block-arrive/)
  await page.setViewportSize({ width: 1084, height: 748 })
  await waitForDialogueLayout(page)
  const stage = await page.locator('.vn-character-stage').boundingBox()
  const character = await page.locator('.vn-character-left').boundingBox()
  expect(character.x).toBeLessThan(stage.x + stage.width * 0.25)
  expect((await page.locator('.vn-character-left .story-avatar').boundingBox()).height).toBeGreaterThan(150)
  const spriteFrame = await page.locator('.vn-character-left .story-avatar').evaluate((element) => ({ borderWidth: getComputedStyle(element).borderWidth, backgroundColor: getComputedStyle(element).backgroundColor, boxShadow: getComputedStyle(element).boxShadow }))
  expect(spriteFrame).toEqual({ borderWidth: '0px', backgroundColor: 'rgba(0, 0, 0, 0)', boxShadow: 'none' })
  const conversationMetrics = await page.locator('.story-conversation').evaluate((element) => ({ clientHeight: element.clientHeight, scrollHeight: element.scrollHeight }))
  expect(conversationMetrics.scrollHeight).toBeLessThanOrEqual(conversationMetrics.clientHeight + 1)
  await page.setViewportSize({ width: 390, height: 844 })
  await waitForDialogueLayout(page)
  const mobileMetrics = await page.locator('.story-conversation').evaluate((element) => ({ clientHeight: element.clientHeight, scrollHeight: element.scrollHeight, width: element.scrollWidth }))
  expect(mobileMetrics.scrollHeight).toBeLessThanOrEqual(mobileMetrics.clientHeight + 1)
  expect(mobileMetrics.width).toBeLessThanOrEqual(390)
  await page.setViewportSize({ width: 1084, height: 748 })
  await waitForDialogueLayout(page)
  await expect(page.locator('.vn-narration')).toContainText('Rain begins to fall.')
  await page.getByRole('button', { name: 'Next story block' }).click()
  await expect(page.locator('.vn-dialogue')).toContainText('Let’s find shelter.')
  await expect(page.locator('.vn-dialogue')).toHaveClass(/story-block-arrive/)
  await page.getByRole('button', { name: 'Next story block' }).click()
  await expect(page.locator('.vn-event')).toContainText('The station lights flicker.')

  await mode.selectOption('novel')
  await expect(page.locator('.story-conversation-novel .message')).toContainText('Rain begins to fall.')
  await page.reload()
  await expect(mode).toHaveValue('novel')
})

test('desktop story layouts adapt by presentation and side panels animate out accessibly', async ({ page }) => {
  await resetBrowser(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByRole('button', { name: 'Toggle settings' }).click()
  await page.getByRole('radiogroup', { name: 'Animations and effects' }).getByRole('radio', { name: 'On' }).check()
  await page.getByRole('button', { name: 'Close settings' }).click()
  const mode = page.getByRole('combobox', { name: 'Story presentation' })
  const widths = {}
  for (const presentation of ['novel', 'chat', 'visual-novel']) {
    await mode.selectOption(presentation)
    await waitForDialogueLayout(page)
    widths[presentation] = (await page.locator('.dialogue-panel').boundingBox()).width
  }
  expect(widths.chat).toBeGreaterThan(widths.novel)
  expect(widths['visual-novel']).toBeGreaterThan(widths.chat)

  const mapToggle = page.locator('.story-dock button').nth(0)
  await mapToggle.click()
  const mapRegion = page.locator('#story-map-panel')
  await expect(mapRegion).toHaveClass(/story-panel-open/)
  await expect.poll(() => mapRegion.evaluate((element) => getComputedStyle(element).animationName)).toBe('story-map-enter')
  // The exit animation lasts 220ms and the panel unmounts right after, so record it when it starts instead of
  // polling for it: on a slow runner the poll can land after it has already finished.
  await mapRegion.evaluate((element) => {
    window.__mapAnimations = []
    element.addEventListener('animationstart', (event) => { if (event.target === element) window.__mapAnimations.push(event.animationName) })
  })
  await mapToggle.click()
  await expect(mapRegion).toHaveAttribute('aria-hidden', 'true')
  await expect.poll(() => page.evaluate(() => window.__mapAnimations)).toContain('story-map-exit')
  await expect(page.locator('.map-panel')).toHaveCount(0)
})

test('story modes fit common laptop and tablet viewports with oversized VN portraits visible', async ({ page }) => {
  await resetBrowser(page)
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.getByRole('combobox', { name: 'Story presentation' }).selectOption('visual-novel')
  await expect(page.locator('.vn-character-stage')).toBeHidden()
  await page.getByPlaceholder(/Speak freely/).fill('Begin a story')
  await page.route('http://localhost:11434/v1/chat/completions', (route) => route.fulfill({
    status: 200,
    contentType: 'text/event-stream',
    body: `data: ${JSON.stringify({ choices: [{ delta: { content: 'The lanterns come alive.' } }] })}\n\ndata: [DONE]\n\n`,
  }))
  await page.getByRole('button', { name: 'Send message' }).click()
  await expect(page.locator('.story-conversation')).toContainText('The lanterns come alive.')
  const mode = page.getByRole('combobox', { name: 'Story presentation' })
  const viewports = [[1440, 900], [1366, 768], [1280, 800], [1024, 768], [834, 1112], [768, 1024]]

  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height })
    for (const presentation of ['novel', 'chat', 'visual-novel']) {
      await mode.selectOption(presentation)
      await waitForDialogueLayout(page)
      const metrics = await page.evaluate(() => {
        const panel = document.querySelector('.dialogue-panel').getBoundingClientRect()
        const conversation = document.querySelector('.story-conversation').getBoundingClientRect()
        const composer = document.querySelector('.dialogue-panel .composer').getBoundingClientRect()
        const avatar = document.querySelector('.vn-character-left .story-avatar')?.getBoundingClientRect()
        const image = document.querySelector('.vn-character-left img')?.getBoundingClientRect()
        const dialogue = document.querySelector('.vn-dialogue')?.getBoundingClientRect()
        return {
          documentWidth: document.documentElement.scrollWidth,
          panel: { left: panel.left, right: panel.right, top: panel.top, bottom: panel.bottom },
          conversation: { top: conversation.top, bottom: conversation.bottom },
          composer: { top: composer.top, bottom: composer.bottom },
          avatar: avatar && { top: avatar.top, height: avatar.height },
          image: image && { top: image.top, bottom: image.bottom, height: image.height },
          dialogue: dialogue && { top: dialogue.top, bottom: dialogue.bottom },
        }
      })

      expect(metrics.documentWidth, `${presentation} at ${width}x${height}`).toBeLessThanOrEqual(width)
      expect(metrics.panel.left, `${presentation} left edge at ${width}x${height}`).toBeGreaterThanOrEqual(0)
      expect(metrics.panel.right, `${presentation} right edge at ${width}x${height}`).toBeLessThanOrEqual(width)
      expect(metrics.panel.top, `${presentation} top edge at ${width}x${height}`).toBeGreaterThanOrEqual(0)
      expect(metrics.panel.bottom, `${presentation} bottom edge at ${width}x${height}`).toBeLessThanOrEqual(height)
      expect(metrics.conversation.top, `${presentation} story top at ${width}x${height}`).toBeGreaterThanOrEqual(metrics.panel.top)
      expect(metrics.conversation.bottom, `${presentation} story bottom at ${width}x${height}`).toBeLessThanOrEqual(metrics.composer.top)
      await expect(page.locator('.story-conversation')).toContainText('The lanterns come alive.')

      if (presentation === 'visual-novel') {
        expect(metrics.image).not.toBeNull()
        expect(metrics.image.height, `portrait should exceed its frame at ${width}x${height}`).toBeGreaterThan(metrics.avatar.height)
        expect(metrics.image.top, `portrait top should remain visible at ${width}x${height}`).toBeGreaterThanOrEqual(metrics.conversation.top)
        expect(metrics.image.bottom, `portrait should not be clipped at ${width}x${height}`).toBeLessThanOrEqual(metrics.conversation.bottom)
        expect(metrics.dialogue.top, `VN dialogue should remain visible at ${width}x${height}`).toBeGreaterThanOrEqual(metrics.conversation.top)
        expect(metrics.dialogue.bottom, `VN dialogue should remain visible at ${width}x${height}`).toBeLessThanOrEqual(metrics.conversation.bottom)
      }
    }
  }
})

test('Visual novel progression can skip blocks, review the skipped content, and return to the scene', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const reply = JSON.stringify({ blocks: [
    { type: 'narration', text: 'Fog gathers around the platform.' },
    { type: 'dialogue', speaker: 'The Wayfinder', text: 'The last train is near.' },
    { type: 'scene', text: 'A distant headlight appears.' },
    { type: 'dialogue', speaker: 'The Wayfinder', text: 'The doors slide open.' },
  ] })
  await page.route('http://localhost:11434/v1/chat/completions', (route) => route.fulfill({
    status: 200,
    contentType: 'text/event-stream',
    body: `data: ${JSON.stringify({ choices: [{ delta: { content: reply } }] })}\n\ndata: [DONE]\n\n`,
  }))
  await resetBrowser(page)
  await page.getByRole('combobox', { name: 'Story presentation' }).selectOption('visual-novel')
  await page.getByPlaceholder(/Speak freely/).fill('Continue the journey')
  await page.getByRole('button', { name: 'Send message' }).click()
  await expect(page.locator('.vn-narration')).toContainText('Fog gathers around the platform.')
  await page.locator('.vn-story-turn').click()
  await expect(page.locator('.vn-dialogue')).toContainText('The last train is near.')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.vn-event')).toContainText('A distant headlight appears.')
  await page.getByRole('button', { name: 'Skip' }).click()
  const summary = page.getByRole('dialog', { name: 'Review what you skipped' })
  await expect(summary).toContainText('The doors slide open.')
  await expect(page.locator('.vn-dialogue')).toContainText('The doors slide open.')
  await summary.getByRole('button', { name: 'Return to current scene' }).click()
  await expect(summary).toHaveCount(0)
})

test('rewinding and continuing preserves the original future as a returnable branch', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  let requests = 0
  const response = (text) => JSON.stringify({ blocks: [
    { type: 'dialogue', speaker: 'The Wayfinder', text },
    { type: 'scene', text: `${text} ends.` },
  ] })
  await page.route('http://localhost:11434/v1/chat/completions', (route) => {
    requests += 1
    const text = requests === 1 ? 'First chapter' : requests === 2 ? 'Later future' : 'New branch future'
    return route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: `data: ${JSON.stringify({ choices: [{ delta: { content: response(text) } }] })}\n\ndata: [DONE]\n\n`,
    })
  })
  await resetBrowser(page)
  await page.getByRole('combobox', { name: 'Story presentation' }).selectOption('visual-novel')
  const composer = page.getByPlaceholder(/Speak freely/)
  const send = page.getByRole('button', { name: 'Send message' })
  await composer.fill('Start the first chapter')
  await send.click()
  await expect(page.locator('.vn-dialogue')).toContainText('First chapter')
  await page.getByRole('button', { name: 'Next story block' }).click()
  await composer.fill('Continue the story')
  await send.click()
  await expect(page.locator('.vn-dialogue')).toContainText('Later future')
  await page.getByRole('button', { name: 'Previous story block' }).click()
  await page.getByRole('button', { name: 'Previous story block' }).click()
  await expect(page.locator('.vn-dialogue')).toContainText('First chapter')
  await composer.fill('Take another path')
  await send.click()
  await expect(page.locator('.vn-dialogue')).toContainText('New branch future')
  await page.waitForTimeout(450)
  await page.reload()
  const timeline = page.getByRole('combobox', { name: 'Switch timeline' })
  await expect(timeline).toContainText('Rewound timeline 1')
  await timeline.selectOption({ label: 'Rewound timeline 1' })
  await expect(page.locator('.vn-event')).toContainText('Later future ends.')
  await expect(timeline).toContainText('Previous active timeline')
})

test('Retry resends the last user turn after a provider failure', async ({ page }) => {
  let requests = 0
  await page.route('http://localhost:11434/v1/chat/completions', (route) => {
    requests += 1
    if (requests === 1) return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { message: 'Temporary failure' } }) })
    return route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: 'data: {"choices":[{"delta":{"content":"The retry worked."}}]}\n\ndata: [DONE]\n\n',
    })
  })
  await resetBrowser(page)
  await page.getByPlaceholder(/Speak freely/).fill('Please retry me')
  await page.getByRole('button', { name: 'Send message' }).click()
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByText('The retry worked.')).toBeVisible()
  expect(requests).toBe(2)
})

test('Stop cancels a slow response and returns the composer to idle', async ({ page }) => {
  await page.route('http://localhost:11434/v1/chat/completions', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1200))
    try {
      await route.fulfill({ status: 200, contentType: 'text/event-stream', body: 'data: {"choices":[{"delta":{"content":"Late reply."}}]}\n\ndata: [DONE]\n\n' })
    } catch {
      // The test intentionally aborts this request before its delayed response.
    }
  })
  await resetBrowser(page)
  await page.getByPlaceholder(/Speak freely/).fill('Stop this response')
  await page.getByRole('button', { name: 'Send message' }).click()
  await expect(page.getByRole('status', { name: 'Companion is typing' })).toBeVisible()
  await expect(page.locator('.story-entry-arrive')).toContainText('Stop this response')
  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(page.getByRole('status', { name: 'Companion is typing' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Send message' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Retry' })).toHaveCount(0)
})

test('Log expands and reduced motion displays streamed text immediately', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('http://localhost:11434/v1/chat/completions', (route) => route.fulfill({
    status: 200,
    contentType: 'text/event-stream',
    body: 'data: {"choices":[{"delta":{"content":"An entire line appears."}}]}\n\ndata: [DONE]\n\n',
  }))
  await resetBrowser(page)
  await page.getByPlaceholder(/Speak freely/).fill('Ask for a line')
  await page.getByRole('button', { name: 'Send message' }).click()
  await expect(page.locator('.conversation')).toContainText('An entire line appears.')
  await expect(page.locator('.conversation .message')).toHaveCount(1)
  await page.getByRole('button', { name: 'Log' }).click()
  await expect(page.locator('.conversation')).toContainText('Choose a place on the map')
  await expect(page.locator('.conversation')).toContainText('Ask for a line')
  await page.getByRole('button', { name: 'Close log' }).click()
  await expect(page.locator('.conversation .message')).toHaveCount(1)
})

test('built-in sprites are discovered and labeled from their filenames', async ({ page }) => {
  await resetBrowser(page)
  await page.getByRole('button', { name: 'Toggle settings' }).click()
  const spriteSelect = page.getByLabel('Built-in sprite')
  await expect(spriteSelect.locator('option')).toHaveCount(9)
  await expect(spriteSelect.locator('option[value="historian-painterly"]')).toHaveText('Historian · Painterly')
  await spriteSelect.selectOption('historian-painterly')
  await expect(page.locator('.persona-art-preview img')).toHaveAttribute('src', /historian-sprite-painterly/)
  await expect(page.locator('.persona-art-preview')).toContainText('Painterly style portrait for Historian.')
})

test('default persona portrait uploads remain browser-local and appear in VN mode', async ({ page }) => {
  await mockSearch(page)
  await resetBrowser(page)
  await page.getByRole('button', { name: 'Toggle settings' }).click()
  await page.getByLabel('Use a custom portrait').setInputFiles({
    name: 'companion.png',
    mimeType: 'image/png',
    buffer: portraitPng,
  })
  await expect(page.getByRole('button', { name: 'Restore built-in sprite' })).toBeVisible()
  await page.getByRole('button', { name: 'Toggle settings' }).click()
  await page.getByRole('combobox', { name: 'Story presentation' }).selectOption('visual-novel')
  await chooseOnlinePlace(page)
  await expect(page.locator('.vn-character-left img')).toBeVisible()
  await page.waitForTimeout(450)
  await page.reload()
  await expect(page.getByRole('combobox', { name: 'Story presentation' })).toHaveValue('visual-novel')
  await expect(page.locator('.vn-character-left img')).toBeVisible()
})

test('custom persona profiles save their prompt, sprite, portrait, and per-journey selection', async ({ page }) => {
  await mockSearch(page)
  let requestMessages = []
  const reply = JSON.stringify({ blocks: [
    { type: 'dialogue', speaker: 'Mira', text: 'We can take the quieter street.' },
    { type: 'dialogue', speaker: 'A local', text: 'The riverside path is open.' },
  ] })
  await page.route('http://localhost:11434/v1/chat/completions', async (route) => {
    const body = route.request().postDataJSON()
    requestMessages = body.messages
    return route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: `data: ${JSON.stringify({ choices: [{ delta: { content: reply } }] })}\n\ndata: [DONE]\n\n`,
    })
  })
  await resetBrowser(page)
  await page.getByRole('button', { name: 'Toggle settings' }).click()
  await page.getByRole('button', { name: 'New persona' }).click()
  await page.getByLabel('Persona name').fill('Mira')
  await page.getByLabel('Persona instructions').fill('Use short, thoughtful sentences.')
  await page.getByLabel('Built-in sprite').selectOption('historian-noir')
  await expect(page.locator('.persona-art-preview img')).toHaveAttribute('src', '/src/assets/sprites/historian-sprite-noir.png')
  await page.getByLabel('Use a custom portrait').setInputFiles({
    name: 'mira.png',
    mimeType: 'image/png',
    buffer: portraitPng,
  })
  await expect(page.locator('.persona-art-preview')).toContainText('Custom portrait')
  await page.getByRole('button', { name: 'Restore built-in sprite' }).click()
  await expect(page.locator('.persona-art-preview img')).toHaveAttribute('src', '/src/assets/sprites/historian-sprite-noir.png')
  await page.getByLabel('Use a custom portrait').setInputFiles({
    name: 'mira.png',
    mimeType: 'image/png',
    buffer: portraitPng,
  })
  await page.getByRole('button', { name: 'Toggle settings' }).click()
  await chooseOnlinePlace(page)
  await page.getByRole('combobox', { name: 'Story presentation' }).selectOption('visual-novel')
  await page.getByPlaceholder(/Speak freely/).fill('Which way?')
  await page.getByRole('button', { name: 'Send message' }).click()
  await expect(page.locator('.vn-dialogue')).toContainText('We can take the quieter street.')
  expect(requestMessages[0].content).toContain('You are Mira.')
  expect(requestMessages[0].content).toContain('Use short, thoughtful sentences.')
  await expect(page.locator('.vn-character-left img')).toBeVisible()
  await page.getByRole('combobox', { name: 'Story presentation' }).selectOption('chat')
  await expect(page.locator('.chat-assistant-turn .story-avatar img').first()).toBeVisible()
  await expect(page.locator('.chat-line-user .story-avatar')).toHaveCount(0)
  await expect(page.locator('.chat-assistant-turn .story-avatar-empty')).toBeVisible()
  await page.waitForTimeout(450)
  await page.reload()
  await page.getByRole('combobox', { name: 'Story presentation' }).selectOption('visual-novel')
  await expect(page.locator('.vn-character-left')).toContainText('Mira')
  await expect(page.locator('.vn-character-left img')).toBeVisible()
  await page.getByRole('button', { name: 'Toggle settings' }).click()
  await expect(page.getByRole('combobox', { name: 'Active persona' })).toContainText('Mira')
  await expect(page.getByLabel('Persona name')).toHaveValue('Mira')
})

test('legacy persona settings and companion art migrate to the default persona profile', async ({ page }) => {
  await mockSearch(page)
  await resetBrowser(page)
  await page.evaluate(async (portraitBase64) => {
    const key = 'osm-ai-journey.settings.v1'
    const legacy = JSON.parse(localStorage.getItem(key) ?? '{}')
    delete legacy.personaProfiles
    legacy.personaName = 'Legacy Guide'
    legacy.personaInstructions = 'Use the old saved voice.'
    localStorage.setItem(key, JSON.stringify(legacy))
    const request = indexedDB.open('osm-ai-journey')
    await new Promise((resolve, reject) => {
      request.onsuccess = () => {
        const database = request.result
        const transaction = database.transaction('companion-art', 'readwrite')
        const portraitBytes = Uint8Array.from(atob(portraitBase64), (character) => character.charCodeAt(0))
        transaction.objectStore('companion-art').put({ key: 'active', image: new Blob([portraitBytes], { type: 'image/png' }) })
        transaction.oncomplete = () => { database.close(); resolve() }
        transaction.onerror = () => reject(transaction.error)
      }
      request.onerror = () => reject(request.error)
    })
  }, portraitPng.toString('base64'))
  await page.reload()
  await page.getByRole('button', { name: 'Toggle settings' }).click()
  await expect(page.getByLabel('Persona name')).toHaveValue('Legacy Guide')
  await expect(page.getByLabel('Persona instructions')).toHaveValue('Use the old saved voice.')
  await expect(page.locator('.persona-art-preview')).toContainText('Custom portrait')
  await page.getByRole('button', { name: 'Toggle settings' }).click()
  await chooseOnlinePlace(page)
  await page.getByRole('combobox', { name: 'Story presentation' }).selectOption('visual-novel')
  await expect(page.locator('.vn-character-left img')).toBeVisible()
})

test('visual novel portrait and dialogue box fit beside open panels at desktop, tablet, and mobile widths', async ({ page }) => {
  await mockSearch(page)
  await resetBrowser(page)
  await page.getByRole('combobox', { name: 'Story presentation' }).selectOption('visual-novel')
  await chooseOnlinePlace(page)
  await expect(page.locator('.vn-character-left img')).toBeVisible()
  const dockButtons = page.locator('.story-dock button')
  await dockButtons.nth(1).click()

  for (const viewport of [{ width: 1440, height: 900 }, { width: 1100, height: 800 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    await waitForDialogueLayout(page)
    const dialogue = await page.locator('.dialogue-panel').boundingBox()
    const panels = [
      await page.locator('.map-panel').boundingBox(),
      await page.getByRole('complementary', { name: 'Destination panel' }).boundingBox(),
    ].filter(Boolean)
    expect(dialogue).not.toBeNull()
    expect(panels).toHaveLength(2)
    for (const panel of panels) {
      const overlaps = dialogue.x < panel.x + panel.width && dialogue.x + dialogue.width > panel.x && dialogue.y < panel.y + panel.height && dialogue.y + dialogue.height > panel.y
      expect(overlaps, `dialogue overlaps a panel at ${viewport.width}px`).toBe(false)
    }
  }
})

test('Explore opens the map panel without putting the map behind the scene', async ({ page }) => {
  await resetBrowser(page)
  const modeToggle = page.getByRole('button', { name: 'Story' })

  await modeToggle.click()
  await expect(page.getByRole('button', { name: 'Explore' })).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('.map-panel')).toHaveClass(/map-panel--compact/)
  await expect(page.locator('.map-canvas')).toBeVisible()
  await expect(page.locator('.journey-panel')).toBeHidden()

  await page.getByRole('button', { name: 'Explore' }).click()
  await expect(page.locator('.map-canvas')).toHaveCount(0)
  await expect(page.locator('.map-panel')).toHaveCount(0)
})

test('destination photos load automatically and manual selection opens photo details with a return path', async ({ page }) => {
  await mockSearch(page)
  await mockPhotos(page)
  await resetBrowser(page)
  await chooseOnlinePlace(page)
  await page.locator('.story-dock button').nth(0).click()
  await page.locator('.story-dock button').nth(1).click()
  const photoChoice = page.getByRole('button', { name: /Test scene\.jpg/ })
  await expect(photoChoice).toBeVisible()
  const sceneArt = page.locator('.scene-art')
  await expect(sceneArt).toBeVisible()
  await expect(sceneArt.locator('img')).toHaveAttribute('src', 'https://images.test/thumb/1600px-Test_scene.jpg')
  await expect.poll(() => sceneArt.locator('img').evaluate((image) => image.naturalWidth)).toBeGreaterThan(0)
  await expect.poll(() => photoChoice.locator('img').evaluate((image) => image.naturalWidth)).toBeGreaterThan(0)
  await expect(photoChoice).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.destination-dock-panel')).toContainText('Test Destination')
  await expect(page.locator('.map-canvas')).toHaveCount(0)
  await page.getByRole('button', { name: /Adjacent scene\.jpg/ }).click()

  await expect(sceneArt.locator('img')).toHaveAttribute('src', 'https://images.test/thumb/1600px-Adjacent_scene.jpg')
  await expect.poll(() => sceneArt.locator('img').evaluate((image) => image.naturalWidth)).toBeGreaterThan(0)
  await expect(sceneArt).toHaveCount(1)
  await expect(page.locator('.map-canvas')).toHaveCount(0)
  await expect(page.locator('.destination-dock-panel .photo-detail')).toContainText('Adjacent scene.jpg')

  await expect(page.locator('.destination-dock-panel .photo-detail')).toContainText('Adjacent scene.jpg')
  await expect(page.locator('.destination-dock-panel .photo-detail a', { hasText: 'View on Wikimedia' })).toHaveAttribute('href', 'https://commons.wikimedia.org/wiki/File:Adjacent_scene.jpg')
  await page.locator('.destination-dock-panel').getByRole('button', { name: /Back to Test Destination/ }).click()
  await expect(page.locator('.destination-dock-panel')).toContainText('Test Destination')
  await expect(page.locator('.destination-dock-panel .photo-detail')).toHaveCount(0)
  await expect(sceneArt.locator('img')).toHaveAttribute('src', 'https://images.test/thumb/1600px-Test_scene.jpg')

  await page.locator('.story-dock button').nth(0).click()
  await expect(page.locator('.map-canvas')).toBeVisible()
  await expect(sceneArt).toBeVisible()
})

test('failed place images show a reload control and recover on retry', async ({ page }) => {
  await mockSearch(page)
  const failedUrls = new Set()
  await mockPhotos(page, async (route) => {
    const url = route.request().url()
    if (!failedUrls.has(url) && !new URL(url).searchParams.has('image-retry')) {
      failedUrls.add(url)
      await route.abort()
      return
    }
    await route.fulfill({ status: 200, contentType: 'image/png', body: portraitPng })
  })
  await resetBrowser(page)
  await chooseOnlinePlace(page)

  const sceneArt = page.locator('.scene-art')
  const sceneRetry = page.getByRole('button', { name: 'Reload image: Test scene.jpg' }).first()
  await expect(sceneRetry).toBeVisible()
  await sceneRetry.click()
  await expect.poll(() => sceneArt.locator('img').evaluate((image) => image.naturalWidth)).toBeGreaterThan(0)

  await page.locator('.story-dock button').nth(0).click()
  await page.locator('.story-dock button').nth(1).click()
  const thumbnail = page.locator('.dock-gallery img').first()
  const thumbnailRetry = page.locator('.dock-gallery').getByRole('button', { name: 'Reload image: Test scene.jpg' })
  await expect(thumbnailRetry).toBeVisible()
  await thumbnailRetry.click()
  await expect.poll(() => thumbnail.evaluate((image) => image.naturalWidth)).toBeGreaterThan(0)
})

test('missing or unavailable destination photos leave the ambient background in place', async ({ page }) => {
  let photoRequest = 0
  await mockSearch(page)
  await page.route('https://commons.wikimedia.org/w/api.php**', (route) => {
    photoRequest += 1
    return photoRequest === 1
      ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ query: { pages: {} } }) })
      : route.fulfill({ status: 503, body: 'Unavailable' })
  })

  await resetBrowser(page)
  await chooseOnlinePlace(page)
  await page.locator('.story-dock button').nth(1).click()
  await expect(page.locator('.destination-dock-panel').getByText('No nearby photos found.')).toBeVisible()
  await expect(page.locator('.scene-art')).toHaveCount(0)

  await resetBrowser(page)
  await chooseOnlinePlace(page)
  await page.locator('.story-dock button').nth(1).click()
  await expect(page.locator('.destination-dock-panel').getByText('Photos are unavailable for this destination.')).toBeVisible()
  await expect(page.locator('.scene-art')).toHaveCount(0)
})

test('a late photo response cannot replace the current destination image', async ({ page }) => {
  const firstPlace = { ...place, name: 'First Destination', display_name: 'First Destination', lat: '35.6762', lon: '139.6503' }
  const secondPlace = { ...place, osm_id: 315, name: 'Second Destination', display_name: 'Second Destination', lat: '40.7128', lon: '-74.0060' }
  await page.route('https://nominatim.openstreetmap.org/search**', (route) => {
    const query = new URL(route.request().url()).searchParams.get('q')
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([query?.includes('second') ? secondPlace : firstPlace]) })
  })

  let markFirstRequest
  let markSecondRequest
  let markFirstCompleted
  let releaseFirst
  let releaseSecond
  const firstRequested = new Promise((resolve) => { markFirstRequest = resolve })
  const secondRequested = new Promise((resolve) => { markSecondRequest = resolve })
  const firstCompleted = new Promise((resolve) => { markFirstCompleted = resolve })
  const firstResponse = new Promise((resolve) => { releaseFirst = resolve })
  const secondResponse = new Promise((resolve) => { releaseSecond = resolve })
  await page.route('https://commons.wikimedia.org/w/api.php**', async (route) => {
    const coordinates = new URL(route.request().url()).searchParams.get('ggscoord')
    if (coordinates?.startsWith('35.6762|')) {
      markFirstRequest()
      await firstResponse
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ query: { pages: { '123': {
          pageid: 123,
          title: 'File:First destination.jpg',
          imageinfo: [{ thumburl: 'https://images.test/first.jpg', mime: 'image/jpeg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:First_destination.jpg' }],
        } } } }),
      })
      markFirstCompleted()
      return
    }

    markSecondRequest()
    await secondResponse
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ query: { pages: { '124': {
        pageid: 124,
        title: 'File:Second destination.jpg',
        imageinfo: [{ thumburl: 'https://images.test/second.jpg', mime: 'image/jpeg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Second_destination.jpg' }],
      } } } }),
    })
  })

  await resetBrowser(page)
  await page.locator('.story-dock button').nth(0).click()
  const search = page.getByPlaceholder('Search places')
  await search.fill('first destination')
  await page.getByRole('button', { name: 'Search online' }).click()
  await page.getByRole('button', { name: /First Destination/ }).click()
  await firstRequested

  try {
    await search.fill('second destination')
    await page.getByRole('button', { name: 'Search online' }).click()
    await page.getByRole('button', { name: /Second Destination/ }).click()
    await secondRequested
    await expect(page.locator('.scene-art')).toHaveCount(0)
    releaseSecond()
    await expect(page.locator('.scene-art img')).toHaveAttribute('src', 'https://images.test/second.jpg')
    releaseFirst()
    await firstCompleted
    await expect(page.locator('.scene-art img')).toHaveAttribute('src', 'https://images.test/second.jpg')
  } finally {
    releaseFirst()
    releaseSecond()
  }
})

test('map and destination panels remain usable together on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mockSearch(page)
  await resetBrowser(page)
  await chooseOnlinePlace(page)
  const dockButtons = page.locator('.story-dock button')
  await dockButtons.nth(1).click()

  const mapBounds = await page.locator('.map-panel').boundingBox()
  const placeBounds = await page.getByRole('complementary', { name: 'Destination panel' }).boundingBox()
  expect(mapBounds).not.toBeNull()
  expect(placeBounds).not.toBeNull()
  expect(placeBounds.y).toBeGreaterThanOrEqual(mapBounds.y + mapBounds.height)
  const dimensions = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, viewport: window.innerWidth }))
  expect(dimensions.width).toBeLessThanOrEqual(dimensions.viewport)
})
