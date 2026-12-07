import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

const place = { osm_type: 'node', osm_id: 314, name: 'Test Destination', display_name: 'Test Destination, Test City', type: 'museum', lat: '35.6762', lon: '139.6503' }

test('Simple narration records Do actions without calling a model', async ({ page }) => {
  let modelRequests = 0
  await page.route('**/v1/chat/completions', async (route) => {
    modelRequests += 1
    await route.abort()
  })
  await page.route('https://nominatim.openstreetmap.org/search**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([place]) }))

  await page.goto('/')
  await page.getByRole('button', { name: 'Toggle settings' }).click()
  await page.getByRole('radio', { name: 'Simple' }).check()
  await expect(page.getByRole('group', { name: 'Talk' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Close settings' }).click()

  // With no place to start walking from, Walk opens the map to choose one and adds nothing to the story.
  const actions = page.getByRole('group', { name: 'Actions' })
  await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  await expect(page.locator('#story-map-panel')).toHaveClass(/story-panel-open/)
  await expect(actions.getByRole('button', { name: 'Walk', exact: true })).toHaveCount(0)
  await expect(page.getByText('You set out on foot.')).toHaveCount(0)

  const search = page.getByPlaceholder('Search places')
  await search.fill('test destination')
  await page.getByRole('button', { name: 'Search online' }).click()
  await page.getByRole('button', { name: /Test Destination/ }).click()

  // A museum can be entered: stepping in adds a story entry and swaps the button for Step out.
  await actions.getByRole('button', { name: 'Step in', exact: true }).click()
  await expect(page.getByText('You step into Test Destination.').first()).toBeVisible()
  await expect(actions.getByRole('button', { name: 'Step out', exact: true })).toBeVisible()
  expect(modelRequests).toBe(0)
})

const cafe = { osm_type: 'node', osm_id: 315, name: 'Test Café', display_name: 'Test Café, Test City', address: { city: 'Test City' }, type: 'cafe', class: 'amenity', lat: '35.6762', lon: '139.6503' }
const png = readFileSync(new URL('../src/assets/sprites/aurelio-sprite-classic.png', import.meta.url))
const commonsFile = (id, title, description, time) => ({
  pageid: id,
  title: `File:${title}.jpg`,
  imageinfo: [{ thumburl: `https://images.test/1600px-${id}.jpg`, mime: 'image/jpeg', descriptionurl: `https://commons.wikimedia.org/wiki/File:${id}.jpg`, extmetadata: { ImageDescription: { value: description }, ...(time ? { DateTimeOriginal: { value: time } } : {}) } }],
  coordinates: [{ lat: 35.6762, lon: 139.6503 + id / 100000 }],
})
const nearbyPhotos = { query: { pages: {
  1: commonsFile(1, 'Cafe facade on the street', 'The cafe from the street'),
  2: commonsFile(2, 'Cafe interior with coffee', 'Inside the cafe, coffee on the counter'),
  3: commonsFile(3, 'Cafe terrace in summer', 'Terrace outside the cafe'),
  4: commonsFile(4, 'Pastry display', 'Pastry and cake on the counter inside'),
} } }
// A café on the Left Bank in Paris (real coordinates): unlike the Tokyo lanes, most streets here are named in OSM.
const parisCafe = { ...cafe, osm_id: 316, lat: '48.85406', lon: '2.34335' }
const searchedPhotos = { query: { pages: { 9: commonsFile(9, 'Rooftop view over the city', 'Rooftop view') } } }

/** Arrive at a café with mocked photos. Returns the Commons keyword searches and model requests made. */
async function arriveAtCafe(page, { model = false, at = cafe, photos = nearbyPhotos } = {}) {
  const requests = { searches: [], model: 0 }
  await page.route('https://nominatim.openstreetmap.org/search**', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify([at]) }))
  await page.route('https://images.test/**', (route) => route.fulfill({ contentType: 'image/png', body: png }))
  await page.route('https://commons.wikimedia.org/w/api.php**', (route) => {
    const url = new URL(route.request().url())
    if (url.searchParams.get('generator') === 'search') {
      requests.searches.push(url.searchParams.get('gsrsearch'))
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(searchedPhotos) })
    }
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(photos) })
  })
  // When the caller provides its own llm route (model: true), don't install the 500 fallback here
  // so the caller's route is the first registered and wins for llm.test requests.
  if (!model) {
    await page.route('https://llm.test/**', (route) => {
      requests.model += 1
      return route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"message":"mock"}}' })
    })
  }
  await page.goto('/')
  if (model) {
    await page.evaluate(() => {
      const key = 'osm-ai-journey.settings.v1'
      localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) ?? '{}'), llmBaseUrl: 'https://llm.test/v1', llmModel: 'mock' }))
    })
    await page.reload()
  }
  await page.locator('.story-dock button').nth(0).click()
  await page.getByPlaceholder('Search places').fill('test cafe')
  await page.getByRole('button', { name: 'Search online' }).click()
  await page.getByRole('button', { name: /Test Café/ }).click()
  await page.locator('.story-dock button').nth(0).click()
  await expect(page.locator('.photo-chip').first()).toBeVisible({ timeout: 15_000 })
  return requests
}

test('waiting from the Sunset chip advances time, changes the scene and records a local action', async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 390, height: 844 })
  let modelRequests = 0
  await page.clock.setFixedTime(new Date('2026-11-26T00:00:00Z'))
  await page.addInitScript(() => {
    const key = 'osm-ai-journey.settings.v1'
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}')
    localStorage.setItem(key, JSON.stringify({ ...saved, narrationMode: 'simple', mapLook: { ...saved.mapLook, timeTint: true }, motionPreference: 'off' }))
  })
  await page.route('**/v1/chat/completions', async (route) => {
    modelRequests += 1
    await route.abort()
  })
  const sunsetPhotos = { query: { pages: { 5: commonsFile(5, 'Cafe at sunset', 'Sunset at the cafe') } } }
  await arriveAtCafe(page, { photos: sunsetPhotos })

  const actions = page.getByRole('group', { name: 'Actions' })
  const waitTrigger = actions.getByRole('button', { name: 'Wait until…' })
  await waitTrigger.click()
  const waitChoices = page.getByRole('group', { name: 'Wait until' })
  for (const target of ['dawn', 'morning', 'sunset', 'night']) {
    await expect(waitChoices.getByRole('button', { name: `Wait until ${target}` })).toBeVisible()
  }
  await page.keyboard.press('Escape')
  await expect(waitTrigger).toHaveAttribute('aria-expanded', 'false')

  await page.getByRole('button', { name: 'Sunset options' }).click()
  await page.getByRole('group', { name: 'Wait until' }).getByRole('button', { name: 'Wait until sunset' }).click()
  await expect(page.getByText('You wait as the light turns gold.')).toBeVisible()
  await expect(page.locator('.scene-label-button')).toHaveAttribute('aria-label', /Sunset/)
  expect(modelRequests).toBe(0)

  await page.locator('.story-dock button').nth(0).click()
  const mapCanvas = page.locator('.map-canvas')
  await expect.poll(async () => Number(await mapCanvas.getAttribute('data-story-clock-offset-ms'))).toBeGreaterThan(0)
  await expect(page.locator('.map-look-tint')).toHaveAttribute('data-phase', 'dusk')
})

