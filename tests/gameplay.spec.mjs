import { expect, test } from '@playwright/test'

test('Simple narration records a Do action without calling a model', async ({ page }) => {
  let modelRequests = 0
  await page.route('**/v1/chat/completions', async (route) => {
    modelRequests += 1
    await route.abort()
  })

  await page.goto('/')
  await page.getByRole('button', { name: 'Toggle settings' }).click()
  await page.getByRole('radio', { name: 'Simple' }).check()
  await expect(page.getByRole('group', { name: 'Talk' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Close settings' }).click()

  await page.getByRole('button', { name: 'Walk', exact: true }).click()
  await expect(page.getByText('You set out on foot.')).toBeVisible()
  expect(modelRequests).toBe(0)
})
