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

  // Until walk mode exists, Walk opens the map to choose a place and adds nothing to the story.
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

test('scene control shows the chosen scene in the label without a model', async ({ page }) => {
  let modelRequests = 0
  await page.route('**/v1/chat/completions', async (route) => {
    modelRequests += 1
    await route.abort()
  })
  await page.route('https://nominatim.openstreetmap.org/search**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([place]) }))

  await page.goto('/')
  await page.getByRole('button', { name: 'Toggle settings' }).click()
  await page.getByRole('radio', { name: 'Simple' }).check()
  await page.getByRole('button', { name: 'Close settings' }).click()

  const actions = page.getByRole('group', { name: 'Actions' })
  await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  await expect(page.locator('#story-map-panel')).toHaveClass(/story-panel-open/)

  const search = page.getByPlaceholder('Search places')
  await search.fill('test destination')
  await page.getByRole('button', { name: 'Search online' }).click()
  await page.getByRole('button', { name: /Test Destination/ }).click()

  await actions.getByRole('button', { name: 'Step in', exact: true }).click()
  await expect(page.getByText('You step into Test Destination.').first()).toBeVisible()

  // The scene label summarises the scene chosen by the step-in action.
  await expect(page.getByRole('button', { name: /Scene 02 · Inside/ })).toBeVisible()
  expect(modelRequests).toBe(0)
})
