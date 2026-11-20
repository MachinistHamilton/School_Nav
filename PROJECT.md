# School Navigator

## Vision

### Scope: choose From and To, see the route

The app does one job: a student picks **From** (a parking lot, building, service or
room) and **To**, and the app shows a calculated walking path with distance and an
approximate time. Everything else is out of scope.

- **No live location.** GPS or phone location can say a person is on the property,
  not which building, floor or room, so it is not used. The student chooses From.
- **No driving.** The app does not give road directions or suggest parking; there
  is no Drive/Walk switch and no Google Maps link.
- **Campus-only map.** The map is locked to the campus plus a small margin, opens
  top-down at a 97.5-degree bearing, and offers no other part of the city.

There is no floating destination card. The From/To panel carries a route summary
("Walk 290 m, about 4 min", or why no route exists) and a collapsible Destination
details section. Floor and camera selectors, and Follow preview Back/Next, are
compact controls at the map's bottom-left. Parking lots and buildings are both
tappable on the map; tapping a lot sets From.

Walking routes run over `campusWalkways.json`, OpenStreetMap sidewalks, paths,
crossings and parking aisles imported by `scripts/importCampusWalkways.mjs`. Each
of the 14 lots joins that network at its centre (Lot F keeps its reviewed
sidewalk access); Building F's south entrance and corridor graph join it at the
mapped south sidewalk spur.

Buildings with a supplied plan (A, C, D, E, H, J, K, M, N) have registered floors and
derived doors (see "Indoor derivation" below). Only B (no plan) and the buildings
without plans are still reached at an approximate entrance: the end of a footpath that
meets the building's wall (within 15 m), else the closest mapped path. Services and
rooms without a found door, and rooms on floors with no entrance, end at their
building's approach (a derived entrance where one exists). The route says what it
reached and that the inside is not mapped. Two places inside one building are routable
only when both have a found door on the same floor with an entrance.

### Registration and indoor derivation

`scripts/fitCampusRegistrations.mjs` fits each building's Level 1 plan to its OSM
footprint by maximising raster overlap and writes `campusRegistrations.json` (IoU: A .91,
C .80, D .87, E .94, F .94, H .86, J .89, K .71, M .95, N .92; F agrees with its hand
registration within 4 m). Ties are broken by how close the plan's outer doors lie to the
footprint edge, and a poorly fitting rectilinear plan is also tried on the campus street grid
(K's OSM footprint is irregular; its fit was wrong until this). Run order: `buildCampusIndoor`,
`fitCampusRegistrations`, `alignCampusFloors`. Placement was checked against aerial imagery
(dev only). `interiors/geographicRegistration.ts` applies it. The map and
tile rewriting cover every registered building, so one geographic scene is always used.

Floors are aligned to each other by `scripts/alignCampusFloors.mjs` (run after the indoor
build; writes `floorAlignment.json`). A sheet draws each floor at its own scale, so every
floor gets a scale and shift into the Level 1 drawing, found by sliding its footprint and
room layout over the floor below, rewarding stairs and lifts that land on each other, and
using the standard tread depth of the drawn stairs (`unit`) as the scale. Matched stairs
then sit within about 1 to 5 m of each other in most buildings. K's upper floors are the
weakest (their footprints barely overlap K1's).

`scripts/buildCampusIndoor.mjs` rebuilds `campusIndoor.json` from the plan PDFs/JSON.
Per floor it paints the plan shapes in draw order (rooms, corridors), splits merged grey
areas along interior wall lines, and then derives:

- **Doors**: circulation "pockets" notched into a room outline; else the middle of the
  longest shared wall (`est` 1); else, for a room that touches no corridor, the wall
  nearest a corridor (`est` 2); named open lobbies need no door (`est` 3, `w` 0).
- **Entrances**: the blue arrowheads on the PDFs.
- **Stairs and lifts**: the round stair/lift badges (recognised by their glyph), merged with
  the runs of tread lines beside them.
- **Cleaned geometry** (`shapes`): room outlines by code, corridor outlines and the building
  shell, simplified so raster stair-stepping on diagonals disappears.
- **Corridor paths**: shortest paths between doors, entrances, stairs and lifts; a corridor
  the plan draws in separate pieces is joined to the nearest piece that leads to an entrance.
- **Halls drawn as outline only**: when a floor has many guessed or shared doors, the hall is
  derived from the outline (gaps between room blocks and outlines that are narrower than about
  30 m, touching a found hall), so doors open onto it and paths follow it.

`campusWalkingGraph.ts` adds each floor to the walking graph (room, doorway, corridor,
entrance, stair, lift), joins each entrance to the nearest point of up to three OSM walkways
(<= 90 m) with a 30 m door cost, and links entrances of different buildings within 30 m on
the same level, so a route may cut through a building and between connected buildings (the
route note says to check it is open). It links each
stair or lift to the one directly above or below it (mutual nearest within 12 m; a flight
costs 14 m, a lift 22 m). A room whose floor cannot be reached from outside is dropped
from the graph, so the app says so instead of drawing a broken route. Each route point
carries its floor, so a floor shows only its own stripe and the step list says "Take the
stairs up to Level 3". `campusBuildingModels.ts` draws every floor from the cleaned
outlines, with wall gaps and thresholds at doors and entrances, stepped ramps for stairs
and dark shafts for lifts.

Building F keeps its reviewed hand-built floor and now has an opening for every room that
borders its corridor: the three recesses on the sheet (F110, F112, F114) plus assumed
openings for F115, F116A, F116B, F118, F119, F120A, F120B and F121. F's north-west rooms
(F117, F125A to F130) border no corridor on the sheet and still have no way in.

All of this is derived, approximate and unverified. About 352 of the 361 rooms in the nine
plan-derived buildings plus 11 of F's 19 rooms are routable from any lot; the rest (K2's
north-west wing, which the plan clips, K210 and K241 on K2's long wing, and F's
unconnected rooms) fall back to the building entrance. Merged room regions can get a
wrong door.

### Reviewing and correcting the derived data

Open About > **Review doors and stairs** (for the map admin). Choose a building and floor; the
floor's doors, entrances, stairs and lifts appear as dots (blue door, orange entrance, purple
stairs, teal lift; green ring = checked on site, red ring = a door guessed from wall shape). Click
a dot or its list entry to mark it checked, move it, or hide/reset it; use + Entrance/Stairs/Lift
to add one, and pick a room from "Rooms with no route" to place its door. Corrections are saved
in this browser, take effect on routes after a reload, and are shared by exporting the JSON
(Copy/Download) over `src/campus/interiors/campusOverrides.json`. Students see "The room door was
checked on site" when a destination door is verified. The same panel has **Sidewalks and paths**
(draw a sidewalk or steps the map is missing, hide a mapped path that is wrong; saved over
`src/campus/campusPaths.json`) and, on a floor, **Draw hallway** (saved in `campusOverrides.json`).
Drawn paths join mapped ones at their ends. See DECISIONS.md.

