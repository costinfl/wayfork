# Wayfork — Changelog

> Historical record only. Do not read during normal sessions — resume from
> `docs/STATUS.md`. Consult this file only when debugging a regression.
> New entries are PREPENDED at the top of the session history — newest first.

## Session history

- **v3.5.0** — Opening hours on stops (from Discover, Ideas, or typed) and
  the readiness "closed" check (a warning on arrival, a hint when closing
  before you leave) with an hours chip in the row.
  - Tests: 497 → 501. Playwright: a Discover museum open 18:00–23:00 added
    at 11:10 → the badge "✓ Ready" → "1 left", and the chip "closed then".

- **v3.4.0** — Back on plan.
  - `go.ts` deviation detection (late / off-route / ahead) and
    `travelMinutes`.
  - GoPanel's "Stick to the plan?" card: directions back, push today (plus
    save to plan), skip, keep this place, free time, and open-now nearby
    suggestions.
  - TripView `shiftDay` / `keepPlace`.
  - Fixed in the browser check: the push estimate assumed walking 16 km
    (275 min); it's now about 74 min by taxi or transit.
  - Tests: 490 → 497. Playwright: Rome example, 07:45 in Bucharest during
    check-in, located in the city centre → "Running late — 16.1 km from
    Henri Coandă Airport", push applied; 1440×900 and 390×844.

- **v3.3.0** — Readiness.
  - `domain/readiness.ts` with its checks; the header badge and checklist
    (each item jumps to its spot).
  - The "How do you get here?" row prompt with Walk or drive / Transit
    routes.
  - Go opens automatically on the trip's dates.
  - A false positive fixed in the browser check: a travel-home day counted
    as empty.
  - Tests: 481 → 490. Playwright: the Rome example reads "✓ Ready"; a fresh
    wizard trip reads "2 left" (its explore days), with the checklist at
    1440×900 and 390×844.

- **v3.2.0** — One way in.
  - `NewTripWizard` (where → when & who → optional AI draft), landing on
    Day 1 in Explore.
  - `scaffoldTrip` `daysPer` / `travellers` / `currencies` / `name`, and
    short-city `tripName`.
  - `PlanTripForm` removed; Import a trip file in the menu.
  - `ExplorePanel` (Ideas · Nearby · Search) with `SearchView`;
    Discover / Ideas `embedded` mode and "+ Add to Day N".
  - Deduplicated currency chips.
  - Tests: 477 → 481. Playwright, desktop and phone: wizard → AI step → Go
    to my trip → Explore → Search → add → the stop is in Plan.

- **v3.1.0** — Edit in place: Edit mode removed; "+ Add stop here" lines;
  per-stop and per-day ⋯ menus; drag to reorder; "+ Day"; tap-to-add any
  time; empty states for the day and Costs.
  - `ui/Menu.tsx` (shared; opens upward near the bottom).
  - `mutate.moveSlotTo`.
  - Tour step 5 anchored to "add-stop".
  - Bug caught in the browser check: the add-stop line sat under the
    row's padding and could not be clicked (now raised); the ⋯ menu moved
    to the row's top-right corner.
  - Tests: 472 → 477. Playwright: menus, add-stop form, and a real drag
    reorder at 1440×900; plan and add-stop at 390×844.

- **v3.0.0** — Structure: trip header with ☰ menu, Plan / Explore / Costs /
  Go tabs, and a phone layout with a full-screen planner and a Map toggle.
  - `TripHeader` + `PlannerTabs`.
  - TripView sections, with `belowHeader` panels from the app shell.
  - `SideSheet` rewritten for phones (`useSheet`).
  - TripMap "Layers" on phones.
  - `GoPanel inline`.
  - Bugs caught in the browser check: the desktop collapse button covered
    the ☰ menu; the phone map opened at world zoom (inset counted the
    hidden planner).
  - Tests: 466 → 472. Playwright: plan / menu / explore / costs at
    1440×900 and 390×844, plus the phone map with Layers open.

- **v2.13.1** — Photos in the Ideas panel.
  - `Idea.image` / `wikidata` / `wikipedia` are read from the listing
    templates, and `IdeasPanel` looks them up via `fetchPoiPhotos`.
  - `photos.ts` chunks lookups in 50s.
  - Tests: 464 → 466. Playwright: all three sources produce a thumbnail.

- **v2.13.0** — PDF export and Go mode.
  - `PrintTrip` print view, a map snapshot via `map/snapshot.ts`, and
    @media print CSS (a dark page background showed in the first PDF; fixed
    with `color-scheme: light !important` on html/body).
  - `go.ts` (`dayTimeline`, `goStatus`, `localNow`, `dayClock`), `GoPanel`
    (now/next, live departures, opt-in position with distance), the `me`
    map layer, and the "▶ Go" button.
  - Bugs caught in the browser check: Go compared "now" against post-flight
    local times (an hour off), fixed with day-start-clock windows; and the
    panel was trapped by the sheet's transform, fixed with a portal.
    `fmtDistance` shows whole km past 100 km.
  - Tests: 455 → 464. Playwright: a PDF generated and inspected; Go mode at
    1440×900 and 390×844 with simulated location and clock.

- **v2.12.0** — Ride times, Discover photos, Wikivoyage ideas.
  - `RideInfo.tz` / `boardStopId` from `/plan`, with local ride times in
    the step panel; the plan fixture is regenerated with stop tz and id.
  - `photos.ts` (OSM tags → Wikipedia pageimages → Wikidata P18), with
    thumbnails in Discover rows; `Poi.commons` / `Poi.image`.
  - `wikivoyage.ts` listing parser and fetcher; `IdeasPanel` with tabs and
    "+ Add to day".
  - Bug caught in the browser check: the Ideas effect depended on the state
    it set and cancelled its own request; fixed with a ref, plus a
    slow-network regression test.
  - Tests: 443 → 455. Playwright-checked with stubbed Overpass, Wikipedia,
    Commons and Wikivoyage.

- **v2.11.0** — Step-by-step (improvements Phase 3).
  - `RideInfo` on micro-steps from `/plan` legs, plus START/END renaming.
  - `fetchTransitPlans` (≤ 3, distinct) and `rideSummary`; a chooser for
    the 🚆 Transit button.
  - `domain/directions.ts`: OSRM steps → instructions, `mapsLink`.
  - `StepChip` expands to ride detail, on-demand directions and "Open in
    Maps"; timeline "↗ Maps"; no "0km" on short walks.
  - Tests: 433 → 443. Playwright-checked with the recorded `/plan` and OSRM
    fixtures: a chooser with 3 itineraries, add one, ride panel, 11-step
    directions.

