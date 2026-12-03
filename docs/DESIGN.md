# Design direction

This is the source for the product's philosophy, design rules, visual language and UX patterns. Read it before planning or building any UX or UI work. Other documents say what exists (`PRODUCT.md`), how it's built (`ARCHITECTURE.md`) and why individual choices were made (`DECISIONS.md`). This one says what every feature should feel like and which rules it must keep.

When this file and another document disagree on a principle, this file wins. When it is silent, follow the closest existing pattern in the app and add the rule here.

## 1. What the app is

A walk through real places with a companion, told like a visual novel. The places, streets, names and photos come from OpenStreetMap and Wikimedia Commons. The companion and the story are invented, and say so.

- **The photo is the stage.** A real photo of where you are fills the screen as scene art. The map is the world you move through, opened in its own panel. It is never the background.
- **The dialogue box is the voice.** Narration reads as prose with a nameplate, not as chat bubbles.
- **The traveller leads.** The companion responds to what the traveller says and does. It never decides for them, and the story never has a fixed path.
- **It feels like a quiet trip,** not a dashboard, a feed or a game with scores. Data such as coordinates, sources and cache status is available on request (Field notes, the Scene panel), not always on screen.

## 2. Principles

Each principle is followed by what it means in practice. New features must keep all of them.

1. **The traveller decides; the story follows.**
   - Suggestions are offered, never applied without asking. Rules may suggest (a banner, a chip); only the traveller's picks and actions change things, unless they chose "Automatic".
   - Anything picked by hand stays put (for example, a scene pick locks the scene) until the traveller moves on or unlocks it.
   - The AI is told what the traveller chose and must not override it.
   - Free text is always available next to any choices. Choices are shortcuts, not the only path.
2. **It works without the AI, and without the chat.**
   - Every feature has a rule-based version built from map data, place facts, the clock, the weather and the traveller's actions. The AI adds wording and suggestions on top.
   - A slow, failed or missing AI reply never blocks or changes what the traveller can do. "Do" actions never wait for the AI.
   - A session with no typing at all is a supported way to play. Actions and picks add their own lines to the story.
3. **Honest about data.**
   - Photos are illustrative: always labelled "Illustrative photo · not a live view" with the author, licence and source link, and "Similar place, not this one" when taken far away. Photo pixels are never sent to the AI; only metadata is.
   - Facts show their data class: source-backed, cached, live or story-made.
   - Nothing pretends to be live, current or precise when it isn't (opening-hours tags are not "open now"; stop locations are not departure times).
   - Never invent businesses, addresses or facts that weren't in the data.
4. **Local-first and private.**
   - No accounts and no backend. Journeys and settings stay in the browser; device preferences (look, style, motion, narration) are not exported with journeys.
   - Network requests happen only on an explicit action or for data the current view needs, with a request budget. Offline, features fall back to cached data and say what needs a connection.
5. **Calm.**
   - One suggestion at a time, and not often (scene banners at most every 2 minutes). Nothing flashes, nags or counts streaks.
   - Motion follows the motion setting (On, Auto, Off). With motion off, every feature still works and still makes sense.
   - Changes apply in place: the map doesn't re-fly, the photo doesn't jump, panels don't resize on focus.
6. **Accessible by default.** Keyboard, screen reader, touch and contrast are part of a feature, not a later pass (see the checklist in section 6).
7. **Small, replaceable parts.** Providers (map tiles, geocoder, router, AI, weather) are optional and swappable. A missing provider degrades one feature, never the whole app.

## 3. Visual language

Use the existing tokens; don't introduce new colours, fonts or sizes without adding them here.

- **Colours.**
  - Base: dark green glass panels (`#12201ceb`), hairline borders (`#496b5a`), soft text (`#cdd8ce`), faint text (`#9fb4a4`).
  - Lime is the traveller and the primary action (`#c5e3a4`, bright `#d5ef9a`, muted `#9cbd83`).
  - Amber is for suggestions, notices and other speakers (`#e3c48a`).
  - Data classes are labelled in words (source-backed, cached, live, story-made). The mockups also colour them (green, teal `#8fc9bf`, blue `#93cdf0`, amber); the app doesn't yet, so use words first.
  - Each companion has its own colour, used for small dots and highlights, never for body text.