test('rewinding to the preceding story stop restores the clock and scene before waiting', async ({ page }) => {
  test.setTimeout(120_000)
  let modelRequests = 0
  await page.clock.setFixedTime(new Date('2026-11-26T00:00:00Z'))
  await page.addInitScript(() => {
    const key = 'osm-ai-journey.settings.v1'
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}')
    localStorage.setItem(key, JSON.stringify({ ...saved, storyPresentationMode: 'visual-novel', mapLook: { ...saved.mapLook, timeTint: true }, motionPreference: 'off' }))
  })
  await page.route('https://llm.test/v1/chat/completions', async (route) => {
    modelRequests += 1
    await route.fulfill({
      contentType: 'text/event-stream',
      body: `data: ${JSON.stringify({ choices: [{ delta: { content: 'The companion is here.' } }] })}\n\ndata: [DONE]\n\n`,
    })
  })
  await arriveAtCafe(page, { model: true })

  const composer = page.getByPlaceholder(/Speak freely/)
  const send = page.getByRole('button', { name: 'Send message' })
  await composer.fill('A first message.')
  await send.click()
  await expect(page.getByText('The companion is here.', { exact: true }).last()).toBeVisible()
  await expect(send).toBeEnabled()
  await composer.fill('A second message.')
  await send.click()
  await expect(page.getByText('The companion is here.', { exact: true }).last()).toBeVisible()
  await expect(send).toBeEnabled()
  expect(modelRequests).toBe(2)

  const actions = page.getByRole('group', { name: 'Actions' })
  await actions.getByRole('button', { name: 'Wait until…' }).click()
  await page.getByRole('group', { name: 'Wait until' }).getByRole('button', { name: 'Wait until sunset' }).click()
  await expect(page.getByText('You wait as the light turns gold.')).toBeVisible()
  expect(modelRequests).toBe(2)

  const previous = page.locator('.story-progress-controls button[aria-label="Previous story block"]')
  await expect(previous).toBeEnabled()
  await previous.click()
  await composer.fill('rewind')
  await send.click()
  await expect(page.getByText('The companion is here.', { exact: true }).last()).toBeVisible()
  await expect(page.getByText('You wait as the light turns gold.')).toHaveCount(0)
  expect(modelRequests).toBe(3)

  await page.locator('.story-dock button').nth(0).click()
  await expect(page.locator('.map-canvas')).toHaveAttribute('data-story-clock-offset-ms', '0')
  await expect(page.locator('.map-look-tint')).toHaveAttribute('data-phase', 'day')
  await expect(page.locator('.scene-label-button')).not.toHaveAttribute('aria-label', /Sunset look/)
})

async function expectWalkOverlaysDoNotOverlap(page) {
  const boxes = await page.locator('.hint-bubble, .edge-arrow').evaluateAll((elements) => elements.map((element) => {
    const { left, top, right, bottom } = element.getBoundingClientRect()
    return { left, top, right, bottom }
  }))
  for (let first = 0; first < boxes.length; first += 1) {
    for (let second = first + 1; second < boxes.length; second += 1) {
      const a = boxes[first]
      const b = boxes[second]
      expect(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom).toBe(true)
    }
  }
}

test('scene control: chips, the Scene panel, lock, hiding and search share one scene', async ({ page }) => {
  test.setTimeout(120_000)
  const requests = await arriveAtCafe(page)
  const label = page.locator('.scene-label-button')
  await expect(label).toContainText(/Outside/i)
  // Arriving suggests nothing on its own: no banner.
  await expect(page.locator('.scene-banner')).toHaveCount(0)

  // A chip on the photo switches straight to its best photo and locks the scene.
  await page.locator('.photo-chip', { hasText: /^Inside$/ }).click()
  await expect(label).toContainText(/Inside/i)
  await expect(label).toHaveAttribute('aria-label', /locked/)
  await expect(page.locator('.scene-art img').last()).toHaveAttribute('src', /1600px-2\.jpg/)

  // The Scene panel reads the same state.
  await label.click()
  const panel = page.locator('#scene-panel')
  await expect(panel).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Unlock scene' })).toHaveAttribute('aria-pressed', 'true')
  const coffee = panel.locator('.tag-chip', { hasText: 'Coffee' })
  await coffee.click()
  await expect(coffee).toHaveAttribute('aria-pressed', 'true')
  await expect(panel.locator('.scene-card')).toHaveCount(1)
  await coffee.click()
  await expect(coffee).toHaveAttribute('aria-pressed', 'false')

  // Not this one hides the photo for this place, with Undo.
  await panel.getByRole('button', { name: 'Not this one' }).click()
  await expect(panel.locator('.scene-undo')).toContainText('Hidden for this place')
  await panel.locator('.scene-undo').getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('.scene-art img').last()).toHaveAttribute('src', /1600px-2\.jpg/)

  // Describe a scene runs one keyword search near the place in the chosen area.
  // The segmented controls work like radio buttons: one tab stop, arrow keys move and select, wrapping around.
  const changes = panel.getByRole('radiogroup', { name: 'Scene changes' })
  await changes.getByRole('radio', { name: 'Ask me' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(changes.getByRole('radio', { name: 'Only when I choose' })).toBeFocused()
  await expect(changes.getByRole('radio', { name: 'Only when I choose' })).toHaveAttribute('aria-checked', 'true')
  await page.keyboard.press('ArrowRight')
  await expect(changes.getByRole('radio', { name: 'Automatic' })).toHaveAttribute('aria-checked', 'true')
  await page.keyboard.press('End')
  await page.keyboard.press('ArrowLeft')
  await expect(changes.getByRole('radio', { name: 'Ask me' })).toHaveAttribute('aria-checked', 'true')
  await expect(changes.locator('[tabindex="0"]')).toHaveCount(1)

  await expect(panel.getByRole('radio', { name: 'Anywhere in Test City' })).toBeVisible()
  await panel.getByLabel('Describe a scene').fill('rooftop view')
  await panel.getByRole('radio', { name: 'Anywhere in Test City' }).click()
  await panel.getByRole('button', { name: 'Search', exact: true }).click()
  await panel.locator('.scene-result-grid button').first().click()
  await expect(label).toContainText(/View/i)
  expect(requests.searches.at(-1)).toBe('rooftop view cafe Test City')
  expect(requests.searches.length).toBeLessThanOrEqual(3)

  // Escape closes the panel and returns focus to the scene label.
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  await expect(label).toBeFocused()
})

test('scene control: keywords in a message suggest a scene in Ask me mode', async ({ page }) => {
  test.setTimeout(120_000)
  await arriveAtCafe(page, { model: true })
  await page.locator('.composer textarea').fill("let's sit on the terrace")
  await page.locator('.composer button[type=submit]').click()
  const banner = page.locator('.scene-banner')
  await expect(banner).toContainText('Show terrace?')
  await banner.getByRole('button', { name: 'Show it' }).click()
  await expect(banner).toHaveCount(0)
  await expect(page.locator('.scene-label-button')).toContainText(/Terrace/i)
  await expect(page.locator('.scene-art img').last()).toHaveAttribute('src', /1600px-3\.jpg/)
})

test('scene control: a validated companion scene suggestion waits for the traveller to choose it', async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  const response = JSON.stringify({
    blocks: [{ type: 'narration', text: 'The café windows glow in the evening.' }],
    sceneSuggestion: { setting: 'inside', detail: ['coffee'] },
  })
  await page.route('https://llm.test/v1/chat/completions', async (route) => {
    await route.fulfill({
      contentType: 'text/event-stream',
      body: `data: ${JSON.stringify({ choices: [{ delta: { content: response } }] })}\n\ndata: [DONE]\n\n`,
    })
  })
  await arriveAtCafe(page, { model: true })

  await page.getByPlaceholder(/Speak freely/).fill('What would you suggest?')
  await page.locator('.composer button[type=submit]').click()
  const label = page.locator('.scene-label-button')
  await expect(label).toContainText(/Outside/i)
  await label.click()
  const companionCard = page.locator('#scene-panel .scene-card', { hasText: 'Companion suggests' })
  await expect(companionCard).toBeVisible()
  const companionChip = page.locator('#scene-panel .tag-chip .chip-companion-dot').first()
  await expect(companionChip).toBeVisible()
  const chipColor = await companionChip.evaluate((element) => getComputedStyle(element).backgroundColor)
  const cardSourceColor = await companionCard.locator('small').evaluate((element) => getComputedStyle(element).color)
  expect(cardSourceColor).toBe(chipColor)
  await companionCard.click()
  await expect(label).toContainText(/Inside/i)
})