- **v2.10.0** — Search and tap-to-add (improvements Phase 2).
  - Photon `searchPhoton`/`reversePlace` in `geocode.ts`, with recorded
    fixtures; `SlotForm` searches POIs (city search as the fallback).
  - The `MapSearch` box on the map, a search pin and card, and "+ Add to
    day".
  - Edit-mode tap-to-add with a reverse lookup.
  - `openingHours.ts` and Discover's "closed at" warning.
  - Wording: "✎ stop".
  - Tests: 422 → 433. Playwright-checked with stubbed Photon: search →
    pin → added as stop 4; a tap in edit mode → named pin.

- **v2.9.0** — First-run clarity (improvements Phase 1).
  - `ui/Welcome.tsx`: a first-run card with Plan / Explore / Import.
  - `domain/tour.ts` + `ui/Tour.tsx`: a 5-step guided tour anchored by
    `data-tour`, skipping missing anchors, replayable with "?".
  - Wording: stop/option instead of slot/variant in the UI; "(example)"
    trips; labelled map toolbar; "◎ Reachable".
  - Tests: 417 → 422. Playwright-checked: welcome, the full tour on
    1440×900 and 390×844, no page errors.

- **v2.8.0** — Drag pins; dark planner sheet.
  - **Drag.** `TripMap` handles mousedown/touchstart on the `stops` layer
    (focused stops, editors only; 5 px threshold so taps still select) and
    reports `onMoveStop`. `mutate.setSlotPlace` moves the place and drops
    `estimated`. `TripView.moveStop` saves, shows an Undo notice (8 s), and
    backs the timeline's "✓ confirm" link.
  - **Theme.** `C` → CSS variables with light and dark palettes in
    `index.css`; hard-coded greys/whites in forms replaced; `applyTheme`
    called at load and from the map toggle (`wayfork.mapDark`).
  - Tests: 412 → 417. Playwright-checked: dark and light sheet, a pin
    dragged at Fiumicino, Undo.

- **v2.7.0** — Reach and transit lookups depart at the planned time.
  - **New `domain/departure.ts`.**
    - `fetchTimeZone` (Open-Meteo, cached per area in memory and
      localStorage, de-duplicated in flight).
    - `zonedToUtc` (Intl offset, two passes for DST; longitude fallback).
    - `timetableDate` (trip dates outside today…+28 d move to the next same
      weekday).
    - `slotDeparture` (instant + label).
  - **`TripView`.**
    - Reach rings use the slot's scheduled end, on its own day; the note
      reads "departing Thu 10:17 …".
    - `addTransitOption` passes the slot's scheduled start as `time`.
  - Tests: 400 → 412. Playwright-checked: the Rome FCO flight slot ends
    10:17 → one-to-all `time=2026-10-22T08:17:00Z` (the next Thursday, CEST).

- **v2.6.0 shipped** — v2 (v2.0.0–v2.6.0) fast-forwarded from
  `claude/stoic-allen-ttugda` into the deploy branch, so the live site jumps
  from v1.3.2 to v2.6.0. The preview is retired: deploy.yml is back to
  production only, and the next deploy drops `gh-pages/v2/`. Tagged
  `v2.6.0`.

- **v2.6.0** — Discover within a reach ring.
  - **`reach.ts`.** `reachMinutes(bands, p)` gives the smallest band
    containing a point; `reachRadiusM(origin, bands, max)` gives a circle
    covering the bands up to `max`.
  - **`DiscoverPanel`.**
    - A `reach` prop (fed by `TripView` from the ◎ overlay).
    - A "Within reach" select that replaces the radius select. It centres
      on the ring's origin, sizes the radius to the ring, filters results to
      the bands and tags them "◎ ≤ N min".
    - The anchor jumps to the ring's slot.
    - `onResults` now reports the filtered list on every change.
  - Tests: 396 → 400. Playwright-checked with Rome FCO, walk 15′ (radius
    1236 m, 24 of 72 stubbed sights kept).

- **v2.5.0** — Live vehicles: filter by transport type.
  - **`liveTransit.ts`.**
    - New `trolleybus` mode, and a distinct per-type `MODE_COLORS`
      palette.
    - `TripDetails.routeType`, with mode set to trolleybus for GTFS 11 or
      800–899.
    - `isTrolleybusRouteType`, `lineKey`, `vehicleCategory`,
      `countByCategory`, `filterVehicles`.
  - **`layers.ts`.** `setVehicles(..., { trolleyLines, show })` filters
    vehicles and colours them by category.
  - **`TripMap`.**
    - The "N live" chip opens per-type toggles with counts (additive, saved
      to localStorage) and a "Show all" button.
    - Bus lines are classified as trolleybus via one `/trip` lookup per
      line (`limiter(2)`, cached) while the panel is open.
  - Tests: 389 → 396. Playwright-checked with a re-timed Bucharest feed
    (197 vehicles, 51 trolleybuses detected).

- **v2.4.0** — Departures board.
  - **`liveTransit.ts`.**
    - `parseStops`/`fetchStopsInView` (MOTIS `map/stops`, de-duplicated,
      modes mapped).
    - `parseDepartures`/`fetchDepartures` (`stoptimes`: line, headsign,
      real/scheduled time, delay only when real-time, track, tz,
      cancellation; sorted).
    - `TripStop.stopId`, so a vehicle's route stops can open the board.
  - **`layers.ts`.** `transit-stops` circles (z15+, mode-coloured ring)
    and labels (z16.5+); `setTransitStops`; `stopId` on `selected-trip`
    stops.
  - **`TripMap`.**
    - Stops are fetched on `moveend` while Live is on (debounced; cleared
      below z15 or with Live off).
    - Stop clicks open the board; departures refresh every 30 s while the
      tab is visible.
    - A departure opens the trip card stacked under the board; Esc closes
      the card first.
    - The panel column scrolls.
    - The legend gains a "Stop" entry.
  - **New `DeparturesBoard.tsx`.**
  - **Card fix.** `presence` (waiting/live/gone) replaces `gone`, so a trip
    picked before it departs doesn't say "No longer in the live view".
  - **Fixtures.** Real, trimmed Lisbon `map/stops` and `stoptimes`.

  379 → 389 tests. Playwright (stubbed with real Lisbon data re-timed to
  now): tap "Sul e Sueste" → six departures (711 → Alto Damaia in 3 min, a
  live "+4 min" on the 794); tap the 711 → its Carris trip card (35 stops)
  with its route drawn.

