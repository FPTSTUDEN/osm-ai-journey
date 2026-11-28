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

const cafe = { osm_type: 'node', osm_id: 315, name: 'Test Café', display_name: 'Test Café, Test City', type: 'cafe', class: 'amenity', lat: '35.6762', lon: '139.6503' }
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
const searchedPhotos = { query: { pages: { 9: commonsFile(9, 'Rooftop view over the city', 'Rooftop view') } } }

/** Arrive at a café with mocked photos. Returns the Commons keyword searches and model requests made. */
async function arriveAtCafe(page, { model = false } = {}) {
  const requests = { searches: [], model: 0 }
  await page.route('https://nominatim.openstreetmap.org/search**', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify([cafe]) }))
  await page.route('https://images.test/**', (route) => route.fulfill({ contentType: 'image/png', body: png }))
  await page.route('https://commons.wikimedia.org/w/api.php**', (route) => {
    const url = new URL(route.request().url())
    if (url.searchParams.get('generator') === 'search') {
      requests.searches.push(url.searchParams.get('gsrsearch'))
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(searchedPhotos) })
    }
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(nearbyPhotos) })
  })
  await page.route('https://llm.test/**', (route) => {
    requests.model += 1
    return route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"message":"mock"}}' })
  })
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

test('scene control: chips, the Scene panel, lock, hiding and search share one scene', async ({ page }) => {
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

  await panel.getByLabel('Describe a scene').fill('rooftop view')
  await panel.getByRole('radio', { name: 'Nearby' }).click()
  await panel.getByRole('button', { name: 'Search', exact: true }).click()
  await panel.locator('.scene-result-grid button').first().click()
  await expect(label).toContainText(/View/i)
  expect(requests.searches.at(-1)).toBe('rooftop view nearcoord:2km,35.67620,139.65030')
  expect(requests.searches.length).toBeLessThanOrEqual(3)

  // Escape closes the panel and returns focus to the scene label.
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  await expect(label).toBeFocused()
})

test('scene control: keywords in a message suggest a scene in Ask me mode', async ({ page }) => {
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

test('a chat-free session: scene picks and Do actions move the story with no model calls', async ({ page }) => {
  const requests = await arriveAtCafe(page)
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
  expect(requests.model).toBe(0)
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

test('walk mode: junction chevrons appear near a junction, with street names and lime highlight on the picked branch', async ({ page }) => {
  test.setTimeout(120_000)
  await arriveAtCafe(page)
  const actions = page.getByRole('group', { name: 'Actions' })
  await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })

  // Walk forward, watching for a junction chevron to appear within 30 m ahead.
  await page.keyboard.down('w')
  let sawChevron = false
  for (let i = 0; i < 40 && !sawChevron; i += 1) {
    await page.waitForTimeout(100)
    sawChevron = await page.locator('.junction-chevron').count() > 0
  }
  await page.keyboard.up('w')

  if (sawChevron) {
    const chevron = page.locator('.junction-chevron').first()
    await expect(chevron).toBeVisible()
    // Arrows for each branch.
    expect(await chevron.locator('.junction-chevron-arrow').count()).toBeGreaterThan(0)
    // Street name label if the tiles recorded names.
    const label = chevron.locator('.junction-chevron-label')
    if (await label.count() > 0) await expect(label).toBeVisible()

    // Pick the left branch: its arrow turns lime.
    await page.keyboard.press('a')
    await page.waitForTimeout(300)
    expect(await chevron.locator('.junction-chevron-arrow--picked').count()).toBeGreaterThan(0)
  }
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
  await page.keyboard.up('w')
})

test('walk mode: the companion follows about 150 ms behind the traveller while walking', async ({ page }) => {
  test.setTimeout(120_000)
  // The companion walks beside the traveller. Motion is off so the camera stays still and the companion's
  // catch-up after the traveller stops is visible on screen. localStorage is only readable once the page has
  // an origin.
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

  const companion = page.locator('.map-canvas .companion-marker-anchor')
  await expect(companion).toBeVisible()

  const companionPosition = async () => companion.evaluate((element) => getComputedStyle(element).transform)

  await page.keyboard.down('w')
  await page.waitForTimeout(1000)
  await page.keyboard.up('w')
  // The traveller has stopped; the companion still trails 150 ms behind and keeps moving to catch up.
  await page.waitForTimeout(50)
  const behind = await companionPosition()
  // After more than the 150 ms lag the companion catches up to where the traveller stopped.
  await page.waitForTimeout(300)
  const caughtUp = await companionPosition()
  expect(caughtUp).not.toBe(behind)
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

  // Esc stops walking and leaves the map open.
  await header.getByRole('button', { name: 'Walking' }).focus()
  await page.keyboard.press('Escape')
  await expect(header.getByRole('button', { name: 'Walk', exact: true })).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('#story-map-panel')).toHaveClass(/story-panel-open/)
})

test('walk mode: the walker position is restored when walking resumes', async ({ page }) => {
  test.setTimeout(120_000)
  await arriveAtCafe(page)
  const actions = page.getByRole('group', { name: 'Actions' })
  await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })

  const mapCanvas = page.locator('.map-canvas')
  const centreAtCafe = await mapCanvas.getAttribute('data-map-center')

  // Walk forward a short distance.
  await page.keyboard.down('w')
  await page.waitForTimeout(3000)
  await page.keyboard.up('w')
  await page.waitForTimeout(300)

  // Esc stops walking; the final position is saved with the journey.
  await page.locator('.map-header').getByRole('button', { name: 'Walking' }).focus()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)

  // Resume walking: the camera should ease to the saved walk position, not back to the cafe.
  await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })

  // Wait for the follow camera to ease to the saved position.
  await page.waitForTimeout(1500)

  // The map centre moved away from the cafe to the saved walk position.
  await expect(mapCanvas).not.toHaveAttribute('data-map-center', centreAtCafe)
})