test('scene control: selected chips show pending feedback while keeping prior cards visible', async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await arriveAtCafe(page)
  let releaseSearch
  let markSearchStarted
  const searchStarted = new Promise((resolve) => { markSearchStarted = resolve })
  const searchGate = new Promise((resolve) => { releaseSearch = resolve })
  await page.route('https://commons.wikimedia.org/w/api.php**', async (route) => {
    if (new URL(route.request().url()).searchParams.get('generator') !== 'search') return route.fallback()
    markSearchStarted()
    await searchGate
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(searchedPhotos) })
  })

  await page.locator('.scene-label-button').click()
  const panel = page.locator('#scene-panel')
  const cards = panel.locator('.scene-card')
  const originalCardCount = await cards.count()
  await panel.getByRole('button', { name: /Coffee/ }).click()
  await searchStarted
  await expect(panel.locator('.tag-chip-spinner')).toBeVisible()
  await expect(panel.locator('.scene-cards')).toHaveAttribute('aria-busy', 'true')
  await expect(cards).toHaveCount(originalCardCount)
  releaseSearch()
  await expect(panel.locator('.scene-cards')).not.toHaveAttribute('aria-busy', 'true')
  await expect(panel.locator('.tag-chip-spinner')).toHaveCount(0)
})

test('scene control: a failed replacement keeps the previous photo and explains the failure', async ({ page }) => {
  test.setTimeout(120_000)
  await arriveAtCafe(page)
  const previousPhoto = await page.locator('.scene-art img').last().getAttribute('src')
  await page.route('https://images.test/1600px-2.jpg', (route) => route.abort())
  await page.locator('.photo-chip', { hasText: /^Inside$/ }).click()
  await expect(page.locator('.scene-art-error')).toContainText('Couldn’t load that photo.')
  await expect(page.locator('.scene-art-fade img')).toHaveAttribute('src', previousPhoto)
})

test('a chat-free session: scene picks and Do actions move the story with no model calls', async ({ page }) => {
  test.setTimeout(120_000)
  const requests = await arriveAtCafe(page, { at: parisCafe })
  await page.getByRole('button', { name: 'Toggle settings' }).click()
  await page.getByRole('radio', { name: 'Simple' }).check()
  await page.getByRole('button', { name: 'Close settings' }).click()
  const actions = page.getByRole('group', { name: 'Actions' })

  await page.locator('.photo-chip', { hasText: /^Terrace$/ }).click()
  await actions.getByRole('button', { name: 'Step in', exact: true }).click()
  await actions.getByRole('button', { name: 'Sit down', exact: true }).click()
  await expect(page.locator('.scene-label-button')).toContainText(/Inside|Terrace/i)

  await page.getByRole('button', { name: 'Log' }).click()
  for (const text of ['The scene: terrace at Test Café.', 'You step into Test Café.', 'You sit down at Test Café.']) {
    await expect(page.getByText(text).first()).toBeAttached()
  }

  await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })
  const hint = page.locator('.hint-bubble').first()
  await page.keyboard.down('w')
  await expect(hint).toBeVisible({ timeout: 15_000 })
  await page.keyboard.up('w')
  await page.keyboard.press('e')
  const hintCard = page.locator('.hint-card')
  await expect(hintCard).toBeVisible()
  const nextPlaceName = await hintCard.locator('.hint-card-name').innerText()
  await hintCard.getByRole('button', { name: 'Step in' }).click()
  await expect(page.getByText(`You step into ${nextPlaceName}.`).first()).toBeAttached()
  expect(requests.model).toBe(0)
})

test('walk mode: stops at the edge of a cached zone when offline', async ({ page }) => {
  test.setTimeout(120_000)
  await arriveAtCafe(page, { at: parisCafe })
  const coordinates = parisCafe.coordinates ?? [Number(parisCafe.lon), Number(parisCafe.lat)]
  await page.evaluate(async ([lng, lat]) => {
    const { saveZoneStrict } = await import('/src/storage/offlineZones.ts')
    const { writeOfflineIndex } = await import('/src/providers/offlineIndex.ts')
    const { OFFLINE_TILE_CACHE_NAME } = await import('/src/providers/offlineTileCache.ts')
    const zone = {
      id: 'walk-offline-boundary-test',
      label: 'Walk boundary test',
      viewportDefault: false,
      bounds: [lng - 0.001, lat - 0.001, lng + 0.001, lat + 0.001],
      maxZoom: 16,
      createdAt: new Date().toISOString(),
      cachedBytes: 1,
      cachedTileCount: 1,
      cachedTileUrls: ['https://tiles.test/walk-boundary'],
      cacheGeneration: 'walk-boundary-test',
      indexedFeatureCount: 1,
      status: 'ready',
    }
    await saveZoneStrict(zone)
    await writeOfflineIndex(zone, [{ id: 'walk-start', name: 'Walk start', coordinates: [lng, lat], source: 'map' }], zone.cacheGeneration)
    const cache = await caches.open(OFFLINE_TILE_CACHE_NAME)
    await cache.put(zone.cachedTileUrls[0], new Response('cached tile'))
  }, coordinates)
  await page.reload()

  const actions = page.getByRole('group', { name: 'Actions' })
  await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })
  await page.context().setOffline(true)
  await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false)
  await page.keyboard.down('w')
  await expect(page.locator('.walk-status-pill')).toContainText('End of your offline map.', { timeout: 15_000 })
  await page.keyboard.up('w')
})

