# Architecture

## Offline zone cache and search index

- `offlineZones.ts` persists the active zone and a zone-ID manifest in IndexedDB. Bounds or max-zoom edits clear the zone's cached tile references and index generation.
- `offlineCache.ts` enumerates exact Web Mercator tile coverage. It rejects oversized zones instead of sampling and omitting tiles.
- `offlineTileCache.ts` stores requested vector tiles in a dedicated Cache Storage cache with a 1,200-tile LRU limit. Zone manifests pin referenced tiles; tile URLs shared by zones use one cached response. Unpinned, least-recently-used tiles are evicted first.
- The cache flow extracts named point and classified polygon features from each downloaded vector tile, using polygon centroids as search coordinates. It writes a generation-keyed index, then commits the matching tile manifest and zone state. A zone is not ready if tile fetching, index persistence, or the manifest commit fails.
- Startup verifies that every tile URL in a ready zone's manifest still exists. The service worker checks this dedicated cache before its general map-resource cache. Settings manage app-shell resources separately from map resources; clearing the map cache removes map tiles, map indexes, and tile references and marks affected zones incomplete.
- Search reads the index generation associated with the selected bounds and max zoom, then filters results to those bounds. An incomplete zone may still have a usable index, but map tiles must be recached before the zone can be ready again.

The index contains named point and classified polygon features supplied by the fetched vector tiles. Raster tiles are not searchable, and browser storage quotas or eviction can remove cached data.

## Map style settings

- `mapStyle` is an optional field in the browser's `UserSettings` record. It stores only explicit supported choices; `normalizeMapStyleChoices` drops unknown keys and invalid values, and `resolveMapStyle` supplies defaults. Journey timelines and exports do not contain these device preferences.
- `useMapStyle` shares the resolved choices between the Settings controls and the map Layers popover's Style tab. Updating the traveller marker only replaces its MapLibre HTML marker; camera movement and map-style reloads remain tied to their existing effects.
- `MapCanvas` builds the traveller marker from a shared CSS size variable, anchors the pin at its tip and other markers at their centers, and keeps the place name as its accessible label. Direction-arrow rotation comes from the final segment of the latest journey leg. Motion state controls the pulsing ring without changing the marker choice.
- `routeStyle` and `routeColor` are independent explicit `mapStyle` choices. `routeLineAppearance` defines solid, round-dashed footsteps, inked-underlay, and blurred-glow paint; the walking route, active leg, muted legs, and routed travel animation use the same appearance. Paint updates do not rebuild route sources or refit the camera. The moving head follows the selected route colour; unrouted travel and journey legs remain grey and dashed.
- Companion visibility remains an explicit `mapStyle` choice. `PersonaProfile.color` is an optional browser-settings value; `personaColors.ts` validates explicit palette colors and derives an unpersisted stable fallback from the persona id. Entry speaker resolution uses the current profile color, while persona ids in stored entries keep a stable fallback after profile deletion.
- A companion uses a separate MapLibre HTML marker so it can remain at a screen-space offset from the traveller. During walking-beside travel, `MapCanvas` updates its coordinate along the route with a 150 ms lag. The marker's DOM contains the accessible token and its Talk/Hide card; bundled portrait crops use CSS `object-position` and cross-fade only while motion is enabled.
- Companion colors are applied to a small outlined dot beside the persona name and to companion-suggested map-highlight layers. The hover card names the suggesting persona; manual highlights retain the default lime color.
