# Map and Journey Improvements

## 1. User-controlled offline map zones and place search

- [x] Give each journey an offline map zone, defaulting to the current map view. (`src/storage/offlineZones.ts`, `defaultZoneFromViewport`, `useOfflineZone`)
- [x] Let users move and resize the zone, and choose the maximum zoom level to cache. (map drag handles, editable bounds, and max-zoom slider; edits invalidate prior cache/index metadata)
- [x] Add an explicit action to cache the selected zone, with progress and clear ready, incomplete, and failure states. (tile and index counts persist; ready requires all tiles, the index, and zone manifest to commit)
- [x] Cache requested map resources with a tile-aware bounded eviction policy; reuse cached tiles shared by zones and avoid deleting older zones when the active zone changes. (`offlineTileCache.ts`; 1,200-tile LRU excludes tiles referenced by saved zones)
- [x] Define the offline-search guarantee: every named point feature exposed by all successfully fetched vector tiles for the selected zone and zoom range is searchable; do not promise features absent from the tile data.
- [x] Persist an index of searchable named features from cached vector tiles so local search works after reload and while offline. (`src/providers/offlineIndex.ts`; written only after complete tile coverage and indexed features are extracted from each tile)
- [x] Build/update the zone's search index from all successfully cached vector tiles, not only features loaded in the visible map viewport; key the index to the exact zone bounds and max zoom.
- [x] Keep cached tiles and the search index in sync when zones are edited, refreshed, or evicted; edits invalidate previous manifests/index generations, shared/pinned tiles are retained, and failed refreshes keep the previous complete manifest/index.
- [x] Report tile and indexed-feature progress/counts; show `ready` only after all required tiles are fetched and the matching index transaction commits. Surface partial downloads, tile parse errors, storage/quota failures, and unavailable data explicitly.
- [x] Limit local search to the selected zone and clearly explain when map data or searchable features are unavailable. (`useMapSearch.offlineIndexState`)
- [x] Preserve map attribution and provider caching requirements; handle browser storage limits and possible eviction without promising permanent offline availability. (index write/quota failures now surface; browser storage may still evict data)
- [~] Add focused tests for zone edits, tile-cache behavior, offline index persistence/search, and incomplete or unavailable data. (unit and browser coverage exercise bounds invalidation, tile parsing/coverage, reload persistence, shared tile reuse, and readiness failures; full UI drag and actual eviction integration remain deferred)
  - [x] Verify editing bounds invalidates cached counts, tile references, and index generation.
  - [x] Verify shared tiles are reused and separate saved-zone manifests remain available.
  - [~] Verify map drag handles and browser quota/eviction behavior end to end.
  - [x] Verify features from all enumerated zone tiles are indexed and the index survives reload.
  - [x] Verify indexed results stay within the selected zone and keys reflect exact bounds and max zoom.
  - [x] Verify failed tile downloads or index/storage failures never report the zone as fully ready.
  - [~] Verify browser refresh and eviction keep the tile cache and search index consistent. (unit eviction policy and browser shared-tile manifests are covered; browser quota/eviction integration remains)
- [x] Update product and architecture documentation for zone selection, the searchable-feature guarantee, and limitations. (README, `docs/PRODUCT.md`, and `docs/ARCHITECTURE.md`)
- [x] Fix zero-place indexing for high-zoom vector tiles by indexing named polygon features and localized names; add regression coverage.
- [x] Add separate map-cache status and clearing controls alongside the app cache; clear map indexes and mark affected zones incomplete.
- [x] Enlarge the map panel and make offline-zone tools collapsible so they do not obscure the map.

### Cold-start offline walking