- **v2.3.0** — "＋ Use in my plan" on the live-vehicle card.
  - **`liveTransit.ts`.**
    - `tripSegmentLine`: the shape cut between the stops' nearest points,
      searched forwards; straight line without a shape.
    - `tripToVariant`: optional walk (100 m – 3 km), a ride step typed by
      mode, labelled "Tram 23 → headsign", duration from stop times,
      distance from the segment, with from/to/geometry, then an optional
      walk; estimated; cost 0.
    - `tripSlotTitle`, `tripLineLabel`.
  - **`VehicleCard`.** A `UseInPlan` form: From limited to stops not yet
    passed, To after From, Add as (end of day / after a slot / option for a
    slot); errors shown inline; "Added ✓".
  - **`TripMap`.** `onUseTrip` prop passed through with the focused day's
    slots.
  - **`TripView.addLiveTrip`** (editors only).

  370 → 379 tests. Playwright, with stubbed live data (real Bucharest tram 23
  trip): tram → Use in my plan → after "Hotel → Otopeni Airport" → Add. The
  slot "Tram 23: Pasaj Marasesti → Zetarilor" (32 min) appears, the day
  ripples, and the map draws it dashed (estimated) along the tram line.

- **v2.2.0** — Tap a live vehicle for its trip card. Each `map/trips`
  segment carries its `tripId`; MOTIS `/api/v6/trip` returns the whole trip
  as an itinerary (verified live on NYC bus QM32 and Bucharest tram 23).
  - **`liveTransit.ts`.**
    - `parseTripDetails` joins non-WALK legs, keeping boundary stops once;
      real and scheduled times, track, tz; wheelchair, bikes, alerts;
      shape decoded at the response's precision.
    - `fetchTripDetails` (cached).
    - `tripProgress`: the next stop is the first arrival still ahead; delay
      is real − scheduled, only when real-time.
  - **`layers.ts`.** Vehicle features carry `tripId`, `mode` and
    `selected`; a `vehicles-selected` ring; a `selected-trip` source with a
    route line and stops (passed dimmed).
  - **`TripMap`.** Click handlers on dots and 3D boxes; card state; Follow
    (`easeTo` on the 500 ms tick); a `gone` state when the vehicle leaves
    the feed; Esc closes; Live off clears.
  - **New `VehicleCard.tsx`.**
  - **Fixture** `motis-trip-nyc-qm32.json` (real, trimmed; the alert was
    added for tests).

  359 → 370 tests. Playwright, with the live feed stubbed by the real
  Bucharest segments re-timed to "now" and the real tram 23 trip: tapping
  the tram shows "23 → Zetarilor · STB SA", next stop Pasaj Mărășești, the
  three live STB alerts and the full stop list; its route is drawn in line
  red.

- **v2.1.2** — Transit legs only follow believable plans.
  **Bug:** the built-in Rome trip's "Leonardo Express + tram" (FCO →
  Trastevere) was drawn via Cagliari, Brussels, Lille/Paris, Lyon, Torino and
  Genova.
  **Root cause** (verified live): the leg had no step stations, so it was
  planned as one transit leg. `fetchTransitPlan` sent no time, mode or
  duration limits and took itinerary #1. All 5 Transitous answers for that
  pair start with flights (FCO→CAG→CRL/MUC) and take 20–24 h. Transitous
  apparently lacks the FCO rail link (excluding AIRPLANE leaves zero
  itineraries).
  **Fix:**
  - **`fetchTransitPlan`.**
    - `GROUND_TRANSIT_MODES` (no AIRPLANE).
    - A default `time` of tomorrow 10:00.
    - An optional `maxTravelTime`.
    - The first itinerary passing the new `plausibleItinerary` check: no
      flight legs, distance ≤ max(3× straight line, straight line + 5 km),
      within the cap.
    The 🚆 Transit button benefits too.
  - **`legs.ts`.** `VariantLeg.durationMin` (the summed step minutes);
    `transitBudgetMin` = clamp(3×min + 30, 60, 600), sent as
    `maxTravelTime`.
  - **Fixture.** A trimmed real response
    (`__fixtures__/motis-plan-fco-detour.json`) drives the regression test.

  352 → 359 tests. Playwright: Rome FCO → Trastevere now comes in by road;
  Sicily and Lisbon are unchanged where Transitous still has plans.

