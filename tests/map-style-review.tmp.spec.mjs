import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { devices, expect, test } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4177'
const outputDir = resolve(process.cwd(), 'docs', 'screenshots', 'map-style-review')
const destination = { osm_type: 'node', osm_id: 314, name: 'Test Destination', display_name: 'Test Destination, Test City', type: 'museum', lat: '35.6762', lon: '139.6503' }

mkdirSync(outputDir, { recursive: true })

async function resetBrowser(page) {
  await page.route('**/reset-browser-fixture', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body></body></html>' }))
  await page.goto(`${baseURL}/reset-browser-fixture`, { waitUntil: 'commit' })
  await page.evaluate(async () => {
    localStorage.clear()
    await new Promise((resolve, reject) => {
      const request = indexedDB.deleteDatabase('osm-ai-journey')
      request.onsuccess = resolve
      request.onerror = () => reject(request.error)
      request.onblocked = () => reject(new Error('Journey database deletion was blocked'))
    })
  })
  await page.goto(`${baseURL}/`, { waitUntil: 'commit' })
  await expect(page.locator('.topbar h1')).toHaveText('Osm AI Journey', { timeout: 75_000 })
}

async function choosePlace(page) {
  await page.route('https://nominatim.openstreetmap.org/search**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([destination]) }))
  await page.locator('.story-dock button').nth(0).click()
  await page.getByPlaceholder('Search places').fill('test destination')
  await page.getByRole('button', { name: 'Search online' }).click()
  await page.getByRole('button', { name: /Test Destination/ }).click()
  await expect(page.locator('.map-canvas canvas')).toBeVisible({ timeout: 30_000 })
}

async function openStyleTab(page) {
  await page.getByRole('button', { name: 'Map style' }).click()
  const popover = page.locator('.map-layers-popover')
  await popover.getByRole('tab', { name: 'Style' }).click()
  return popover
}

async function capture(page, name) {
  await expect(page.locator('.map-canvas canvas')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await page.screenshot({ path: resolve(outputDir, name), fullPage: true, animations: 'disabled' })
}

test('temporary map style visual review screenshots', async ({ page }) => {
  test.setTimeout(240_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await resetBrowser(page)
  await choosePlace(page)

  let popover = await openStyleTab(page)
  await capture(page, 'desktop-field-notes.png')
  await popover.getByRole('tab', { name: 'Look' }).click()
  await popover.getByRole('switch', { name: 'App colours' }).uncheck()
  await capture(page, 'desktop-app-colors-off.png')
  await popover.getByRole('button', { name: 'Reset to defaults' }).click()
  await popover.getByRole('tab', { name: 'Style' }).click()
  await popover.locator('.map-style-theme-picker .map-style-choice').filter({ hasText: 'Night city' }).click()
  await popover.getByRole('tab', { name: 'Look' }).click()
  await expect(page.locator('.map-look-tint')).toHaveAttribute('data-phase', 'night')
  await capture(page, 'desktop-night-city.png')

  await popover.getByRole('tab', { name: 'Style' }).click()
  await popover.locator('.map-style-theme-picker .map-style-choice').filter({ hasText: 'Field notes' }).click()
  await popover.getByRole('tab', { name: 'Look' }).click()
  await expect(popover.getByRole('switch', { name: '3D buildings' })).toBeChecked()
  await page.getByRole('button', { name: 'Map style' }).click()
  const canvas = page.locator('.map-canvas canvas')
  const bounds = await canvas.boundingBox()
  if (!bounds) throw new Error('Map canvas is not visible for the 3D close-up')
  const centerX = bounds.x + bounds.width * 0.55
  const centerY = bounds.y + bounds.height * 0.55
  await page.mouse.move(centerX, centerY)
  await page.mouse.wheel(0, -900)
  await page.keyboard.down('Control')
  await page.mouse.move(centerX, centerY)
  await page.mouse.down({ button: 'left' })
  await page.mouse.move(centerX + 10, centerY - 170, { steps: 12 })
  await page.mouse.up({ button: 'left' })
  await page.keyboard.up('Control')
  await capture(page, 'desktop-3d-closeup.png')

  popover = await openStyleTab(page)
  await popover.locator('.map-style-picker').nth(1).locator('.map-style-choice').filter({ hasText: 'Pulsing dot' }).click()
  await popover.locator('.map-style-picker').nth(2).locator('.map-style-choice').filter({ hasText: 'Walking beside' }).click()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(popover.getByText('Paused: motion is off.').first()).toBeVisible()
  await capture(page, 'desktop-motion-off.png')
})

test('temporary iPhone emulation map style screenshot', async ({ browser }) => {
  test.setTimeout(180_000)
  const context = await browser.newContext({ ...devices['iPhone 13'] })
  const page = await context.newPage()
  try {
    await resetBrowser(page)
    await choosePlace(page)
    await openStyleTab(page)
    await capture(page, 'phone-iphone-emulation.png')
  } finally {
    await context.close()
  }
})