- **Type.** Narration and headings in Georgia (serif); controls in the system sans; labels and metadata in a small uppercase mono (`ui-monospace`, 9–10 px, letter-spaced).
- **Shape.** Rounded panels (16 px radius), buttons (8–10 px), pills for chips and banners. Glass panels with blur over the photo.
- **Selected state** is never colour alone: add a check icon, a filled background or `aria-pressed`/`aria-checked`.
- **Motion.** Animate only `transform` and `opacity`. Panels 220 ms, popovers and small reveals 160 ms, the scene photo cross-fade 650 ms. Respect `data-motion-preference`.
- **Layout breakpoints.** Wide (above 1100 px), 1100 px, 900 px and phone (520 px and below).

## 4. Layout contract

- **Stage:** the scene photo, or the ambient gradient when there's no photo.
- **Dock:** Map, Place, Journal on the left (a bottom bar on phones). Panels open and close only by explicit action, and are independent.
- **Left slot:** the Map panel. **Right slot:** one of Place, Journal (they stack), the Scene panel or Field notes.
- **Bottom:** the dialogue box with its nameplate, the action row and the free-text bar. Panels never overlap it; on narrower screens they are height-limited instead.
- **Over the photo:** at most one banner (top centre, between open panels) and the tag chips just above the dialogue box.
- **Phones:** panels become sheets from the top that end above the dialogue box; rows of chips, cards and actions scroll sideways instead of wrapping.

## 5. Patterns to reuse

Before designing a new control, use one of these. Mockups `mockups/01`–`08` show them.

| Pattern | Use for | Rules |
|---|---|---|
| Dock panel | A place to examine or choose, opened from the dock or a label | Header with eyebrow and serif title, close button, scrolls inside, Escape closes it and returns focus |
| Do / Say action row | Things the traveller can do here | Do actions run by rules and never wait for the AI; Say actions go to the companion and hide without one |
| Chips | Quick choices and refinements | Show only chips that lead somewhere, with counts where useful; selected chips get a check |
| Inline action menu | A few choices attached to a Do action or scene chip | The trigger exposes `aria-expanded` and `aria-controls`; choices stay in the scrollable row, Tab moves through them, Escape closes and returns focus to the trigger |
| Suggestion card | A ready-made choice with a preview | Only shown when its result already exists; says why it's offered ("Nearby", "Fits the time") |
| Banner | One timely suggestion | Icon, short message, a primary action and "Stay"; closes after 12 s or on the next action; never takes focus |
| Notice | Why something didn't happen | One short amber line, e.g. "No photo of the inside nearby; keeping this one" |
| Segmented control | 2–4 short text options | `SegmentedControl`: one tab stop, arrow keys move and select |
| Visual picker | Appearance choices | Preview tiles with a label, as in Map style |
| Switch | On/off settings | `role="switch"`, with a one-line description |
| Settings section plus popover | Device preferences | The same state in Settings and in a popover near what it affects; "Reset to defaults" and a "Customised" tag |
| Status pill | What a mode is doing right now, over the map | Top centre of the map, below the chips; dark glass, 32 px; key caps for keyboard help; help hides after 6 s; amber for a pause or problem; `role="status"`, never takes focus (`WalkStatus`) |
| Story entry | Something the traveller did | Italic, no speaker, saved with checkpoints so rewinding restores it |

## 6. Checklist for new UX work

Every UX item in a TODO file should answer these. They are how UX tasks are derived from a feature idea.

1. **Intent.** What does the traveller want, what do they do, and what do they see change?
2. **Control.** Is anything applied without asking? If so, can it be a suggestion instead, and how is it undone or locked?
3. **Without the AI, offline, and with no typing.** What happens in each case?
4. **Honesty.** What label, source or data class does it show? Could it be mistaken for live or real?
5. **Motion off.** What's the static version, and does it still make sense?
6. **Phone.** Where does it go at 390×844, and does it stay clear of the dialogue box?
7. **Keyboard and screen reader.** Tab order, keys, accessible names, and what's announced (politely, never stealing focus).
8. **Pattern.** Which pattern from section 5 does it reuse? If none fits, add the new one here.
9. **Story.** Does it add a story entry, and is it saved with checkpoints?
10. **Cost.** What network requests does it make, and what's the budget?
11. **Done.** What will the browser test click, and what will it check? (See "Definition of done" in `AGENTS.md`.)

## 7. Not this app

- No feeds, likes, streaks, scores, badges or anything designed to bring people back.
- No live camera views or imagery that could pass as live.
- No accounts, sign-in or server-side storage.
- No fixed storylines, forced choices or quests the traveller must complete.
- No dashboards of always-on data; detail lives one click away.
- No AI-generated photos presented as places.