- [ ] **Start a walk from a cold offline launch.** After a traveller has cached a ready offline zone, they can close the app, reopen it with no connection, open the map and start walking on streets covered by that cache.
  - **Intent:** Opening the map offline shows whether the saved zone is ready for walking and which area it covers; the traveller explicitly starts walking and can see the edge where it will stop.
  - **Control:** Never start walking or move the traveller automatically. Keep the existing Walk action; stop at the cached-zone boundary with "End of your offline map." If saved tiles or the street graph are unavailable, explain why and keep the traveller's saved position unchanged.
  - **Without AI, offline and without typing:** The flow uses only local zone metadata, cached vector tiles and the local street graph. It makes no model calls and requires no chat input. If the browser has discarded cached data, report that state instead of claiming offline readiness.
  - **Honesty:** Distinguish a ready saved cache from an uncached view or a cache that is incomplete/unavailable. Show the cached boundary as an estimate of tile coverage, not a promise that every road or place is present.
  - **Motion off:** The coverage cue and boundary remain legible without animation; starting and stopping walking work as usual.
  - **Phone:** At 390×844, keep the readiness cue and boundary visible within the map sheet, clear of the dialogue box, status pill and traveller marker.
  - **Keyboard and screen reader:** Walk remains explicitly keyboard-operable. Announce readiness or a cache problem politely without taking focus; expose the boundary/readiness cue with a concise accessible name.
  - **Pattern:** Reuse the map's existing WalkStatus/status-pill and Notice patterns; don't add a persistent dashboard or a new pattern.
  - **Story:** Opening the map and reporting cache state add no story entry. Actual walking continues to advance the story clock and persist the walk position/path with journey checkpoints.
  - **Cost:** An offline launch and walk make no network requests. Inspect local cache metadata and use only already-cached tiles; do not silently fetch missing tiles.
  - **Done:** Browser-test a real cache populated through the existing cache flow, reload with the browser offline, and walk within the cached street graph to the boundary. Check readiness, cached-tile use, boundary stop, unchanged saved position when required data is missing, zero network/model requests, and desktop (1440×900) and phone (390×844) layout.

## 2. Highlight the complete journey on the map

- [x] Persist each confirmed destination transition as a journey leg, including its endpoints, route status, and routed geometry when available. (`JourneyLeg`, `useJourney.appendLeg`, migrated in `journey.ts`/`journeyTransfer.ts`)
- [x] Restore route legs with the correct timeline when loading, rewinding, or switching alternate journey branches; include them in journey export/import. (`restoreTimeline`/`restoreCheckpoint` set legs; `journeyTransfer.parseTimeline` carries `legs`)
- [x] Show visited destinations with sequence markers and distinguish the current destination. (`JournalPanel` renders `Journey so far` with numbered markers)
- [x] Draw calculated walking routes as solid lines, emphasize the active leg, and mute earlier legs. (`MapCanvas` journey-legs layers: `journey-legs-muted`, `journey-legs-active`)
- [x] Keep unrouted transitions visually distinct from calculated routes; do not present a straight connector as a walking route. (`journey-legs-unrouted` dashed layer, labelled `unrouted` in the Journal)
- [x] Add a control to fit the map to the journey and verify route overlays remain usable with cached map tiles offline. (`JournalPanel` Fit map button; `MapCanvas` `flyToLegsSignal`)
- [~] Add focused tests for routed/unrouted transitions, persistence, branch restoration, and map rendering. (persistence and branch restoration covered; map-rendering assertions need Playwright and remain deferred)
- [x] Update product and architecture documentation for persisted journey geometry and map presentation. (see `docs/PRODUCT.md` and `docs/ARCHITECTURE.md` in this batch)

## 3. Themed map settings

Let users choose how the traveller, the companion, routes, roads, places and labels look on the map, and offer themes that set all of these at once. This builds on Map look (`src/providers/mapLook.ts`, `useMapLook`, `MapLookControls`) and follows its rules: each setting works on its own, only explicit choices are saved, settings live in device settings (`UserSettings`) and not in the journey file, motion follows the motion setting (On/Auto/Off), and the photo is never changed.

Batch 1 is the traveller and companion markers, companion colour, route style and walked roads. Batch 2 is themes, which only make sense once batch 1 exists. Batch 3 is places, labels and fog of war.

### 3.0 Shared UX rules (apply to every task below)

