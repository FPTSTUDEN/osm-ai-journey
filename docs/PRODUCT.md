# Product Brief

What each feature does today. For the principles and design rules every feature follows, see [`DESIGN.md`](DESIGN.md).

## Chat-free story actions

Story actions such as looking around, stepping into a place, and sitting are deterministic and add the traveller's action to the story immediately. Walk starts walk mode (below) and adds nothing to the story; on devices without a keyboard it only opens the map, and is hidden while the map is open. AI narration is optional: the browser-only Simple mode uses map facts and action templates, hides companion chat controls, and makes no model requests. AI mode lets supported actions request a separate companion reply; actions taken while a reply streams are queued for the next request.

## Scene control

The traveller steers what the scene shows instead of getting the nearest photo.

- **Scene label.** The dialogue heading shows the scene, for example "Scene 02 · Inside · Night", with a lock icon when locked. It opens the Scene panel.
- **Chips on the photo.** Up to four chips above the dialogue box (such as Night, Inside, Terrace, Coffee) switch straight to their best photo. Only chips with matching photos appear.
- **Scene panel.** Shows the current photo, chips to refine with photo counts, up to four suggestion cards that each already have a photo, "Describe a scene" (Here, Nearby or Anywhere in the resolved city; when no city is available, the area option is a wider-radius search), Another photo, Not this one (with Undo) and Lock. In AI mode, a validated companion scene idea may appear as a card only when an already-loaded photo matches; the traveller chooses it.
- **Scene changes.** Ask me (the default) shows a suggestion over the photo, such as "Show terrace?" after "let's sit on the terrace", or "Sunset in 20 min". Automatic changes the scene straight away. Only when I choose leaves it to the traveller's picks and actions. Suggestions close after 12 seconds or on the next action, pick or message, and appear at most every two minutes.
- **Actions.** Step in, Look around and Sit down change the scene too; if no fitting photo exists nearby, the photo stays and a short notice says so.
- **Story.** Each scene pick adds a line to the story ("The scene: terrace at Café Marlette.") and is saved with checkpoints, so rewinding restores it. Choosing a sunset photo at noon changes only the photo ("Sunset look"), not the story clock.

## Walk mode (in progress)

The traveller walks the real streets around the current place, with no destination required.

