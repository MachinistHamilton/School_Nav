# Development milestones

## Current iteration - Review mode for doors, stairs and entrances

- [x] `campusOverrides.json`: hand corrections layered over the generated indoor data (move or
  verify a door, give a room with no door one, add/move/hide/verify entrances, stairs and lifts).
  Regenerating `campusIndoor.json` never loses them.
- [x] Review panel (About > Review doors and stairs): pick building and floor, click a dot or
  list entry, move, mark "checked on site", add or hide items, place doors for rooms with no
  route, then copy/download the JSON. Drafts live in this browser and drive routing after a reload.
- [x] Routes say when a destination door was checked on site.
- [x] Tests for the overrides, the inverse registration (map click to plan point) and a draft
  making K201 routable; browser flow checked in Edge.
- [ ] Fix K2's floor alignment (review mode moves dots, not floors): add a per-floor nudge override.
- [ ] Phone layout for the review panel (built for desktop).
- [ ] Use the review mode to check every building on site; commit the saved file.

## Previous iteration - Student features and engineering health

- [x] Step-free route option (remembered per browser): avoids outdoor steps and indoor
  staircases, climbs by lift, and says when no step-free way exists. A2 and H2 draw no lift
  on their plans, so they report that. All other floors stay routable.
- [x] Measured routing cost: graph build about 0.3 s, a route about 10 ms; no restructuring needed.
- [x] Dependencies checked: only patch bumps are outstanding (maplibre-gl, oxlint, pbf).
- [ ] Door/stair/entrance review mode that saves overrides over the generated data.
- [ ] Offline (PWA), saved classes, nearest-washroom style search.
- [ ] Move the browser journey scripts into the repo with CI.
- [ ] Lazy-load per-building indoor data if the 724 kB main chunk matters on phones.

## Previous iteration - Every building: all doors, stairs, aligned floors

- [x] Doors for (almost) every room in all nine plan-derived buildings: 358 of 361 have one
  and 356 are routable; F gained openings for every room on its corridor (11 of 19).
- [x] Cleaned room, corridor and shell outlines per floor replace the raw plan shapes.
- [x] Stairs and lifts detected from the plans, drawn (stepped ramps, shafts) and linked
  between floors; routes change floor and say which stairs or lift to take.
- [x] Floors aligned to each other (scale and shift) from footprints, stairs and tread depth.
- [x] Each floor shows only its own part of a multi-floor route.
- [x] Upper floors are routable (previously only floors with an entrance were).
- [ ] K2: the north-west wing is clipped on the plan (K201, K203, K209 have no outline) and
  K210/K241 on its long wing are not joined; K's floor alignment is the weakest.