test('walk mode: the traveller walks the loaded streets with the keys, typing does not move them, Esc stops', async ({ page }) => {
  // Real OpenFreeMap tiles around the café in Tokyo, as in the other map tests.
  test.setTimeout(120_000)
  await arriveAtCafe(page)
  const actions = page.getByRole('group', { name: 'Actions' })
  // Walk from the Do row opens the map and starts walking.
  await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  await expect(page.locator('#story-map-panel')).toHaveClass(/story-panel-open/)
  const header = page.locator('.map-header')
  await expect(header.getByRole('button', { name: 'Walking' })).toHaveAttribute('aria-pressed', 'true')
  await expect(actions.getByRole('button', { name: 'Walk', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.walk-status-pill')).toContainText(/Finding streets|Walking/)
  await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })
  // Once on a street, the pill shows the keys (and hides again after 6 s).
  await expect(page.locator('.walk-status-pill')).toContainText('Walking')
  await expect(page.locator('.walk-status-pill kbd', { hasText: 'Esc' })).toBeVisible()
  await expect(page.locator('.walk-status-pill kbd', { hasText: 'Shift' })).toBeVisible()
  await expect(page.locator('.walk-status-pill kbd', { hasText: /^E$/ })).toBeVisible()
  await expect(page.locator('.walk-status-pill kbd', { hasText: 'Q' })).toBeVisible()

  const mapCanvas = page.locator('.map-canvas')
  const marker = page.locator('.map-canvas .traveller-map-marker')
  const mapCentre = async () => {
    const value = await mapCanvas.getAttribute('data-map-center')
    const [lng, lat] = value.split(',').map(Number)
    return { lng, lat }
  }
  const markerOffsetFromCentre = async () => {
    const mBox = await marker.boundingBox()
    const cBox = await mapCanvas.boundingBox()
    return {
      x: mBox.x + mBox.width / 2 - (cBox.x + cBox.width / 2),
      y: mBox.y + mBox.height / 2 - (cBox.y + cBox.height / 2),
    }
  }

  const beforeCentre = await mapCentre()
  await page.keyboard.down('w')
  // The follow camera keeps the traveller near the centre of the map while walking.
  for (let i = 0; i < 6; i += 1) {
    await page.waitForTimeout(200)
    const offset = await markerOffsetFromCentre()
    expect(Math.hypot(offset.x, offset.y)).toBeLessThan(80)
  }
  await page.keyboard.up('w')
  await page.waitForTimeout(300)
  const afterCentre = await mapCentre()
  // Walking forward moved the traveller, and the camera followed.
  expect(afterCentre).not.toEqual(beforeCentre)

  // Typing W in the message box types it; the traveller stays put.
  const composer = page.getByPlaceholder(/Speak freely/)
  await composer.focus()
  await page.keyboard.type('www')
  await expect(composer).toHaveValue('www')
  await page.waitForTimeout(300)
  const stillCentre = await mapCentre()
  expect(stillCentre).toEqual(afterCentre)

  // Esc stops walking and leaves the map open (it would otherwise close the map panel).
  await header.getByRole('button', { name: 'Walking' }).focus()
  await page.keyboard.press('Escape')
  await expect(header.getByRole('button', { name: 'Walk', exact: true })).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('#story-map-panel')).toHaveClass(/story-panel-open/)
  await expect(page.locator('.map-canvas[data-walk]')).toHaveCount(0)

  // Opening Settings stops walking too.
  await header.getByRole('button', { name: 'Walk', exact: true }).click()
  await expect(header.getByRole('button', { name: 'Walking' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Toggle settings' }).click()
  await expect(header.getByRole('button', { name: 'Walk', exact: true })).toHaveAttribute('aria-pressed', 'false')
})

test('walk mode: movement keys do not advance visual-novel story progress', async ({ page }) => {
  test.setTimeout(120_000)
  let replies = 0
  await page.route('https://llm.test/v1/chat/completions', async (route) => {
    replies += 1
    const text = `Story stop ${replies}.`
    await route.fulfill({
      contentType: 'text/event-stream',
      body: `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\ndata: [DONE]\n\n`,
    })
  })
  await page.addInitScript(() => {
    const key = 'osm-ai-journey.settings.v1'
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) ?? '{}'), storyPresentationMode: 'visual-novel' }))
  })
  await arriveAtCafe(page, { model: true })
  const actions = page.getByRole('group', { name: 'Actions' })
  await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })

  const composer = page.getByPlaceholder(/Speak freely/)
  const submit = page.getByRole('button', { name: 'Send message' })
  await composer.fill('Tell me the first part.')
  await submit.click()
  const progress = page.locator('.story-progress-controls span').first()
  await expect(progress).toHaveText('1/1')

  await composer.fill('Continue the story.')
  await submit.click()
  await expect(progress).toHaveText('2/2')
  await page.evaluate(() => (document.activeElement instanceof HTMLElement) && document.activeElement.blur())
  await page.keyboard.press('w')
  await page.keyboard.press('ArrowLeft')
  await expect(progress).toHaveText('2/2')
})

test('walk mode: walk keys do not finish the Novel typing animation', async ({ page }) => {
  test.setTimeout(120_000)
  const longReply = 'The street opens quietly beyond the café. '.repeat(30)
  await page.route('https://llm.test/v1/chat/completions', async (route) => {
    await route.fulfill({
      contentType: 'text/event-stream',
      body: `data: ${JSON.stringify({ choices: [{ delta: { content: longReply } }] })}\n\ndata: [DONE]\n\n`,
    })
  })
  await page.addInitScript(() => {
    const key = 'osm-ai-journey.settings.v1'
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) ?? '{}'), motionPreference: 'on' }))
  })
  await arriveAtCafe(page, { model: true })
  await page.getByRole('group', { name: 'Actions' }).getByRole('button', { name: 'Walk', exact: true }).click()
  await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })
  await page.getByPlaceholder(/Speak freely/).fill('Describe the street.')
  await page.getByRole('button', { name: 'Send message' }).click()

  const storyText = page.locator('.story-entry-list .message p').last()
  await expect.poll(async () => (await storyText.textContent())?.length ?? 0, { timeout: 10_000 }).toBeGreaterThan(0)
  const before = (await storyText.textContent())?.length ?? 0
  expect(before).toBeLessThan(longReply.length)
  await page.evaluate(() => (document.activeElement instanceof HTMLElement) && document.activeElement.blur())
  await page.keyboard.down('w')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.up('w')
  await expect.poll(async () => (await storyText.textContent())?.length ?? 0).toBeGreaterThan(before)
  expect((await storyText.textContent())?.length).toBeLessThan(longReply.length)
})

test('walk mode: the story clock advances at the walking pace', async ({ page }) => {
  test.setTimeout(120_000)
  await arriveAtCafe(page)
  const actions = page.getByRole('group', { name: 'Actions' })
  await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })
  const mapCanvas = page.locator('.map-canvas')
  await expect(mapCanvas).toHaveAttribute('data-story-clock-offset-ms', '0')

  await page.keyboard.down('w')
  await expect.poll(async () => Number(await mapCanvas.getAttribute('data-story-clock-offset-ms'))).toBeGreaterThan(0)
  await page.keyboard.up('w')
  await page.locator('.map-header').getByRole('button', { name: 'Walking' }).focus()
  await page.keyboard.press('Escape')
  await expect(mapCanvas).not.toHaveAttribute('data-walk', 'ready')
})

test('walk mode: unchanged loaded tiles do not trigger another street-graph build', async ({ page }) => {
  test.setTimeout(120_000)
  await arriveAtCafe(page)
  await page.getByRole('group', { name: 'Actions' }).getByRole('button', { name: 'Walk', exact: true }).click()
  await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })
  const mapCanvas = page.locator('.map-canvas')
  await page.waitForTimeout(1_000)
  const buildCount = await mapCanvas.getAttribute('data-walk-build-count')
  expect(Number(buildCount)).toBeGreaterThanOrEqual(1)
  expect(Number(await mapCanvas.getAttribute('data-walk-build-ms'))).toBeGreaterThanOrEqual(0)
  await page.waitForTimeout(750)
  await expect(mapCanvas).toHaveAttribute('data-walk-build-count', buildCount)
})

test('walk mode: touch users can tap a street and stop with the 44px control', async ({ browser }) => {
  test.setTimeout(120_000)
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  try {
    const page = await context.newPage()
    await arriveAtCafe(page)
    await page.locator('.story-dock button').nth(0).click()
    const header = page.locator('.map-header')
    await header.getByRole('button', { name: 'Walk', exact: true }).click()
    await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })

    const stop = header.getByRole('button', { name: 'Walking' })
    await expect(stop.locator('.map-walk-mobile-label')).toHaveText('Stop')
    expect(await stop.evaluate((button) => button.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44)
    const traveller = page.locator('.map-canvas .traveller-map-marker')
    const start = await traveller.getAttribute('data-coordinates')
    const box = await traveller.boundingBox()
    await page.touchscreen.tap(box.x + box.width + 60, box.y + box.height / 2)
    await expect(page.locator('.map-canvas')).toHaveAttribute('data-walk-route', /,/, { timeout: 5_000 })
    await expect(traveller).not.toHaveAttribute('data-coordinates', start, { timeout: 5_000 })

    await stop.click()
    await expect(page.locator('.map-canvas[data-walk]')).toHaveCount(0)
  } finally {
    await context.close()
  }
})