- [x] **Placement.** Add a "Map style" section in Settings directly under "Map look", and a "Style" tab in the existing Layers popover (`MapLayersButton`), with tabs "Look" and "Style". Both places show the same state; changing one updates the other immediately.
- [~] **Control type.** (The traveller marker uses a map-swatch visual picker; segmented controls and switches will be added with their later settings.)
  - [x] Use a visual picker (a row of small preview tiles, each showing the option drawn on a map-coloured swatch, with a text label underneath) for appearance choices such as marker, route style and visited markers.
  - Use a segmented control for 2–4 short text choices, such as label density.
  - Use the existing `role="switch"` toggle only for on/off settings.
  - Never use a bare `<select>` for something visual.
- [x] **Instant preview.** Every change applies to the live map within one frame, with no Save button. The map must not re-fly, re-fit or reload the style; only the changed layer or marker updates.
- [x] **Labels and help text.** Each setting gets a short name (2–3 words) and one plain sentence describing what changes on the map, in the same tone as the Map look descriptions. Notices (motion off, local archive, missing artwork) use the same amber notice style as Map look.
- [~] **Defaults.** Defaults reproduce today's map exactly (lime pin, solid lime route, dim visited dots, standard icons, local labels). Someone who never opens these settings sees no change after upgrading. (Unset marker choices resolve to the default pin; remaining defaults are exercised as those controls are added.)
- [x] **Reset.** Each section has "Reset to defaults", shown only when something in that section differs from the defaults. A section with custom choices shows a small "Customised" tag next to its heading.
- [x] **Keyboard and screen readers.**
  - Use native radio inputs in a labelled fieldset so arrow keys move between options and the selection follows focus without custom keyboard handling.
  - Each tile has an accessible name (for example "Traveller marker: pulsing dot") and shows a visible focus ring matching the existing `:focus-visible` style.
  - The popover tabs use `role="tablist"`, and Escape keeps its current behaviour (closes the popover, not the map).
- [ ] **Contrast.** Every marker and route option stays readable on the default map, with App colours on and off, at all four time-of-day tints and under the vignette. Aim for 3:1 non-text contrast against the surrounding map, and check it in screenshots for each combination.
- [x] **Touch and phone.**
  - Picker tiles are at least 44×44 px.
  - On phones (≤520px) tiles wrap to two per row in Settings and scroll horizontally in the popover. The popover stays above the dialogue, as fixed in #14.
- [~] **Motion.** (The pulsing dot and walking-beside token show static versions with the required notice when motion is off; later animated options are not implemented yet.)
- [x] **Storage shape.**
  - Add one `UserSettings.mapStyle?: MapStyleChoices` object holding only explicit choices.
  - Add `normalizeMapStyleChoices` to drop unknown keys and values, so older or newer settings files never break the map.
- [~] **Tests.** (Normalization/default-resolution unit coverage and the traveller-marker Playwright test are in place; screenshot review remains.)
  - Unit tests for normalisation and default resolution.
  - One Playwright test per batch that changes each setting and checks the map layer or marker state, plus screenshots for review.

### 3.1 Traveller marker (batch 1)

- [x] Add a "Traveller marker" picker with these options:
  - **Pin:** today's lime `maplibregl.Marker`, the default.
  - **Pulsing dot:** a 14px lime dot with a soft ring that grows and fades every 2.4s.
  - **Initial token:** a 28px circle in the traveller colour with the user's initial, or a compass glyph if there's no name.
  - **Direction arrow:** points along the last leg's final bearing, or north before the first move.
- [x] Build every option as a custom HTML marker element sized from one CSS variable, so it scales evenly. Keep the existing arrival pulse (`pulseMarker`) and the travel-animation hide/reveal (`journey-marker-hidden`) working for every option.
- [x] Animate the pulsing ring with `transform: scale` and `opacity` only, as elsewhere in the app. With motion off, show the dot with a static ring.
- [x] Anchor the pin at its bottom and the other options at their centre, so the selected place doesn't appear to shift when switching options.
- [x] Give the marker an accessible label: "You are here: {place name}".
- [~] With 3D buildings on and the view tilted, markers must stay upright and must not sink behind extrusions. Check this in the 3D close-up screenshot. (HTML marker remains upright; close-up screenshot review remains.)

