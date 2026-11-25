# Gameplay: scene control and walk mode

This is section 4 of the plan. It is kept in its own file while section 3 (themed map settings, PR #15) is being implemented, because that PR edits the end of `TODO.md`. Fold it into `TODO.md` as section 4 once #15 is merged.

Two features make the app feel more like a game:

- **Scene control:** the user steers what the scene shows (outside, inside, night, a terrace) through suggestions instead of getting the nearest photo.
- **Walk mode:** the user walks the traveller freely along real streets with WASD or by tapping, with hints on the map for places to step into.

Both work without the chat: actions and scene picks move the story forward on their own (4.0b).

## 4.0 Rules for both features

- [ ] **Nothing depends on the model.** Every feature has a rule-based version built from map data, place facts, the clock, the weather and what the user does. If a model is configured, it adds wording and suggestions on top, but a slow, failed or missing reply never blocks or changes what the user can do.
- [ ] **The user decides, the story follows.** Whatever scene the user picks is sent to the model as context (`[Scene: inside, café, night]`), so the narration matches the photo. The model never overrides a scene the user chose.
- [ ] **Narration setting.** Add "Narration" to Settings with two choices: "AI" (the default when a model is set up) and "Simple" (templates and rules only, even when a model is set up). Help text: "Simple uses map data only. No AI calls, works offline."
- [ ] **Honesty.** Photos keep the "Illustrative · not a live view" label and their attribution. When a photo is from somewhere else, say so (see 4.1).
- [ ] **Motion.** Everything follows the motion setting (On/Auto/Off), as in Map look. With motion off, nothing slides or fades, but walking still works.
- [ ] **Offline.** Both features work in a cached offline zone using cached tiles, the local place index and cached photos. When something needs the network, say so in a notice rather than failing silently.
- [ ] **Tests.** The rule-based paths are deterministic, so browser tests can cover them without mocking model replies.

## 4.0b Play without the chat

The chat is for talking to the companion, not the way to move through the journey. A whole session with the model off and the chat box never used must be possible and still feel like a story.

- [ ] **Split actions into "do" and "say".** Replace today's quick buttons under the dialogue ("Look around", "Ask a local", "Walk somewhere else" in `DialogueBox.tsx`, which all send chat messages and are disabled while the model replies) with two groups:
  - **Do** actions run straight away, by rules, and are never disabled while the model is replying:
    - Step in or Step out (at a place that can be entered);
    - Look around (an outside scene at this place);
    - Sit down (at cafés, parks, benches and squares);
    - Walk (turns on walk mode, see 4.2);
    - Wait until… (later batch; see "Waiting" below).
  - **Say** actions go to the companion: "Ask {companion}" and "Ask a local". They are hidden in Simple narration and when no model is set up.
  - Show the two groups in one row, with Do on the left and Say on the right, separated by a thin divider. Each group has a small label for screen readers ("Actions", "Talk"). Only show Do actions that make sense for the current place and scene; for example, Step in only where the place type can be entered, and Step out only when inside.
  - On phones, the row scrolls horizontally, with Do actions first.
- [ ] **Choices become story entries.** Each Do action and each scene pick adds a line to the story log straight away, built from a template:
  - "You step into Café Marlette."
  - "You sit by the Medici Fountain."
  - "You look around the square."
  
  Mark these entries as the traveller's own actions (not a companion reply), in the narration style, without a speaker name. With AI narration, the companion's reply follows as a separate entry; the action entry exists without it. Action entries are saved with checkpoints, so rewinding and timelines include them. Repeating the same action within 30 s replaces the last entry instead of adding another.
- [ ] **Chips on the scene.** Show the top 3–4 scene tag chips (see 4.1) as a thin row along the bottom edge of the photo, so changing the scene takes one click. A "More" chip opens the Scene panel. The row has a dark gradient behind it for contrast, hides while a dialogue line is typing out, and stays clear of the photo attribution.
- [ ] **Banners from what's happening, not only typing.** Scene banners ("Sunset soon · Show sunset look · Stay") come from the time phase, weather changes, the place type and map actions (stepping in, arriving). Keywords typed in the chat stay as one extra source, not the main one.
- [ ] **Waiting (later batch).** "Wait until sunset" (and dawn, night, morning) is a Do action that moves the story clock forward. The time tint and the scene follow, and the log adds "You wait as the light turns gold." It's offered from the *Sunset* chip's menu and the Do row. Rewinding undoes it. Until this ships, time chips change the photo only (see 4.1).
- [ ] **Test:** a browser test with no model set up that never focuses the chat box. It arrives at a place, picks a scene chip, steps in, sits down, walks to another place and steps in there. Check that the log has an entry for each action, the scene changed each time, and no network request went to a model endpoint.

## 4.1 Scene control

Today `photos.ts` runs a Commons geosearch (8 files within 1 km, sorted by distance) and the nearest photo becomes the scene. The replacement keeps that as the last fallback.

### Finding photos

- [ ] **Scene tag.** Describe a scene with a small tag from fixed lists: `setting` (outside, inside, rooftop or view, garden or courtyard, platform or hall), `subject` (the place type, such as café, museum or market), `time` (dawn, sunrise, day, sunset, dusk, night), `weather` (clear, rain, snow), `season` (spring, summer, autumn, winter) and `detail` (up to two place-specific words such as coffee, pastry, fountain, bench, from the vocabulary lists below). Every source in the table below produces this same tag, so photo search works the same way with or without the model.
- [ ] **Sources, most explicit first.** The scene comes from the highest one that applies:

  | Priority | Source | Example |
  |---|---|---|
  | 1 | The user picks a card, a chip on the photo or a search result, or locks a photo | Clicks "Inside the café" |
  | 2 | A Do action (4.0b) | "Step in" means inside; "Look around" means outside; "Sit down" at a café means terrace or window seat |
  | 3 | Keywords in what the user typed | "let's go inside", "sit on the terrace", "wait until dark" |
  | 4 | The model's scene tag | Used only if every value is in the fixed lists |
  | 5 | Facts | The place type (`Place.subcategory`), the clock (Map look's day phase), the weather (`weather.ts`) |
  | 6 | Today's behaviour | The nearest photo |

- [ ] **Keyword lists.** A small fixed word list per tag value, in English first, stored in one file so more languages can be added. Match whole words or phrases in the user's latest message only. Examples: inside ← "inside", "enter", "step in", "go in"; night ← "tonight", "after dark", "at night"; terrace ← "terrace", "outside seat".
- [ ] **Search chain.** For a tag, try in order and stop at the first that returns usable photos:
  1. **This place:** files in the place's Commons category (via its Wikidata id from `enrichment.ts`), including "Interior of …" subcategories when `setting` is inside.
  2. **Nearby with keywords:** Commons search with a location filter, for example `café interior nearcoord:500m,lat,lon`, using `generator=search` with `prop=imageinfo|coordinates` so one request returns usable images. Widen to 1 km, then 2 km.
  3. **Same kind of place in the city:** the same keywords without the location filter, limited to the city name.
  4. **Keep the current photo.** Never swap to an unrelated photo just to change something.
- [ ] **Check results instead of trusting search.** A quick test (November 2026) found only 7 hits for "café interior" within 1 km of Hôtel de Ville, and "night" near the same spot returned mostly daytime photos. So:
  - Score each result by keyword matches in its title and description.
  - For `time`, check the photo's capture time (`DateTimeOriginal` in `extmetadata`) where available. Night means a local hour from 20:00 to 05:00.
  - Drop files that aren't JPEG, PNG or WebP, files under 800px wide, and maps or diagrams (titles containing "map", "plan" or "diagram").
- [ ] **Cache by place and tag,** alongside the existing photo cache and with the same expiry, so going back to "Inside" is instant and works offline.

### Scene panel (UI)

- [ ] **Scene chip.** Add a small chip in the scene area, next to the existing Scene / Conversations / Log buttons. It summarises the current scene in words, for example "Outside · Hôtel de Ville · Night". Clicking it opens the Scene panel. A lock icon appears on the chip when the scene is locked.
- [ ] **Scene panel layout.** A panel in the same style as the Conversations and Log panels, from top to bottom:
  1. **Current photo:** a thumbnail with its title, distance ("Taken 240 m away") and attribution.
  2. **Tag chips:** up to 6 chips plus "More" (see "Tag chips" below).
  3. **Suggestions:** 3–5 cards (see the next item). The cards follow the chips that are selected.
  4. **Describe a scene:** a search field (see below).
  5. **Controls:** Another photo, Not this one, Lock scene, and the "Scene changes" choice.
- [ ] **Suggestion cards.** Each card shows a real thumbnail, a short label ("Inside the café", "Terrace at dusk", "The square at night", "Back outside") and a small source line, so the user can see why it's offered:
  - "Nearby" (from place facts)
  - "From your message" (keyword match)
  - "Often photographed here" (from the photos' Commons categories)
  - "{Companion} suggests" (model tag, in the companion's colour from section 3.2)
  - "Fits the weather" or "Fits the time"
  
  Only show a card when a usable photo already exists for it: fetch the photos first and render the card after. Never show a card that leads to "no photos found". Limit fetching to 3 searches per scene change, and when offline only suggest scenes that are already cached.
- [ ] **Suggestion vocabulary per place type.** Each place type lists its settings and details. For example:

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
- [ ] **Tag chips.** A row of chips that refine the scene, in the Scene panel and (the top 3–4) on the photo itself (see 4.0b). Example at a café: *Interior · Terrace · Coffee · Pastry · Night*. Example in a park: *Sunrise · Sunset · Fountain · Path · Autumn*.
  - **Where chips come from**, without the model:
    1. **Context:** the current time phase and weather. Sunset is offered first at dusk, Rain when it's raining.
    2. **The place type's vocabulary** (the table above).
    3. **The photos themselves:** Commons categories of the photos found near the place. If 3 or more photos share a category such as "Fountains in …", offer the matching detail word (*Fountain*). Map category words to vocabulary words with a small lookup table; categories that don't match a vocabulary word are ignored.
    4. **The model, if on:** up to 2 chips from the fixed lists, shown with a small dot in the companion's colour.
  - **Only useful chips.** Show a chip only if at least one usable photo matches it, with the count ("Sunset · 4"). Don't show greyed-out chips; a chip with no results is simply not shown. Counts come from the same search results, so showing chips costs no extra requests beyond the 3-search limit.
  - **Order and limit.** Context first, then the place vocabulary, then words from photos, then the model's chips. Show at most 6; "More" shows the rest in the panel.
  - **Combining.** Chips of different kinds combine: *Interior + Night* searches for both. Within one kind (time, weather, season, setting), picking a chip replaces the other one: *Sunrise* replaces *Sunset*. Up to two detail chips can be picked at once. Selected chips are lime with a check icon, not only a colour change.
  - **Updating.** Picking a chip reruns the search. Cards cross-fade to the new results within about a second (instant with motion off), and the counts on the other chips update. While loading, keep the previous cards visible and dimmed, with a small spinner in the chip that was picked.
  - **Choosing.** Picking a chip only refines the cards; the photo changes when the user picks a card. Exception: a chip on the photo itself (4.0b) switches straight to its best photo, because that row is meant for one-click changes.
  - **Keyboard and screen readers.** Chips are toggle buttons (`aria-pressed`) named with the count, such as "Sunset, 4 photos". The result count change is announced politely ("6 scenes").
- [ ] **Time chips change the photo only.** Picking *Sunset* at noon shows a sunset photo, and the scene chip says "Sunset look". The story clock, the time-of-day tint and the narration's sense of time don't change. Moving the clock is the separate "Wait until…" action in 4.0b (later batch).
- [ ] **Describe a scene.** A text field with a placeholder like "e.g. rooftop view, rainy street". As the user types, suggest matching tag words from the lists. On submit, run the search chain with the typed words as keywords and show up to 12 results in a grid. Choosing one sets it as the scene and locks it. Free text that matches no list words is still searched as plain keywords, but then the scene chip says "Custom: {words}".
- [ ] **Scope.** A segmented control above the results: "Here" (≤500 m), "Nearby" (≤2 km) or "Anywhere in {city}". Photos from beyond 500 m show "Similar place, not this one" on the photo label.
- [ ] **Another photo.** Shows the next result for the same tag, cycling back to the first.
- [ ] **Not this one.** Hides that file for this place from now on, and shows the next result. Store the hidden file ids per place id on the device, capped at 200 entries. Include an "Undo" in a short notice ("Hidden for this place · Undo").
- [ ] **Lock scene.** While locked, nothing changes the photo automatically: not keywords, not the model, not the clock. Moving to a new place unlocks it, with a notice ("New place, scene unlocked"). Locking is also set automatically when the user picks a photo by hand.
- [ ] **Scene changes.** A segmented control in the panel and in Settings:
  - **Automatic:** sources 2–5 change the scene straight away.
  - **Ask me:** the default. Sources 3–5 show a suggestion banner over the photo instead of changing it, for example "Step inside? · Show inside · Stay here". The banner disappears after 12 s or on the next message. Actions (source 2) still change the scene, because the user asked for them.
  - **Only when I choose:** only sources 1 and 2 change the scene.
  
  Arriving at a new place always picks a fresh photo with the rules above, unless "Only when I choose" is set; then it picks the nearest photo, as today.
- [ ] **Story state.** The current scene tag and photo id belong to the journey: save them with each checkpoint, so rewinding or switching timelines restores the scene that was showing. Hidden photos and the "Scene changes" choice are device settings, not story state.
- [ ] **Transitions.** Changing the scene cross-fades the photo over 400ms (opacity only), or switches instantly with motion off. Keep the old photo visible until the new one has loaded, and if loading fails, keep the old one and show "Couldn't load that photo".
- [ ] **Phone.** The Scene panel opens as a sheet that ends above the dialogue box, and the suggestion cards scroll horizontally. The chip stays one line and truncates the place name first.
- [ ] **Accessibility.**
  - Cards are buttons named with their label and source ("Inside the café, nearby").
  - Photos use their Commons description as alt text, falling back to the title.
  - The banner is announced politely (`aria-live="polite"`) and never steals focus.

## 4.2 Walk mode

The user walks the traveller freely along real streets. Places along the way show as hints the user can step into. There is no required destination.

### Turning it on and off

- [ ] **Walk button.** Add a "Walk" button with a footsteps icon to the map header, next to the Layers button. When on, it shows a pressed state and the map shows a status pill: "Walking · WASD or arrows to move · E to step in · Esc to stop". The pill hides after 6 s and comes back while a key is held for the first time in each session.
- [ ] **Starting point.** Walk mode starts at the traveller's current place, snapped to the nearest walkable street within 150 m. If none is within 150 m (or tiles aren't loaded), show "No walkable streets here yet. Zoom in or wait for the map to load."
- [ ] **Zoom.** Turning walk mode on eases the map to zoom 17 (instantly with motion off). Zooming out below 15 pauses walking and shows "Zoom in to keep walking."
- [ ] **Stopping.** Esc, the Walk button, or opening Settings stops walk mode. Typing in the chat box pauses movement while the box has focus. Stopping leaves the traveller where they are (see Position below).

### Controls

- [ ] **Keyboard.**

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
- [ ] **Key conflicts to fix.**
  - In Novel mode, `DialogueBox` uses the left and right arrow keys to step through the story. While walk mode is on, the arrows walk instead; story stepping stays on its buttons.
  - `DialogueBox` finishes the typing animation on any keypress. While walk mode is on, the walk keys must not do that.
- [ ] **Junctions.** When a junction is within 30 m ahead, show small chevrons on the map for each branch, labelled with street names when known. The branch picked with A or D is highlighted in lime. With nothing picked, the traveller continues on the straightest branch. At a dead end, the traveller stops with a soft bump (a 4px nudge, none with motion off).
- [ ] **Phones and touch.** Tap anywhere on a street and the traveller walks there along the shortest path on the street graph. Tap a hint to walk to it and open its card. A "Stop" button replaces Esc. There's no on-screen joystick. Tapping the map while walking cancels the current walk and starts a new one.
- [ ] **Mouse on desktop.** Tap-to-walk works with a click too, so walk mode is usable without the keyboard.
- [ ] **Speed.** The traveller moves at a walking pace with time compressed, so a 10-minute walk takes about 30 s (20×). Shift doubles it. Add a "Walking speed" choice in Settings: Stroll (10×), Normal (20×) and Brisk (40×). The story clock shown in the scene advances by real walking time (5 km/h).

### Street graph

- [ ] **Build the graph from the map tiles already loaded.** Read the `transportation` source layer with `querySourceFeatures`, querying each source layer as the place collection does. Include the OpenMapTiles classes `path` (footways, pedestrian streets, steps), `track`, `minor` (residential and living streets), `service`, `tertiary`, `secondary` and `primary`. Exclude `motorway`, `trunk`, `rail`, `transit` and `ferry`.
- [ ] **Join segments.** Merge points that are within 0.5 m of each other into one junction, so streets connect across tile edges. Record each street's name and class for labels and narration.
- [ ] **Bridges and tunnels.** Respect the `brunnel` property: a bridge only connects to streets at its ends, not to the street passing underneath.
- [ ] **Update as the user walks.** Rebuild the nearby part of the graph when new tiles load. Run the build in an idle callback (or a web worker if it takes over 8 ms in tests) so movement stays smooth.
- [ ] **Offline.** In a cached zone, the graph builds from cached tiles. Outside it with no network, walking stops at the zone edge with "End of your offline map."
- [ ] **Routing for tap-to-walk.** Run a shortest-path search on the local graph. Don't call the external router, so tapping is instant and works offline.

### Camera and traveller

- [ ] **Follow camera.** With 3D buildings on and motion on, the camera stays behind the traveller, tilted 55° and turned to the walking direction. Changes in direction ease over 300ms. With motion off, the camera stays flat and north-up, and recentres in one step when the traveller gets within 20% of the map edge.
- [ ] **Traveller marker.** Use the marker chosen in section 3.1. The direction arrow turns with the walking direction. Move the marker with `requestAnimationFrame` and transforms only, aiming for 60 fps.
- [ ] **Companion.** If "Walking beside" is on (section 3.2), the companion token follows about 150ms behind, on the same street.
- [ ] **Walked path.** Draw the path walked so far with the route style from section 3.3, and add it to Walked roads (3.4) when it's saved.

### Hints

- [ ] **What becomes a hint.** Places within 40 m of the traveller ahead or to either side, from the loaded places and the local place index. Saved "Want to go" places get a gold outline and appear from 80 m. Places already visited get a small tick. Show at most 5 hints at once, closest first.
- [ ] **How hints look.** A small bubble with the place's icon and name, attached to the place. Only the focused hint (the closest, or the one picked with Q) shows the key prompt: "Café Marlette · E to step in". On touch devices the prompt says "Tap to step in". Hints fade in over 150ms (opacity only).
- [ ] **Hints beyond the screen.** "Want to go" places off-screen within 1 km show as small arrows at the map edge pointing toward them, with name and distance: "Musée Picasso · 450 m". Clicking an arrow turns the traveller toward it and shows the route as a faint line, without walking.
- [ ] **Hint card.** E (or a tap) opens a small card on the place with: name, type and opening hours (from the place data), and the buttons below. Focus moves to the first button. Esc or walking on closes it.
  - **Step in:** records a visit (see below), sets the scene to inside with the scene rules in 4.1, and pauses walking. Pressing W again steps back out (scene: outside).
  - **Look around:** sets the scene to outside at this place without recording a visit.
  - **Ask {companion}:** sends "Tell me about {place}" to the chat. Hidden in Simple narration.
  - **Want to go:** toggles the saved place.
- [ ] **Visits and journey legs.** Stepping into a place records a journey leg from the last visited place, using the path actually walked as its geometry, so the Journal's "Journey so far" and Walked roads stay correct. A walk that ends without stepping in anywhere is kept as the start of the next leg.
- [ ] **Position.** Save the traveller's position between places on the journey (`position?: { coordinates, bearing, streetName }`, with each checkpoint), so reloading or rewinding restores where they were standing.

### Narration while walking

- [ ] **Events.** Narration is triggered only by events, never by each step:
  - the first time a hint appears for a place in this journey;
  - entering a new neighbourhood (the nearest neighbourhood label in the tiles changes);
  - reaching a landmark (a place with a Wikipedia article within 60 m);
  - weather changes (from `weather.ts`);
  - stepping in or out.
- [ ] **Template lines first.** Each event gets an immediate line built from data, for example:
  - "On your left: Café Marlette · café · open until 22:00"
  - "You're now in Le Marais."
  - "Ahead: Hôtel de Ville. {first sentence of the Wikipedia summary}"
- [ ] **The model rewrites, if available.** With AI narration, the template line is sent to the model to be retold in the companion's voice. The rewrite replaces the template in place when it arrives (cross-fade, instant with motion off). If it fails, is slow (over 8 s) or the user has walked on to another event, the template stays.
- [ ] **Pacing.** At most one narration line every 20 s of walking. Newer events replace waiting ones, so the narration never falls behind. A narration line never moves focus.
- [ ] **Screen readers.** Announce street name changes, new hints and narration through a polite live region, at most once every 5 s.

## 4.3 Docs, tests and review

- [ ] Update `docs/PRODUCT.md` (scene control, walk mode, narration setting) and `docs/ARCHITECTURE.md` (scene tag, search chain, street graph, position on the journey). Record the "nothing depends on the model" rule and the street graph source in `docs/DECISIONS.md`.
- [ ] Unit tests:
  - keyword matching and the source priority order;
  - chip building: vocabulary, Commons-category mapping, ordering, the 6-chip limit and combining rules;
  - which Do actions are offered for each place type and scene;
  - photo scoring and filtering, including the capture-time check;
  - joining street segments, bridges and shortest paths on a small hand-made graph;
  - hint selection and narration pacing.
- [ ] Browser tests with mocked Commons and router responses:
  - picking a suggestion, Describe a scene, Lock, Not this one with Undo, each "Scene changes" choice;
  - tag chips: only chips with results are shown, counts update, chips of the same kind replace each other, and a time chip leaves the story clock and tint unchanged;
  - the Do and Say rows: Do actions work while the model is replying and add log entries; Say actions are hidden in Simple narration;
  - the no-chat session from 4.0b;
  - walking with keys and with clicks, junction choice, hints and E to step in, the recorded leg, Esc;
  - the Novel mode arrow keys and the typing animation while walk mode is on;
  - Simple narration making no model calls.
- [ ] Screenshots for each PR: desktop and phone, walking with 3D on and off, a hint card, the Scene panel with suggestions, and motion off.
- [ ] Check on one real phone and in Safari and Firefox before marking each part done.