test('walk mode: phone dialogue expands to pause walking and collapses to resume', async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => {
    const key = 'osm-ai-journey.settings.v1'
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) ?? '{}'), narrationMode: 'ai' }))
  })
  let modelRequests = 0
  await page.route('https://llm.test/**', async (route) => {
    modelRequests += 1
    await route.abort()
  })
  await arriveAtCafe(page, { model: true })
  const actions = page.getByRole('group', { name: 'Actions' })
  await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })

  const dialogue = page.locator('.dialogue-panel')
  const mapPanel = page.locator('.map-panel--compact')
  const mapCanvas = page.locator('.map-canvas')
  const traveller = page.locator('.traveller-map-marker')
  await expect(dialogue).toHaveAttribute('data-walk-dialogue-expanded', 'false')
  await expect(dialogue.locator('.composer')).toBeHidden()
  await expect(dialogue.locator('.story-entry-list > *')).toHaveCount(1)
  await expect(dialogue.getByRole('group', { name: 'Actions' })).toBeVisible()
  expect(await dialogue.locator('.message p').evaluate((line) => getComputedStyle(line).whiteSpace)).toBe('nowrap')
  const mapBounds = await mapPanel.boundingBox()
  const dialogueBounds = await dialogue.boundingBox()
  expect(mapBounds.y).toBeGreaterThanOrEqual(95)
  expect(Math.abs(844 - mapBounds.y - mapBounds.height - 236)).toBeLessThan(2)
  expect(mapBounds.y + mapBounds.height).toBeLessThanOrEqual(dialogueBounds.y + 1)

  const startPosition = await traveller.getAttribute('data-coordinates')
  await page.keyboard.down('w')
  await expect.poll(() => traveller.getAttribute('data-coordinates')).not.toBe(startPosition)
  await page.keyboard.up('w')
  await dialogue.locator('.conversation').click({ position: { x: 30, y: 20 } })
  await expect(dialogue).toHaveAttribute('data-walk-dialogue-expanded', 'true')
  await expect(mapCanvas).toHaveAttribute('data-walk-paused', 'true')
  await expect(dialogue.locator('.composer')).toBeVisible()

  const pausedPosition = await traveller.getAttribute('data-coordinates')
  await page.keyboard.down('w')
  await page.waitForTimeout(400)
  await expect(traveller).toHaveAttribute('data-coordinates', pausedPosition)
  await page.keyboard.up('w')
  await dialogue.getByRole('button', { name: 'Collapse dialogue and resume walking' }).click()
  await expect(dialogue).toHaveAttribute('data-walk-dialogue-expanded', 'false')
  await expect(mapCanvas).not.toHaveAttribute('data-walk-paused', 'true')
  await page.keyboard.down('w')
  await expect.poll(() => traveller.getAttribute('data-coordinates')).not.toBe(pausedPosition)
  await page.keyboard.up('w')
  await dialogue.getByRole('group', { name: 'Talk' }).getByRole('button', { name: 'Ask The Wayfinder' }).click()
  await expect(dialogue.locator('.composer')).toBeVisible()
  await expect(dialogue.locator('textarea')).toBeFocused()
  expect(modelRequests).toBe(0)
})

test('walk mode: touch hint opens its card and keeps it clear of the traveller', async ({ browser }) => {
  test.setTimeout(150_000)
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  try {
    const page = await context.newPage()
    await page.addInitScript(() => {
      const key = 'osm-ai-journey.settings.v1'
      localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) ?? '{}'), narrationMode: 'simple' }))
    })
    await arriveAtCafe(page, { at: parisCafe })
    await page.getByRole('group', { name: 'Actions' }).getByRole('button', { name: 'Walk', exact: true }).click()
    await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })

    // Walk a bit so hints appear
    await page.keyboard.down('w')
    await page.waitForTimeout(2000)
    await page.keyboard.up('w')
    // Tap the first visible hint bubble (touch mode)
    const hint = page.locator('.hint-bubble').first()
    await expect(hint).toBeVisible({ timeout: 15_000 })
    await hint.tap()

    const card = page.locator('.hint-card')
    await expect(card).toBeVisible({ timeout: 5_000 })
    const cardBounds = await card.boundingBox()
    const mapBounds = await page.locator('.map-panel--compact').boundingBox()
    const travellerBounds = await page.locator('.traveller-map-marker').boundingBox()
    expect(cardBounds.x).toBeGreaterThanOrEqual(mapBounds.x)
    expect(cardBounds.y).toBeGreaterThan(mapBounds.y)
    expect(cardBounds.x + cardBounds.width).toBeLessThanOrEqual(mapBounds.x + mapBounds.width)
    expect(cardBounds.y + cardBounds.height).toBeLessThanOrEqual(mapBounds.y + mapBounds.height)
    // Allow 4px tolerance for layout differences across environments (CI fails by 2px even at 25px)
    expect(travellerBounds.y + travellerBounds.height + 27).toBeLessThanOrEqual(cardBounds.y)
  } finally {
    await context.close()
  }
})

test('walk mode: junction chevrons appear near a junction, with street names and lime highlight on the picked branch', async ({ page }) => {
  // Real OpenFreeMap tiles in Paris: named streets close together, so a named junction is a few seconds' walk away.
  test.setTimeout(120_000)
  await arriveAtCafe(page, { at: parisCafe })
  const actions = page.getByRole('group', { name: 'Actions' })
  await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })

  // Walk until a chevron with a street name appears (within 30 m ahead), then stop.
  const chevron = page.locator('.junction-chevron', { has: page.locator('.junction-chevron-label') }).first()
  await page.keyboard.down('w')
  await expect(chevron).toBeVisible({ timeout: 10_000 })
  await page.keyboard.up('w')
  // One arrow per branch, at least two (otherwise it isn't a junction).
  expect(await chevron.locator('.junction-chevron-arrow').count()).toBeGreaterThanOrEqual(2)
  // Names come from the transportation_name layer (the transportation lines have none). Well over a tenth of the
  // streets here get one; with the old lookup none did.
  const [streets, named] = (await page.locator('.map-canvas').getAttribute('data-walk-streets')).split(':').map(Number)
  expect(named).toBeGreaterThan(streets / 10)
  await expect(chevron.locator('.junction-chevron-label')).toHaveText(/\p{L}/u)

  // Pick a side the junction has: its arrow turns lime.
  const side = await chevron.locator('.junction-chevron-arrow[data-side="left"]').count() ? 'left' : 'right'
  await page.keyboard.press(side === 'left' ? 'a' : 'd')
  await expect(page.locator(`.junction-chevron-arrow--picked[data-side="${side}"]`).first()).toBeVisible()
})
test('walk mode: the follow camera stays behind the traveller while walking', async ({ page }) => {
  test.setTimeout(120_000)
  await arriveAtCafe(page)
  const actions = page.getByRole('group', { name: 'Actions' })
  await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })

  const marker = page.locator('.map-canvas .traveller-map-marker')
  const canvas = page.locator('.map-canvas')
  const centreOf = async (locator) => {
    const box = await locator.boundingBox()
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }
  const canvasCentre = await centreOf(canvas)

  await page.keyboard.down('w')
  // With 3D buildings and motion on, the camera keeps the traveller near the centre of the map.
  for (let i = 0; i < 8; i += 1) {
    await page.waitForTimeout(250)
    const at = await centreOf(marker)
    expect(Math.hypot(at.x - canvasCentre.x, at.y - canvasCentre.y)).toBeLessThan(110)
  }
  // The follow camera tilts to 55° and turns to the walking direction. The turn eases over 300 ms, so check where
  // the camera settles after the traveller stops, not a moment in the middle of a turn.
  await page.waitForTimeout(400)
  await page.keyboard.up('w')
  const travellerBearing = await marker.evaluate((el) => {
    const value = el.style.getPropertyValue('--traveller-marker-bearing')
    return value ? Number(value.replace('deg', '')) : null
  })
  expect(travellerBearing).not.toBeNull()
  await expect.poll(async () => Number(await canvas.getAttribute('data-map-pitch')), { timeout: 3_000 }).toBe(55)
  await expect.poll(async () => {
    const cameraBearing = Number(await canvas.getAttribute('data-map-bearing'))
    return Math.abs(((cameraBearing - Math.round(travellerBearing) + 540) % 360) - 180)
  }, { timeout: 3_000 }).toBeLessThanOrEqual(2)
})