- **v2.1.1** — Route colours with one meaning each. **Problem:** active
  segments sometimes turned orange, and the first alternative was the same
  orange (`#f59e0b`), so "estimated" and "another option" looked identical.
  **Fix:**
  - The active route is always blue.
  - Estimated active segments are dashed blue, on a separate filtered layer
    (`line-dasharray` isn't data-driven), with a dimmed glow so the gaps
    stay visible.
  - `ALT_COLORS` drops orange (purple, teal, rose, lime, gold).
  - New collapsible legend in `TripMap`: SVG swatches for your route,
    estimated and alternatives.
  - The reach panel moved into the toolbar column.

  349 → 352 tests. Playwright-verified:
  - Lisbon day 2: blue route, purple alternative, no orange lines.
  - An upgraded v1 Rome trip: the guessed leg is drawn dashed blue.

- **v2.1.0** — Micro-step routing and calmer alternatives, from preview
  feedback: dashed and solid lines mixed cluttered the view, and walks and
  transit "flew" over buildings as straight lines or arcs.
  - **New `domain/legs.ts`.**
    - `variantLegs` turns micro-steps into legs; a step's `from`/`to`/
      `geometry` split the chain into exact legs.
    - The profile of a merged run is: flight → arc, else any public
      transport → transit, else driving beats foot. Movement with no step
      describing it is inferred as foot (up to 2.5 km) or driving.
    - `resolveLegLine` routes foot/driving via OSRM, and transit via the
      leg lines of a Transitous plan with a road fallback.
    - `limiter(2)` throttles lookups.
  - **`overlay.ts`.** Tracks carry `legs`/`legLines`/`altIndex` instead of
    a single profile.
  - **`TripMap`.**
    - Routes every leg of every variant in the focused day, not just the
      active road/foot line, with a module-level cache shared across
      remounts.
    - Redraws use an alive ref, so lookups still landing after several
      redraws aren't dropped.
    - Hover state is set on both the track and its badge.
  - **`layers.ts`.** Alternatives are solid, faint (0.3/0.07), offset per
    alternative, and lit on hover; badges fade to 0.45.
  - **`route.ts`.** FOSSGIS `routing.openstreetmap.de` foot/car first
    (verified CORS `*` and real footpaths: 2.1 km on foot vs 3.5 km by car
    for the same hop), the demo server as fallback.
  - 336 → 349 tests. Playwright-verified against the live services:
    Sicily trains follow the coastal railway, the Lisbon tram follows the
    riverfront, alternatives sit faint beside the active line.

- **v2.0.0** — Map-first canvas, inspired by mnml.ro/radet and /stb. Breaking;
  on branch `claude/stoic-allen-ttugda`. **Research:** the two sites' JS
  bundles use Next.js (Turbopack) on Vercel with Supabase auth/realtime, and
  MapLibre GL 5 by default, with Mapbox GL 3.9 + Standard style on `/mapbox`.
  Their `/map-style.json` is 8 layers over OpenFreeMap `planet` with
  fill-extrusion buildings. They draw GeoJSON circle/line/fill layers with
  blurred glow underlays and feature-state highlights; pitch 55–60, `hash`
  camera. Vehicles are polled through `/api/stb/vehicles` server proxies
  (paused when hidden), shown as dots, and become three.js
  InstancedMesh boxes in a custom layer when zoomed in.

  **Built:**
  1. **Schema v2.** Required `slot.place`; geometry moved from variants onto
     micro-steps, plus `from`/`to`; `Place.estimated`;
     `Trip.schemaVersion: 2`.
  2. **`domain/migrate.ts`**, run inside `parseTrip`:
     - backfills a missing place from the nearest anchor, flagged
       `estimated`;
     - moves variant geometry onto the steps;
     - leaves a malformed place for `parseTrip` to reject;
     - repairs mixed-version documents the v1 site edited;
     - keeps a non-persisted WeakMap report (with the raw v1 JSON) per
       migrated trip.
  3. **`data/migrateStore.ts`** runs after every load and is idempotent:
     - backs up v1 JSON in localStorage;
     - refines places with Photon `searchNear`, 1.1 s apart, accepting hits
       within 50 km;
     - re-validates, then does a version-guarded save with one retry on
       conflict;
     - skips shared-in trips.
     `V2MigrationBanner` offers Review and "Download v1 backup".
  4. **`ui/SideSheet.tsx`**: a right panel on desktop and a draggable 3-snap
     bottom sheet on mobile. It publishes its inset so camera fits keep
     content out from under it.
  5. **`ui/map/TripMap.tsx`** + **`layers.ts`**:
     - a body-portalled full-viewport map that replaces `DayMap.tsx`;
     - generated dark/light styles (`scripts/gen-map-styles.mjs`);
     - Day/Whole-trip scope, 3D tilt, theme toggle;
     - attribution moved bottom-left;
     - a WebGL-failure fallback.
  6. **`domain/overlay.ts`**: every variant track across all days, with
     Δtime/Δcost vs the active variant, distinct alt hues, and a cross-day
     origin.
  7. **`domain/liveTransit.ts`**: MOTIS `/api/v6/map/trips` parsing
     (precision-5 polylines), time interpolation along segments, and
     `vehicleFootprint` for 3D fill-extrusion boxes, which replaced three.js
     (no new dependency).
  8. **`domain/reach.ts`**: MOTIS `/api/v6/one-to-all` plus a walking
     travel-time grid, cut into 15/30/45-minute bands with non-overlapping
     row runs and per-row source pruning (903 stops ≈ 0.25 s).
  9. **UI and prompt:** a ◎ reach button per slot; timeline stop numbers fly
     the map to the stop; `TripForm` asks where the trip starts; `SlotForm`
     requires a place (pre-filled with a `guessPlace` estimate). The prompt
     contract requires a place on every slot.

  MOTIS and OpenFreeMap were reachable from the sandbox this session, so
  `src/domain/__fixtures__/` holds trimmed real responses. 284 → 336 tests.

  Playwright-verified against the real tiles and API: day and whole-trip
  views, transit reach rings at OTP, live buses at OTP, mobile sheet, and a
  v1 trip upgraded with its backup kept. That pass found and fixed three
  bugs the mocks couldn't: a `zoom`-inside-`case` paint expression, the
  `.maplibregl-map` relative positioning collapsing the canvas, and the
  hash-restore check being defeated by MapLibre's own early hash write.
- **v1.3.2** — Timeline marker numbers. New pure `slotMarkerNumbers(day):
  Map<slotId, number>` in `domain/geometry.ts` — numbers located slots in
  schedule order, giving slots that share the exact same place the same
  number (mirrors the map's marker-dedup logic exactly, and is independent
  of `activeVariants` since numbering only depends on which slots have a
  place). `DayMap.tsx`'s marker-drawing loop now calls this instead of its
  own inline `placesSeen` string-key dedup, so the two can't drift.
  `WayforkApp.tsx`: a `useMemo`'d `markerNumbers` map renders a small
  circular badge (same visual style as the map pins — `C.line` circle,
  white number) next to each slot's title in the timeline, shown only when
  the map panel is open (`showMap`) and the slot has a place. Addresses a
  usability gap: a day with several slots clustered at/near the same place
  (e.g. an airport transfer + check-in + gate) drew multiple numbered
  markers on the map with no way to tell from the timeline which slot was
  which. 281 → 284 tests (3 new `slotMarkerNumbers` cases in
  `geometry.test.ts`); Playwright-verified (badges render correctly:
  ①/①/②/③ matching two same-place airport slots, the flight, and the
  transfer, no console errors).
- **v1.3.1** — Map zoom controls + Supabase keep-alive. `DayMap.tsx`:
  `scrollZoom: true` on the MapLibre init (was explicitly `false`), and a
  `−`/`+` button pair added to the same top-right button row as the ⛶
  fullscreen toggle, calling `map.zoomIn()`/`zoomOut()`; the row is now a
  flex container (`absolute top-2 right-2 flex ... gap-1`) instead of the
  fullscreen button being independently `absolute`-positioned, which moved
  the fullscreen-test assertions one level deeper (`.parentElement
  .parentElement`). MapMock in `DayMap.test.tsx` gained `zoomIn`/`zoomOut`
  recording into a hoisted `zoomCalls` array; new test clicks both buttons.
  280 → 281 tests. Separately, this session's "Failed to fetch" report on
  magic-link sign-in turned out to be the free-tier Supabase project having
  auto-paused from a week of no API traffic (confirmed via `query_logs` —
  zero `edge_logs` entries in 24h — then fixed by restoring the project in
  the dashboard); added `.github/workflows/keep-alive.yml`, a daily
  `workflow_dispatch`-able cron that `curl`s
  `GET /rest/v1/trips?select=id&limit=1` with the URL/anon key grepped live
  out of `src/data/supabaseConfig.ts` (no secrets needed — it's the public
  anon key) so the project never goes a week idle again.
- **v1.3.0** — OpenFreeMap vector tiles: the day map swapped Leaflet + OSM
  raster for **MapLibre GL + OpenFreeMap** (Liberty style, keyless,
  unlimited), retiring the OSM tile-usage-policy risk open since v0.28 and
  completing the free-API integration roadmap (v1.0–v1.3). `DayMap.tsx` was
  rewritten from Leaflet's per-object imperative layers to MapLibre's
  data-driven model: an init effect creates the map and, on style `load`,
  adds one `tracks` GeoJSON source with two line layers — `tracks-active`
  (solid) and `tracks-alt` (dashed, the only interactive one, so "no click
  handler on the active route" now holds by construction) — plus a
  `discover-area` polygon source; a separate redraw effect (guarded by a
  per-instance `styleReadyRef` so a stale-closure redraw can't touch a
  freshly-recreated map's sources on fullscreen toggle) calls `setData` and
  reconciles HTML markers. Focus uses `setFeatureState` highlight;
  fitBounds/jumpTo/resize replace Leaflet's setView/fitBounds/invalidateSize.
  New pure `circlePolygon(center, radiusM, points)` in `domain/geometry.ts`
  (+ test) generates the Discover search-radius as a real GeoJSON polygon,
  since MapLibre has no metres-accurate circle primitive. Coordinates stay
  `[lat,lon]` everywhere; a `toLngLat` flip is applied only at the MapLibre
  boundary, mirroring route.ts's OSRM handling. package.json: removed
  `leaflet` + `@types/leaflet`, added `maplibre-gl` (ships own types). The
  lazy map chunk grew ~46→288 KB gzip (full WebGL vector renderer) but the
  entry bundle is unchanged. 277 → 280 tests; DayMap's 7 tests preserved
  against a new `maplibre-gl` mock; Playwright-verified (stubbed style —
  markers/route/fullscreen render, WebGL works headless; the live Liberty
  basemap needs the real deploy).
- **v1.2.0** — Transit micro-steps via Transitous. New `domain/transit.ts`:
  `fetchTransitPlan` calls the MOTIS 2 `/api/v6/plan` endpoint
  (`api.transitous.org`, keyless/worldwide) and parses the best itinerary
  defensively — `mode` → the app's `StepType` set (unrecognized modes fall
  back to "transfer" rather than being dropped), `duration`/`distance` per
  leg with a haversine fallback when either is missing, and `legGeometry`'s
  encoded polyline decoded via a small standalone Google-polyline decoder.
  `transitItineraryToVariant` turns the result into a `VariantNode` — one
  micro-step per leg, always `estimated: true`, and a new optional
  `geometry?: [number, number][] | null` field carrying the whole route's
  line. A 🚆 Transit button next to "+ variant" (shown once a slot and the
  nearest earlier placed slot both carry a map place, via new
  `previousPlace`) fetches and saves it in one click. `ui/DayMap.tsx` now
  draws a variant's stored `geometry` directly instead of the schematic arc
  metro/train previously fell back to (real transit shapes, active or not),
  closing the "no real transit geometry" gap open since v0.28. Response
  schema caveat: MOTIS's interactive docs both 403'd automated fetches and
  the sandbox can't reach the live endpoint, so parsing leans on the public
  OpenAPI spec plus defensive fallbacks throughout — see
  `docs/INTEGRATIONS.md` for the full note. Roadmap: OpenFreeMap tiles →
  v1.3.0. 260 → 277 tests.
- **v1.1.1** — component/UI test coverage for the big components (the open
  item deferred since v0.28); 236 → 260 tests. WayforkApp: the v0.25
  conflict→merge→retry path driven through the DOM (retry carries the fresh
  version + both sides' changes; info banner; bounded three-attempt bail-out
  with reload + warn banner) and the three v0.26 sync-poll guards under fake
  timers (empty-poll keep, stale-token skip, post-write grace). CRUD forms:
  equal/percent/fixed split payloads + payer, opening-hours checkpoint
  window + clear-to-null + the validateTrip-returned rejections, trip/day
  happy + rejection paths — all via typed spy onSave. TripView: variant
  switch ripples rendered times, ok/amber/red checkpoint banners, day tabs,
  viewer-mode gating. Injection seam: WayforkApp takes an optional `deps`
  prop (localStore/auth/remoteStore/collab) defaulting to the real clients
  (runtime unchanged); TripView gained an `export` keyword. Test-only —
  no behavior change, no tag. README truth-pass, changelog re-sort + prepend
  rule, trip-prompt schema sync (tz/opensMin), CLAUDE.md additions
  (typecheck command, trip-prompt runtime-asset note). The "queue authored
  workstreams in STATUS" step was skipped: both workstreams (plan-a-trip
  wizard, day-journey map) had already shipped as v0.27/v0.28. No version
  bump.
- **v1.0.1 + v1.1.0** — Field-feedback round on v1.0.0. Fixes (v1.0.1): the
  admin panel's "Failed to fetch" was a doubly-failing CORS preflight
  (`apikey` missing from Access-Control-Allow-Headers + verify_jwt 401-ing
  the OPTIONS request) — headers widened, admin-users redeployed v2 with
  verify_jwt off (handler self-gates on the admin JWT); Overpass hardened
  (bare `historic=*` narrowed to tourist-grade values, `[timeout:12]` with a
  matching 12 s client abort per endpoint, third mirror overpass.private.
  coffee, and `fetchPois` now returns null-on-failure vs []-on-empty so the
  panel can show "Overpass is busy — Retry" instead of a silent empty
  state); Discover only fires from its explicit 🧭 button. Features
  (v1.1.0): desktop wide view (~92 % width, default on, persisted, toggle
  hidden below lg); the day map draws the search circle, a ⌖ center marker
  and amber POI pins for the last search (`discover` prop, deterministic
  fitBounds); a "Start from" select anchors discovery — added places insert
  right after the anchor (new `insertSlotAfter` mutation) and the anchor
  advances to each added slot; added slots connect with a real estimated
  leg via new `estimateLeg` in domain/route.ts (OSRM foot ≤2.5 km with
  distance-derived walk time, driving beyond with OSRM duration, haversine
  ×1.3 fallback; variant flagged `estimated`). Transitous → v1.2.0,
  OpenFreeMap → v1.3.0. 236 tests; Playwright-verified.

- **v1.0.0** — Free-API integrations, phase 1: POI discovery + admin. New
  `docs/INTEGRATIONS.md` fixes the API strategy: the app is pure client-side,
  so keyless per-IP services (Overpass, Wikipedia, Open-Meteo, OSRM,
  Transitous, OpenFreeMap) scale per user, while keyed free tiers
  (Mapbox/MapTiler/Geoapify) pool one quota — keyless-first, roadmap
  v1.1.0 Transitous transit micro-steps → v1.2.0 OpenFreeMap vector tiles.
  **Discover panel** (`domain/poi.ts` + `ui/DiscoverPanel.tsx`, collapsed by
  default, beside the day map): Overpass QL nearby search (sights/museums/
  food/parks chips, 1/3/10 km radius, primary instance + kumi mirror
  fallback, distance-sorted, opening hours) with lazy Wikipedia/Wikidata
  extracts + thumbnails, and one-click "Add to day" → placed starter slot
  through the usual validate→save path. **Day map ⛶ fullscreen** (CSS
  overlay, Esc exits, invalidateSize on toggle). **Admin panel**
  (`ui/AdminPanel.tsx` + AuthBar 🛠 button for ADMIN_EMAIL only) backed by
  the new `supabase/functions/admin-users` edge function (service-role ops
  server-side, JWT email gate): list users + owned-trip counts,
  disable/enable via auth ban, revoke shared access + pending invites
  (owned trips kept), delete user cascading their trips. 226 tests
  (poi/DiscoverPanel/AdminPanel/DayMap-fullscreen); Playwright-verified
  (Overpass/Wikipedia/Supabase stubbed).

- **v0.28.0** — Day-journey map. A lazy-loaded Leaflet + OSM map (the repo's
  first runtime dependency, own ~46KB-gzip chunk) sits beside the day's timeline
  (two columns wide, toggleable panel on mobile). Slots gained an optional
  `place` (canonical `Place` in types.ts; parsed/validated; SlotForm autocomplete
  via an extracted `PlaceInput`; built-in Rome/Lisbon/Neptun backfilled). Pure
  `domain/geometry.ts` (`dayTrack` + `offsetArc`) builds segments; the active
  chain draws a solid route (OSRM road/foot geometry via `domain/route.ts`,
  straight-line fallback, cached), forks' alternatives dashed schematic arcs,
  clickable to activate. Variant cards gain a ⌖ focus button. 207 tests
  (geometry/route/DayMap/VariantCard, Leaflet mocked); Playwright-verified on
  Rome day 1 (tiles/OSRM stubbed): active track, focus, solid/dashed restyle.

- **v0.27.0** — Plan-a-trip wizard. `+ Add trip` leads with a `PlanTripForm`:
  starting point + ordered destinations via a debounced Open-Meteo place
  autocomplete (`domain/geocode.ts`, keyless; keyboard/click select, lat/lon
  confirmation), ↑/↓ reorder, ✕ remove, start date, number of days, live
  "return to {start}" toggle. Submitting builds a validated **scaffold trip**
  (`domain/scaffold.ts` — days distributed across destinations with
  floor+remainder, per-day locations for weather, `estimated` placeholder slots,
  optional return day) that is persisted and opened, plus a **scaffold-bound AI
  prompt** (`domain/prompt.ts` from a rewritten `docs/trip-prompt.md`) embedding
  the day table and forbidding date/location edits. `UploadTrip` now replaces a
  scaffold in place on id match, flagging day/date/location drift as non-blocking
  warnings; the static `TripPromptCard` is retired. New optional `estimated`
  provenance flag on `VariantNode`/`ExpenseItem` (parser + muted "est." badge +
  form checkbox). 184 tests; E2E-verified (Rome→Florence, return, geocoding
  stubbed): autocomplete dropdown, 6-day scaffold timeline, copy-ready prompt.

- **v0.26.0** — fix: the trip picker snapped back to the first built-in (and
  the open day reset) a few seconds after selecting a trip. The 15s background
  sync poll wholesale-replaces `storedTrips`; when a signed-in poll came back
  empty — almost always a lapsed access token answered as anon, so RLS yields
  nothing — the selected trip's `uid` vanished from the list and the derived
  `trip = allTrips.find(...) ?? TRIPS[0]` fell back to Rome, which also
  remounts `TripView` (keyed by uid) and resets the day. Fix: the poll now
  skips when the signed-in access token can't be refreshed (rather than
  fetching as anon), and ignores an empty poll result while trips are still
  held (a reload or the next non-empty poll reconciles). Browser-verified: an
  empty poll no longer disturbs the selection or the open day. 156 tests.

