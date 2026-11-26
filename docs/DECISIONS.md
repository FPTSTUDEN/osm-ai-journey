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

Scene control never depends on the model. Every scene tag is built from fixed keyword lists, place-type vocabulary, the clock, the weather and what the user does. A model only adds up to two suggestion chips and banner wording when it is set up and replies in time. One broad Commons fetch (50 files, coordinates and categories) serves a whole scene change; chip counts and scoring are worked out locally, with at most two targeted searches after that. The scene tag and photo are journey state saved with checkpoints; hidden photos and the Scene changes preference are device settings.