test('walk mode: with motion off the camera stays flat and north-up', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/')
  await page.evaluate(() => {
    const key = 'osm-ai-journey.settings.v1'
    const saved = JSON.parse(localStorage.getItem(key) || '{}')
    saved.motionPreference = 'off'
    localStorage.setItem(key, JSON.stringify(saved))
  })
  await page.reload()
  await arriveAtCafe(page)
  const actions = page.getByRole('group', { name: 'Actions' })
  await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })

  const canvas = page.locator('.map-canvas')
  await page.keyboard.down('w')
  await page.waitForTimeout(800)
  await page.keyboard.up('w')
  await page.waitForTimeout(300)
  // Motion off keeps the camera flat (pitch 0) and north-up (bearing 0).
  expect(Number(await canvas.getAttribute('data-map-pitch'))).toBe(0)
  expect(Number(await canvas.getAttribute('data-map-bearing'))).toBe(0)
  await expect(page.locator('.map-header').getByRole('button', { name: 'Walking' })).toHaveAttribute('aria-pressed', 'true')
  await page.locator('.map-header').getByRole('button', { name: 'Walking' }).focus()
  await page.keyboard.press('Escape')
  await expect(page.locator('.map-header').getByRole('button', { name: 'Walk', exact: true })).toHaveAttribute('aria-pressed', 'false')
})

test('walk mode: the companion walks with the traveller and ends up beside them', async ({ page }) => {
  // The 150 ms lag itself is a unit test (trailPointAt): sampling it here would depend on the machine's speed.
  test.setTimeout(120_000)
  await page.goto('/')
  await page.evaluate(() => {
    const key = 'osm-ai-journey.settings.v1'
    const saved = JSON.parse(localStorage.getItem(key) || '{}')
    saved.mapStyle = { ...(saved.mapStyle || {}), companionMarker: 'walking-beside' }
    saved.motionPreference = 'off'
    localStorage.setItem(key, JSON.stringify(saved))
  })
  await page.reload()
  await arriveAtCafe(page)
  const actions = page.getByRole('group', { name: 'Actions' })
  await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })

  const traveller = page.locator('.map-canvas .traveller-map-marker')
  const companion = page.locator('.map-canvas .companion-map-token')
  await expect(companion).toBeVisible()
  const centre = async (locator) => {
    const box = await locator.boundingBox()
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }
  const startTraveller = await centre(traveller)
  const startCompanion = await centre(companion)
  const besideAtStart = Math.hypot(startCompanion.x - startTraveller.x, startCompanion.y - startTraveller.y)

  await page.keyboard.down('w')
  await page.waitForTimeout(1000)
  await page.keyboard.up('w')
  await page.waitForTimeout(500)
  const endTraveller = await centre(traveller)
  const endCompanion = await centre(companion)
  // Both moved the same way, and the companion is back at its usual distance beside the traveller.
  expect(Math.hypot(endTraveller.x - startTraveller.x, endTraveller.y - startTraveller.y)).toBeGreaterThan(10)
  expect(Math.hypot(endCompanion.x - startCompanion.x, endCompanion.y - startCompanion.y)).toBeGreaterThan(10)
  expect(Math.abs(Math.hypot(endCompanion.x - endTraveller.x, endCompanion.y - endTraveller.y) - besideAtStart)).toBeLessThan(3)
})
test('walk mode: the path walked so far is drawn on the map', async ({ page }) => {
  test.setTimeout(120_000)
  await arriveAtCafe(page)
  const actions = page.getByRole('group', { name: 'Actions' })
  await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })

  const mapCanvas = page.locator('.map-canvas')
  // The snapped starting point is the first point of the walked path.
  await expect(mapCanvas).toHaveAttribute('data-walked-path-length', '1')

  const header = page.locator('.map-header')
  await page.keyboard.down('w')
  // Walk far enough to record several points (5 km/h × 20 ≈ 27 m/s).
  await page.waitForTimeout(1000)
  await page.keyboard.up('w')
  await page.waitForTimeout(300)
  const length = await mapCanvas.getAttribute('data-walked-path-length')
  expect(Number(length ?? 0)).toBeGreaterThan(1)

  // Esc stops walking; the walked path stays drawn on the map.
  await page.locator('.map-header').getByRole('button', { name: 'Walking' }).focus()
  await page.keyboard.press('Escape')
  await expect(mapCanvas).toHaveAttribute('data-walked-path-length', length)
  await expect(page.locator('.map-header').getByRole('button', { name: 'Walk', exact: true })).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('#story-map-panel')).toHaveClass(/story-panel-open/)
})

test('walk mode: E opens a hint card with place info and action buttons', async ({ page }) => {
  test.setTimeout(120_000)
  await page.addInitScript(() => {
    const key = 'osm-ai-journey.settings.v1'
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) ?? '{}'), narrationMode: 'simple' }))
  })
  await arriveAtCafe(page, { at: parisCafe })
  const actions = page.getByRole('group', { name: 'Actions' })
  await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })

  // Walk until a hint bubble appears, then press E to open its card.
  const hint = page.locator('.hint-bubble').first()
  await page.keyboard.down('w')
  await expect(hint).toBeVisible({ timeout: 15_000 })
  await expect.poll(async () => Number(await page.locator('.map-canvas').getAttribute('data-walked-path-length')), { timeout: 10_000 }).toBeGreaterThan(1)
  await page.keyboard.up('w')
  await page.keyboard.press('e')

  // The hint card shows the place name and action buttons.
  const card = page.locator('.hint-card')
  await expect(card).toBeVisible({ timeout: 5_000 })
  await expect(card.locator('.hint-card-name')).toBeVisible()
  await expect(card.getByRole('button', { name: 'Step in' })).toBeVisible()
  await expect(card.getByRole('button', { name: 'Look around' })).toBeVisible()

  // Starting to walk closes the card and keeps walk mode active.
  await page.keyboard.down('w')
  await expect(card).toHaveCount(0)
  await page.keyboard.up('w')

  // Reopen the card, then Escape closes it before the next Escape stops walking.
  await page.keyboard.press('e')
  await expect(card).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(card).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.locator('.map-header').getByRole('button', { name: 'Walk', exact: true })).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('#story-map-panel')).toHaveClass(/story-panel-open/)
})