### 3.2 Companion marker and colour (batch 1)

- [x] Add a "Companion on the map" picker with these options:
  - **Hidden:** the default, matching today's map.
  - **Badge:** a 16px circle overlapping the traveller marker's top-right corner.
  - **Walking beside:** a 26px token placed about 12px to the left of the traveller on screen. It follows the traveller during the travel animation, about 150ms behind.
- [x] Token artwork:
  - Crop the token from the active persona's bundled sprite (`src/assets/sprites`, via `bundledPersonaSprites.ts`): a circular head-and-shoulders crop using `object-position`, with no new image files.
  - If the persona has no sprite, use its initial on its colour.
  - When the persona changes, cross-fade the token over 200ms (instant with motion off).
- [x] Add a "Companion colour" choice per persona in the persona editor. Store the optional colour on `PersonaProfile`; personas without one get a stable colour derived from their id, so existing personas don't all look the same.
- [~] Check the eight-colour palette against the default map and the green App colours palette in review screenshots. The token and chat dot use contrasting light/dark outlines; full screenshot review remains with the batch checklist.
- [x] Use the companion colour consistently:
  - the token ring;
  - the persona name in the chat (a small coloured dot before the name, never coloured text, to keep text contrast);
  - companion-suggested highlights (the highlight outline takes the companion colour, with a note in the tooltip: "Suggested by {name}").
- [x] Clicking the companion token opens a small card with the persona name, a "Talk" button that focuses the input, and "Hide companion on map". The card closes on Escape or an outside click.
- [x] With the "Walking beside" option on, keep the token from covering place labels next to the traveller: if it would cover the selected place's label, move it to the right side instead.
- [x] Accessible name: "Companion: {name}". When the companion is hidden, nothing extra is announced.

### 3.3 Route style (batch 1)

- [x] Add a "Route style" picker with these options:
  - **Solid:** today's look, the default.
  - **Footsteps:** round dots spaced along the line, using `line-dasharray` with round caps.
  - **Inked:** a darker 1.5px outline under a lighter line, like pen on paper.
  - **Glow:** a wide blurred line under a thin bright line.
- [x] Apply the style to the walking route and to the routed journey legs (`journey-legs-active`, `journey-legs-muted`). Keep `journey-legs-unrouted` visibly dashed and grey in every style, so a straight connector never looks like a walked route, as required in section 2.
- [x] Add a "Route colour" segmented control: "Theme" (lime, the default) or "Companion" (uses the stable companion colour from 3.2, including its per-persona fallback).
- [x] Muted earlier legs keep the chosen style at lower opacity, so the active leg always stands out.
- [x] Keep Flowing route lines (Map look) above the route styles and make the travel animation's moving head match the chosen colour.
- [x] The previews in the picker show a short curved route on the default map swatch, drawn in the actual style.

### 3.4 Walked roads (batch 1)

- [x] Add a "Walked roads" switch, off by default. When on, streets the user has already walked (the geometry of routed legs) get a soft wide underlay: lighter than the active route and wider than the road, so they read as worn paths rather than routes.
- [x] Route lines are drawn above the walked-road underlay, and labels stay above both.
- [x] Make the underlay fade in over 400ms when a new leg is added, or appear instantly with motion off.
- [x] Work with offline tiles and the local PMTiles archive, since it only uses the saved leg geometry. No notice is needed.
- [x] Add a "Road emphasis" segmented control:
  - **Normal:** the default.
  - **Footpaths:** footways, pedestrian streets and paths become brighter and slightly wider.
  - **Focus route:** every road except the walked and active ones dims to 50%.
  - Restore the original paint exactly when switching back, using the same approach as App colours (`palettePaint`).

### 3.5 Themes (batch 2)

