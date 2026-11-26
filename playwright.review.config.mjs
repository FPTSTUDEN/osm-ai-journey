import { defineConfig } from '@playwright/test'
import base from './playwright.config.mjs'

export default defineConfig({
  ...base,
  testIgnore: [],
  projects: [
    { name: 'firefox', use: { browserName: 'firefox', viewport: { width: 1280, height: 720 } } },
    { name: 'webkit', use: { browserName: 'webkit', viewport: { width: 1280, height: 720 } } },
  ],
})