test('walk mode: hint bubbles appear for places ahead or to either side', async ({ page }) => {
  // Real OpenFreeMap tiles in Paris: named streets and places close together, so a hint is within 40 m.
  test.setTimeout(120_000)
  await arriveAtCafe(page, { at: parisCafe })
  const actions = page.getByRole('group', { name: 'Actions' })
  await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })

  // Walk forward until a hint bubble appears for a place ahead or to either side.
  const hint = page.locator('.hint-bubble').first()
  await page.keyboard.down('w')
  await expect(hint).toBeVisible({ timeout: 15_000 })
  await expect.poll(async () => Number(await page.locator('.map-canvas').getAttribute('data-walked-path-length')), { timeout: 10_000 }).toBeGreaterThan(1)
  await page.keyboard.up('w')

  // The closest hint is focused and shows the key prompt.
  await expect(page.locator('.hint-bubble--focused')).toHaveCount(1)
  await expect(page.locator('.hint-bubble--focused .hint-bubble-prompt')).toHaveText('E to step in')
  if (await page.locator('.hint-bubble').count() > 1) {
    const focused = page.locator('.hint-bubble--focused')
    const firstPlaceId = await focused.getAttribute('data-place-id')
    await page.keyboard.press('q')
    await expect.poll(() => focused.getAttribute('data-place-id')).not.toBe(firstPlaceId)
  }
  await expectWalkOverlaysDoNotOverlap(page)

  // Esc stops walking and leaves the map open.
  await page.locator('.map-header').getByRole('button', { name: 'Walking' }).focus()
  await page.keyboard.press('Escape')
  await expect(page.locator('.map-header').getByRole('button', { name: 'Walk', exact: true })).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('#story-map-panel')).toHaveClass(/story-panel-open/)
})

test('walk mode: after a reload the traveller stands where they stopped walking', async ({ page }) => {
  test.setTimeout(150_000)
  await arriveAtCafe(page)
  const actions = page.getByRole('group', { name: 'Actions' })
  await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })
  const traveller = page.locator('.map-canvas .traveller-map-marker')
  const atCafe = await traveller.getAttribute('data-coordinates')

  await page.keyboard.down('w')
  await page.waitForTimeout(1500)
  await page.keyboard.up('w')
  await page.locator('.map-header').getByRole('button', { name: 'Walking' }).focus()
  await page.keyboard.press('Escape')
  // Stopping puts the traveller marker where the walk ended.
  await expect(traveller).not.toHaveAttribute('data-coordinates', atCafe)
  const stoppedAt = await traveller.getAttribute('data-coordinates')
  // The journey is saved (debounced 400 ms) before reloading.
  await page.waitForTimeout(1000)
  const stoppedPathLength = await page.locator('.map-canvas').getAttribute('data-walked-path-length')
  expect(Number(stoppedPathLength)).toBeGreaterThan(1)
  await page.evaluate(() => {
    const key = 'osm-ai-journey.settings.v1'
    const settings = JSON.parse(localStorage.getItem(key) ?? '{}')
    localStorage.setItem(key, JSON.stringify({ ...settings, mapStyle: { ...settings.mapStyle, walkedRoads: true } }))
  })

  await page.reload()
  await page.locator('.story-dock button').nth(0).click()
  const mapCanvas = page.locator('.map-canvas')
  await expect(page.locator('.map-canvas .traveller-map-marker')).toHaveAttribute('data-coordinates', stoppedAt, { timeout: 30_000 })
  await expect(mapCanvas).toHaveAttribute('data-walked-path-length', stoppedPathLength)
  await expect(mapCanvas).toHaveAttribute('data-walked-roads-feature-count', '1')
  // Walking again starts from there, not from the café.
  await page.locator('.map-header').getByRole('button', { name: 'Walk', exact: true }).click()
  await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })
  const resumed = (await page.locator('.map-canvas .traveller-map-marker').getAttribute('data-coordinates')).split(',').map(Number)
  const cafe = atCafe.split(',').map(Number)
  const stopped = stoppedAt.split(',').map(Number)
  const distance = (a, b) => Math.hypot((a[0] - b[0]) * 91_000, (a[1] - b[1]) * 111_000)
  expect(distance(resumed, stopped)).toBeLessThan(5)
  expect(distance(stopped, cafe)).toBeGreaterThan(10)

  await page.keyboard.down('w')
  await expect.poll(async () => Number(await mapCanvas.getAttribute('data-walked-path-length')), { timeout: 10_000 }).toBeGreaterThan(Number(stoppedPathLength))
  await page.keyboard.up('w')
  await expect.poll(async () => Number(await mapCanvas.getAttribute('data-walked-path-length')), { timeout: 10_000 }).toBeGreaterThan(Number(stoppedPathLength))
  await page.keyboard.up('w')
})

test('walk mode: edge arrows appear for saved places off-screen', async ({ page }) => {
  // Real OpenFreeMap tiles in Paris: places within 1 km, so a saved place walked past shows an edge arrow.
  test.setTimeout(120_000)
  await arriveAtCafe(page, { at: parisCafe })

  // Save the café as "Want to go" via the Place panel.
  await page.locator('.story-dock button').nth(1).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await page.locator('.story-dock button').nth(1).click()

  // Walk forward so the café goes off-screen behind the traveller.
  const actions = page.getByRole('group', { name: 'Actions' })
  await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })

  const mapCanvas = page.locator('.map-canvas')
  const traveller = page.locator('.map-canvas .traveller-map-marker')
  const atStart = await traveller.getAttribute('data-coordinates')

  const edgeArrow = page.locator('.edge-arrow').first()
  await page.keyboard.down('w')
  // Wait until the traveller has actually moved away from the café, so the café is off-screen behind.
  await expect.poll(async () => {
    const coords = await traveller.getAttribute('data-coordinates')
    return coords !== atStart
  }, { timeout: 20_000 }).toBe(true)
  await expect(edgeArrow).toBeVisible({ timeout: 30_000 })
  await page.keyboard.up('w')

  // The arrow shows the place name and distance.
  await expect(edgeArrow).toContainText(/Test Café/)
  await expect(edgeArrow).toContainText(/m/)
  await expectWalkOverlaysDoNotOverlap(page)

  const atPreview = await traveller.getAttribute('data-coordinates')
  await edgeArrow.click()
  await expect.poll(async () => {
    const len = await mapCanvas.getAttribute('data-faint-route-length')
    return len && Number(len) >= 2
  }, { timeout: 10000 }).toBeTruthy()
  await expect(mapCanvas).not.toHaveAttribute('data-walk-route', /,/)
  const [beforeLng, beforeLat] = atPreview.split(',').map(Number)
  const [afterLng, afterLat] = (await traveller.getAttribute('data-coordinates')).split(',').map(Number)
  expect(Math.hypot((afterLng - beforeLng) * 90_000, (afterLat - beforeLat) * 111_000)).toBeLessThan(5)

  // Esc stops walking and leaves the map open.
  await page.locator('.map-header').getByRole('button', { name: 'Walking' }).focus()
  await page.keyboard.press('Escape')
  await expect(page.locator('.map-header').getByRole('button', { name: 'Walk', exact: true })).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('#story-map-panel')).toHaveClass(/story-panel-open/)
})