The route panel has a **Step-free route** option that avoids outdoor steps and staircases
and climbs by lift (see DECISIONS.md). The route panel also lists step-by-step directions as relative turns (never compass
points, because the map can be rotated) and the map draws the route from the start,
then drops a destination pin. A friendly header, quick-pick chips and an arrival
message ("You made it to F114!") give the app some character; all animation respects
reduced-motion settings.

Earlier sections below describing GPS, Street View and Drive/Walk are superseded.

### F pilot: calculate routes from connections

Parking taps set From without replacing To. The builder and campus navigator
share a shortest-path solver. The F pilot uses mapped sidewalk and corridor
segments as data, not saved From/To routes. Parking F's sidewalk access,
the source-marked south entrance, the corridor and three room thresholds
form one graph. The route preview shows one continuous start-to-finish path
for connected endpoints. Entrance and room access are not field-verified.
Floor labels stay anchored and hide on overlap or at distant zoom.

### Current pilot: Building F over the geographic map

The campus overview and F now retain the provider street map beneath the custom
F shell and selected floor. Roads, parking and neighbouring provider buildings
remain visible. Opening F loads only its existing interior; Exterior restores
the low-poly shell. Top-down, 3D and manual Follow preview use the same map.
F's facade endpoints register the plan to the stored OSM outline through a
shape-preserving Mercator transform. This is approximate display alignment,
not surveyed positioning, a new door model or expanded routing.

The provider merges multiple buildings into one multipolygon feature with a
shared ID. A bounded tile protocol removes only complete F polygon parts,
including tile-clipped parts, retaining other buildings and every other source
layer. No whole-feature ID exclusion or opaque ground mask is used. It reuses
MapLibre's already-installed vector-tile utilities, now declared directly.

Other selected building interiors are now geographically registered too (see
"Registration and indoor derivation" above); the sentence below describes the original F pilot.
Switching
between buildings retains one MapLibre instance. Outdoor GPS can
appear on the geographic map, including the F view, but never chooses a room,
floor or manual corridor origin. Physical alignment still needs an on-campus
check before treating it as navigation-grade.

### Current milestone: choose From and To