- **v0.25.0** — collaboration Phase 6: concurrency guard for simultaneous
  edits. Whole-document saves were last-write-wins, so two co-editors could
  silently clobber each other. Added a monotonic `version` token per `trips`
  row (migration `0007`, bumped by the existing `set_updated_at` trigger;
  applied live) injected onto `Trip.version` like `owner`. `TripStore.save` now
  returns the persisted trip with its new version or throws `TripConflictError`:
  the Supabase adapter inserts a brand-new trip and does a conditional
  version-guarded `PATCH` for an existing one (empty result ⇒ a follow-up read
  yields the conflict), and `localStorageStore` mirrors the contract for
  cross-tab parity. On conflict `WayforkApp.saveTrip` runs the pure
  `mergeTrip(base, local, remote)` (`src/domain/merge.ts`) — a 3-way merge of
  the top-level collections by id over the last-synced ancestor — re-validates,
  retries against the fresh version, and shows a `SyncNotice` banner
  (info: merged / warn: reloaded). Non-overlapping co-edits both survive; a
  same-item clash resolves local-wins and is flagged. 156 tests (new
  `merge.test.ts`; store conflict + localStorage version cases); the full
  conflict → 3-way-merge → banner flow browser-verified with a stubbed remote
  (remote rename and local expense-delete both survive).