test('walk mode: tap-to-walk walks to a clicked point along the street graph', async ({ page }) => {
  // Real OpenFreeMap tiles around the café in Tokyo: a dense grid, so a street is within 60 m of any point.
  test.setTimeout(120_000)
  await arriveAtCafe(page)
  const actions = page.getByRole('group', { name: 'Actions' })
  await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  const mapCanvas = page.locator('.map-canvas')
  await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })
  const traveller = page.locator('.map-canvas .traveller-map-marker')
  const lngLat = (value) => value.split(',').map(Number)
  const metres = (a, b) => Math.hypot((a[0] - b[0]) * 90_000, (a[1] - b[1]) * 111_000)
  const start = lngLat(await traveller.getAttribute('data-coordinates'))

  // Click the map 60 px from the traveller (about 55 m at street zoom): the traveller walks there.
  const box = await traveller.boundingBox()
  const canvasBox = await mapCanvas.boundingBox()
  await mapCanvas.click({ position: { x: box.x + box.width / 2 - canvasBox.x - 60, y: box.y + box.height / 2 - canvasBox.y + 10 } })
  await expect(mapCanvas).toHaveAttribute('data-walk-route', /,/, { timeout: 5_000 })
  const end = lngLat(await mapCanvas.getAttribute('data-walk-route'))
  expect(metres(start, end)).toBeGreaterThan(5)

  // It arrives at the route's end (the attribute goes when it does), and walk mode stays on.
  await expect(mapCanvas).not.toHaveAttribute('data-walk-route', /,/, { timeout: 15_000 })
  expect(metres(lngLat(await traveller.getAttribute('data-coordinates')), end)).toBeLessThan(2)
  await expect(page.locator('.map-header').getByRole('button', { name: 'Walking' })).toHaveAttribute('aria-pressed', 'true')

  // A walk key takes over from a route.
  await mapCanvas.click({ position: { x: box.x + box.width / 2 - canvasBox.x + 60, y: box.y + box.height / 2 - canvasBox.y - 10 } })
  await expect(mapCanvas).toHaveAttribute('data-walk-route', /,/, { timeout: 5_000 })
  await page.keyboard.press('s')
  await expect(mapCanvas).not.toHaveAttribute('data-walk-route', /,/)
})

test('walk mode: rewinding to a checkpoint restores where the traveller stood', async ({ page }) => {
  // Real OpenFreeMap tiles around the café in Tokyo. Visual-novel mode so story stops can be rewound.
  test.setTimeout(210_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await page.evaluate(() => {
    const key = 'osm-ai-journey.settings.v1'
    const saved = JSON.parse(localStorage.getItem(key) || '{}')
    saved.storyPresentationMode = 'visual-novel'
    saved.llmBaseUrl = 'https://llm.test/v1'
    saved.llmModel = 'mock'
    localStorage.setItem(key, JSON.stringify(saved))
  })
  await page.reload()
  // Mock a successful streaming model reply so companion stops are created.
  await page.route('https://llm.test/v1/chat/completions', async (route) => {
    await route.fulfill({
      contentType: 'text/event-stream',
      body: `data: ${JSON.stringify({ choices: [{ delta: { content: 'OK' } }] })}\n\ndata: [DONE]\n\n`
    })
  })
  await arriveAtCafe(page, { model: true })

  const actions = page.getByRole('group', { name: 'Actions' })
  const composer = page.getByPlaceholder(/Speak freely/)
  const traveller = page.locator('.map-canvas .traveller-map-marker')

  // Send a message to create the first story stop at the café.
  await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })
  await page.locator('.map-header').getByRole('button', { name: 'Walking' }).focus()
  await page.keyboard.press('Escape')
  await composer.focus()
  await page.keyboard.type('hello')
  await page.locator('.composer button[type=submit]').click()
  await page.waitForTimeout(1000)

  // Walk away from the café and stop. The position is saved with the journey.
  await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })
  await page.keyboard.down('w')
  await page.waitForTimeout(1000)
  await page.keyboard.up('w')
  await page.waitForTimeout(500)
  await page.locator('.map-header').getByRole('button', { name: 'Walking' }).focus()
  await page.keyboard.press('Escape')
  const stoppedAt = await traveller.getAttribute('data-coordinates')

  // Send a message to create a stop at the stopped position.
  await composer.focus()
  await page.keyboard.type('hello again')
  await page.locator('.composer button[type=submit]').click()
  await page.waitForTimeout(1000)

  // Walk a bit further and stop.
  await page.locator('.map-header').getByRole('button', { name: 'Walk', exact: true }).click()
  await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })
  await page.keyboard.down('w')
  await page.waitForTimeout(1000)
  await page.keyboard.up('w')
  await page.waitForTimeout(500)
  await page.locator('.map-header').getByRole('button', { name: 'Walking' }).focus()
  await page.keyboard.press('Escape')
  const furtherAt = await traveller.getAttribute('data-coordinates')
  expect(furtherAt).not.toBe(stoppedAt)

  // Send a message to create a stop at the further position, then rewind to the previous stop.
  await composer.focus()
  await page.keyboard.type('hello again')
  await page.locator('.composer button[type=submit]').click()
  await page.waitForTimeout(1000)

  const prevButton = page.locator('.story-progress-controls button[aria-label="Previous story block"]')
  await expect(prevButton).toBeEnabled({ timeout: 10_000 })
  await prevButton.click()

  // Forking back to the previous stop restores the traveller's position there.
  await composer.focus()
  await page.keyboard.type('rewind')
  await page.locator('.composer button[type=submit]').click()
  // Allow tiny coordinate drift (CI marker snapping can shift by ~0.00002°)
  await expect.poll(async () => {
    const coords = await traveller.getAttribute('data-coordinates')
    const [lng, lat] = coords.split(',').map(Number)
    const [expLng, expLat] = stoppedAt.split(',').map(Number)
    return Math.hypot((lng - expLng) * 90_000, (lat - expLat) * 111_000) < 2
  }, { timeout: 30_000 }).toBeTruthy()
})

test('walk mode: stepping into a place records a journey leg with the path walked', async ({ page }) => {
  // Real OpenFreeMap tiles in Paris: named streets and places close together, so a hint is within 40 m.
  test.setTimeout(120_000)
  await arriveAtCafe(page, { at: parisCafe })
  const actions = page.getByRole('group', { name: 'Actions' })
  await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })

  // Walk until a hint bubble appears, then press E to open its card.
  const hint = page.locator('.hint-bubble').first()
  await page.keyboard.down('w')
  await expect(hint).toBeVisible({ timeout: 15_000 })
  await expect.poll(async () => Number(await page.locator('.map-canvas').getAttribute('data-walked-path-length')), { timeout: 10_000 }).toBeGreaterThan(1)
  await page.keyboard.up('w')
  await page.keyboard.press('e')

  // The hint card shows the place name and a Step in button.
  const card = page.locator('.hint-card')
  await expect(card).toBeVisible({ timeout: 5_000 })
  await card.getByRole('button', { name: 'Step in' }).click()
  await expect(card).toHaveCount(0)

  // Walking stops when stepping in.
  await expect(page.locator('.map-header').getByRole('button', { name: 'Walk', exact: true })).toHaveAttribute('aria-pressed', 'false')
  const stepOut = actions.getByRole('button', { name: 'Step out', exact: true })
  await expect(stepOut).toBeVisible()
  await stepOut.click()
  await expect(page.getByText(/^You step back outside /)).toBeVisible()
  await expect(actions.getByRole('button', { name: 'Step in', exact: true })).toBeVisible()

  // Open the Journal/travelogue panel to check the recorded leg.
  await page.getByRole('button', { name: 'Journal' }).click()
  await expect(page.locator('[aria-label="Journey legs"]')).toBeVisible()
  const leg = page.locator('[aria-label="Journey legs"] .journey-leg')
  await expect(leg).toHaveCount(2)
  const walkedLeg = leg.last()
  expect(Number(await walkedLeg.getAttribute('data-geometry-points'))).toBeGreaterThan(1)
  await expect(walkedLeg).toContainText('routed')
})
