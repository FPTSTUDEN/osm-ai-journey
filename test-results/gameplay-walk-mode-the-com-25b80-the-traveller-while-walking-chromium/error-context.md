# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: gameplay.spec.mjs >> walk mode: the companion follows about 150 ms behind the traveller while walking
- Location: tests/gameplay.spec.mjs:306:1

# Error details

```
Error: expect(received).not.toBe(expected) // Object.is equality

Expected: not "matrix(1, 0, 0, 1, 114, 189)"
```

# Page snapshot

```yaml
- main [ref=f2e3]:
  - generic:
    - generic [ref=f2e8]:
      - paragraph [ref=f2e9]: Open-ended field notes
      - heading "Osm AI Journey" [level=1] [ref=f2e10]
    - generic [ref=f2e11]:
      - generic [ref=f2e12]: Local-first
      - button "Story" [pressed] [ref=f2e14] [cursor=pointer]
      - generic [ref=f2e15]:
        - generic [ref=f2e16]: Story presentation
        - combobox "Story presentation" [ref=f2e17]:
          - option "Novel" [selected]
          - option "Visual novel"
          - option "Chat"
      - button "Toggle settings" [ref=f2e18] [cursor=pointer]
  - generic [ref=f2e21]:
    - generic "Illustrative destination scene art":
      - paragraph:
        - text: Illustrative photo · not a live view ·
        - link "source" [ref=f2e22] [cursor=pointer]:
          - /url: https://commons.wikimedia.org/wiki/File:1.jpg
    - generic [aria-hidden]:
      - generic: Scene 02
      - text: Test Café
    - generic:
      - separator "Resize map" [ref=f2e23]
      - complementary "Map navigation panel" [ref=f2e25]:
        - generic [ref=f2e27]:
          - generic [ref=f2e28]:
            - paragraph [ref=f2e29]: Map
            - heading "Test Café" [level=3] [ref=f2e30]
          - textbox [ref=f2e34]:
            - /placeholder: Search places
          - button "Walking" [pressed] [ref=f2e35] [cursor=pointer]
          - button "Map style" [ref=f2e40] [cursor=pointer]
          - button "Expand map" [ref=f2e43] [cursor=pointer]
          - button "Close map panel" [ref=f2e46] [cursor=pointer]: ×
        - generic [ref=f2e47]:
          - paragraph [ref=f2e48]: Visited
          - button "Test Café" [ref=f2e49] [cursor=pointer]
      - generic [ref=f2e50]:
        - application "Interactive map" [ref=f2e51]:
          - generic [ref=f2e52]:
            - region "Map" [ref=f2e53]
            - 'img "You are here: Test Café" [ref=f2e54]'
            - 'button "Companion: The Wayfinder" [ref=f2e58] [cursor=pointer]'
          - generic:
            - generic:
              - generic [ref=f2e60]:
                - button "Zoom in" [ref=f2e61] [cursor=pointer]
                - button "Zoom out" [ref=f2e63] [cursor=pointer]
              - group [ref=f2e65]:
                - generic "Toggle attribution" [ref=f2e66] [cursor=pointer]
        - status:
          - paragraph:
            - generic [aria-hidden]:
              - generic: Walking ·
              - generic:
                - generic: W
                - text: walk
              - generic:
                - generic: A
                - generic: D
                - text: turn
              - generic:
                - generic: S
                - text: turn around
              - generic:
                - generic: Esc
                - text: stop
            - generic: Walking · W or ↑ to walk · A/D or ←/→ to turn at junctions · S or ↓ to turn around · Esc to stop
        - toolbar "Highlight places on the map" [ref=f2e67]:
          - button "Food" [ref=f2e68] [cursor=pointer]
          - button "Cafés" [ref=f2e69] [cursor=pointer]
          - button "Shopping" [ref=f2e70] [cursor=pointer]
          - button "Sights" [ref=f2e71] [cursor=pointer]
          - button "Parks" [ref=f2e72] [cursor=pointer]
          - button "Transit" [ref=f2e73] [cursor=pointer]
          - button "Nightlife" [ref=f2e74] [cursor=pointer]
        - group [ref=f2e75]:
          - generic "Current view 139.6503°, 35.6762° · Ready to cache +" [ref=f2e76] [cursor=pointer]:
            - strong [ref=f2e77]: Current view
            - generic [ref=f2e78]: 139.6503°, 35.6762° · Ready to cache
            - text: +
        - generic:
          - generic: Map data © OpenStreetMap contributors
          - generic: OpenFreeMap
    - navigation "Story navigation" [ref=f2e79]:
      - button "Map" [expanded] [pressed] [ref=f2e80] [cursor=pointer]
      - button "Place" [ref=f2e84] [cursor=pointer]
      - button "Journal" [ref=f2e88] [cursor=pointer]
    - generic:
      - group "Change scene" [ref=f2e92]:
        - button "Show inside, 2 photos" [ref=f2e93] [cursor=pointer]: Inside
        - button "Show terrace, 1 photo" [ref=f2e94] [cursor=pointer]: Terrace
        - button "Show coffee, 1 photo" [ref=f2e95] [cursor=pointer]: Coffee
        - button "Show pastry, 1 photo" [ref=f2e96] [cursor=pointer]: Pastry
        - button "More…" [ref=f2e97] [cursor=pointer]
      - generic [ref=f2e99]:
        - button "Scene 02, Outside · Night. Open scene panel" [ref=f2e100] [cursor=pointer]:
          - generic [ref=f2e101]: Scene 02
          - generic [aria-hidden] [ref=f2e102]: · Outside · Night
        - button "Conversations · 1" [ref=f2e105] [cursor=pointer]
        - button "Log" [ref=f2e106] [cursor=pointer]
      - log "Journey story" [ref=f2e107]:
        - paragraph [ref=f2e110]: You arrive at Test Café. Continuing without a walking route.
      - generic [ref=f2e111]:
        - group "Actions" [ref=f2e112]:
          - button "Step in" [ref=f2e113] [cursor=pointer]
          - button "Look around" [ref=f2e116] [cursor=pointer]
          - button "Sit down" [ref=f2e119] [cursor=pointer]
          - button "Walk" [active] [pressed] [ref=f2e122] [cursor=pointer]
        - group "Talk" [ref=f2e126]:
          - button "Ask The Wayfinder" [ref=f2e127] [cursor=pointer]
          - button "Ask a local" [ref=f2e130] [cursor=pointer]
      - generic [ref=f2e133]:
        - textbox "Speak freely. Ask for a scene, a direction, or a different world." [ref=f2e134]
        - button "Send message" [ref=f2e135] [cursor=pointer]
      - generic:
        - generic: At Test Café
        - generic: 1 destination · Routes optional
```