## docs migration — split IMPLEMENTATION_LOG into CLAUDE.md / STATUS.md / CHANGELOG.md (token-efficiency restructure)

- **v0.24.0** — collaboration Phase 5: roles, roster, leave. Invite as editor
  **or viewer** (role select in `SharePanel`); a viewer gets a read-only view —
  `WayforkApp` derives `myRole` from `listMyMemberships` and passes `canEdit`
  to `TripView`, hiding Edit / + Add expense / per-expense ✎✕ / ⚙ / Share. The
  owner sees a "People with access" roster (email + role, with remove) via
  `listMembers`; a shared member can **Leave** (`leaveTrip`). Migration
  `0006_member_roster` adds `trip_members.email` (populated by `accept_invite`)
  and a "member leaves" self-delete RLS policy. 142 tests (collab + SharePanel
  cases); viewer read-only, owner roster, and leave screenshot-verified.
  Remaining: the concurrency guard (Phase 6).

- **v0.23.0** — trip collaboration MVP (Phases 3 + 4): sharing is usable
  end-to-end. Store & model: `Trip.owner` injected from the row on read;
  `list()` returns owned + shared (RLS); `save()` upserts against the trip's
  real owner so an editor edits the owner's row; `remove()` owner-only.
  `src/data/collab.ts` wraps the invites/members tables + `accept_invite` RPC.
  UI: a **Share** button on owned trips opens `SharePanel` (invite by email +
  pending list + revoke); `InvitesInbox` lets an invitee accept, which pulls
  the shared trip into their picker. Migration `0005` denormalizes
  `trip_name`/`invited_by_email` for the inbox. Both flows (owner invites,
  invitee accepts) screenshot-verified against a stubbed Supabase; collab +
  store-owner-routing + inbox unit-tested. 135 tests. Remaining: viewer
  read-only, roster management, concurrency guard (Phase 5).

