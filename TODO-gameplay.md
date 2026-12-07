# Gameplay: scene control and walk mode

The rules every item here follows are in [`docs/DESIGN.md`](docs/DESIGN.md); new UX items answer its checklist (section 6).

This is section 4 of the plan. It is kept in its own file while section 3 (themed map settings, PR #15) is being implemented, because that PR edits the end of `TODO.md`. Fold it into `TODO.md` as section 4 once #15 is merged.

Two features make the app feel more like a game:

- **Scene control:** the user steers what the scene shows (outside, inside, night, a terrace) through suggestions instead of getting the nearest photo. Done in this PR (part B).
- **Walk mode:** the user walks the traveller freely along real streets with WASD or by tapping, with hints on the map for places to step into.

Both work without the chat: actions and scene picks move the story forward on their own (4.0b).

## 4.0 Rules for both features

- [x] **Nothing depends on the model.** Every feature has a rule-based version built from map data, place facts, the clock, the weather and what the user does. If a model is configured, it adds wording and suggestions on top, but a slow, failed or missing reply never blocks or changes what the user can do. (Walk movement and map actions remain rule-based; Simple narration makes no model calls.)
- [x] **The user decides, the story follows.** Whatever scene the user picks is sent to the model as context (`[Scene: inside, café, night]`), so the narration matches the photo. The model never overrides a scene the user chose. (`sceneContextLine` in `providers/context.ts`.)
- [x] **Narration setting.** Add "Narration" to Settings with two choices: "AI" (the default when a model is set up) and "Simple" (templates and rules only, even when a model is set up). Help text: "Simple uses map data only. No AI calls, works offline."
- [x] **Honesty.** Photos keep the "Illustrative · not a live view" label and their attribution. When a photo is from somewhere else, say so (see 4.1).
- [x] **Motion.** Everything follows the motion setting (On/Auto/Off), as in Map look. With motion off, nothing slides or fades, but walking still works. (Scene transitions respect motion preference; walk camera remains flat and north-up with motion off.)
- [~] **Offline.** Both features work in a cached offline zone using cached tiles, the local place index and cached photos. When something needs the network, say so in a notice rather than failing silently. (Scene control uses the cached photo batch and skips keyword searches offline with a notice; walking uses loaded tiles and stops at the ready zone boundary. Browser coverage verifies the boundary while offline, but loading cached walk tiles and offline scene behavior still need integration verification.)
- [~] **Tests.** The rule-based paths are deterministic, so browser tests can cover them without mocking model replies. (`tests/gameplay.spec.mjs` now covers the full no-chat journey through a second place and walking to the cached-zone boundary while offline; offline scene fallback remains unverified.)

## 4.0b Play without the chat

The chat is for talking to the companion, not the way to move through the journey. A whole session with the model off and the chat box never used must be possible and still feel like a story.

- [x] **Split actions into "do" and "say".** Replace today's quick buttons under the dialogue ("Look around", "Ask a local", "Walk somewhere else" in `DialogueBox.tsx`, which all send chat messages and are disabled while the model replies) with two groups. Walk opens the map and starts walk mode when a place is selected; it adds no story entry and is hidden while the map is open.
  - **Do** actions run straight away, by rules, and are never disabled while the model is replying:
    - Step in or Step out (at a place that can be entered);
    - Look around (an outside scene at this place);
    - Sit down (at cafés, parks, benches and squares);
    - Walk (turns on walk mode, see 4.2);
    - Wait until… (later batch; see "Waiting" below).
  - **Say** actions go to the companion: "Ask {companion}" and "Ask a local". They are hidden in Simple narration and when no model is set up.
  - Show the two groups in one row, with Do on the left and Say on the right, separated by a thin divider. Each group has a small label for screen readers ("Actions", "Talk"). Only show Do actions that make sense for the current place and scene; for example, Step in only where the place type can be entered, and Step out only when inside.
  - On phones, the row scrolls horizontally, with Do actions first.
- [x] **Choices become story entries.** Each Do action and each scene pick adds a line to the story log straight away, built from a template: (Scene picks are `set-scene` entries; quick repeats within 30 s merge.)
  - "You step into Café Marlette."
  - "You sit by the Medici Fountain."
  - "You look around the square."
  
  Mark these entries as the traveller's own actions (not a companion reply), in the narration style, without a speaker name. With AI narration, the companion's reply follows as a separate entry; the action entry exists without it. Action entries are saved with checkpoints, so rewinding and timelines include them. Repeating the same action within 30 s replaces the last entry instead of adding another.
- [x] **Chips on the scene.** Show the top 3–4 scene tag chips (see 4.1) as a thin row along the bottom edge of the photo, so changing the scene takes one click. A "More" chip opens the Scene panel. The row has a dark gradient behind it for contrast, hides while a dialogue line is typing out, and stays clear of the photo attribution.
- [~] **Banners from what's happening, not only typing.** Scene banners ("Sunset soon · Show sunset look · Stay") come from the time phase, weather changes, the place type and map actions (stepping in, arriving). Keywords typed in the chat stay as one extra source, not the main one. (Banners come from keywords, sunset (within 30 min) and weather turning to rain or snow. Arriving and stepping in change the scene directly instead of suggesting it.)
- [x] **Waiting (4.0b).** "Wait until…" offers dawn, morning, sunset and night from the Do row; the Sunset photo chip also offers "Wait until sunset". It advances the persistent story clock to the next local solar event (fixed local hours where solar times are unavailable), updates the time tint and chooses a matching scene photo already loaded. It records a traveller action such as "You wait as the light turns gold." with the pre-wait clock and scene checkpoint, so rewinding restores both. Waiting makes no AI or photo-search request; existing time chips still change only the photo (see 4.1). *Focused browser tests passed at 390×844 for choosing Wait from the Sunset chip, action log, scene label, clock, tint and zero model calls, and for rewinding to restore the prior clock and scene. Unit coverage checks the four solar targets and fallback hours.*
  - The traveller chooses a target; no clock or scene change happens just by opening the menu. It works offline and with Simple narration, uses no model or photo-search requests, and explains when no matching photo is already loaded.
  - The action is static with motion off. Both menus stay in the horizontally scrollable action/photo-chip rows on phones; triggers expose expanded state, Tab reaches the choices, and Escape closes and restores trigger focus. Reuses Do/Say, Chips and Story entry patterns.
  - Focused browser coverage: one Simple-mode test chooses sunset from the Sunset chip menu at 390×844 and checks the action log, scene label, clock, tint and zero model requests; another creates story stops, waits, rewinds, and checks the pre-wait scene and clock are restored.
- [x] **Test:** a browser test with no model set up that never focuses the chat box. It arrives at a place, picks a tag chip on the photo, steps in, sits down, walks to another place and steps in there. Check that the log has an entry for each action, the scene changed each time, and no network request went to a model endpoint. (`tests/gameplay.spec.mjs` "a chat-free session" completes this flow in Simple narration with no model requests.)

## 4.1 Scene control

Today `photos.ts` runs a Commons geosearch (8 files within 1 km, sorted by distance) and the nearest photo becomes the scene. The replacement keeps that as the last fallback.

### Finding photos

- [x] **Scene tag.** Describe a scene with a small tag from fixed lists: `setting` (outside, inside, rooftop or view, garden or courtyard, platform or hall), `subject` (the place type, such as café, museum or market), `time` (dawn, sunrise, day, sunset, dusk, night), `weather` (clear, rain, snow), `season` (spring, summer, autumn, winter) and `detail` (up to two place-specific words such as coffee, pastry, fountain, bench, from the vocabulary lists below). Every source in the table below produces this same tag, so photo search works the same way with or without the model. (Plus `pinned`, `placeId` and `custom`; see `docs/ARCHITECTURE.md`.)
- [x] **Sources, most explicit first.** The scene comes from the highest one that applies. *Structured model responses may include a validated fixed-list `sceneSuggestion`, scoped to the place that prompted it. It is offered only when an existing photo matches and never applies without the traveller's pick.*

  | Priority | Source | Example |
  |---|---|---|
  | 1 | The user picks a card, a chip on the photo or a search result, or locks a photo | Clicks "Inside the café" |
  | 2 | A Do action (4.0b) | "Step in" means inside; "Look around" means outside; "Sit down" at a café means terrace or window seat |
  | 3 | Keywords in what the user typed | "let's go inside", "sit on the terrace", "wait until dark" |
  | 4 | The model's scene tag | Used only if every value is in the fixed lists |
  | 5 | Facts | The place type (`Place.subcategory`), the clock (Map look's day phase), the weather (`weather.ts`) |
  | 6 | Today's behaviour | The nearest photo |

- [x] **Keyword lists.** A small fixed word list per tag value, in English first, stored in one file so more languages can be added. Match whole words or phrases in the user's latest message only. Examples: inside ← "inside", "enter", "step in", "go in"; night ← "tonight", "after dark", "at night"; terrace ← "terrace", "outside seat". (`SCENE_KEYWORDS` in `providers/sceneTags.ts`, whole-word matching.)
- [x] **Search chain.** For a tag, try in order and stop at the first that returns usable photos. *The Wikidata Commons category (including a returned interior/inside subcategory) is searched first. Here uses 500 m; Nearby widens 1 km → 2 km; Anywhere searches the resolved city. If no city metadata is available, it says "Wider area" and uses 15 km. The shared two-request budget includes category and keyword searches; no result keeps the current photo.*
  1. **This place:** files in the place's Commons category (via its Wikidata id from `enrichment.ts`), including "Interior of …" subcategories when `setting` is inside.
  2. **Nearby with keywords:** Commons search with a location filter, for example `café interior nearcoord:500m,lat,lon`, using `generator=search` with `prop=imageinfo|coordinates` so one request returns usable images. Widen to 1 km, then 2 km.
  3. **Same kind of place in the city:** the same keywords without the location filter, limited to the city name.
  4. **Keep the current photo.** Never swap to an unrelated photo just to change something.
- [x] **Check results instead of trusting search.** A quick test (November 2026) found only 7 hits for "café interior" within 1 km of Hôtel de Ville, and "night" near the same spot returned mostly daytime photos. So:
  - Score each result by keyword matches in its title and description.
  - For `time`, check the photo's capture time (`DateTimeOriginal` in `extmetadata`) where available. Night means a local hour from 20:00 to 05:00.
  - Drop files that aren't JPEG, PNG or WebP, files under 800px wide, and maps or diagrams (titles containing "map", "plan" or "diagram").
- [x] **Cache by place and tag,** alongside the existing photo cache and with the same expiry, so going back to "Inside" is instant and works offline. (The broad batch is cached per place and each keyword search per place, words and area.)

### Scene panel (UI)

- [x] **Scene label.** Replace the static "Scene 03" tag in the dialogue heading (`.scene-tag` in `DialogueBox.tsx`) with a button that summarises the scene, for example "Scene 03 · Outside · Night". Clicking it opens and closes the Scene panel (`aria-expanded`). A lock icon appears in the label when the scene is locked. "Scene label" always means this button; "chips" always means the tag chips. See mockup `07-scene-control.html`.
- [x] **Scene panel layout.** A panel in the same style as the Conversations and Log panels, from top to bottom:
  1. **Current photo:** a thumbnail with its title, distance ("Taken 240 m away") and attribution.
  2. **Tag chips:** up to 6 chips plus "More" (see "Tag chips" below).
  3. **Suggestions:** 3–5 cards (see the next item). The cards follow the chips that are selected.
  4. **Describe a scene:** a search field (see below).
  5. **Controls:** Another photo, Not this one, Lock scene, and the "Scene changes" choice.
- [x] **Suggestion cards.** Each card shows a real thumbnail, a short label ("Inside the café", "Terrace at dusk", "The square at night", "Back outside") and a small source line, so the user can see why it's offered. *A validated model scene suggestion is shown as "Companion suggests" only when an already-loaded photo matches; its source line uses the active companion's color. The focused browser test confirms the color treatment and that the traveller still chooses the card.*
  - "Nearby" (from place facts)
  - "From your message" (keyword match)
  - "Often photographed here" (from the photos' Commons categories)
  - "{Companion} suggests" (model tag, in the companion's colour from section 3.2)
  - "Fits the weather" or "Fits the time"
  
  Only show a card when a usable photo already exists for it: fetch the photos first and render the card after. Never show a card that leads to "no photos found". Fetching follows the request budget in 4.4 (one broad fetch, then at most 2 targeted searches per scene change). When offline, only suggest scenes that are already cached.
- [x] **Suggestion vocabulary per place type.** Each place type lists its settings and details. For example:

  | Place type | Settings | Details |
  |---|---|---|
  | café | inside, terrace | coffee, pastry, counter, window seat |
  | restaurant | inside, terrace | dish, dining room, kitchen |
  | bar | inside, terrace | drinks, bar counter |
  | museum | inside, entrance | gallery, hall, sculpture |
  | church | inside, square outside | nave, stained glass, organ |
  | park | path, lawn | fountain, bench, trees, pond |
  | station | platform, hall | trains, departures board |
  | market | stalls, inside | produce, flowers |
  | any place | street, view | – |

  Every place also gets the time chips (sunrise, sunset, night), weather chips (rain, snow) and season chips. Keep the lists in one file next to the keyword lists.
- [x] **Tag chips.** A row of chips that refine the scene, in the Scene panel and (the top 3–4) on the photo itself (see 4.0b). Example at a café: *Interior · Terrace · Coffee · Pastry · Night*. Example in a park: *Sunrise · Sunset · Fountain · Path · Autumn*. *Context, vocabulary, category, message and validated model chips have counts and follow the source order; selected-chip searches keep old cards dimmed and show a spinner. Model-suggested chips use the companion-colored dot, including when a suggestion duplicates a place-vocabulary chip; unit and browser tests cover the marker.*
  - **Where chips come from**, without the model:
    1. **Context:** the current time phase and weather. Sunset is offered first at dusk, Rain when it's raining.
    2. **The place type's vocabulary** (the table above).
    3. **The photos themselves:** Commons categories of the photos found near the place. If 3 or more photos share a category such as "Fountains in …", offer the matching detail word (*Fountain*). Map category words to vocabulary words with a small lookup table; categories that don't match a vocabulary word are ignored.
    4. **The model, if on:** up to 2 chips from the fixed lists, shown with a small dot in the companion's colour.
  - **Only useful chips.** Show a chip only if at least one usable photo matches it, with the count ("Sunset · 4"). Don't show greyed-out chips; a chip with no results is simply not shown. Counts are worked out locally from the broad fetch described in 4.4, so showing chips costs no extra requests.
  - **Order and limit.** Context first, then the place vocabulary, then words from photos, then the model's chips. Show at most 6; "More" shows the rest in the panel.
  - **Combining.** Chips of different kinds combine: *Interior + Night* searches for both. Within one kind (time, weather, season, setting), picking a chip replaces the other one: *Sunrise* replaces *Sunset*. Up to two detail chips can be picked at once. Selected chips are lime with a check icon, not only a colour change.
  - **Updating.** Picking a chip reruns the search. Cards cross-fade to the new results within about a second (instant with motion off), and the counts on the other chips update. While loading, keep the previous cards visible and dimmed, with a small spinner in the chip that was picked.
  - **Choosing.** Picking a chip only refines the cards; the photo changes when the user picks a card. Exception: a chip on the photo itself (4.0b) switches straight to its best photo, because that row is meant for one-click changes.
  - **Keyboard and screen readers.** Chips are toggle buttons (`aria-pressed`) named with the count, such as "Sunset, 4 photos". The result count change is announced politely ("6 scenes").
- [x] **Time chips change the photo only.** Picking *Sunset* at noon shows a sunset photo, and the scene label says "Sunset look". The story clock, the time-of-day tint and the narration's sense of time don't change. Moving the clock is the separate "Wait until…" action in 4.0b (later batch).
- [x] **Describe a scene.** A text field with a placeholder like "e.g. rooftop view, rainy street". As the user types, suggest matching tag words from the lists. On submit, run the search chain with the typed words as keywords and show up to 12 results in a grid. Choosing one sets it as the scene and locks it. Free text that matches no list words is still searched as plain keywords, but then the scene label says "Custom: {words}".
- [~] **Scope.** A segmented control above the results: "Here" (≤500 m), "Nearby" (≤2 km) or "Anywhere in {city}". Photos from beyond 500 m show "Similar place, not this one" on the photo label. *City comes from geocoder address data or tile/OSM address tags; when unavailable the option truthfully remains "Wider area" (15 km).*
- [x] **Another photo.** Shows the next result for the same tag, cycling back to the first.
- [x] **Not this one.** Hides that file for this place from now on, and shows the next result. Store the hidden file ids per place id on the device, capped at 200 entries. Include an "Undo" in a short notice ("Hidden for this place · Undo"). (200 hidden photos across all places, oldest dropped first.)
- [x] **Lock scene.** While locked, nothing changes the photo automatically: not keywords, not the model, not the clock. Moving to a new place unlocks it, with a notice ("New place, scene unlocked"). Locking is also set automatically when the user picks a photo by hand.
- [x] **Scene changes.** A segmented control in the panel and in Settings: (In the Scene panel and in Settings.)
  - **Automatic:** sources 2–5 change the scene straight away.
  - **Ask me:** the default. Sources 3–5 show a suggestion banner over the photo instead of changing it, for example "Step inside? · Show inside · Stay here". The banner disappears after 12 s or on the next action, scene pick or message, whichever comes first. Actions (source 2) still change the scene, because the user asked for them.
  - **Only when I choose:** only sources 1 and 2 change the scene.
  
  Arriving at a new place always picks a fresh photo with the rules above, unless "Only when I choose" is set; then it picks the nearest photo, as today.
- [x] **Story state.** The current scene tag and photo id belong to the journey: save them with each checkpoint, so rewinding or switching timelines restores the scene that was showing. Hidden photos and the "Scene changes" choice are device settings, not story state.
- [x] **Transitions.** Changing the scene cross-fades the photo over 400ms (opacity only), or switches instantly with motion off. Keep the old photo visible until the new one has loaded, and if loading fails, keep the old one and show "Couldn't load that photo". *`SceneArt` keeps the outgoing photo on load failure, shows the specified notice, and the browser test checks both; motion-off CSS removes the transition.*
- [x] **Phone.** The Scene panel opens as a sheet that ends above the dialogue box, and the suggestion cards scroll horizontally. The scene label stays one line and drops the scene words first, keeping "Scene 03".
- [x] **Accessibility.** (Segmented controls use `SegmentedControl`: one tab stop, arrow keys, Home and End.)
  - Cards are buttons named with their label and source ("Inside the café, nearby").
  - Photos use their Commons description as alt text, falling back to the title.
  - The banner is announced politely (`aria-live="polite"`) and never steals focus.

## 4.2 Walk mode

The user walks the traveller freely along real streets. Places along the way show as hints the user can step into. There is no required destination.

### Turning it on and off

- [x] **Walk button.** Add a "Walk" button with a footsteps icon to the map header, next to the Layers button. When on, it shows a pressed state and the map shows a status pill: "Walking · WASD or arrows to move · E to step in · Esc to stop". The pill hides after 6 s and comes back while a key is held for the first time in each session. *The button, pressed state and pill are built. The pill lists W, Shift, A/D, S, E, Q and Esc, and comes back when a walk key is first held.*
- [x] **Starting point.** Walk mode starts at the traveller's current place, snapped to the nearest walkable street within 150 m. If none is within 150 m (or tiles aren't loaded), show "No walkable streets here yet. Zoom in or wait for the map to load."
- [x] **Zoom.** Turning walk mode on eases the map to zoom 17 (instantly with motion off). Zooming out below 15 pauses walking and shows "Zoom in to keep walking."
- [x] **Stopping.** Esc, the Walk button, or opening Settings stops walk mode. Typing in the chat box pauses movement while the box has focus. Stopping leaves the traveller where they are (see Position below). *Closing the map and choosing another place stop it too.*

### Controls

- [x] **Keyboard.** *W/↑, S/↓, A/D/←/→, Shift and Esc work; E steps into the focused hint and Q focuses the next hint. Arrow keys are left to controls that use them (radio groups, tabs, the resize handle).*

  | Key | Action |
  |---|---|
  | W / ↑ | Walk forward along the current street. Hold to keep walking; release to stop. |
  | S / ↓ | Turn around. |
  | A / ← and D / → | Choose the left or right branch at the next junction. At a junction, turn straight away. |
  | Shift (held) | Walk faster (2×). |
  | E | Interact with the focused hint (see below). |
  | Q | Focus the next hint. |
  | Esc | Close the hint card, or stop walk mode if no card is open. |

  Keys only act when walk mode is on and focus is not in an input, textarea, select or contenteditable element (the same check `DialogueBox` uses). Ignore keys pressed with Ctrl, Alt or Meta.
- [x] **Key conflicts to fix.** *Walk shortcuts are stopped during capture before Novel story navigation or typing completion sees them. Editable fields still receive normal text input, and movement pauses on focus. Focused Playwright tests passed for visual-novel story progress and the Novel typing animation.*
  - In Novel mode, `DialogueBox` uses the left and right arrow keys to step through the story. While walk mode is on, the arrows walk instead; story stepping stays on its buttons.
  - `DialogueBox` finishes the typing animation on any keypress. While walk mode is on, the walk keys must not do that.
- [x] **Junctions.** When a junction is within 30 m ahead, show small chevrons on the map for each branch, labelled with street names when known. The branch picked with A or D is highlighted in lime. With nothing picked, the traveller continues on the straightest branch. At a dead end, the traveller stops with a soft bump (a 4px nudge, none with motion off). *Chevrons with street-name labels; the branch picked with A or D turns lime. Arrows turn with the map when the follow camera rotates it. Browser test in Paris (named streets).*
- [~] **Phones and touch.** Tap anywhere on a street and the traveller walks there along the shortest path on the street graph (tap-to-walk works via a click/tap on the map). Tap a hint to walk to it and open its card. On phones the Walk button in the map header turns into a 44px "Stop" button while walking, replacing Esc. There's no on-screen joystick. Tapping the map while walking cancels the current walk and starts a new one. *At 390×844, street tap-to-walk, the 44px Stop control and tapping a hint to open its card pass browser coverage. Physical-phone and Safari/Firefox checks remain.*
- [x] **Mouse on desktop.** Tap-to-walk works with a click too, so walk mode is usable without the keyboard. *Clicking the map background walks there along the shortest route (`routeBetween`), starting walk mode if needed; a walk key takes over. Browser test added and run locally.*
- [~] **Speed.** The traveller moves at a walking pace with time compressed, so a 10-minute walk takes about 30 s (20×). Shift doubles it. Add a "Walking speed" choice in Settings: Stroll (10×), Normal (20×) and Brisk (40×). The story clock shown in the scene advances by real walking time (5 km/h). *Distance-based clock advancement is unit-tested and passed a focused browser test at the walking pace. The offset now shares journey/checkpoint state; the persistence change is pending browser validation with 4.0b Waiting.*

### Street graph

- [x] **Build the graph from the map tiles already loaded.** Read the `transportation` source layer with `querySourceFeatures`, querying each source layer as the place collection does. Include the OpenMapTiles classes `path` (footways, pedestrian streets, steps), `track`, `minor` (residential and living streets), `service`, `tertiary`, `secondary` and `primary`. Exclude `motorway`, `trunk`, `rail`, `transit` and `ferry`.
- [x] **Join segments.** Merge points that are within 0.5 m of each other into one junction, so streets connect across tile edges. Record each street's name and class for labels and narration. *Points join within 0.5 m, including across tile edges. Names come from the `transportation_name` layer (the `transportation` lines have none: checked on a real OpenFreeMap tile).*
- [x] **Bridges and tunnels.** Respect the `brunnel` property: a bridge only connects to streets at its ends, not to the street passing underneath.
- [~] **Update as the user walks.** Rebuild the nearby part of the graph when new tiles load. Run the build in an idle callback (or a web worker if it takes over 8 ms in tests) so movement stays smooth. *Idle rebuilds are coalesced, driven by vector-tile content events, and skipped when the loaded tile signature is unchanged; street-name matching now uses a spatial index. A browser test passed for skipping unchanged-tile rebuilds. Build time/count remain exposed as `data-walk-build-ms` and `data-walk-build-count`; new-tile rebuilds and the 8 ms worker threshold remain unverified.*
- [~] **Offline.** In a cached zone, the graph builds from cached tiles. Outside it with no network, walking stops at the zone edge with "End of your offline map." *The graph builds from loaded (cached or online) tiles. The walker now uses the ready cached-zone bounds (or local archive bounds), and stops with `OFFLINE_ZONE_MESSAGE` when the traveller steps outside while offline (`mapWalk.ts` tick). Unit coverage checks `withinZone`; browser coverage verifies the zone-boundary stop while offline. Loading the street graph from genuinely cached tiles still needs integration verification.*
- [x] **Routing for tap-to-walk.** Run a shortest-path search on the local graph. Don't call the external router, so tapping is instant and works offline. *Shortest path on the local graph (`shortestPath`/`routeBetween`), no external router. Unit test added.*

### Camera and traveller

- [x] **Follow camera.** With 3D buildings on and motion on, the camera stays behind the traveller, tilted 55° and turned to the walking direction. Changes in direction ease over 300ms. With motion off, the camera stays flat and north-up, and recentres in one step when the traveller gets within 20% of the map edge. *`followCamera` in `components/mapWalk.ts`; browser tests for the 55° tilt and turn, and flat north-up with motion off, run locally.*
- [~] **Traveller marker.** Use the marker chosen in section 3.1. The direction arrow turns with the walking direction. Move the marker with `requestAnimationFrame` and transforms only, aiming for 60 fps. *MapLibre still moves the marker each walk frame; bearing styles only change when the heading changes, and coordinate diagnostics are throttled to 10 Hz. Frame rate was not measured.*
- [x] **Companion.** If "Walking beside" is on (section 3.2), the companion token follows about 150ms behind, on the same street. *The 150 ms lag is a unit test (`trailPointAt`); the browser test checks the companion walks along and ends up beside the traveller.*
- [x] **Walked path.** Draw the path walked so far with the route style from section 3.3, and add it to Walked roads (3.4) when it's saved. *Unfinished geometry is persisted with the journey/checkpoints, resumes after reload and continues on the next walk; Step in promotes it to a routed leg. A focused browser test checks persistence and the Walked roads overlay.*

### Hints

- [x] **What becomes a hint.** Places within 40 m of the traveller ahead or to either side, from the loaded places and the local place index. Saved "Want to go" places get a gold outline and appear from 80 m. Places already visited get a small tick. Show at most 5 hints at once, closest first. *`selectHints()` in `src/providers/hints.ts`, unit-tested.*
- [~] **How hints look.** A small bubble with the place's icon and name, attached to the place. Only the focused hint (the closest, or the one picked with Q) shows the key prompt: "Café Marlette · E to step in". On touch devices the prompt says "Tap to step in". Hints fade in over 150ms (opacity only). *Hint bubbles render through MapLibre markers; Q selection updates the visible prompt and focused-hint collision priority. Desktop browser assertions passed for Q focus and non-overlap; touch prompt/activation remains unverified.*
- [x] **Hints beyond the screen.** "Want to go" places off-screen within 1 km show as small arrows at the map edge pointing toward them, with name and distance: "Musée Picasso · 450 m". Clicking an arrow turns the traveller toward it and shows the route as a faint dashed line, without walking. *Browser coverage passes for arrow visibility, labels, overlap, preview rendering and no movement beyond map-snapping tolerance.*
- [~] **Hint card.** E (or a tap) opens a small card (sizes and placement in 4.4) with: name, type and opening hours (from the place data), and the buttons below. Focus moves to the first button. Esc or walking on closes it. *Desktop E/Esc actions and phone touch activation pass browser coverage; at 390×844 the docked card stays clear of the traveller. Physical-phone and Safari/Firefox checks remain.*
  - **Step in:** records a visit (see below), sets the scene to inside with the scene rules in 4.1, and pauses walking. Pressing W again steps back out (scene: outside). *[x] Step-in and step-out scene/actions, plus the recorded walked geometry, passed the focused browser flow.*
  - **Look around:** sets the scene to outside at this place without recording a visit.
  - **Ask {companion}:** sends "Tell me about {place}" to the chat. Hidden in Simple narration.
  - **Want to go:** toggles the saved place.
- [x] **Visits and journey legs.** Stepping into a place records a journey leg from the last visited place, using the path actually walked as its geometry, so the Journal's "Journey so far" and Walked roads stay correct. A walk that ends without stepping in anywhere is kept as the start of the next leg. *A leg is marked routed only when it has a multi-point walked geometry. Browser coverage passed for the walked geometry, Step in, and Step out.*
- [x] **Position.** Save the traveller's position between places on the journey (`position?: { coordinates, bearing, streetName }`, with each checkpoint), so reloading or rewinding restores where they were standing. *Saved when walking stops; after a reload the traveller stands there and walking resumes from there (browser test). Position survives journey serialization (`parseTimeline`, `normalizeTimeline`, `parseJourneyJson` keep it), so rewinding to a checkpoint restores it in code too; covered by a unit test and a browser rewind test.*

### Narration while walking

- [~] **Events.** Narration is triggered only by events, never by each step. *Neighbourhood events use the nearest named neighbourhood label in loaded vector tiles; unit coverage passes. No real-tile browser test verifies crossing a neighbourhood boundary yet.*
  - the first time a hint appears for a place in this journey;
  - entering a new neighbourhood (the nearest neighbourhood label in the tiles changes);
  - reaching a landmark (a place with a Wikipedia article within 60 m);
  - weather changes (from `weather.ts`);
  - stepping in or out. *Hint first seen, landmark, weather and step in/out are built (`walkNarrationEvents`, `useWalkNarration`). Nearest loaded `place`-layer neighbourhood labels now trigger a template on change, with unit coverage; a browser transition test is still needed.*
- [x] **Template lines first.** Each event gets an immediate line built from data, for example:
  - "On your left: Café Marlette · café · open until 22:00"
  - "You're now in Le Marais."
  - "Ahead: Hôtel de Ville. {first sentence of the Wikipedia summary}"
- [x] **The model rewrites, if available.** With AI narration, the template line is sent to the model to be retold in the companion's voice. The rewrite replaces the template in place when it arrives (cross-fade, instant with motion off). If it fails, is slow (over 8 s) or the user has walked on to another event, the template stays. *`narration` action type added to `JourneyActionType`; `useWalkNarration` sends templates to the model via `chat.performAction` and replaces the line when the reply arrives; 8 s timeout keeps the template if the rewrite is slow or the user walks on.*
- [x] **Pacing.** At most one narration line every 20 s of walking. Newer events replace waiting ones, so the narration never falls behind. A narration line never moves focus.
- [x] **Screen readers.** Announce street name changes, new hints and narration through a polite live region, at most once every 5 s.

## 4.3 Docs, tests and review

- [x] Update `docs/PRODUCT.md` (scene control, walk mode, narration setting) and `docs/ARCHITECTURE.md` (scene tag, search chain, street graph, position on the journey). Record the "nothing depends on the model" rule and the street graph source in `docs/DECISIONS.md`.
- [x] Unit tests: deterministic providers and journey serialization are covered; all 145 unit tests pass.
  - keyword matching and the source priority order;
  - chip building: vocabulary, Commons-category mapping, ordering, the 6-chip limit and combining rules;
  - which Do actions are offered for each place type and scene;
  - photo scoring and filtering, including the capture-time check;
  - joining street segments, bridges and shortest paths on a small hand-made graph;
  - hint selection and narration pacing.
- [~] Browser tests with mocked Commons and no external router usage: journey path persistence/Walked roads and edge-arrow route preview pass serially; the full no-chat journey and offline boundary now pass; items below remain incomplete.
  - picking a suggestion, Describe a scene, Lock, Not this one with Undo, each "Scene changes" choice;
  - tag chips: only chips with results are shown, counts update, chips of the same kind replace each other, and a time chip leaves the story clock and tint unchanged;
  - the Do and Say rows: Do actions work while the model is replying and add log entries; Say actions are hidden in Simple narration;
  - the no-chat session from 4.0b;
  - walking with keys and with clicks, junction choice, hints and E to step in, the recorded leg, Esc;
  - the Novel mode arrow keys and the typing animation while walk mode is on;
  - Simple narration making no model calls.
- [ ] Screenshots for each PR: desktop and phone, walking with 3D on and off, a hint card, the Scene panel with suggestions, and motion off.
- [ ] Check on one real phone and in Safari and Firefox before marking each part done.

### Test timing (low priority)

Some browser tests depend on how fast the machine runs. One example is the map close animation test fixed in this PR: it tried to catch a 220 ms animation while it was playing. This isn't urgent and shouldn't block feature work. Pick it up when the suite gets flaky again, or when a PR is already touching these tests.

- [ ] **Motion off by default in tests.** Make the shared `resetBrowser` helper in `tests/app.spec.mjs` set motion to Off. Only the tests that are about animation turn it on.
- [ ] **Check the result, not the animation while it plays.** Change the 4 `animationName` checks to state checks: the panel's `aria-hidden`, its open or closing class, and that it's removed afterwards. Where a test must confirm which animation is attached, check it with animations paused or by reading the CSS rule.
- [ ] **Replace fixed waits.** Change the 4 `waitForTimeout` calls to waits for a specific state, or to Playwright's fake clock (`page.clock.install()` and `fastForward`).
- [ ] **Layout tolerance.** Allow a small margin (2 px) in the "do not overlap" layout checks. "Opening hero, dialogue, and mobile dock do not overlap" fails by 1.6 px on machines with different fonts.
- [ ] **New timers.** Where it's easy, keep timing rules in plain functions that take the current time as an argument, as `recordJourneyAction` does for the 30 s merge. Examples are the banner timeout and limits, narration pacing, the status pill and street photo refreshes. They can then be unit-tested without waiting. Browser tests for them use the fake clock rather than real waits.

## 4.4 Decisions, component specs and build order

These settle questions the sections above leave open. If anything above disagrees with this section, this section wins. The mockups `mockups/07-scene-control.html` and `mockups/08-walk-mode.html` show the layout; if a mockup and this file disagree, this file wins.

### Decisions

- [x] **Photo request budget.** Each scene change makes one broad fetch: a Commons geosearch (1 km, up to 50 files) with `prop=imageinfo|coordinates|categories` and `iiprop=url|extmetadata|mime`. Chip counts, card choices and filtering are all worked out locally from that batch. A targeted keyword search (the search chain in 4.1) runs only when the picked chips leave fewer than 3 usable photos, at most 2 per scene change. Cache the broad batch per place, the same as the photo cache today.
- [x] **The scene between places.** While walking, the traveller usually isn't at a place.
  - The scene shows a street photo: the nearest usable photo within 300 m of the traveller, taken from the same broad fetch, centred on the traveller.
  - It refreshes when the street name changes or after 150 m of walking, but at most once every 30 s. It changes automatically, because walking is the user's own action, unless the scene is locked.
  - The scene title at the top reads "Walking" with the street name. The scene label reads "Scene 04 · Street".
  - The Place panel shows the focused hint's place, or "Walking on {street}" if there's no hint.
- [x] **Which Do actions appear where.** (`providers/journeyActions.ts` for the buttons, `tagsForAction` in `providers/sceneTags.ts` for what each one shows.)

  | Place type | Step in | Sit down shows | Look around |
  |---|---|---|---|
  | café, restaurant, bar | yes | terrace, or window seat if there are no terrace photos | yes |
  | museum, gallery, library, theatre, cinema | yes | not offered | yes |
  | church, mosque, temple, synagogue | yes | not offered | yes |
  | shop, covered market, station, mall | yes | not offered | yes |
  | park, garden, square, fountain | no | bench, lawn or rim (detail chip if there are photos, otherwise the outside photo) | yes |
  | monument, viewpoint, bridge, street | no | not offered | yes |

  - Step out replaces Step in while inside. Stand up replaces Sit down while sitting.
  - Walk is always shown while the map is available.
  - Place types come from `Place.category` and `Place.subcategory`. Unknown types get Look around and Walk only.
- [x] **How action entries reach the model.** Action entries are a new `ChatEntry` role, `'action'`, next to the existing `'event'` role that arrivals already use (`src/types/domain.ts`). They are not user messages. Unlike `event` entries, which are never sent to the model, actions are sent. With AI narration: (`src/providers/context.ts` sends `[Action] …`; replies queue in `useChat.performAction`.)
  - They go into the conversation as short user-side notes, `[Action] You step into Café Marlette.`, so the model knows what happened.
  - Step in, Step out, Sit down, Look around and Wait each ask the companion for a reply. Walk and stand up don't.
  - If a reply is already in progress, new actions are added to the next request instead of starting another.
  - In Simple narration, nothing is sent.
- [x] **Lock and banners.** While the scene is locked, no banners appear. Picks the user makes (a card, a chip on the photo, a search result) still work and keep the scene locked. Moving to a new place unlocks it, as before.
- [x] **Banner timing.** One banner at a time, at most one every 2 minutes, never during a typing animation. It disappears after 12 s, or on the next action, scene pick or message. It's hidden while the Scene panel is open, because the panel shows the same suggestion as a card.
- [x] **Sunrise and sunset times.** Work out sunrise and sunset from the date and the place's coordinates with a standard solar formula (the NOAA approximation, no network). "Sunset soon" means within 30 minutes before sunset. (`solarTimes` and `dayPhaseFor` in `providers/mapLook.ts`, compared in UTC; `usePlacePhase` feeds the time tint and the scene.)
  - Map look's day phase (`dayPhase` in `providers/mapLook.ts`) switches from fixed hours to these times: dawn is from 30 minutes before sunrise to 1 hour after, and dusk is from 1 hour before sunset to 30 minutes after. This way the time tint and the time chips always agree.
  - Polar day and night fall back to the fixed hours.
- [x] **Walk mode on desktop and tablet.** The map panel stays at its current size; walk mode doesn't resize it, and the expand button still works. From 521px to 1100px, the dialogue box stays beside the map while walking, instead of going full width under it. *Already done via CSS: `story-map-open` sets `--left-inset` so the dialogue panel sits beside the map at every width 521px–1100px (base rule plus the 521–1100px and 1101–1280px media queries); walk mode adds no layout state, so nothing goes full-width under the map. Full-width-under-map only at ≤520px (phones, item 290). Confirmed by CSS review only — not browser-tested here (no Playwright in this env).*
- [~] **Walk mode on phones (≤520px).** *At 390×844, browser coverage checks the collapsed line/actions, hidden composer, expand-to-pause, collapse-to-resume and Ask opening the composer. Physical-phone and Safari/Firefox checks remain.*
  - The map panel runs from below the header (96px) to above a collapsed dialogue box (236px from the bottom).
  - The collapsed box shows only the latest line (one line, ellipsis) and the action row. The free-text bar is hidden; "Ask {companion}" opens it.
  - Tapping the collapsed line expands the dialogue box and pauses walking. Collapsing it again resumes walking.
- [~] **The hint card never covers the traveller.** Above 1100px it floats next to its hint; at 1100px and below it docks to the map bottom (10px inset) and the map pans so the traveller stays at least 24px above the card. *Small-screen placement and ≥24px clearance pass browser coverage at 390×844; physical-phone and Safari/Firefox checks remain.*
- [x] **Hints and edge arrows don't overlap.** Hint bubbles use collision avoidance: a bubble that would overlap another, or an edge arrow, is hidden, unless it's the focused hint. The focused hint is always shown. *`resolveCollisions()` is unit-tested; the hint browser flow passed its overlay overlap assertion, including Q focus priority.*

### Component specs

All sizes are CSS pixels. Colours use the existing tokens: lime `#c5e3a4` / `#d5ef9a`, muted lime `#9cbd83`, amber `#e3c48a`, hairline `rgba(150,180,155,.26)`. Font sizes use the app's existing sans, serif and mono stacks. Every element follows the motion rules in 4.0.

| Component | Where | Size and look | Behaviour |
|---|---|---|---|
| Scene label | Dialogue heading, right, replacing "Scene 03" | 28px tall, 10px mono uppercase, 8px radius, hairline border; lime border while the panel is open | Toggles the Scene panel; lock icon when locked |
| Scene panel | Right panel slot (where Place and Journal open) | 340px wide; above 1100px from 84px below the top to 22px above the bottom; at 1100px and below, height-limited to stay above the dialogue box | Scrolls inside; the "Hidden · Undo" notice is a row fixed at the bottom of the panel, not floating over content |
| Tag chip (panel) | Scene panel, "Refine" | 32px tall pill, 12px text, 10px mono count; selected: lime fill, dark text and a check icon | Toggle button; up to 6 plus "More" |
| Tag chip (on photo) | 10px above the speaker nameplate, left-aligned with the dialogue box | 30px tall pill, dark glass background with blur, white 12px text with shadow | Hidden while the Scene panel is open, while a line is typing out, and in walk mode on phones |
| Suggestion card | Scene panel | 2 columns, 8px gap; 4:3 thumbnail; 13px serif label; 9px mono source line | Whole card is one button; on phones the cards scroll sideways, 46% wide |
| Describe a scene | Scene panel | Search field 36px tall; a three-way segmented control under it, 30px | Enter runs the search |
| Banner | Centred under the scene title, 84px from the top (96px on phones, full width minus 14px each side) | 40px tall pill, max 460px wide, amber border; amber primary button, plain secondary | See "Banner timing" |
| Do button | Action row, left group | 36px tall, 12px text, icon first, lime outline on a light lime fill; stronger fill while active (sitting, walking) | Never disabled while the model replies |
| Say button | Action row, right group after a 1px divider | 36px tall, neutral hairline border | Hidden in Simple narration |
| Action entry | Dialogue box and Log, above the companion's line | Italic serif, 15px, faint colour, starts with "— ", no speaker | — |
| Walk button | Map header, left of the Layers button | 30px tall (44px on phones); shows "Walking" with a label while on; on phones shows "Stop" with a stop icon and a red-brown border | Toggles walk mode |
| Status pill | Top centre of the map, 10px from the top | 32px tall, dark glass; key caps 18px | Hides after 6 s; on phones says "Walking · tap a street to walk there" |
| Traveller (walking) | Map | 26px; direction arrow rotates with the bearing | Moved with transforms only |
| Companion token | Map, about 12px behind the traveller | 26px circle, 2px border in the companion colour, initial or sprite crop | Follows 150ms behind |
| Junction chevrons | Map, at the junction | 32px circle with an arrow per branch; the picked branch in lime, 3px stroke; street name label next to it in a small dark tag | Shown when a junction is within 30 m |
| Hint bubble | Map, anchored above the place | 28px tall pill, icon plus name, 11px; focused: lime border plus the key prompt; Want to go: amber border | Max 5; collision rules above |
| Edge arrow | Map edge, 8px inset | At least 44px tall; name and distance; amber border with an arrowhead pointing outwards | Clicking turns the traveller toward the place |
| Hint card | Next to the hint, or docked (see above) | 240px wide when floating; 15px serif name, 10px mono details; 36px buttons in the order Step in, Look around, Ask {companion}, Want to go (icon button) | Focus moves to Step in; Esc or walking on closes it |

### Build order

#15 (themed map settings, sections 3.1–3.4) is merged, so walk mode can reuse its traveller marker, companion token, route style and walked roads.

The work is split into two PRs, each with one commit per section so it can be reviewed commit by commit.

1. **PR #16: plan, play without the chat, and scene control.** This PR. It holds the plan and mockups, then:
   - **A, play without the chat** (done in `47e0d50`): the Narration setting, the Do and Say rows, the Do action table, action entries (`role: 'action'`) and how they reach the model.
   - **B, scene control** (done): the scene tag, broad fetch and request budget, keyword lists and vocabulary, tag chips (panel and photo), cards, the Scene panel and scene label, Describe a scene stub, Another photo, Not this one with Undo, Lock, Scene changes, banners, and the solar times change to `dayPhase`. Finishes the no-chat browser test from 4.0b here.
2. **Walk mode PR, from `main` after #16 merges:**
   - **C, movement:** the street graph, keys and tap-to-walk, the follow camera, the walking traveller and companion, the walked path, position on the journey, and the street scene between places. The Walk button switches from opening the map to starting walk mode.
   - **D, hints:** hint bubbles, edge arrows, the hint card, visits recorded as legs, event narration and pacing, and the screen reader announcements.

**E, waiting** ("Wait until…" and moving the story clock) goes into whichever PR is open when it's built, or a small PR of its own.

Each PR updates the docs and adds its tests and screenshots as listed in 4.3, and ticks its boxes in this file.
