# Architecture Decisions

## Static first

The app is a static client because it is single-user, has no accounts, and can persist configuration and journeys locally. This keeps deployment simple and makes local model endpoints practical.

## OpenFreeMap first

OpenFreeMap provides a free OpenStreetMap-based vector map with no API key for the initial public instance. Its public service has no SLA, so map configuration remains replaceable.

## Local-first place search

Geocoding is relatively expensive and often rate-limited. Loaded vector tiles already contain useful place names and categories, so map clicks and local search avoid network calls. Online search is an explicit fallback and its results are cached.

## Optional routing

Narrative movement should not depend on routing availability. Users can skip walking route calculation for a transition, and the journey remains valid with only a destination change and narrative event.

## Optional live data

Live integrations are useful but add API keys, quotas, freshness concerns, and failure modes. They are configured and fetched only when explicitly enabled or requested.

Opening-hours schedules and nearby public-transport stop locations use the public Overpass API with a configurable endpoint and a bounded cache. These are source tags and stop locations only, not computed open/closed state or live departure times. Event listings are deferred because there is no suitable global no-key provider selected; credentialed or regional integrations need a separate provider decision.

## Local offline maps

Users can choose a local PMTiles archive instead of OpenFreeMap for the current browser session. The app does not bundle a global archive or upload/persist a user's file. The generic vector style omits labels to avoid a remote glyph dependency.

## Map is panel-only

The map is rendered only inside an explicitly opened Map panel. It is never a scene background; destination photos are illustrative scene art and retain source attribution.

## Map label fonts

Map labels continue to use the active map style's glyphs. Serif and handwritten label fonts are deferred: OpenFreeMap serves its own fonts, so a custom face would require self-hosted glyphs and their licensing, storage, and offline-delivery decisions.

## Map theme storage

The selected map theme id is stored with the user's explicit `mapStyle` choices; explicit `mapStyle` and `mapLook` values act as overrides. Theme definitions remain in code, so updating a theme changes its unoverridden values for existing users. Choosing a theme clears previous overrides, and resetting to the selected theme removes overrides without discarding the theme id. These preferences remain device settings and are not exported with journeys.

## Structured chat messages

Conversation entries store explicit `user`, `assistant`, or `event` roles with stable IDs and timestamps. Role inference from array position is reserved for migration of legacy journey data.

## Browser-local companion art

Uploaded companion illustrations are stored as image Blobs in IndexedDB and never uploaded. The feature is off by default, uses a dedicated store, and accepts only JPEG, PNG, and WebP files.

## Scene control is rule-based

Scene control never depends on the model. Scenes come from the user's picks, Do actions, fixed keyword lists, place-type vocabulary, the clock at the place and the weather. With AI narration, the chosen scene is sent to the model as `[Scene: …]` with an instruction not to change it, so the story follows the user. A model may offer a separate, fixed-list scene suggestion, but it is shown only when a matching photo is already loaded and never applies without the traveller's pick. One broad Commons fetch serves a place; chip counts, cards and ranking are worked out locally, and at most two targeted Commons requests run per scene change. Search results are checked rather than trusted: photos must match the required values by whole words in their title, description or categories, or by capture time for night and sunset.

A photo opened in the Place panel's detail view only previews as the scene; going back restores the chosen scene. Choosing a scene is done in the Scene panel and with the chips on the photo, and a hand pick locks the scene until the traveller moves to a new place.

## Walk mode is rule-based

Walk mode never depends on the model. Streets come from the loaded vector tiles (`transportation` and `transportation_name` layers), not from an external router, so tapping to walk and walking with the keys work offline. Junctions, street names, hints, edge arrows and narration template lines are all built from map data, place facts, the clock and the weather. With AI narration, template lines are sent to the model for a companion-voice rewrite, but the template stays if the model is slow, fails or the user walks on.

## Street graph from loaded tiles

The street graph is built from the `transportation` and `transportation_name` layers of the vector tiles already on screen (OpenMapTiles classes `path`, `track`, `minor`, `service`, `tertiary`, `secondary`, `primary`), joined within 0.5 m, with bridges and tunnels connected only at their ends. It is rebuilt as tiles load and never calls an external router, so tap-to-walk is instant and works offline. An unfinished walked path is journey state: stopping, reloading or rewinding preserves it; stepping into a place promotes it to a routed journey leg. Walked roads draws both that saved path and completed legs.