- **v0.22.0** — fix: selecting an uploaded trip snapped back to the first
  trip. v0.20's `parseTrip` minted a *random* uid whenever a stored trip had
  none, so a trip uploaded before v0.20 got a different uid on every read; the
  15s background-sync poll then saw a "change", replaced `storedTrips`, and the
  selected `tripUid` no longer matched → fell back to `TRIPS[0]` (Rome).
  `parseTrip` no longer invents a uid on read (absent stays absent; the client
  falls back to the logical id via `uidOf`); a stable uid is stamped only at
  creation (`newTrip`) and upload (`addTrip`). Selection now survives repeated
  polls (screenshot-verified). 126 tests.

- **v0.21.0** — trip collaboration Phase 2: membership + invites + RLS
  (`supabase/migrations/0004_trip_collaboration.sql`). `trip_members`
  (owner/editor/viewer) and `trip_invites` (in-app inbox matched by email, no
  SMTP). `trips` RLS opened to members via `security definer`
  `is_trip_member`/`is_trip_editor` (recursion-safe); `accept_invite(uuid)` RPC
  creates the membership for the caller's own invite. Owner access preserved,
  strangers excluded, anon locked out — all verified against the live DB in a
  rolled-back transaction. Backend only; the store (list shared / owner
  routing) and Share UI + invites inbox are the next phases. 126 tests.

- **v0.20.0** — surrogate `uid` trip identity (collaboration Phase 1). Added
  `Trip.uid` (optional in the type so fixtures need not set it; ensured by
  `parseTrip` — backfilled when absent, validated when present — and stamped by
  `newTrip` via `newUid()`/`crypto.randomUUID`). Built-in trips carry stable
  `builtin-*` uids. The client now selects and keys trips by
  `uidOf(t) = t.uid ?? t.id` (picker value/option keys, selected-trip state,
  TripView/TripForm remount keys), so trips stay distinct even once shared
  across accounts where logical `id`s may repeat. id-based override/label logic
  is unchanged (still correct within one account). 126 tests; picker
  switching by uid screenshot-verified. Foundation for the sharing phases.

- **v0.19.0** — component/UI test harness. jsdom + @testing-library/react +
  jest-dom wired into Vitest as a per-file opt-in: `*.test.tsx` declare
  `@vitest-environment jsdom` and import `src/test/setup-dom.ts` (matchers +
  auto-cleanup), so the framework-free domain/data tests keep running in the
  fast node env untouched — no global config change. First component tests
  cover `AuthBar` (send-link → check-email, error, signed-in/sign-out) and
  `MigrationBanner` (counts/names, import/dismiss, error, busy). 122 tests.

- **v0.18.0** — per-user trip identity (composite primary key). `public.trips`
  moved from a global `id text primary key` to `primary key (owner, id)`
  (`supabase/migrations/0003_per_user_trip_pk.sql`), so two accounts can each
  hold their own copy/override of the same logical id without colliding — the
  latent bug behind v0.17's import failure. The Supabase store now sends the
  `owner` on writes and upserts with `on_conflict=owner,id`; the owner comes
  from the session (`getOwner` provider threaded from `WayforkApp`). Verified
  the authenticated composite upsert (insert + update paths) against the live
  DB. 115 tests.

