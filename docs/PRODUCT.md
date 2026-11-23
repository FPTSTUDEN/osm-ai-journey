# Product Brief

## Offline map zones

The default zone follows the map when the viewport moves outside it. Leaving a cached default zone selects a new uncached zone while keeping the old cache available; manually adjusted zones remain fixed. Users can adjust the zone by dragging its map handles or editing its bounds, and choose a maximum tile zoom. The selected zone's label, center, and bounds are visible, and a new uncached area prompts users to cache it. Caching a zone downloads all requested OpenFreeMap vector tiles within the tile limit and builds a local search index from named point and classified polygon features.

A zone is marked ready only after its tiles, matching search index, and saved zone manifest are committed. Shared tiles are reused across zones, and tiles referenced by saved zones are protected from bounded-cache eviction. Clearing offline map data or detecting missing tiles marks the zone incomplete so it can be refreshed.

Offline search covers named point and classified polygon features present in those vector tiles. It cannot find places omitted from the tile data, features available only in raster maps, or uncached online-geocoder results. Browser storage limits and browser-managed eviction mean offline availability is not permanent. Settings show counts and available size estimates for each offline zone, journey/conversation storage, and other cache categories, with scoped deletion controls and confirmation. Journey reset or deletion exports a JSON backup first. Message text is kept out of the storage overview and remains available through the conversation UI.

## Map style

Map style is available in Settings below Map look and in the map Layers popover's Style tab. Both controls share the same device setting and update markers immediately without changing the map view. The default lime pin preserves the existing appearance; users can also choose a pulsing dot, compass token, or direction arrow. The pulsing dot becomes static when motion is off, and the direction arrow follows the latest journey leg (north before the first move).

The companion can be hidden, shown as a badge on the traveller, or shown walking beside them. The walking token follows route animation slightly behind and moves to the other side if it would cover the selected place's map label. It uses a circular crop of the active persona's bundled portrait, or the persona's initial if no bundled sprite is available. Each persona has a companion colour in Settings; an uncustomized persona gets a stable colour based on its id. That colour appears as a small chat-name dot and colours companion-suggested map highlights. The token opens a card with Talk and Hide actions. Map-style choices stay in browser settings rather than journey files.

Walking routes and routed journey legs can use a solid, dotted-footstep, inked, or glowing line. Choose the theme's lime or the active companion's colour; earlier routed legs keep the same style at lower opacity. Unrouted transitions remain grey and dashed so they are not mistaken for calculated walking routes. These choices update the map without moving the camera. Route colour uses the companion's stable per-persona fallback when no explicit colour has been chosen.

Walked roads can be shown as a soft, wide underlay made only from saved routed-leg geometry, including when using offline tiles or a local PMTiles archive. New walked geometry fades in when motion is enabled and appears immediately when motion is off. Road emphasis can stay Normal, brighten and widen footpaths, or dim other roads to half opacity while keeping walked roads and routes prominent. Resetting road style restores the map's original paint, including when App colours are enabled.