- **On and off.** Walk in the map header or the action row starts it: the map eases to street zoom and the traveller steps onto the nearest walkable street within 150 m. If there is none (or the tiles haven't loaded), a notice says so. Esc, Walk again, opening Settings, closing the map or choosing another place stops it. The traveller stays where the walk ended, also after a reload, until the next place is chosen; walking again starts from there.
- **Keys.** W or ↑ walks (hold), Shift walks twice as fast, S or ↓ turns around, A/D or ←/→ take the next junction to the left or right (straight away when standing at one). Typing in the message box never moves the traveller, and the walk keys don't step the Novel story. Zoomed out below 15, walking pauses with "Zoom in to keep walking."
- **On the map.** Within 30 m of a junction, a chevron shows an arrow per branch and the street names where OpenStreetMap has them (most Paris streets, few Tokyo lanes); the branch picked with A or D turns lime. With 3D buildings and motion on, the camera follows behind the traveller, tilted and turned to the walking direction. With "Walking beside", the companion follows about 150 ms behind. The path walked so far is drawn in the route style while walking and after stopping.
- **Built:** tap-to-walk (click or tap the map background to walk there along the shortest route), preserving an unfinished walked path with the journey and resuming it after reload, transferring it into a visit leg on Step in, and showing saved paths in Walked roads; the Walking speed setting (Stroll/Normal/Brisk in Settings), hint bubbles and edge arrows with collision avoidance, the hint card (Step in, Look around, Ask companion, Want to go — Ask hidden in Simple narration), visits recorded as journey legs, position saved between places so walking resumes from where it stopped, event narration with template lines and model rewrites (including loaded neighbourhood changes), narration pacing (one line per 20 s) and screen-reader announcements, and offline walking (stops at the cached zone edge with "End of your offline map.").
- **Still to verify:** physical-phone, Safari and Firefox checks; new-tile graph rebuild timing, the 8 ms worker threshold and marker frame rate have not been benchmarked. Phone tap-to-walk, hint activation and card clearance have 390×844 browser coverage. See `TODO-gameplay.md` 4.2.

## Offline map zones

The default zone follows the map when the viewport moves outside it. Leaving a cached default zone selects a new uncached zone while keeping the old cache available; manually adjusted zones remain fixed. Users can adjust the zone by dragging its map handles or editing its bounds, and choose a maximum tile zoom. The selected zone's label, center, and bounds are visible, and a new uncached area prompts users to cache it. Caching a zone downloads all requested OpenFreeMap vector tiles within the tile limit and builds a local search index from named point and classified polygon features.

A zone is marked ready only after its tiles, matching search index, and saved zone manifest are committed. Shared tiles are reused across zones, and tiles referenced by saved zones are protected from bounded-cache eviction. Clearing offline map data or detecting missing tiles marks the zone incomplete so it can be refreshed.

Offline search covers named point and classified polygon features present in those vector tiles. It cannot find places omitted from the tile data, features available only in raster maps, or uncached online-geocoder results. Browser storage limits and browser-managed eviction mean offline availability is not permanent. Settings show counts and available size estimates for each offline zone, journey/conversation storage, and other cache categories, with scoped deletion controls and confirmation. Journey reset or deletion exports a JSON backup first. Message text is kept out of the storage overview and remains available through the conversation UI.

## Map style

Map style is available in Settings below Map look and in the map Layers popover's Style tab. Both controls share the same device setting and update markers immediately without changing the map view. The default lime pin preserves the existing appearance; users can also choose a pulsing dot, compass token, or direction arrow. The pulsing dot becomes static when motion is off, and the direction arrow follows the latest journey leg (north before the first move).

Choose Field notes, Night city, Storybook, Atlas, or Plain from the Theme picker at the top of Map style. A theme sets its listed map effects, markers, route, visited-place and label choices, plus a matching bundled portrait style when the active persona has one. Otherwise the current portrait stays in use and the theme tile explains the fallback. Theme previews are static, and selecting a theme never changes motion, dialogue mode, or map size. If a theme would replace custom map-style choices, an inline Apply/Cancel prompt appears; individual changes keep the theme selected and mark it Customised, and Reset to that theme restores its values.

The companion can be hidden, shown as a badge on the traveller, or shown walking beside them. The walking token follows route animation slightly behind and moves to the other side if it would cover the selected place's map label. It uses a circular crop of the active persona's bundled portrait, or the persona's initial if no bundled sprite is available. Each persona has a companion colour in Settings; an uncustomized persona gets a stable colour based on its id. That colour appears as a small chat-name dot and colours companion-suggested map highlights. The token opens a card with Talk and Hide actions. Map-style choices stay in browser settings rather than journey files.

Walking routes and routed journey legs can use a solid, dotted-footstep, inked, or glowing line. Choose the theme's lime or the active companion's colour; earlier routed legs keep the same style at lower opacity. Unrouted transitions remain grey and dashed so they are not mistaken for calculated walking routes. These choices update the map without moving the camera. Route colour uses the companion's stable per-persona fallback when no explicit colour has been chosen.

Walked roads can be shown as a soft, wide underlay made from saved routed-leg geometry and an unfinished free-walk path, including when using offline tiles or a local PMTiles archive. New walked geometry fades in when motion is enabled and appears immediately when motion is off. Road emphasis can stay Normal, brighten and widen footpaths, or dim other roads to half opacity while keeping walked roads and routes prominent. Resetting road style restores the map's original paint, including when App colours are enabled.

Visited places can remain small dots, show their journey order, appear as passport-style initial stamps, or use a scene-photo thumbnail. Thumbnails use photos already cached for a place; if no cached photo is available, the marker stays numbered rather than triggering a new photo lookup. Place icons can remain standard or become colored category dots for food, cafés, shopping, sights, parks, transit, nightlife, and stays. These controls are available in the same Settings section and Layers popover as the other map-style choices.

Map labels can show local names, English names, or both when the names differ. English labels fall back to the local name when the map data has no English name. Label density can show all labels, hide minor street and place-of-interest labels below zoom 16, or keep only place names, major roads, and sights. The selected place and highlighted places keep their labels.

Fog of war is off by default. When enabled, a soft paper-colored layer covers unexplored areas; visited places and saved walked routes clear a feathered 300 m radius. The selected place, search results, and highlights remain clear, and searches continue to work everywhere. New clearings expand over 600 ms when motion is enabled and appear immediately when it is off. Fog replaces Explored glow's world dimming instead of stacking with it.