# Test source

```ts
  239 |   await expect(page.locator('#story-map-panel')).toHaveClass(/story-panel-open/)
  240 |   await expect(page.locator('.map-canvas[data-walk]')).toHaveCount(0)
  241 | 
  242 |   // Opening Settings stops walking too.
  243 |   await header.getByRole('button', { name: 'Walk', exact: true }).click()
  244 |   await expect(header.getByRole('button', { name: 'Walking' })).toHaveAttribute('aria-pressed', 'true')
  245 |   await page.getByRole('button', { name: 'Toggle settings' }).click()
  246 |   await expect(header.getByRole('button', { name: 'Walk', exact: true })).toHaveAttribute('aria-pressed', 'false')
  247 | })
  248 | 
  249 | test('walk mode: junction chevrons appear near a junction, with street names and lime highlight on the picked branch', async ({ page }) => {
  250 |   test.setTimeout(120_000)
  251 |   await arriveAtCafe(page)
  252 |   const actions = page.getByRole('group', { name: 'Actions' })
  253 |   await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  254 |   await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })
  255 | 
  256 |   // Walk forward, watching for a junction chevron to appear within 30 m ahead.
  257 |   await page.keyboard.down('w')
  258 |   let sawChevron = false
  259 |   for (let i = 0; i < 40 && !sawChevron; i += 1) {
  260 |     await page.waitForTimeout(100)
  261 |     sawChevron = await page.locator('.junction-chevron').count() > 0
  262 |   }
  263 |   await page.keyboard.up('w')
  264 | 
  265 |   if (sawChevron) {
  266 |     const chevron = page.locator('.junction-chevron').first()
  267 |     await expect(chevron).toBeVisible()
  268 |     // Arrows for each branch.
  269 |     expect(await chevron.locator('.junction-chevron-arrow').count()).toBeGreaterThan(0)
  270 |     // Street name label if the tiles recorded names.
  271 |     const label = chevron.locator('.junction-chevron-label')
  272 |     if (await label.count() > 0) await expect(label).toBeVisible()
  273 | 
  274 |     // Pick the left branch: its arrow turns lime.
  275 |     await page.keyboard.press('a')
  276 |     await page.waitForTimeout(300)
  277 |     expect(await chevron.locator('.junction-chevron-arrow--picked').count()).toBeGreaterThan(0)
  278 |   }
  279 | })
  280 | 
  281 | test('walk mode: the follow camera stays behind the traveller while walking', async ({ page }) => {
  282 |   test.setTimeout(120_000)
  283 |   await arriveAtCafe(page)
  284 |   const actions = page.getByRole('group', { name: 'Actions' })
  285 |   await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  286 |   await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })
  287 | 
  288 |   const marker = page.locator('.map-canvas .traveller-map-marker')
  289 |   const canvas = page.locator('.map-canvas')
  290 |   const centreOf = async (locator) => {
  291 |     const box = await locator.boundingBox()
  292 |     return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  293 |   }
  294 |   const canvasCentre = await centreOf(canvas)
  295 | 
  296 |   await page.keyboard.down('w')
  297 |   // With 3D buildings and motion on, the camera keeps the traveller near the centre of the map.
  298 |   for (let i = 0; i < 8; i += 1) {
  299 |     await page.waitForTimeout(250)
  300 |     const at = await centreOf(marker)
  301 |     expect(Math.hypot(at.x - canvasCentre.x, at.y - canvasCentre.y)).toBeLessThan(110)
  302 |   }
  303 |   await page.keyboard.up('w')
  304 | })
  305 | 
  306 | test('walk mode: the companion follows about 150 ms behind the traveller while walking', async ({ page }) => {
  307 |   test.setTimeout(120_000)
  308 |   // The companion walks beside the traveller. Motion is off so the camera stays still and the companion's
  309 |   // catch-up after the traveller stops is visible on screen. localStorage is only readable once the page has
  310 |   // an origin.
  311 |   await page.goto('/')
  312 |   await page.evaluate(() => {
  313 |     const key = 'osm-ai-journey.settings.v1'
  314 |     const saved = JSON.parse(localStorage.getItem(key) || '{}')
  315 |     saved.mapStyle = { ...(saved.mapStyle || {}), companionMarker: 'walking-beside' }
  316 |     saved.motionPreference = 'off'
  317 |     localStorage.setItem(key, JSON.stringify(saved))
  318 |   })
  319 |   await page.reload()
  320 |   await arriveAtCafe(page)
  321 |   const actions = page.getByRole('group', { name: 'Actions' })
  322 |   await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  323 |   await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })
  324 | 
  325 |   const companion = page.locator('.map-canvas .companion-marker-anchor')
  326 |   await expect(companion).toBeVisible()
  327 | 
  328 |   const companionPosition = async () => companion.evaluate((element) => getComputedStyle(element).transform)
  329 | 
  330 |   await page.keyboard.down('w')
  331 |   await page.waitForTimeout(1000)
  332 |   await page.keyboard.up('w')
  333 |   // The traveller has stopped; the companion still trails 150 ms behind and keeps moving to catch up.
  334 |   await page.waitForTimeout(50)
  335 |   const behind = await companionPosition()
  336 |   // After more than the 150 ms lag the companion catches up to where the traveller stopped.
  337 |   await page.waitForTimeout(300)
  338 |   const caughtUp = await companionPosition()
> 339 |   expect(caughtUp).not.toBe(behind)
      |                        ^ Error: expect(received).not.toBe(expected) // Object.is equality
  340 | })
  341 | 
  342 | test('walk mode: the path walked so far is drawn on the map', async ({ page }) => {
  343 |   test.setTimeout(120_000)
  344 |   await arriveAtCafe(page)
  345 |   const actions = page.getByRole('group', { name: 'Actions' })
  346 |   await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  347 |   await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })
  348 | 
  349 |   const mapCanvas = page.locator('.map-canvas')
  350 |   // The snapped starting point is the first point of the walked path.
  351 |   await expect(mapCanvas).toHaveAttribute('data-walked-path-length', '1')
  352 | 
  353 |   const header = page.locator('.map-header')
  354 |   await page.keyboard.down('w')
  355 |   // Walk far enough to record several points (5 km/h × 20 ≈ 27 m/s).
  356 |   await page.waitForTimeout(1000)
  357 |   await page.keyboard.up('w')
  358 |   await page.waitForTimeout(300)
  359 |   const length = await mapCanvas.getAttribute('data-walked-path-length')
  360 |   expect(Number(length ?? 0)).toBeGreaterThan(1)
  361 | 
  362 |   // Esc stops walking and leaves the map open.
  363 |   await header.getByRole('button', { name: 'Walking' }).focus()
  364 |   await page.keyboard.press('Escape')
  365 |   await expect(header.getByRole('button', { name: 'Walk', exact: true })).toHaveAttribute('aria-pressed', 'false')
  366 |   await expect(page.locator('#story-map-panel')).toHaveClass(/story-panel-open/)
  367 | })
  368 | 
  369 | test('walk mode: the walker position is restored when walking resumes', async ({ page }) => {
  370 |   test.setTimeout(120_000)
  371 |   await arriveAtCafe(page)
  372 |   const actions = page.getByRole('group', { name: 'Actions' })
  373 |   await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  374 |   await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })
  375 | 
  376 |   const mapCanvas = page.locator('.map-canvas')
  377 |   const centreAtCafe = await mapCanvas.getAttribute('data-map-center')
  378 | 
  379 |   // Walk forward a short distance.
  380 |   await page.keyboard.down('w')
  381 |   await page.waitForTimeout(3000)
  382 |   await page.keyboard.up('w')
  383 |   await page.waitForTimeout(300)
  384 | 
  385 |   // Esc stops walking; the final position is saved with the journey.
  386 |   await page.locator('.map-header').getByRole('button', { name: 'Walking' }).focus()
  387 |   await page.keyboard.press('Escape')
  388 |   await page.waitForTimeout(500)
  389 | 
  390 |   // Resume walking: the camera should ease to the saved walk position, not back to the cafe.
  391 |   await actions.getByRole('button', { name: 'Walk', exact: true }).click()
  392 |   await expect(page.locator('.map-canvas[data-walk="ready"]')).toHaveCount(1, { timeout: 60_000 })
  393 | 
  394 |   // Wait for the follow camera to ease to the saved position.
  395 |   await page.waitForTimeout(1500)
  396 | 
  397 |   // The map centre moved away from the cafe to the saved walk position.
  398 |   await expect(mapCanvas).not.toHaveAttribute('data-map-center', centreAtCafe)
  399 | })
  400 | 
```