- **v0.17.0** — fix silent import failures. On sign-in the migration banner
  offers to import trips still in the browser (v0.14); a save rejected by
  row-level security (an id colliding with a row the user can't write) was
  thrown away and the banner hidden, so Import looked like a no-op and the
  trip reappeared on refresh. Now `migrateLocalTrips` handles each trip
  independently — a rejected save is recorded in `failed` and leaves that trip
  in the browser without aborting the batch — and `MigrationBanner` shows the
  reason and keeps the un-imported trips. The concrete trigger was a pre-auth
  shared-sandbox row (`owner IS NULL`) with the same id as a browser trip;
  those orphan rows were deleted from `wayfork-db` (invisible under per-user
  RLS and only good for blocking imports). 114 tests; the failure path
  (403 → error shown, trip preserved) screenshot-verified. See the global-PK
  limitation above for the underlying collision class.

- **v0.16.0** — background multi-device sync. A signed-in session keeps its
  trip list fresh without a manual reload: a visibility-aware poll of the
  account store every 15s (and immediately when the tab regains focus) pulls
  edits made on another device; signed-out, a `storage` event listener syncs
  changes across tabs in the same browser. Poll results are reconciled with
  `tripsEqual` (`repository.ts`) — an order- and key-order-independent compare
  (jsonb round-trips don't preserve key order) — so state (and re-renders) only
  change when the content actually did. A short post-write grace window
  (`markLocalWrite`) suppresses polls so an in-flight save's stale read can't
  momentarily revert an optimistic update. Deliberately poll-based, not a
  Supabase Realtime WebSocket, to stay library-free and testable. 113 tests;
  E2E-verified (a remote rename appears on a focus tick with no reload).

- **v0.15.0** — public trip-generation contract in-app + dinner-timing fix.
  The generator prompt is now `docs/trip-prompt.md`, reframed from "mock data"
  to a real-data contract (use real flights/stations/prices when the assistant
  can browse) and shown copy-ready in the app (`TripPromptCard`, imported
  `?raw` so the in-app prompt and repo doc never drift) under `+ Add trip`.
  **Dinner-at-noon investigation:** not a scheduler bug — slots chain
  back-to-back advancing the clock only by micro-step durations, so trips that
  don't model dwell/free time collapse into the morning and a "dinner" slot
  lands at midday (worst in the contributed Neptun trip: 12:30 & 13:35). Fixed
  at the content level: the contract now mandates realistic full-day pacing
  (model dwell/free time with `wait` steps; anchor meals to wall-clock windows;
  no "dinner" before 18:00), and the offending Neptun (×2) and Lisbon (×1)
  trips gained free-afternoon `wait` slots so dinners land ~18:30–19:00. No
  model/scheduler change. 110 tests; prompt card and fixed timeline
  screenshot-verified (Neptun dinner now 18:30–20:00).

- **v0.14.0** — local→account trip migration. `migrateLocalTrips`
  (`src/data/repository.ts`) moves browser-stored trips into the signed-in
  user's account store, skipping any id already in the account (never
  overwrites the account copy) and removing the rest from localStorage so each
  trip lives in one place. On sign-in `WayforkApp` computes the trips still in
  the browser and, when any exist, shows `MigrationBanner` ("N trips saved in
  this browser — Import?"): Import runs the move and folds the results into the
  account list; "Not now" dismisses. 110 tests (move + collision-skip +
  no-op unit-tested); banner and the import round-trip screenshot-verified
  (POST to the account, localStorage cleared).

- **v0.13.0** — auth: per-user trips. A hand-rolled GoTrue client
  (`src/data/supabaseAuth.ts`, library-free like the PostgREST adapter) does
  email magic-link sign-in — request a link (`/auth/v1/otp`), exchange the
  redirect-fragment tokens for a session, persist it, and auto-refresh the
  access JWT near expiry. `createSupabaseStore` gained a token provider so
  signed-in reads/writes send the user's JWT as the bearer; the anon key stays
  the API-gateway key. `AuthBar` (sign-in field / signed-in identity) sits atop
  `WayforkApp`, which now selects the store by auth state: per-user Supabase
  when signed in, localStorage when signed out (the remote table is never
  touched anonymously). Migration `0002_auth_rls.sql` adds an `owner uuid`
  column (default `auth.uid()`) and replaces the shared-sandbox anon policies
  with per-user `authenticated` RLS. 107 tests; signed-out and signed-in states
  screenshot-verified (JWT bearer confirmed on the REST call).

- **v0.12.0** — opening-hours checkpoints: `Checkpoint.opensMin` (optional)
  turns a deadline into a window [opensMin, timeMin]. Scheduler computes a
  `waitMin` when you arrive before opening; the banner shows the window and a
  "you'd wait Nm" note; SlotForm gains an optional "Opens" input; parser and
  validator accept it (opensMin ≤ timeMin). Lisbon's Jerónimos slot is now a
  window (11:00–11:30). 97 tests. Closes the "checkpoint types" roadmap item.

- **v0.11.0** — timezones: micro-steps carry an optional `tzShiftMin` (clock
  change during the step); the ripple scheduler applies it so all times after a
  flight display in the arrival zone (Rome day now reads 08:27→10:17 across the
  −1h hop, elapsed still 2h50m). Timeline shows a "clocks −1h" badge on the
  crossing and a local-offset badge on shifted slots; checkpoints stay in their
  local zone. `fmtOffset` helper; parser/validator accept the field; Rome
  (−60) and Lisbon (−120) flights annotated; prompt template documents it.
  93 tests.

- **v0.10.0** — weather per day: added optional `Day.location`
  (name/lat/lon) to the model, parser, and validator; `fetchDayWeather`
  (`src/domain/weather.ts`) pulls a daily forecast from the free Open-Meteo
  API (no key), null on out-of-range dates or errors. Day header shows a
  forecast badge (amber when rain risk >= 40%); exposed variants (by walking
  minutes) are flagged "☔ outdoors — rain likely" so weather informs the
  fork choice. Locations added to all built-in trips; DayForm edits them;
  prompt template updated. 89 tests.

- **v0.9.0** — Supabase persistence: `createSupabaseStore` implements
  `TripStore` over PostgREST (project `wayfork-db`, table `public.trips`,
  one validated jsonb document per trip; publishable key + permissive anon
  RLS policies, see `supabase/migrations/0001_trips.sql`). The app prefers
  the remote store at startup and degrades to localStorage when unreachable;
  storage source shown in the ledger footnote. 83 tests.

- **v0.8.0** — trip/day/participant CRUD completes roadmap item 3:
  "+ New trip" creates a valid trip from scratch (name, first day,
  participants, currencies); "⚙" trip settings edits name/currencies/
  participants; day tabs gain ✎/+/✕ in edit mode (dates kept sorted, date
  and persisted departure time editable); starterSlot/newTrip factories keep
  schema invariants intact; 79 tests.

- **v0.7.0** — itinerary CRUD: "Edit" mode on the timeline with add/edit/
  delete/reorder for slots (title + checkpoint editor), add/edit/delete for
  variants (name, cost, ordered micro-step editor with type/label/duration/
  distance). New slots ship with a starter variant so schema invariants hold.
  Pure mutations in `src/domain/mutate.ts` (slot/variant helpers incl.
  defaultVariantId fixup and last-variant guard); every change validated via
  `validateTrip` before persisting through the TripStore; 74 tests.

- **v0.6.0** — expense CRUD + repository layer: async `TripStore` interface
  (`src/data/repository.ts`) as the persistence boundary for a future
  database/API, with `createLocalStorageStore` (validated reads, legacy-key
  migration) as the current adapter; edits to built-in trips are
  copy-on-write overrides ("(edited)" in the picker, ↺ resets); add/edit/
  delete expenses with split authoring (equal/percent/fixed) validated
  through `validateTrip` before saving; pure trip mutations in
  `src/domain/mutate.ts`; 66 tests.

- **v0.5.0** — live ECB exchange rates via the Frankfurter API, fetched once
  at load with the built-in matrix as offline fallback (`src/domain/rates.ts`,
  unit-tested with a stubbed fetch); rates threaded through all conversions
  and `computeBalances`; ledger footnote shows the active source ("ECB <date>"
  vs "built-in snapshot"). Micro-step distances now render on step chips.

- **v0.4.0** — in-app trip upload: trip data format unified on JSON (built-in
  trips converted; prompt template now emits JSON); `parseTrip` defensive
  runtime parser in front of `validateTrip`; `+ Add trip` UI (file upload +
  paste) with error reporting, localStorage persistence, and ✕ removal;
  50 tests. E2E-verified with a template-generated Vienna trip (valid upload,
  invalid rejection, reload persistence, removal). The contributed Neptun
  trip was integrated as the third built-in trip; its offset-style checkpoint
  times prompted a new validator rule (checkpoint before day start rejected).

- **v0.3.0** — mock-data pipeline: `docs/MOCK_TRIP_PROMPT.md` prompt template
  (inputs: destination + start/end date) for AI-generating new trips;
  `validateTrip` domain validator wired into the test suite; trip picker and
  day tabs in the UI (multi-day support); Lisbon 3-day / 3-participant trip
  added as the template's reference output (exercises fixed splits, USD
  expenses, zero-cost variants, 3-way settlement, per-day checkpoints).

- **v0.2.0** — TypeScript conversion; split into `domain/` (pure engines),
  `data/`, `ui/`; 28 Vitest unit tests over schedule/ledger/currency/time
  engines; CI runs tests before deploying. UI behavior unchanged
  (screenshot-verified against v0.1).

- **v0.1.0** (tag) — single-file prototype (`wayforkprototype1.jsx`) wrapped in
  a Vite + React + Tailwind repo; GitHub Pages deployment via `gh-pages` branch.