- [ ] F: F117, F125A and F126A to F130 border no corridor on the sheet and have no way in.
- [ ] Field-verify doors, stairs and entrances; assumed doors (`est` 1 to 2, F's eight)
  are guesses from wall geometry.
- [ ] Lifts are only used where the plan draws the standard lift badge.

## Previous iteration - Register every building, derive doors and entrances

- [x] Fit every supplied plan (A, C, D, E, H, J, K, M, N) to its OSM footprint
  (`scripts/fitCampusRegistrations.mjs`); F agrees with its hand registration.
- [x] One geographic scene for all buildings; provider polygons removed for each.
- [x] Derive doorways, entrance arrowheads and corridor paths from the plan drawings
  (`scripts/buildCampusIndoor.mjs`, `campusIndoor.json`).
- [x] Join them to the outdoor walkway graph; route lots and rooms to about 235 rooms,
  with a building-crossing penalty and from/to hubs at real entrances.
- [x] Open wall gaps and thresholds at derived doors; floor gating for any building.
- [x] Tests: every routable room reaches every lot route, no cut-through, same-floor
  indoor routes, door gaps.
- [ ] Rooms without a found door (H1, K2 and merged regions) and floors without an
  entrance (most upper floors).
- [ ] Stairs and lifts so routes can cross floors.
- [ ] Field-verify doors and entrances; K's fit (IoU .69) is the weakest.

## Previous iteration - Routes to every building, with character

- [x] Route from any lot, building, service or room to every campus building at an
  approximate entrance (footpath end at the wall, else closest path), labelled as such.
- [x] Keep the real campus map in view whenever a start is chosen; outline the chosen building.
- [x] Report two places inside one unmapped building as not routable, with the reason.
- [x] Step-by-step directions as relative turns.
- [x] Character: greeting header, quick-pick chips, route draws itself, start dot and
  destination pin, arrival message; all animation honours reduced motion.
- [x] Roomier route framing on desktop and phone.
- [x] Mark doors for the other buildings (derived from plans; see the current iteration).
- [x] Register another building's floors to the map, as was done for F, so rooms route indoors.

## Previous iteration - Scope: From and To routes on a campus-locked map

- [x] Remove live location: the geolocation hook, Current location section, GPS dot,
  accuracy ring and lot detection. The student chooses From.
- [x] Remove driving: the Drive/Walk switch, Google Maps button and parking suggestions.
- [x] Lock the map to the campus plus a margin; keep the 97.5-degree top-down start.
- [x] Show parking lots and buildings together; tapping a lot sets From.
- [x] Replace the floating destination card with a route summary in From/To and
  compact map controls (floor, camera, Follow steps).
- [x] Calculate walks from every campus lot to Building F over OpenStreetMap
  sidewalks, paths, crossings and parking aisles; show distance and time.
- [x] Frame the whole route; fit the floor, not just the room, when there is no start yet.
- [x] Phone: one From/To panel and a compact Places chip; hide zoom buttons
  (pinch zooms); give collapsed chips accessible names.
- [ ] Refresh `campusWalkways.json` periodically and map entrances for more buildings.
- [ ] Field-check lot centres, sidewalk connections and the south entrance.

Notes below that mention GPS, Street View, Drive or Walk describe earlier work and
are superseded by this scope.

## Current pilot - Building F on the street basemap

- [x] Anchor room text and suppress collisions instead of offsetting labels.
- [x] Set From when selecting parking and preserve To.
- [x] Calculate and render one complete path over connected F sidewalk,
  entrance, corridor and room edges. Show no partial path for unmatched endpoints.
- [x] Display source-plan threshold openings for F110, F112 and F114.
- [ ] Field-check the pilot entrance and thresholds; map remaining doors and
  stairs only where supported by source plans or site checks.

- [x] Align the existing F model, labels and corridor preview to geographic facade
  anchors without stretching or mirroring the source plan.
- [x] Keep roads, paths, parking and provider neighbours visible beneath F.
- [x] Remove only F polygon parts from provider tiles, including shared-ID
  multipolygons and tile-clipped parts; propagate tile failures and cancellation.
- [x] Retain selected-only loading, F Exterior/floor/top/3D/follow choices,
  manual endpoints and the existing schematic previews for other buildings.
- [x] Pass 45 focused tests, build/type-check, lint and whitespace checks plus
  three live F browser journeys and three existing endpoint journeys. Check
  shared-ID neighbour retention, tile-clipped F removal, selected-only loading,
  one map across schematic previews, 375/390px labels and follow-marker clearance.
- [ ] Field-check F alignment, entrances and phone GPS over HTTPS.
- [ ] Register another building only after reviewing the F pilot.

## Current priority - Choose a starting location and destination

- [x] Add From/To searchable dropdowns for parking, buildings, service branches,
  source-plan rooms and reviewed F starting points.
- [x] Support parking-lot aliases, explicit Tim Hortons branches and ambiguous
  room floors; keep keyboard selection, Escape and outside dismissal usable.
- [x] Generate compact room/floor search metadata from the reviewed labels and
  preserve it on PDF reimport without loading all interior geometry.
- [x] Open and highlight mapped room selections, preserve floor identity in
  shared destination links and update To from room selections on the map.
- [x] Recalculate reviewed F corridor approaches when either endpoint changes;
  clear stale paths while editing and handle identical corridor positions.
- [x] Replace the Map options overlay with direct dropdown controls and reserve
  Back/Next for the selected Follow preview camera.
- [x] Pass 40 focused tests, build/type-check, lint and whitespace checks plus
  three browser journeys; check 375/390px touch layouts, keyboard dismissal,
  room/floor selection, GPS continuity and preview-marker clearance.
- [ ] Map checked outdoor connections, service floors, actual door openings and
  stairs/lifts before expanding automatic routing beyond the F corridor.
- [ ] Geographically register the remaining schematic interiors before plotting
  GPS on them; F now has an approximate geographic display registration.

## Previous milestone - Keep the map clear and floors readable

- [x] Start overhead and default a selected building to its first supplied
  above-ground floor, while retaining exterior/stacked/basement choices.
- [x] Review and annotate all 23 supplied floors with 387 printed label
  occurrences; preserve repeated codes and source-level anomalies.
- [x] Keep room numbers visible without a zoom cutoff; separate nearby labels
  with compact callouts instead of suppressing them.
- [x] Keep F's selectable room index and routing limits separate from the new
  annotation-only labels; do not infer rooms, floors or routes from their digits.
- [x] Collapse mobile journey explanations and destination information; retain
  visible building/floor controls and active preview Back/Next.
- [x] Measure overlays for camera clearance; remove the permanent map footer.
- [x] Use opaque low-poly room/corridor surfaces and low cutaway walls; simplify
  outlines, deduplicate segments and filter symbol-sized source detail.
- [x] Pass 37 focused tests, build/type-check, lint and whitespace checks, plus
  three browser journeys covering all 23 floors/387 label occurrences,
  selected-only loading, 375/390px phone label collisions and 58% clear map area,
  top/3D cutaways and automatic arrival/F preview continuity.
- [ ] Review source labels, actual partitions, doors and access on campus before
  treating schematic interiors as verified navigation.

## Previous milestone - Let location manage the journey

- [x] Move the single location watch to dashboard state and pass it to the map.
- [x] Automatically use Street View off campus and Campus View on campus while
  retaining the selected destination, classroom and preview progress.
- [x] Use the approximate campus extent with accuracy and boundary clearance;
  hold the prior view for uncertain or weak GPS instead of flickering.
- [x] Resume existing permission grants; otherwise offer Enable location without
  an app modal. Surface denied, stale and unavailable location explicitly.
- [x] Recover stale GPS on foreground return without restarting after explicit Stop.
- [x] Offer actual road directions via a clearly labelled Google Maps handoff,
  without adding invented in-app routes, entrances or indoor GPS.
- [x] Replace the prominent mode/camera button rows with journey status, Map options,
  one contextual Overhead toggle and a floor dropdown.
- [x] Start the existing F follow-camera preview after choosing a reviewed start.
- [x] Pass 35 focused tests, three browser journeys, build/type-check, lint and
  whitespace checks; cover consent, on/off crossings, weak/boundary/stale/denied
  readings, one watch, foreground recovery, explicit Stop and phone controls.
- [ ] Check the approximate arrival boundary and transition behavior on campus
  with a physical phone over HTTPS before treating arrival detection as verified.

## Previous milestone - Refine the existing 3D Campus experience

- [x] Keep Street View's provider layers, parking and GPS behavior unchanged.
- [x] Keep Campus buildings and selected-only interiors in one 3D scene; remove
  competing Simple floor / Original floor entry points from student navigation.
- [x] Add explicit Top-down, 3D buildings and Follow route camera presets.
- [x] Render F's room floors and low cutaway walls in place with selectable labels,
  washrooms and source-marked entrances.
- [x] Follow a manually chosen marker along the existing reviewed F approaches
  with Back/Next; retain progress across camera presets and clear unsupported paths.
- [x] Expose all directory services, including both Tim Hortons buildings, on Campus;
  distinguish building-only service assignments from actual mapped floor positions.
- [x] Preserve basement isolation, missing-plan handling, source PDF links and
  selected-building loading with visible failure/retry.
- [x] Pass 34 focused tests, three browser journeys, build/type-check, lint and
  whitespace checks; cover camera snaps, route steps, phone framing, service
  selection, basements, searched-room reopening and Street/GPS continuity.
- [ ] Review actual doors, stairs/lifts, current service positions and access before
  extending guidance beyond source-backed corridor approaches.

## Previous milestone - Clean campus and functional F floor pilot

The separate top-down viewer below was not the intended product direction; its
student entry point is superseded by camera presets on the existing Campus scene.

- [x] Remove the Campus image floor and its loading/full-page controls; retain
  original PDFs as references and provider-led Street View for parking/arrival.
- [x] Fit the neutral campus overview to buildings rather than the old page.
- [x] Treat Level 0 as Basement, omit it from above-ground storeys and offer a
  separately labelled basement cutaway without changing source asset identities.
- [x] Simplify F into 19 source-backed room areas, a corridor, washrooms and
  source-marked entrances; retain uncertainty about doors and stairs/lifts.
- [x] Default F's interior to a labelled top-down view with selection, search,
  fit, zoom, drag-to-pan and framing of the chosen room plus corridor approach.
- [x] Reuse the existing limited corridor pilot without extending its route claims.
- [x] Pass 31 focused tests, three browser journeys, build/type-check, lint and
  whitespace checks; verify basement isolation, no image-floor download,
  F room/approach selection, readable phone labels and Street/GPS continuity.
- [ ] Review actual doors, stairs/lifts and access on site before extending guidance.

First-person viewing and semantic conversion of other buildings remain deferred.
The approved third-person camera is a guided, manually stepped route preview.

## Completed visual milestone - In-place low-poly buildings

- [x] Add translucent grey campus buildings with lightweight floor divisions,
  retaining the original drawing underneath and provider-led Street View.
- [x] Register 23 source floors with per-floor landmark pairs, shared building
  anchors and proportion-preserving transforms; retain differing floor extents.
- [x] Load only the selected building's interior; abort stale requests, clear old
  geometry, and expose load/validation failures with retry.
- [x] Show interiors in place with exterior/all-floor/individual-level controls,
  top/3D views and a separate source viewer for readable labels.
- [x] Keep phone controls usable and model framing clear of the destination card;
  collapse secondary building information rather than covering the scene.
- [x] Pass 27 focused tests, five browser flows, build/type-check, lint and
  whitespace checks; cover all floors, selected-only loading, failure/retry,
  canceled requests, phone framing and Street/GPS continuity.
- [ ] Verify landmark registrations and actual dimensions against campus evidence.

These are schematic display registrations, not surveyed building models. Source
silhouettes can differ from the simplified campus outlines. Floor elevations are
illustrative. New routing is deliberately deferred until the map is satisfactory.

## Completed visual milestone - Custom campus and source-backed interiors

- [x] Give Campus View the complete original map, source-aligned locations and no
  provider basemap layers; preserve Street View for provider detail and parking.
- [x] Focus the campus drawing initially and expose Full map & legend without
  cropping the source. Keep GPS out of schematic and indoor coordinates.
- [x] Import ten complete building PDFs into 23 floor images and source-linework
  3D previews, with explicit missing-plan handling for Building B.
- [x] Add floor selection, original-floor access and an indoor room directory.
- [x] Index 19 Building F rooms; provide a limited corridor-approach pilot for 11
  destinations from two manually selected positions inside the entrance areas.
- [x] Validate all pilot lines against source-image corridor pixels; avoid
  vestibule outlines and clear routes for unsupported destinations.
- [x] Pass 23 focused tests, three saved browser flows, build/type-check and lint;
  exercise all floors, phone layouts, failure/retry and Street/GPS continuity.
- [ ] Verify actual room use, entrance access and final doors with the campus.
- [x] Index remaining supplied room labels by floor without inferring floors
  from room-code digits; source-label search does not establish door connections.
- [ ] Establish measured scale, surveyed floor alignment and checked stairs/lifts
  before claiming architectural accuracy or cross-floor navigation.
- [ ] Prove classroom finding with unfamiliar students on campus.
- [ ] Deploy over HTTPS and validate positioning on a physical phone.

This is a source-backed visual preview and limited indoor pilot, not complete
campus navigation. Wall heights are illustrative. No accessibility or emergency
route claims are made.

## Earlier student-first explorer milestones (superseded where noted)

- [x] Support room-code building lookup without asserting room existence, floors
  or routes; keep unknown building letters unresolved.
- [x] Offer explicit typo suggestions and preserve the selected service/building
  and unverified room context in shared links.
- [x] Keep building identifiers visible on phones, enlarge destination actions,
  and keep the selected destination above the card.
- [x] Separate provider-led Street View/parking from Campus View/buildings and
  services, with a direct two-view switch and contextual directories/cards.
- [x] Previously retain provider buildings in both views; now Street-only, with
  Campus View using the original source drawing instead.
- [x] Exclude the full parking inventory from Campus View, retaining a selected
  lot during handoff; suppress duplicate provider lot labels inside mapped lots.
- [x] Resolve matching provider service points to the same card as search and use
  a single provider-labelled card for unmatched points.
- [x] Previously retire the image floor; superseded by its restoration exclusively
  in custom Campus View, still preserving the full PDF and legend.
- [x] Make the existing local map builder discoverable through About > Open map builder.
- [ ] Obtain a campus-checked room list and entrance instructions for one building;
  a full architectural floor plan is not required.
- [ ] Prove a complete classroom-finding journey with unfamiliar students before
  claiming real classroom navigation.
- [x] Add a phone-first geographic map using MapLibre/OpenFreeMap with attributed
  OpenStreetMap building and parking polygons.
- [x] Consolidate the explorer into one map with Street View for driving/arrival
  and Campus View for walking; retain the same camera, selection and location
  watch when switching, and expose the original PDF as a reference link.
- [x] Previously restore a full-page source-image floor with aligned geometry.
  Superseded by the task-specific views above; the complete PDF is still available.
- [x] Limit Campus View to its campus extent while leaving Street View unrestricted.
- [x] Retain native provider building heights/bases and expose named campus POIs
  at useful zoom levels, including tappable Tim Hortons locations.
- [x] Add opt-in outdoor location, follow/recenter/stop, accuracy area and explicit
  weak, stale, denied and unavailable-location handling; validate simulated readings.
- [ ] Provide an HTTPS deployment and test positioning on a physical phone at campus.
- [ ] Geographically register and verify entrances before enabling route guidance.
- [x] Preserve source information without claiming schematic coordinates are GPS positions.
- [x] Replace the default admin-oriented entry with a new student-facing experience.
- [x] Interpret the supplied PDF into 11 individually selectable building sections.
- [x] Transcribe 31 source-listed campus services with correct building assignments.
- [x] Add search, category filters, multiple-location selection and saved places.
- [x] Generate a responsive 3D campus; retain camera controls in the unified map.
- [x] Expose source provenance and explicitly distinguish approximate geometry.
- [x] Trace residence and child-care footprints; add 14 parking areas and four
  source-marked campus entrances with search and links; geographic focus is
  available for registered features, while unregistered entrances link to the original PDF.
- [ ] Integrate a real vision-model service for repeatable source interpretation.
- [ ] Verify campus entrances and pedestrian links before offering real routes.
- [ ] Validate current building/service information with the campus.

This replaces manual authoring as the main product direction. The software
currently finds buildings and services; it is not yet real-campus turn-by-turn
navigation. The existing builder remains a supporting workspace.

## Previous milestone - Manual map builder proof of concept

Automatic extraction is paused. Prove admin authoring, persistence and user
navigation on a small map before adding scope.

- [x] Create a blank single-floor map without an uploaded plan.
- [x] Draw snapped rectangular rooms/corridors and place doors/entrances.
- [x] Name/select/delete features and undo/redo edits.
- [x] Explicitly connect route points; reject wall crossings and unmapped gaps.
- [x] Save, reopen and update maps using existing validated IndexedDB storage.
- [x] Separate unsaved admin edits from the saved user navigation view.
- [x] Search destinations, select a start, display a 2D route and text directions.
- [x] Show no-route states for disconnected destinations without invented paths.
- [x] Browser-test a five-room build/save/reload/navigate/edit/disconnect loop.
- [ ] Validate a manually authored map against one actual building with an administrator.

Deliberate limits: 40 x 28 m canvas, one building/floor, rectangles, local saving,
no authentication, no live positioning, no accessible-route or emergency guarantees.
Moving/resizing areas currently means delete and redraw; drag handles are not
part of this proof of concept.

## Historical milestones (legacy viewer/upload pipeline)

## Milestone 1 — Fictional 3D school viewer (complete)

- [x] Establish school/building/floor/room geometry data types.
- [x] Add a fictional two-floor school with rooms, partitions, doors, stairs,
  and a marked entrance.
- [x] Render the selected floor with orbit, pan, zoom, and reset controls.
- [x] Add room selection, room search, and floor switching.
- [x] Build a responsive desktop dashboard and mobile room-directory drawer.
- [x] Configure Tailwind CSS using the Vite plugin.
- [x] Add focused tests for room layout and map-data relationships.
- [x] Document the architecture and project decisions.
- [x] Verify the production build, tests, and lint.

## Milestone 2A — Map data architecture (complete)

- [x] Extend the school model with boundaries, walkable spaces, stair pairs,
  and a navigation graph.
- [x] Document the plan coordinate system, scale, floor elevation, and scene
  mapping.
- [x] Add versioned JSON Schema plus runtime validation for ids, dimensions,
  references, navigation edges, and stair connections.
- [x] Refactor the fictional campus to the new format without changing the
  viewer interaction.
- [x] Export `willow-creek.school-map.json` and cover serialization and
  validation with unit tests.

## Milestone 2B — Local map persistence (complete)

- [x] Save, load, list, update, and delete versioned map documents in IndexedDB.
- [x] Reject accidental duplicate school ids unless the user confirms replacement.
- [x] Import and export validated JSON, with visible errors for invalid files.
- [x] Seed Willow Creek once into an empty library and do not recreate deleted maps.
- [x] Keep a repository interface separate from rendering and validation.
- [x] Add a map library dialog while preserving room search, floor switching, and the 3D viewer.

## Milestone 3A — Floor-plan upload and editor (complete)

- [x] Upload a local PNG, JPG, or first-page PDF and show it with zoom, pan, fit, reset, and opacity.
- [x] Calibrate real-world scale from two image points and a measured distance. Do not infer dimensions from pixels, DPI, or PDF page size.
- [x] Annotate walls, rooms, doors, entrances, stairs, and corridors in the existing plan-metre frame.
- [x] Save and reopen drafts separately from published school maps.
- [x] Keep the dashboard, room search, floor switching, and 3D viewer working.

## Milestone 3B — Assisted plan interpretation (complete)

- [x] Detect dark axis-aligned walls and simple rectangular rooms from a calibrated plan.
- [x] Review, accept, or reject suggestions without overwriting manual annotations or publishing a 3D map.
- [x] Keep detection behind `FloorPlanDetector` so a later AI implementation can replace the local detector.
- [x] Leave doors, stairs, entrances, corridors, and symbols for manual annotation.

## Milestone 3C — Publish a reviewed plan (complete)

- [x] Convert accepted annotations into the versioned school-map format without using unaccepted suggestions.
- [x] Preview the generated building in the existing low-poly viewer, then validate and save it only after confirmation.
- [x] Keep the editor draft separate from the published map and require confirmation before replacing that map.
- [x] Leave room-to-room navigation unconfigured. Stair links are included only when the draft already pairs them.

## Milestone 4 — Original multi-floor student wayfinding (deferred)

- [ ] Add general multi-floor route generation after a student selects a destination.
  Single-floor manually connected routing is covered by the current proof of concept above.
- [ ] Evaluate indoor positioning only after map and route quality are proven.

## Real campus overview experiment (working proof of concept, partial recognition)

- [x] Keep campus footprint detection separate from interior Plans and published metre maps.
- [x] Segment blue fill, extract/simplify outer contours in a bounded local worker.
- [x] Compare source, editable outlines and approved illustrative 3D extrusions.
- [x] Support manual labels, polygon drawing, vertex corrections and explicit approval.
- [x] Export experimental image-relative geometry and optionally record measured calibration.
- [x] Evaluate the actual Barrie PDF, including merged sections and false detections.
- [x] Verify tests, Oxlint and production build.
- [ ] Separate and correctly identify all 11 Barrie lettered sections; current detection separates only D and F independently.
- [ ] Evaluate additional real campus overview maps before claiming general detection reliability.