Two compact searchable dropdowns let the student declare a starting location and
destination without indoor GPS. Both support parking lots (including "parking
lot D"), buildings, services and source-plan rooms. Tim Hortons branches at C/M
are distinct choices. Repeated codes across floors require an explicit floor;
room-code digits never determine the floor. Search uses compact metadata for
380 room/floor choices derived from 387 printed occurrences; it does not load all
interior geometry. F's 19 detailed room records retain their reviewed positions.

Selecting a room opens its correct floor and highlights its label. Map room
selection updates To. Shared destination links retain the chosen floor. Unknown
codes produce no matching room rather than an invented location. From is
session-only; editing either field clears a previously calculated route until a
valid selection is made. A manual start selects Campus browsing without asking
for GPS, and can be retained while changing destinations or browsing Street.

Recalculate existing F corridor approaches automatically from two known inside
starts or between its 11 reviewed room-side corridor positions. Room-origin
routes start alongside the room, not across an unreviewed doorway. Identical
corridor positions need no zero-length route. Missing campus-wide, service-floor,
door and cross-floor connections are explicit; no straight-line fallback exists.
Manual origins do not geographically align the synthetic Campus scene.

Replace the large Map options panel with direct map-display/camera dropdowns.
Keep manual Back/Next inside Follow preview; top-down shows the route without
that extra panel. Original PDFs and detailed caveats remain under About/details.
Floor geometry and doors are not redrawn in this iteration.

### Previous milestone: map-first floors and readable interiors

Start Campus View overhead. Selecting a building opens its first supplied
above-ground floor, not a translucent stack of every floor. Exterior, stacked
above-ground floors, individual floors and Basement remain available in the
same dropdown. The former automatic location-led handoff is documented below.

All 23 supplied floors carry reviewed printed room labels: 387 occurrences,
including repeated numbers and source sheets whose numbers do not match their
level. Labels remain visible at every zoom; nearby numbers move into compact
callouts rather than hiding one another. These are source-plan annotations,
not 387 searchable or routable rooms. F retains its 19 indexed/selectable rooms
and 11 reviewed corridor approaches. B still has no source plan.

Use solid pale room floors, white corridors and low grey cutaway walls, with
separate floor heights to avoid coplanar flicker. Simplify room outlines and
deduplicate shared wall segments; keep long source partitions where filled areas
merge adjacent rooms, but filter symbol-sized paths and short detail strokes.
The result is a schematic low-poly interior, not an architectural reconstruction.

On phones, default journey status and destination/floor controls stay compact.
Permission explanations and building information open through native disclosures;
active preview Back/Next remains immediately accessible. Remove the permanent
map footer and keep caveats in Map options/details. Measure actual overlay sizes
in dashboard state and pass camera insets to the renderer so floors and preview
markers are framed in the remaining map area.

### Previous milestone: location-led arrival and Campus handoff

The app manages the journey instead of asking the student to choose a map mode.
With permission and a reliable reading, off campus selects **Street View**;
arrival within the approximate mapped campus extent selects **Campus View**.
The destination, classroom and indoor-preview progress survive this handoff.
There is still one MapLibre instance, not a second map or modal.

The existing geographic campus bounds are an approximate detection area, not a
surveyed property boundary. A reading must have accuracy at most 50 m and its
accuracy radius plus a 15 m buffer must clear the boundary before switching.
Boundary uncertainty and weak readings retain the last confirmed mode. Expired,
denied or unavailable location is explained; the app does not guess a new mode.
Without a confirmed location, Campus browsing is the default.

Previously granted geolocation permission resumes the single dashboard-owned
watch automatically. Otherwise **Enable location** requests it through the browser,
not an app modal. Stale tracking can recover when returning to the app from road
navigation; explicit Stop disables that foreground restart for the current visit.
Raw readings are not saved or included in road-direction links.

Street View supplies geographic arrival context. **Road directions (Google Maps)**
opens actual external driving navigation to Georgian College, Barrie; it does not
pretend the app calculates road routes or identifies a verified vehicle entrance.
Once the student returns with an on-campus reading, the app selects Campus View.
GPS is never plotted on schematic floors or used to infer a room, floor or
inside-corridor starting point.

The prominent map-mode switch and camera button row are removed. A compact
journey status explains the current stage. **Map options** holds explicit browsing
overrides, camera choices, Stop location and the original PDF. An override is
clearly labelled as browsing with automatic switching paused. Floor selection
uses one dropdown. The existing F route preview follows automatically once the
student chooses an actual supported starting point; **Overhead** is the one
contextual camera toggle. Back/Next still moves a preview marker, not a live person.

### Previous milestone: one 3D Campus scene with camera presets

The scene and routing limits below remain. The prominent manual view/camera
controls are superseded by the automatic journey above.

Refine the existing Campus map rather than replace it with parallel floor
viewers. Street View's provider buildings, parking, controls and outdoor GPS
remain unchanged. Campus View retains grey, low-poly buildings and selected-only
source-plan interiors, without the background image.

**Top-down**, **3D buildings** and **Follow route** are camera presets on that
same scene. Top-down snaps to the selected floor/room and approach; 3D exposes
cutaway walls. F uses 19 selectable room floors with low perimeter walls, its
source-backed corridor, washrooms and entrance markers. Search and room selection
stay on the Campus map; Simple floor / Original floor are no longer alternative
student navigation modes. Building PDFs are reference links, not replacements
for the model. Other buildings' original source-linework presentation is
superseded by the simplified cutaways and reviewed labels above.

The approved guided camera follows a manually chosen marker along the existing
F corridor approaches with **Back / Next** controls. This is a route preview,
not indoor GPS or confirmation that the student moved. Switching cameras retains
the chosen route and progress. Changing room/start resets progress; unsupported
rooms, exterior selection and floor changes clear the displayed guidance.
No new door crossings, stairs/lifts or inter-floor routes are inferred.

All 31 directory services are browsable alongside buildings. Campus labels
surface services including Tim Hortons (C and M) and the Library (K).
Service selections retain their building assignment and multi-building choices;
where only a building is established, the map explicitly says that the floor
and exact position are not mapped. Provider coordinates are not transplanted
onto schematic floors. Basement handling remains as described below.

### Previous milestone: clean campus and a functional top-down F pilot

The separate F floor-viewer presentation below is superseded by the integrated
Campus camera modes above. Its typed geometry and source-backed route limits remain.

Campus View now uses a neutral background, simple grey building models and
selectable building/service labels. It no longer downloads or renders the campus
PDF as a floor. The original campus PDF and legend remain reference links, not
camera controls or a second student map. The overview fits the buildings rather
than the old page extent. Street View remains the provider-led parking/arrival view.

Building F is the first deliberately simplified interior: 19 labelled, selectable
room areas, a main corridor, washrooms and three source-marked entrance positions.
Rooms use basic polygons in source-plan coordinates rather than hundreds of
extracted wall segments. The top-down view is the default when opening F; it has
fit, zoom, drag-to-pan and room/approach framing. Original-floor and 3D source
previews remain optional comparisons. Other buildings still use their preceding
source-based interior previews; this milestone does not claim their conversion.

The existing 11 F corridor approaches are reused without adding routing coverage.
Users explicitly choose one of the two known starting positions **inside** the
corridor. A blue marker indicates that chosen position, not sensed location.
Approaches stop alongside the room. Source entrance markers are not new starting
nodes, confirmed accessible entrances or doorway crossings. Internal door openings
and stair/lift connections are not established by this F pilot; none are invented.

Level 0 is **Basement**, not an additional above-ground storey. Its schematic
elevation is below Level 1. Exterior and all-above-ground views omit it; selecting
Basement displays a separately labelled, raised cutaway because the map renderer
does not draw below-ground extrusions. Source level identities and asset URLs stay
unchanged. F remains single-level; E is the building with a supplied basement.

Acceptance covers source-backed identities and corridor continuity, clean-campus
asset requests, basement isolation, desktop selection/search, keyboard room
selection and readable phone controls/route framing. No first-person mode,
indoor positioning, new inter-floor routes or new packages are added.

### Previous visual milestone: in-place campus buildings and floors

The image-floor and full-page camera behavior below is superseded by the clean
campus above. Source coordinate transforms, selected-only loading and reference
PDFs remain; F now uses simplified semantic geometry.

Campus View is custom-built around the complete original campus map, including
its legend and directory. Its initial camera focuses on the campus drawing;
**Full map & legend** fits the entire page without cropping the image.
All provider basemap layers are hidden in Campus View. Source-aligned building
markers select lightweight, translucent grey buildings with floor divisions.
Selecting an academic building loads only its source-coordinate interior JSON,
raises the floor layouts in place and frames the model. Exterior, all-floor and
individual-level controls stay in the destination card; building information and
services expand separately so they do not crowd the model. Top/3D views, campus
overview and full-page framing remain available.
Street View keeps the provider's roads, buildings, heights and surrounding places,
plus campus parking. Both views reuse one MapLibre instance and destination state.

The source frame is schematic, not latitude/longitude. GPS tracking may continue
while Campus View or an interior is open, but the location dot and accuracy area
are displayed only in Street View. Unmatched geographic POIs offer a Street View
handoff rather than invented source-map positions. Initial map startup still
loads the online provider style; this milestone is not offline-map support.

Ten supplied PDFs provide 23 selectable floor layouts for A, C, D, E, F, H, J,
K, M and N. Building B explicitly has no supplied plan. Each floor has its original
image and a rotatable 3D cutaway made from source linework. The source floor viewer
and complete PDFs remain available for labels and comparison.
Per-floor pairs of reviewed source landmarks share a building anchor frame.
Similarity transforms preserve proportions and orientation, rather than stretching
each crop into a common rectangle. Source silhouettes can differ from the
simplified campus outlines, particularly K; this display registration is approximate,
not surveyed. Floor spacing and wall heights are illustrative; source paths are
not approved architectural wall/door geometry. No measured scale, structural
reconstruction or inter-floor connections are inferred.

The dashboard owns selection, floor choice and abortable model loading; MapLibre
receives generated geometry through props. Switching selection cancels stale
requests and removes the previous interior. Street View never requests or displays
these interiors. Load/validation errors are visible and retryable; B remains an
exterior-only building. No new routing is included in this milestone.

Building F is the first indoor pilot: 19 explicitly transcribed room records,
with corridor approaches to 11 destinations from two selected starting positions
**inside** the main corridor near source-marked entrances. Search `F114`, open its
floor, and choose the starting point you actually occupy. Lines stop alongside
rooms, not at asserted door locations. Segment coverage and source-image pixel
tests keep these pilot lines in the white corridor, avoiding shaded rooms and
entrance/vestibule outlines. This verifies the drawing, not physical access.
Unsupported rooms show an explicit unavailable state and clear the old line.

Other room codes still suggest a building only. Floor digits never establish
room identity: for example, C108 appears on two levels of the supplied sheet.
Room indexing elsewhere, actual doors/stairs, measured scale, surveyed alignment,
accessibility and current room use still require review and campus checks.
There is no indoor positioning, cross-floor/cross-building navigation, ETA,
accessible-route or emergency-route guarantee.

Typed source models and room/approach records are separate from dashboard state,
rendering and the existing metre-based builder schema. Assets are checked in and
reproducible with `node scripts\importCampusPlans.mjs C:\school` from the app
directory. No cloud publishing or additional packages were introduced.

### Earlier student-first geographic milestone (superseded where noted)

The following records the preceding milestone. Its geographic Campus layers and
retired image floor are superseded by the custom source view above; Street View,
search safeguards, service identity, local saves and the supporting builder remain.

The current usability milestone adds room-code building lookup, explicit typo
suggestions, and destination links that preserve a service's selected building.
Room-shaped queries such as `C102` suggest Building C only: no room existence,
floor, entrance or route is inferred from the code. Unknown building letters
remain unresolved. Room links retain that unverified context.

Mobile destination cards retain the building letter/name, use larger action
targets, and focus the selected map marker above the card. A direct Street View /
Campus View switch changes the task, not just the map appearance. The complete
original page and legend remain available as a reference document. The existing schematic
builder is explicitly accessible through About > Open map builder. It remains
browser-local and separate from publishing the real-campus directory.

Verified classroom guidance is blocked on checked room and entrance information.
A complete architectural floor plan is not required for a future pilot: a campus
walkthrough could establish a small room list and landmark-based instructions.
No invented classroom records or routes are added in this milestone.

The default view is now a phone-first geographic map using MapLibre GL JS and
OpenFreeMap. An attributed OpenStreetMap snapshot supplies 28 footprint polygons:
14 building parts (13 selectable buildings) and 14 parking areas. Building A
retains both its engineering and sustainable-technology parts. Geographic
geometry is separate from the PDF coordinate system; the schematic has not
been stretched onto latitude/longitude. The live floor retains the provider's
per-part building heights and raised bases rather than uniform custom blocks.
Provider heights can include estimates and are not field-verified.

Use my location starts permission-based outdoor tracking, a blue dot and a
metre-scaled accuracy area. Users can follow, pan away, recenter and stop.
Readings expire after 30 seconds; invalid readings and permission/device errors
are visible. Leaving the campus explorer stops the location watch. Coordinates
are not stored or submitted by the app, but the basemap provider receives tile
requests for the viewed area. Phone geolocation requires HTTPS; loopback preview
on the development computer does not provide a phone-accessible HTTPS address.
Browser tests use simulated sensor readings, not physical-campus validation.
Offline navigation and turn-by-turn directions are not implemented.

There is one persistent geographic map with two task-specific views:
**Street View** for parking and arrival uses the provider's buildings, roads and
surrounding places unchanged, apart from suppressing duplicate parking POIs inside
our mapped lots. Our overlay shows parking and a retained selected destination,
not a second campus building model. Its default directory lists campus parking.
**Campus View** for buildings and services retains native provider geometry/heights,
adds coloured section outlines and named building labels, and uses a near-overhead
12-degree pitch. Its default directory lists buildings and landmarks; selecting a
building exposes its services directly. The full parking overlay is excluded,
except for a selected lot retained during handoff. Campus View is the default.
Its camera center and zoom-out
limit stay campus-sized, with a mask hiding the surrounding map. Street View is
unrestricted. Switching retains selection and the active location watch, but
entering Campus View brings an outside camera back into the campus extent.
Search still finds services and buildings in either mode. Destination cards offer
explicit handoff between arrival and building exploration, retaining service and
room-search context.
Neither mode calculates a route.

The former image-floor switch is retired from the main explorer. The complete
original PDF, including legend and directory, opens as a reference document.
Source-only entrances link there, not to invented geographic positions. The
retained source renderers/data are not mounted in the main experience.

Named provider POIs, including the two campus Tim Hortons, appear at a useful
campus zoom. Exact service names/explicit aliases inside a matching mapped
building open the same service card as search; ambiguous/unmatched POIs open a
provider-labelled card, not a second popup. Repeated provider building names
yield to campus identities. Building letters no longer disappear to make room
for cafe labels. Provider building filters are left intact: at
overview zoom, merged tile geometries may cross the display boundary and must
not be discarded wholesale. Phone startup focuses the academic area; Show
campus fits the complete extent. The original PDF link remains available.

The entry point is now `src/campus/CampusExplorer.tsx`: a fresh, student-facing
Barrie campus explorer rather than an admin editor or fictional demonstration.
It includes 11 individually selectable building sections, 31 source-listed
services, search/category filters, locally saved places, shareable building
links, a responsive geographic map and a link to the original PDF.

The map also includes source-traced Student Residence and YMCA Child Care
Centre footprints, 14 selectable parking areas and four campus road entrances.
Geographically registered landmarks can be searched, focused, selected and
shared using `?landmark=...` links. They are separate from building letters:
Parking G is not a newly invented Building G. Parking labels recede at distant
3D zoom levels, but a selected lot remains visible and searchable.
Road entrances are not verified pedestrian entrances or building doorways;
parking availability, permits and accessibility are not inferred.
The four source entrance markers are not yet geographically registered; the
map directs users to the original PDF rather than inventing GPS positions.

`src/campus/barrieCampus.ts` contains source-guided simplified polygons and
directory facts interpreted from the supplied Barrie PDF. This is an initial
development-time interpretation, **not an automatic detector result or a live AI
service**. Connected sections are represented separately without claiming that
their exact shared boundaries have been surveyed. Heights are illustrative.
The retained `CampusMap.tsx` source renderer generates geometry from those
schematic polygons but is no longer mounted by the student explorer.
`GeographicCampusMap.tsx` renders geographic data passed through props.

The app locates a service's building; it does not invent room numbers, entrances,
walking routes or travel times. The source's age and current service locations
are unverified. Route generation for the real campus remains blocked on checked
entrances and walkable connections. AI-backed source interpretation remains a
future integration, not an implemented capability.

The manual builder described below is retained under **About > Open map
builder** as a supporting tool, not the primary student journey.

### Previous manual-builder proof of concept

School Navigator is pivoting to an admin-authored map engine and a separate
user navigation experience: **build a map, save it, navigate it**. Automatic
interpretation of uploaded drawings is paused, not a prerequisite for usefulness.

The current proof of concept covers one building and one floor. Admins draw
rectangular rooms and corridors on a blank 40 x 28 metre canvas with 0.5 metre
snapping, place doors and entrances, then explicitly connect route points.
Room walls and room-to-door links are created with the geometry. No corridor
connections are guessed. Saved maps reopen in user mode with search, a selected
starting point, a highlighted 2D route and written directions.

This is a schematic authoring tool, not CAD, live positioning, an accessibility
guarantee, or a verified real-campus navigation service. Dimensions are entered,
not inferred. Administrators must check their maps against the actual building.
Admin and user are two workspaces, not authentication roles. Saves stay in this
browser; export JSON for a backup or import into another browser.

### Manual builder proof of concept

1. Open **Admin builder**, then **New blank map**.
2. Draw a corridor using two opposite corner clicks. Draw rooms against its
   edges. **Place using coordinates** provides an alternative to canvas clicks.
3. Place each **Door** on a room/corridor edge, away from corners. Place an
   **Entrance** on an outside corridor edge.
4. Add **Route points** inside the corridor at bends and near doors. With
   **Connect**, click two route points (or select them using the list). Connect
   the entrance, corridor points and doors. Crossing lines do not form junctions.
5. **Select** objects to rename rooms/entrances/corridors, delete objects or
   disconnect links. Delete and redraw areas to change their shape. Undo/redo
   works during an editor session.
6. Use **Test your route**, then **Save & open navigation**. User mode reads
   only the saved version. Save/replacement is explicit; unsaved edits remain
   in memory and unloading warns before discarding them.
7. Reopen with **Saved maps**, close the library and choose **Edit saved map**.
   The library also exports/imports the existing versioned JSON format.

Browser validation created five rooms, a corridor, doors and an entrance through
the UI, connected and renamed them, saved, reloaded and navigated the resulting
33 metre route through its doorway. It also exercised saved-map editing,
unsaved/user isolation, disconnected routes, undo/redo, invalid wall shortcuts,
overlapping rooms and a 390-pixel-wide user layout. This proves the software loop,
not real-building route accuracy.

### Retained legacy work

The fictional two-floor 3D viewer, local map library, image/PDF plan editor,
reviewable line/rectangle detection and accepted-annotation publishing remain
available under **Admin builder > Legacy tools**. They retain their existing
limitations and data. Their original milestones below are historical progress;
the automatic upload-to-map pipeline is no longer the main product direction.

## Legacy campus overview experiment (paused)

Campus overview drawings are not interior floor plans. The **Campus experiment**
button opens a separate browser-local comparison workspace for colourful PDFs
(first page), PNGs and JPGs. Plans still interprets interior walls and rooms.
Neither pipeline is substituted for the other.

`src/campus/` segments saturated blue pixels, removes narrow connectors with
one-pixel erosion, finds connected components, traces outer contours and
simplifies polygons. The worker processes at most 1024 pixels on the longest
side of the selected region. Uploads retain the existing 20 MB limit, and campus
rasters are limited to 16 megapixels. Colour alone cannot identify a building.
All candidates require manual review, a letter/name and explicit approval.
Users can reject candidates, draw replacement polygons, and drag, insert,
remove or numerically edit vertices. Corrections revoke approval.

The original image, outlines and approved 3D extrusions are shown together.
Unapproved polygons never appear in 3D. Every building uses an illustrative
height of 2 display units; this is not measured height. The preview normalizes
the full image's longest side to 100 display units, retains relative placement,
and makes no claim that image-up is geographic north. Optional reference-point
calibration reuses the interior editor's measured pixel transform, but does not
publish campus geometry or infer real heights.

**Try it:** upload the Barrie PDF, use Set detection region to choose two
corners around the actual map (excluding the poster title and legends), then
Detect blue footprints. Select each candidate, correct it and assign a name,
then Approve building. To split merged sections, reject the merged candidate
and draw replacement section polygons. Export experiment JSON to retain
reviewed geometry. Return/reload warns about unexported corrections.

Campus data exports as `school-navigator-campus-experiment` version 1: original
image coordinates explicitly marked `coordinateSpace: image-pixels`, approval
flags, labels and an optional measured calibration.
It is not a `school-navigator-map` and never writes to IndexedDB Maps or interior
draft stores. This proof of concept has no automatic persistence or experiment
JSON import; the original file is retained by the user, not embedded in the
geometry export.

### Barrie evaluation (actual PDF, 2026-11-13)

Input: `school-navigator/images/barrie _campus.pdf` (4,126,961 bytes).
The existing PDF renderer produced a 2967 x 4096 first-page raster. Selecting
source region x=140, y=750, width=2800, height=1500 produced **5 candidates**
and filtered 105 small, thin or invalid connected components.

| Candidate | Visual match against source | Review |
| --- | --- | --- |
| 1 | Upper-right residence footprint, not one of the 11 lettered sections | Manually labeled Residence |
| 2 | Connected main complex containing A, B, C, E, H, J, K, M and N | Kept as Main complex; not nine separately recognized buildings |
| 3 | D | Individually matched and manually labeled |
| 4 | F | Individually matched and manually labeled |
| 5 | Blue branding/legend rectangle at lower right | False detection; rejected |

Only **D and F (2 of 11)** were individually separated and visually matched;
labels were assigned manually, not recognized automatically. The other nine
sections are present in the merged complex but missed as separate sections.
This is not evidence of reliable eleven-building identification.

The reviewed four-volume preview preserves the broad source arrangement:
central complex, D to its right, F lower-right, residence upper-right. It is
recognizable at complex level, not section-complete. Browser checks exercised
actual PDF upload, region selection, worker detection, labeling, approval,
rejection, vertex correction/reapproval, manual replacement of D, and JSON
export. Unit tests cover algorithm/geometry edge cases separately; synthetic
tests alone are not the basis of this evaluation.

Limitations: blue non-buildings can survive filtering, touching sections merge,
small/thin features can disappear, erosion slightly insets contours, and outer
contours fill internal holes/courtyards. Roads, entrances, outdoor landmarks,
real heights and interiors are not generated. Any resumed extraction experiment must improve and evaluate separation of the
nine merged sections before declaring automatic real-campus conversion proven.
Manual navigation development does not depend on this experiment.

## Technology

- React 19 and TypeScript
- Vite
- Three.js with React Three Fiber v9 and `@react-three/drei`
- Tailwind CSS v4 through its Vite plugin, with component-specific CSS for the
  dashboard and map layout
- Vitest for focused map-data and persistence tests
- Browser IndexedDB for local map storage and floor-plan drafts, behind repository interfaces
- `pdfjs-dist` to rasterize the first page of a local PDF plan. The render scale is display-only and is never treated as a measurement.

## Architecture

- `src/builder/NavigatorWorkspace.tsx` is the application entry workspace:
  separate admin draft state and saved-map user navigation. `AdminBuilder.tsx`
  owns authoring tools/history and delegates pure edits to `manualMap.ts`.
- `src/builder/MapCanvas.tsx` renders supplied data as a 2D SVG. It does not
  own map data or storage. `routing.ts` finds shortest paths over explicit,
  geometrically valid edges and produces simplified instruction segments.
  `geometry.ts` checks entire line intervals against mapped areas and walls,
  rather than point sampling that could skip gaps.

- `src/types/school.ts` defines the version 1 school map: schools, buildings,
  floors, rooms and boundaries, wall segments, doors, entrances, staircases,
  corridors and other walkable spaces, and a navigation graph. Every important
  element has a stable id that is unique in the document.
- `src/map/coordinates.ts` maps plan `[x, z]` coordinates into the 3D scene.
  `+X` is east, `+Z` is north, and the origin is the center of a building.
  Metres are plan units multiplied by `coordinateSystem.scale`. The selected
  floor's elevation is shifted to scene Y = 0; other floors would sit at
  `(elevation - displayedElevation) * scale`.
- `src/map/validateSchoolMap.ts` checks imported and in-memory maps. The
  matching JSON Schema is `src/map/school-map.schema.json`. Semantic rules such
  as duplicate ids and stair pairs are enforced by the runtime validator.
- `school-navigator/src/map/serializeSchoolMap.ts` exports and imports a
  versioned JSON document. `school-navigator/src/data/willow-creek.school-map.json`
  is the fictional campus export.
- `school-navigator/src/data/fictionalSchool.ts` is the same campus as typed data
  for the viewer and the first-launch demo seed.
- `src/persistence/mapRepository.ts` is the storage contract. IndexedDB implements
  it today; a later Supabase repository can implement the same save, load, list,
  update, and delete operations. Preferences such as the one-time demo seed stay
  on the local library and are not part of the remote contract.
- `src/viewer/SchoolViewer.tsx` renders the supplied school/building/floor data
  and reports room selections. It draws axis-aligned room bounds and does not
  generate routes. It owns 3D geometry and camera controls, not school content.
- `src/App.tsx` retains the legacy responsive dashboard, search, floor selector, and
  selected-room state. Maps opens the published-map library. Plans opens the 2D
  editor without changing the 3D scene style.
- `src/editor/` holds the floor-plan workspace. Image pixels stay separate from
  plan metres. Scale comes only from two image points and a user-supplied real
  distance. Draft annotations reuse the map object types and `[x, z]` frame.
  `src/editor/publishDraft.ts` copies those accepted plan metres into a
  `school-navigator-map` with scale 1. It does not apply the image transform
  again, and it does not read unaccepted detection suggestions. Preview uses
  the existing viewer and does not save. Publishing writes a new map only after
  validation and explicit confirmation. The draft stays editable source data.
  - `src/editor/detection/` suggests features without publishing a map.
    `FloorPlanDetector` is the replaceable boundary. The `local-image` detector
    runs off the UI thread when the browser allows a worker. It looks for dark
    axis-aligned lines and enclosed rectangles, and it returns pixel geometry
    plus confidence. Review conversion uses the calibrated `pixelToPlan`
    transform and refuses to invent a scale. Accepted geometry becomes ordinary
    draft walls and rooms. Unaccepted suggestions are not stored. A future AI
    detector implements the same interface.
- `src/persistence/planDraftRepository.ts` stores `school-navigator-plan-draft`
  documents and image bytes in IndexedDB stores `plan-drafts` and `plan-images`.
  The shared database is `school-navigator` version 2. Draft saves do not write
  the published `maps` store.

The legacy upload workflow remains upload, detection, review, low-poly preview,
then save. Its publishing converter still does not generate corridor routes.
A map published from that editor is not wayfinding-ready: navigation is empty unless the draft
already contains a reciprocal stair pair, and those pairs become stair links
only. Adjacent rooms are not connected automatically.

The viewer isolates the chosen floor for readability. Rooms, doors, stairs,
entrances, walkable spaces, and navigation nodes are data, so a later import
can provide the same shape.

## Future features

These are not part of the current milestone:

- Reliable detection of doors, stairs, entrances, corridors, and symbols
- An AI-backed `FloorPlanDetector` for drawings the local line finder cannot read
- Automatic room-to-room navigation when a reviewed plan is published
- Remote storage and authentication; local IndexedDB is the current store
- Multi-floor and cross-building navigation beyond the manual single-floor proof of concept
- Polygon rendering for non-rectangular room boundaries
- Indoor positioning and AI-assisted plan interpretation