- [x] Add a "Theme" picker at the top of "Map style", above all other settings. Each tile shows a small static map preview with the theme's palette, marker and route style. Themes:

  | Theme | Map look | Marker | Companion | Route | Visited | Labels | Sprite style |
  |---|---|---|---|---|---|---|---|
  | Field notes (default) | App colours, vignette, glow | Pin | Hidden | Solid | Dots | Local | Classic |
  | Night city | App colours, glow, night tint forced | Pulsing dot | Badge | Glow | Numbered stops | Fewer | Anime |
  | Storybook | App colours, vignette, no 3D | Initial token | Walking beside | Footsteps | Stamps | Local + English | Watercolour |
  | Atlas | Standard colours, hill shading | Direction arrow | Hidden | Inked | Numbered stops | Landmarks only | Ink |
  | Plain | Everything off | Pin | Hidden | Solid | Dots | Local | Classic |

- [x] Picking a theme fills in every Map look and Map style setting it defines. It does not change motion, the dialogue presentation mode or the map size.
- [x] Before applying a theme over custom choices, show an inline confirmation under the picker ("This replaces your custom map style." with "Apply" and "Cancel"). Don't use a modal.
- [x] After a theme is applied, changing any single setting keeps the theme selected but marks it "Customised". "Reset to {theme}" restores the theme's values.
- [x] Store the theme id plus explicit overrides, so an improved theme definition in a later release reaches users who haven't customised it.
- [x] Sprite style: if the theme names a sprite style the active persona doesn't have, keep the current sprite and say so in the tile's help text ("Aurelio has no noir portrait; keeping classic.").
- [x] Theme previews are static images or CSS drawings, never live map instances, so opening the picker stays fast on phones.

### 3.6 Places and visited markers (batch 3)

- [x] Add a "Visited places" picker with these options:
  - **Dots:** today's look, the default.
  - **Numbered stops:** circles with the visit order, matching the Journal's "Journey so far" numbers.
  - **Stamps:** a slightly rotated round outline with the place's first letter, like a passport stamp.
  - **Photo thumbnails:** a 28px rounded square using the scene photo for that place when one exists, otherwise falling back to a numbered stop.
- [x] Visited markers must not collide with place icons: use symbol layers with collision on, falling back to the smaller dot at low zoom. Clicking one selects that place, like clicking a saved place does today.
- [x] Add a "Place icons" segmented control: "Standard" (default) or "Category dots", coloured dots using the colours of the highlight filters (Food, Cafés, Shopping and so on). A sketch-style icon set is out of scope until there is artwork for it.

### 3.7 Labels (batch 3)

- [x] Add a "Label language" segmented control: "Local" (default), "English" or "Both". "Both" shows the local name with the English name underneath in smaller type, and only when they differ. Use the name fields already in the OpenMapTiles data (`name`, `name:en`, `name_int`); if `name:en` is missing, show the local name only.
- [x] Add a "Label density" segmented control: "All" (default), "Fewer" (hide minor street and point-of-interest labels below zoom 16) or "Landmarks only" (place names, major roads and sights).
- [x] Changing the language or density must never hide the selected place's name or the labels of highlighted places.
- [x] A serif or handwritten label font is out of scope: it needs self-hosted glyphs, and OpenFreeMap only serves its own fonts. Note this in `docs/DECISIONS.md`.

### 3.8 Fog of war (batch 3)

- [x] Add a "Fog of war" switch, off by default. Areas the user hasn't visited are covered by a soft paper-coloured fog. Visited places and walked routes clear a 300 m radius that fades out at the edge.
- [x] Turning on Fog of war replaces Explored glow's dimming (the two must not stack). In the popover, Explored glow shows the note "Included in Fog of war."
- [x] Never fog the selected place, search results or highlighted places. Searching must still work everywhere.
- [x] Fade the fog in over 600ms when a place clears, or show it instantly with motion off.

### 3.9 Documentation and review

- [x] Add Map style to `docs/PRODUCT.md` (the user-facing behaviour) and `docs/ARCHITECTURE.md` (the settings shape, marker elements, layer order). Record the theme storage decision in `docs/DECISIONS.md`.
- [ ] For each batch, attach screenshots to the PR: desktop and phone, App colours on and off, night tint, 3D close-up, and motion off.
- [ ] Before each batch is marked done, check it on one real phone and in Safari and Firefox.
