# Architecture decisions

## Draw covered walkways from the footprints, and route along them

OpenStreetMap draws the covered walkways between buildings as thin strips of the building footprints
(C to J is 3.5 m wide and 12.7 m long). `findCatwalks.mjs` rasterises the footprints, opens each with a
radius thicker than a walkway, and keeps what is left where it touches another building. Joining the plans'
link arrows by a straight line put the route across open ground; now the route runs entrance, strip,
entrance on that floor. The result is committed (`campusCatwalks.json`) so the app never does the geometry.

## Read the plans' arrows to the next building as passages

Each plan draws an arrow at the end of a hall that leaves toward a neighbouring building. On the ground
floor most of these double as street doors, but on upper floors they are the only way between buildings
(the campus is on a slope, so a building's second floor can be level with the next one's ground). A pointer
with no hall in front of it, or a small one, is therefore a link (`k`), attached to the hall behind it and
kept out of the street-entrance list. Links pair with the nearest entrance or arrow of another building on
the same floor number within 50 m. This is why a route can cross D, E, C and K inside and why A2 and H2
have a step-free way (through J, E and N, which have lifts). Pairing is by distance, so a stray triangle
without a partner does nothing.

## Fix placement first, then give the admin tools for what data cannot know

Routes are only as right as where things are. Overlaying every plan on aerial imagery showed registration
was right for nine buildings and wrong for K, whose irregular OpenStreetMap footprint let the overlap
search settle on a rotated, oversized fit. The fit now breaks near-ties with the plan's outer doors (which
must lie on the footprint edge) and tries the street-grid headings for a rectilinear plan that fits poorly.
Imagery is used only to check this, never shipped (its terms do not allow redistribution as a basemap).
What data cannot know, an admin supplies in separate files that regeneration never overwrites:
`campusPaths.json` (sidewalks drawn or hidden) and, per floor, `campusOverrides.json` (doors, entrances,
stairs, lifts and now hallways). Drawn paths join mapped ones within 8 m at the ends and 1.5 m along them,
and count as mapped paths for entrances. A hidden path is simply left out of the graph.

## Derive halls from the outline where the plan does not fill them

Some plans (K2, A1, A2) draw a hall as outline strokes only, so no corridor was found, rooms in a
merged block all got the one door that did touch a corridor, and routes ran straight through the
block ("through walls"). `buildCampusIndoor.mjs` now retries a floor with `fillEnclosedHalls` when
many doors were guessed or shared: it closes gaps narrower than about 30 m between room blocks and
outlines, treats what is left (and not a room) as hall if it touches a hall that was found, and keeps
that reading only if it reduces guessed doors without losing routable rooms. Each room's door is then
the hall-facing outline point nearest its own label. A flood from the page edge was tried first and
rejected: entrance gaps leak. Arrow tips that are nearly equilateral are chosen by orientation
(multiples of 45 degrees), which recovered real entrances (K2 south, H1) and dropped fake ones that
were really links to other buildings. Rooms drawn as one shape with one doorway still share a door.

## Open the floor plan automatically, and let routes cut through buildings

A "Map | Inside" switch was missed by the user and clicking to see a plan is not intuitive, so the
plan now opens by itself beside the map (below it on phones) whenever a room is the From or To, with
Expand / Hide and a reopen pill; the choice is keyed to the From/To pair so a new route resets it.
For routing, students walk through buildings, so a flat 400 m building penalty was wrong. Each
entrance now joins the walkways at the nearest point of up to three ways, a door costs 30 m (it was 12 m, which let a route step into a building and straight out again to save a few metres; 30 m keeps cut-throughs for real savings, such as joining connected buildings), ground
crossing inside a building is cheap, and entrances of different buildings within 30 m on one level
are linked as passages (distance-based because registration error is several metres). The route
note warns that a cut-through building must be open, as there is no opening-hours data.

## Show interiors as flat floor plans, not a 3D overlay on the street map

Overlaying plans on the real map needed every floor registered to the world, and the data cannot
do that reliably (K2 is visibly off); the extruded walls also read as CAD. The inside view now draws
each floor as a flat SVG in its own plan coordinates (`planScene.ts`, `FloorPlanView.tsx`), so no
registration is involved. The walking graph remembers each indoor node's plan position, and the
route is split per floor (`planRoute.ts`). Registration is still used to join an entrance to the
outdoor path, where a small error is harmless. Style is deliberately soft and illustrated (rounded
tiles, tints picked per room code, icons) rather than architectural. The 3D code stays only for
review mode until that moves onto the plan view.

## Corrections are a separate file, applied on top of generated data

`campusIndoor.json` is regenerated from the PDFs, so hand edits to it would be lost. Instead
`campusOverrides.json` holds only the differences, keyed by building, floor and item (a door by
room code; an entrance, stair or lift by its index in the generated list, or `add`). `indoorData.ts`
merges the two once at load and everything (walking graph, wall gaps, journey notes) reads the
merged result, so generated and corrected data take exactly the same path. Items that were moved or
added carry no generated corridor node, so the graph joins them to the nearest corridor point.

An admin draft in localStorage replaces the committed file on that browser only, so editing never
affects students; sharing means committing the exported file. Routing is built once at load, so a
draft applies after a reload rather than live; the review dots update immediately. A bad or old
draft falls back to the committed file instead of breaking the app.

`verified` means "checked on site", set by hand. Only the destination room's door is claimed in the
route note, because the entrance, stairs and corridors may still be unchecked.

## Step-free routing is an edge filter, not a second graph

Edges carry an optional kind (`steps` for OSM step ways, `stair` for the link between
two stair nodes). The solver takes a set of kinds to avoid, so step-free routing reuses the
one graph and lifts need no special case. When a step-free route does not exist but a
normal one does, the app says so and names the toggle rather than showing the stair route
silently. The setting is stored in localStorage only. The graph does not know widths,
slopes, door types or automatic openers, so the UI claims "avoids stairs and steps", not
"accessible".

## Align floors by scale and shift, and link them with stairs

The sheet draws each floor at its own scale (K3 is drawn about 1.4 times larger than K2),
so the earlier two-anchor hand alignment drifted and K2 appeared rotated. Floors share a
heading, so each floor now has only a scale and a shift into the Level 1 drawing. The
shift comes from sliding the floor's footprint and room layout over the floor below and
rewarding stairs and lifts that coincide; the scale comes from the drawn stair tread
depth, which is a standard dimension, checked against the overlap. Stair-to-stair links
then use mutual nearest neighbours within 12 m. The hand anchors remain only as a
fallback. A floor whose room cannot be reached from outside (no entrance and no linked
stair or lift) is dropped from the graph rather than routed to approximately.

Each route point carries its floor so one floor draws only its own stripe; the route line
itself stays visible on every floor, and directions add "Take the stairs up to Level N".
Lifts are linked but cost more than a flight, so the nearer way wins.

Rooms get a door by rule, in order: a notch in the room wall, the middle of the longest
wall shared with a corridor, the wall nearest a corridor. Each is labelled approximate.
For F, rooms that border the corridor get a door in the middle of that wall; the three
recesses visible on the sheet are kept as they are.

## Derive doors, entrances and corridors from the plans, and register every building

No source marks doors outside F, but the plan PDFs draw them: doorways are small
notches in room walls, entrances are blue arrowheads, and white shapes are circulation.
`scripts/buildCampusIndoor.mjs` paints the shapes in draw order, finds circulation
pockets cut into each room outline (the door), reads the arrowheads (the entrance),
and runs shortest paths over the circulation. Every plan is first fitted to its OSM
footprint by raster overlap (`scripts/fitCampusRegistrations.mjs`), validated against
F's hand registration (rotation within 0.3 degrees, scale within 2.4%, anchors within
2 m). The results are committed JSON, so the runtime has no extra dependencies.

Routing: indoor nodes join the OSM graph at the nearest walkway node to each entrance
(<= 90 m). Entering or leaving a building through an entrance costs a flat 400 m so
that a route never cuts through a building, and the same cost applies to every route
that ends indoors, so entrance choice is unaffected. Only rooms whose door reaches an
entrance on the same floor are routable (`ok`); everything else falls back to the
building's entrance and says so. F keeps its reviewed hand-built graph.

All of this is derived, approximate and labelled "not field-verified". Known limits:
merged room regions can get a far or wrong door, K's fit is the weakest (IoU .69),
there are no stairs or lifts, and floors with no entrance arrow are not routable.
Replace a building's derived data with surveyed data by editing its entry in
`campusIndoor.json` or improving the generator; the graph and UI do not change.

## Reach every building at an approximate entrance, and say so (superseded for buildings with plans)

Only F has entrances and an indoor graph; the plan JSON has no entrance data and
OpenStreetMap has three entrance nodes. Rather than limit routing to F, derive each
other building's approach from the data we trust: a footpath that ends within 15 m
of the footprint (paths usually end at a door), else the closest walkway node. Use
separate start and finish hub nodes with zero-cost edges to the approach nodes so the
shortest-path solver picks the nearest one and a route can never cut through a
building between two approaches. A place with no node of its own (service, room, or
an F room without a corridor route) resolves to its building's approach, unless the
other end is in the same building, where the way inside is unknown and no route is
drawn. Every partial route carries a note ("Ends at the closest path to Building K.
Its entrance and the way inside isn’t mapped yet."); none claims a door.
Overriding the heuristic later means replacing a building's approach nodes with
verified ones; nothing else changes.

Keep the real campus map in view once a start is chosen, because the unregistered
schematic scene has no relationship to the route. Do not pass another building's
schematic interior to the geographic scene.

## Give the experience character without hiding the facts

Warm, plain copy (a time-of-day greeting, "Where to?"), one-tap quick picks, a route
that draws itself and a destination pin, and an arrival message make the app friendlier.
Animation is decoration only: it never delays or replaces a result, the route
gradient is set back to solid when it finishes or is interrupted, and
`prefers-reduced-motion` turns it off. Directions use relative turns because the map
can be rotated and "north" is not "up".

## Route over community walkway data, not per-lot hand mapping

A student can park in any lot, so routing only from Lot F made most arrivals a
dead end. Import OpenStreetMap sidewalks, paths, crossings, steps and
non-private service/parking aisles with `scripts/importCampusWalkways.mjs` and keep
only the one connected network (it can run from a saved Overpass response when the
public mirrors are busy). The shared shortest-path solver weights paths 1x, steps
1.3x and parking aisles 1.5x, using true metres rather than Web Mercator metres.
Lots join at their centre; Lot F keeps its reviewed sidewalk access and its direct
spur, so its route is unchanged. Building F's entrance and doors remain plan-based.
This is community data and must be field-checked; unmapped buildings still return
"no mapped entrance yet" instead of a straight-line guess.

## Keep route status in the From/To panel, not over the map

A floating destination card hid the map and contained the only explanation when no
route existed. Show the route headline, primary action and collapsible details in
the From/To panel; place floor, camera and Follow step controls on the map toolbar.
The phone uses one top panel with a compact Places chip below it, hides zoom buttons, and gives every collapsed label an accessible name.

## Keep the app to From, To and the route

Live location and driving were added to make arrival feel automatic, but neither
can do the job well. A browser or cell location can place someone on the property,
not in a building, on a floor or at a room, and road directions are Google Maps' job.
Remove the geolocation hook, GPS dot, lot detection, parking suggestions, the
Drive/Walk switch and the Google Maps link. The student states From (any lot,
building, service or room) and To, and the app calculates the path. This supersedes
the location-led, Street View and Drive-to-Walk decisions further down, which are
kept only as history.

Lock the MapLibre camera to the campus bounds plus a margin (`campusPanBounds`) so
the map cannot wander to the rest of the city; MapLibre then also limits zoom-out to
that area. The schematic previews for other buildings sit at their own coordinates
and clear the lock while they are shown. Start top-down at a 97.5-degree bearing and
return to it when the destination is cleared or "Campus overview" is chosen.
Parking lots and buildings share the one map, with the chosen place winning label
overlaps, then buildings, then lots; tapping a lot sets From.

## Store walkable connections rather than saved journeys

Share the weighted shortest-path solver with the map builder while keeping its
connection validation. The F pilot joins sidewalk, entrance, corridor and
room edges in one graph, using the source-marked south entrance and the three
mapped thresholds. This is a plan-based preview, not confirmation of current
access. Missing connections yield no path, not a partial or straight-line fallback.

## Prove geographic building replacement with F before extending it

Keep the street basemap for the campus overview, parking, Street browsing and
Building F. Other selected building interiors retain the existing schematic
scene until individually registered. The renderer updates scene sources and
visibility without recreating the MapLibre instance.

Use the north-east and south-east ends of F's long facade from the stored OSM
outline (way 77371243), checked against the live provider geometry, paired with
the existing source-plan facade endpoints. Perform the similarity transform in
Mercator metres with a south-positive axis matching source drawing coordinates.
Share it between floors, room labels, landmarks, routes and guided camera steps;
do not independently scale the plan to a bounding box. Keep heights illustrative.
Correct longitude scaling when calculating geographic follow-camera bearings.

The live provider's building feature ID 773681050 is shared by F and multiple
other building polygons, so filtering that ID would erase neighbours. Within
the small set of provider vector tiles intersecting F, decode polygon groups
with their holes and remove only complete parts inside F's footprint (2 Mercator
metres of quantisation tolerance). Re-encode the remaining original layers,
properties and IDs; unchanged tiles retain their original bytes. Preserve
roads, paths and parking, and leave all other hosts/resources untouched.
Forward cancellation and HTTP failures explicitly; do not silently return an
unmodified building on failure. Declare the three already-installed MapLibre
tile dependencies directly rather than writing a binary parser or adding a
separate rendering engine. Provider footprint changes require rechecking this
conservative replacement.

Show the F shell from zoom 14, matching the tile replacement range. Selecting F
on the map opens its floor; choosing a destination during an off-campus GPS
journey does not force the indoor view. Preserve manual From/To and routing
limits. GPS may share this geographic view but is not indoor position evidence.
Do not treat the other schematic buildings as geographically aligned.

## Use explicitly selected journey endpoints instead of assumed indoor GPS

Use the same reusable, keyboard-accessible searchable picker for From and To.
Keep field text separate from a committed location: arbitrary/unmatched text must
not become a route endpoint. Editing a committed selection invalidates it and
clears the old route. Require explicit branch/floor selection for ambiguous names;
do not silently choose Tim Hortons C/M or either printed C108 floor.

Generate a compact room/floor index alongside building imports from the reviewed
label tables. Deduplicate identical codes only within a floor; preserve distinct
floors and expose composite printed labels through their component code aliases.
Source labels remain evidence of a location on a sheet, not verified doors or
current use. Retain the detailed F room data over generated F label centres.
The metadata ships separately from selected-only interior geometry.

A manually chosen origin selects Campus browsing and is not inferred from GPS
or persisted. Destination map taps, pickers and shared links retain room floor
identity. This does not georeference the Campus coordinate frame.

Calculate only along the existing F corridor: known inside starts or room-side
corridor positions to supported destinations. Use the existing corridor coverage
guard and guided steps. A room-origin route begins alongside that room, not
through its wall. Same-position endpoints produce an explicit message, not an
invalid zero-length route. Missing outdoor/inter-floor paths and service positions
produce unavailable results, not success-shaped straight lines or invented doors.

Use direct map-display and camera dropdowns instead of the large Map options
overlay. Show Back/Next only for Follow preview. Keep source references and
limitations in About/details; retain measured overlay insets and one map.

## Default to readable single-floor cutaways and a clear mobile map

Start with the overhead Campus camera. A building opens its first supplied
above-ground floor unless an indexed room determines its floor or the user
explicitly chooses another view. Keep the existing exterior/stacked/basement
options and one map; do not replace the scene or change Street provider data.

Keep reviewed printed label centres in each selected-building JSON payload.
The importer preserves the explicit source-coordinate tables because the PDFs
encode lettering as vector outlines, not extractable text. Retain all 387
occurrences across 23 floors, including repeats and inconsistent source numbering.
These annotations are not the semantic room index: F remains the only indexed
room/approach pilot. Do not infer floor identity or routing from a printed code.
Labels stay visible without a zoom threshold; screen-space offsets and leader
lines separate nearby numbers while retaining their actual source anchors.

Use opaque floors and low grey walls rather than translucent interior stacks.
Separate corridor/room top heights to avoid coplanar flicker. Simplify room
contours, deduplicate shared segments and retain long source partitions where
filled areas merge several rooms; omit symbol-sized paths and short detail
strokes. Source-unit thresholds are visual simplification, not measured metres,
door detection or reconstructed architectural geometry.

Keep default journey and destination cards small, expanding secondary details
through native disclosures. Permission failures remain explicit in status and
expand for recovery instructions. Active F preview controls stay outside the
collapsed details. Move the permanent footer's caveats into Map options/details.
The dashboard measures overlay bounds with ResizeObserver and passes camera
insets through props, preserving the separation of state/data and rendering.

## Let location choose the arrival or Campus experience

Own one geolocation watch in CampusExplorer's location hook, independently of
MapLibre loading/retry and presentation. Pass location into the renderer through
props. Derive the default view from the last confidently classified zone:
off-campus -> driving/Street, on-campus -> walking/Campus. Retain the destination,
room and preview progress across automatic transitions. Do not select a building,
floor or corridor start from GPS, or plot geographic coordinates on the schematic.

Reuse the existing approximate geographic campus bounds, explicitly not a surveyed
property line. Classify only fresh valid readings with accuracy <= 50 m. The
reported accuracy radius plus 15 m must clear the rectangle's edge on either side;
otherwise classification is unknown and the prior zone remains. Invalid/stale
readings clear the GPS dot and expose an error, never a new inferred zone.

Resume a previously granted browser permission on load; do not trigger the first
permission prompt until Enable location is chosen. Cancel pending permission
results if a later Start/Stop supersedes them. A single active watch survives map
switches, and lifecycle cleanup clears it. After background throttling/staleness,
foreground return can request a fresh fix if the user was tracking; permission
denial and explicit Stop disable that automatic foreground restart. Stop is a
current-visit action; reload can resume an existing browser permission grant.

This iteration does not add a road routing backend. Provide a labelled Google
Maps driving-directions link for the campus destination; omit the app's GPS reading
and any invented driveway/entrance. The geographic map frames location plus
destination as arrival context, not a calculated road route. External navigation
may background the app, which makes the foreground recovery behavior necessary.

Use journey status rather than a prominent manual view switch. Keep browse
overrides, camera presets, original PDF and Stop location under Map options.
Overrides explicitly pause automatic view switching, not the location watch.
Use one floor dropdown and automatically choose the F follow camera after a
supported inside start is selected. Retain one Overhead/return toggle and the
manual preview's Back/Next; do not advance it from noisy outdoor GPS.

## Refine one 3D Campus scene instead of offering competing floor viewers

The same-scene approach remains. Its earlier prominent manual camera/view
controls are superseded by the location-led journey above.

The user's correction supersedes the separate F Simple floor / Original floor
navigation introduced below. Keep the existing MapLibre Campus scene, grey
low-poly buildings and registered source floors. Top-down, 3D buildings and
Follow route change its camera, not its dataset or renderer. Floor-plan PDFs
are evidence/reference links. Do not change Street View's provider presentation,
parking or GPS behavior.

The user chose guided third-person interaction: follow a manually selected marker
along the existing reviewed F approach, with Back/Next rather than free walking.
Camera progress is dashboard state; the map receives geometry, route, marker
position and camera mode through props. Route interpolation preserves every bend
and endpoint; spacing is in source drawing units and must not become metres/ETA.
The camera faces down the corridor, ignoring tiny entrance offsets for heading
only. No route geometry or indoor location is inferred from camera movement.

Use low F room floors with grey cutaway perimeter walls, labelled rooms, washrooms
and source entrance positions in place. Maintain the underlying source identities,
registrations and selected-only loading. Keep basements separate. Other buildings
retain their source-linework models; do not claim new semantic door/stair data.

Services remain directory-backed building assignments until a floor position is
actually transcribed. Expose all services in Campus browse/search and surface
key service names on building labels, including Tim Hortons at C/M and Library
at K. Explicitly label selected services as building-only, with their floor and
exact position unmapped. Never transform provider POIs into invented indoor points.

Clear retained camera padding before a new fit, and reset it and the Campus-only
close zoom limit when returning to Street View. Otherwise a phone's follow-camera
insets can prevent a top-down fit or leak into the geographic camera.

## Use source plans as evidence, not the student interface

The source/reference and basement rules below remain. The separate default SVG
presentation and comparison modes are superseded by the integrated scene above.

Remove the Campus image floor and its PDF-render/loading lifecycle from the active
map. Keep neutral schematic surroundings, grey building shapes, selectable labels
and original PDF reference links. Fit the building extent rather than the source
page. Retain the source transform for consistent positions without suggesting that
these are GPS coordinates. Preserve the existing Street renderer and GPS boundary.
This supersedes prior decisions requiring the original image below the models.

Pilot semantic simplification in F, not a simultaneous campus-wide rewrite.
Maintain a small typed set of simplified room polygons, corridor areas and
source-marked entrance/washroom landmarks. Reuse transcribed room identities and
existing reviewed corridor approaches rather than deriving new door/stair
connections from PDF strokes. F's in-place campus preview uses these same basic
areas; its default interior presentation is an interactive top-down SVG driven by
data passed through props. Keep presentation and camera state out of the model.
Source-image/3D comparisons remain explicit alternatives.

Preserve uncertainty: F's internal doors and stair/lift connections are not
established by this simplified drawing. Source-marked entrances do not establish
outdoor-to-indoor routes. Existing pilot starts remain inside the corridor; paths
stop alongside rooms. No new route coverage or first-person mode is added.

Level 0 means Basement. Use `(level - 1) * floorHeight` as the illustrative logical
elevation, omit basements from exterior/above-ground stacks, and label Level 0 as
Basement throughout the active floor controls and source viewer. MapLibre cannot
extrude below ground: explicitly selected basement geometry is lifted solely as
a labelled cutaway. Do not silently turn it into the ground floor or renumber PDFs.

## Keep lightweight buildings and registered floors on the existing campus map

Use MapLibre fill extrusions for translucent grey exterior storeys, floor bands
and selected source-plan surfaces/walls. Do not mount another synchronized campus
renderer. The source raster remains below the models; provider layers remain
exclusive to Street View. Exterior storey counts come only from supplied plan
metadata, not a room-code digit or an approximate provider height.

Store explicit per-floor source landmark pairs and shared schematic building
anchors separately from imported geometry. A uniform similarity transform rotates,
scales and translates each floor without reflection or aspect-ratio distortion.
Different floor extents remain different. Review renders informed these display
anchors; they are not measured site registrations. Simplified campus footprints
can omit real wings, notably K. Do not clip away source rooms or warp their layouts
to conceal those differences. Elevation spacing remains illustrative.

The dashboard loading hook fetches only the selected academic building JSON,
validates identity/geometry, aborts stale requests and surfaces retryable errors.
The map accepts generated geometry and floor-view state through props. Floor
switching does not refetch the model. Exterior-only selection removes interior
geometry; Street View removes it and makes no interior requests. B has no plan.

Prioritize the scene: keep floor controls visible, collapse secondary information,
hide the selected building's duplicate map label while its interior is shown,
and frame the model above the phone card. Retain the source viewer for readable
labels and the existing F corridor pilot. No new routing, room inventory,
calibration editor, measured heights or accessibility claims are added.

## Custom source Campus View; provider-led Street View

This supersedes the earlier geographic Campus layer preset and image-floor
retirement below. Reuse one MapLibre instance, but switch coordinate frames by
destination identity: geographic in Street, synthetic full-page source coordinates
in Campus. Hide every provider layer in Campus, not merely its background colour.
Retain the complete raster and legend; initial camera framing may focus the map
drawing, while Full map & legend fits the whole page.

Do not warp provider POIs or GPS onto a schematic. Keep known campus services tied
to their building records. Geographic-only selections and location following
hand off to Street. Keep the location watch alive across views without displaying
it in Campus or indoors. The initial provider style still requires internet.

## Treat floor-plan previews as evidence, not architectural certification

Store imported PDFs, floor rasters and source-coordinate geometry separately from
metre-based school maps. Reviewed floor crops and PDF path transforms reproduce
source linework; heuristics distinguish linework from lettering but do not approve
walls, doors or walkable areas. Illustrative cutaway heights and schematic floor
registrations must not be marketed as complete surveyed buildings.

Only transcribed room records resolve to a floor. C108 appearing on multiple
levels demonstrates why room-code digits cannot identify the floor reliably.
F has 19 indexed rooms and 11 corridor approaches. Starts are manually selected
positions inside the main corridor near the source entrances, not outdoor GPS
fixes or assumed door crossings. Approaches stop alongside destinations. Tests
check corridor segment coverage and sample the source raster to reject lines
through shaded rooms or entrance outlines.

Keep missing-plan, unindexed-room, unavailable-route and load/retry states visible.
The interior modal owns its floor/room/start state and consumes typed data; it
does not publish builder maps or create inter-floor connections. Require field
checks, measured scale, door/stair review and floor alignment for full navigation.

## Resolve room codes to buildings without claiming room data

Room-code-shaped queries can suggest a known building letter, but never establish
that a room exists or infer a floor from its digits. Explicit room searches reset
service-category/saved filters to the campus-wide building lookup. Unknown letters
remain unresolved. Typo suggestions name existing directory entries and require a
tap; they do not silently replace a query or manufacture destinations.

Shareable links retain service identity and the chosen building for multi-location
services. Room-search links retain their warning. Conflicting link parameters
cannot label a service or room as belonging to the wrong building; legacy building
and landmark links remain supported.

Mobile cards must retain building identity and keep the selected marker above the
card. A direct view switch preserves the one-map design.
The complete image and legend are preserved. The existing local schematic builder
remains accessible, but expanding it or creating a second authoring engine is not
part of this usability milestone. Verified classroom guidance still requires
campus-checked room/entrance information, which may come from a walkthrough rather
than a floor-plan upload.

## Previous decision: geographic driving and walking layer presets

Street View means driving and arrival, not panoramic street photography.
Campus View means walking around campus. They are mutually exclusive travel
presets on one MapLibre instance, not independent engines to synchronize.
Street View leaves the provider's building geometry, height/base expressions and
building filters intact, with a default overhead camera. Only campus parking and
the selected destination get custom markers. Campus View retains that geometry
with a near-overhead 12-degree camera, coloured section outlines and named building
markers. Its default directory is building-first and its card shows services.
It excludes all unselected custom parking features. A selected campus feature
remains visible in either mode. Search remains campus-wide.

Changing the preset does not remount the map or restart GPS. Campus View constrains
the camera center and minimum zoom, with a visual mask outside the campus extent;
Street View removes these constraints. An outside position is not relocated to
the edge: the UI offers Street View for following it.
Campus View is the default; Street View initially browses parking, while search
still covers the full directory. Original source access is a full-page PDF link,
not another selectable floor. No driving route is calculated
and no verified campus walking route is implied.

## Previous decision: retain the schematic only as a reference (superseded)

The student explorer now has only geographic Street/Campus views. The earlier
synthetic image frame and source-aligned renderer remain retained code, not mounted
layers. Original map links preserve the entire PDF and legend. Source-only road
entrances direct the user to that document with an unverified-geography warning.
There is no GPS-to-schematic transition or new raster load in the main map.

## Preserve useful provider detail

The live floor does not replace provider buildings with uniform 9-metre blocks.
Do not clip native building features using whole-feature containment: low-zoom
tiles merge buildings into multi-polygons, so this can remove campus buildings
when an unrelated polygon crosses the extent. Preserve native geometry, height
expressions and filters, and use the display mask outside the campus.

A named campus-POI layer uses existing vector data with campus bounds and earlier
visibility. Repeated building POIs yield to campus identities; building markers
never disappear merely because they cover a cafe label. Parking POI suppression
is limited to point features inside known lot polygons, never entire building
geometries. MapLibre's installed style-spec filter converter preserves original
provider expressions when composing that filter.

Matching service names (including explicit aliases) within one mapped, assigned
building resolve to the existing service/building identity. Ambiguous or unrelated
POIs remain provider-labelled, not guessed campus services. All selections use the
same destination-card area; separate map popups are removed. No current opening
hours, entrances, route or parking availability are inferred.

## Use geographic data for phone positioning, not schematic coordinates

The default MapLibre/OpenFreeMap view consumes a checked-in, ODbL-attributed
OpenStreetMap extract in `barrieGeography.json`. Original OSM way IDs and
coordinates remain attached to each feature. The data is not surveyed or
field-verified; existing campus names/services and OSM names may differ.
Both A building parts share the campus identity. No geographic transformation
of the schematic PDF is used.
Unregistered source entrances are explicitly excluded from geographic positions.

Device location is opt-in, memory-only and owned by the geographic view.
Accuracy uses metres on the globe, not a fixed pixel radius. Stale fixes are
removed, watches are stopped on unmount, and device failures are surfaced.
Panning ends camera-follow without ending the watch. A selected destination
does not imply a verified route, ETA or arrival detection.

MapLibre is the additional renderer dependency; hosted OpenFreeMap tiles need
internet access but no API key. Basemap failure exposes retry and source-PDF
access. No offline tile downloads, cloud storage, live AI calls or deployment
are added in this milestone. Physical phone location requires HTTPS.

## Put the student campus experience ahead of authoring

The default app is a new Barrie campus explorer, independent of the old
dashboard. The user should not need to author a map to see a useful campus.
The supplied PDF provides building names and service-to-building associations.
Source-guided polygons are converted into 3D extrusions with illustrative
heights; they do not imply room-level geometry or surveyed boundaries.

In the earlier source renderer, the complete PDF raster is the 3D ground plane, using the same crop-origin and
scale transform as the building polygons. An unlit texture preserves source
colours; fabricated road/landscape shapes no longer replace source context.
The 2D view and 3D floor share a cached PDF render. Textures are disposed and
object URLs revoked when their view is unmounted. Loading failures are visible.

Source-marked campus landmarks have identities separate from lettered academic
buildings and service assignments. Parking and road-entry markers do not
create routing edges. The explorer supplies geographic footprints and place
data through props to one renderer. Travel presets retain the same coordinates
and selection identity, including deep links to landmarks.

This development-time source interpretation is not marketed as automatic
extraction. A repeatable AI generation service still needs a real model
integration and a review/validation path. Do not disguise heuristic or
procedural generation as AI.

Search, saved places and building selection work against the source-derived
directory. Multiple-location services retain all source-listed buildings.
Routes are not guessed from proximity or contextual road drawings. Until
entrances and walkable links are verified, the real-campus UI reports that
directions are unavailable. Source age and current service accuracy are unknown.

The old editor and single-floor navigation proof remain available only as a
supporting workspace. Main-tree DOM labels projected with the scene camera
avoid nested React root lifecycle errors during 3D/2D switching.

## Pivot to manual authoring before expanding extraction

The primary product is now an admin map builder plus a user navigator. Arbitrary
image/PDF interpretation is not required to build a useful map. Extraction and
campus experiments remain available as legacy tools without further expansion.
This replaces the earlier decision that the editor would only be a correction
layer for detected geometry.

The proof of concept is one building, one floor and a fixed 40 x 28 metre canvas.
Rooms and corridors are rectangles with 0.5 metre snapping. Room outlines
generate walls; doors must attach to a room/corridor edge and create the
room-to-door link. Admins place corridor points and explicitly connect them.
No links are inferred from overlapping corridors, nearby points or crossing
lines. Editing area shape is delete/redraw; undo/redo is session-local.

Preserve the version-1 school-map schema and IndexedDB repository. Manual maps
are ordinary School documents; no image calibration, synthetic upload or new
map format is needed. Generated room wall IDs are scoped to their owning room
so deleting one room preserves its neighbor's shared-edge walls.

Draft edits live in workspace state until Save map. Saving explicitly updates
the map visible in user mode; this is local persistence, not remote publishing
or certification of route correctness. Replacing saved maps and discarding
unsaved work require confirmation. Existing JSON import/export is the backup
and manual transfer mechanism. Admin/user modes are not an authentication boundary.

## Validate route geometry as well as graph relationships

Single-floor navigation uses distance-weighted shortest paths over explicit
edges. A room connects only through its own door. Other connections stay in
corridors. Whole segment intervals must be covered by the mapped area, and
wall intersections require actual door openings. The route finder rechecks
each edge so stale or imported invalid geometry cannot become a shortcut.
Disconnected destinations get a no-route message, not a straight-line fallback.
Collinear points in one corridor collapse into a single written instruction.

This proves schematic software behavior only. Dimensions and real-world
connectivity still require administrator verification. No indoor positioning,
step-free route claim, emergency guidance, or multi-floor routing is introduced.

## Retained decisions for the legacy pipeline

The following decisions continue to describe the preserved 3D/upload tools,
except where explicitly superseded by the manual-builder pivot above.

## Use structured school data instead of embedding the layout in the renderer

Rooms, walls, doors, stairs, and entrances are data objects with stable IDs.
The viewer consumes those objects through props, allowing a future plan-import
pipeline to replace the fictional fixture without rewriting geometry rendering.

## Model the campus as a versioned map document

School, building, floor, room, wall, door, staircase, entrance, walkable-space,
and navigation ids are stable strings and unique across one document. Version 1
is exported as a `school-navigator-map` JSON document. `school-map.schema.json`
describes the shape. A small runtime validator, not a schema library, enforces
duplicate ids, dangling references, dimensions, and graph rules so the app does
not gain a validation dependency.

## Keep one plan frame and place the selected floor at the scene origin

Horizontal positions are `[x, z]` plan units. `+X` is east, `+Z` is north, and
the origin is the center of the building footprint. `coordinateSystem.scale`
converts one plan unit to metres. Floor elevation is plan units above the
building ground datum. The viewer isolates one floor and maps a point with
`sceneX = x * scale`, `sceneZ = z * scale`, and
`sceneY = (elevation - displayedElevation) * scale + localHeight`. The fictional
campus uses scale 1, so its existing metre measurements and appearance stay the
same. Room rectangles remain the rendered footprint; their boundary ring must
match those bounds until polygon rendering exists.

## Store a navigation graph without generating routes

Corridors are walkable-space polygons. Navigation nodes and undirected edges
record room, door, corridor, entrance, and stair connections for a later route
feature. Stair edges are the only edges that may cross floors, and each
staircase must reciprocally reference the paired staircase on the other floor.

## Keep persistence local and behind a repository

Saved maps are complete versioned JSON documents in IndexedDB (`school-navigator`,
version 2), not React components or Three.js objects. `MapRepository` covers
list, load, save, update, and delete so Supabase can replace IndexedDB later
without changing the viewer. Save refuses an existing school id unless the
caller passes `overwrite` after the user confirms. The demo is inserted only
when the library is empty and has never been seeded; deleting it does not bring
it back. Floor-plan drafts use the same database but separate stores, so a draft
save cannot overwrite a published school map.

## Treat the floor-plan editor as a correction layer

The long-term path is upload, automatic detection, administrator review,
low-poly generation, then publish. Milestone 3A implements only the review
workspace. Uploaded pixels are not metres. `metresPerPixel` is
`realDistance / pixelDistance` from two chosen points. Image +y is down; plan
`+Z` is north. Rotation is the counterclockwise angle from image-right to east
in a y-up image frame. Zero means image-right is east and image-up is north.
Recalibration does not rewrite existing metre annotations. A PDF is rasterized
locally to a PNG of the first page and is not executed. Drafts use
`school-navigator-plan-draft` version 1 and reuse wall, room, door, entrance,
staircase, and walkable-space objects. Missing stair or room links are review
warnings and do not block saving. This milestone does not generate a 3D map.

## Detect features as reviewable suggestions, not as a published map

Local detection is a `FloorPlanDetector` named `local-image`. It thresholds a
contrast-stretched grayscale image, clusters axis-aligned dark runs, and
suggests walls and enclosed rectangles. It does not infer doors, stairs,
entrances, corridors, or symbols, and it does not treat DPI or pixel size as
scale. Conversion to plan metres uses the existing calibration and is disabled
until that scale exists. Suggestions are temporary. Accepting one copies it
through the existing wall and room helpers, skips near-duplicate walls and
heavily overlapping rooms, and leaves manual annotations in place. Confidence
and detector warnings are not fields on `school-navigator-map`. A later AI
detector can implement `FloorPlanDetector` and return the same pixel proposals.

## Publish accepted annotations, not a new map format

`convertDraftToSchoolMap` is the only draft-to-map step. It reads accepted
walls, rooms, doors, entrances, stairs, and corridors already stored in plan
metres. Image pixels, DPI, and unaccepted suggestions are not inputs. The
published document stays `school-navigator-map` version 1. Its id is
`school-from-${draft.id}`, so republishing targets the same record and must
confirm overwrite. Willow Creek is not replaced by that id. Source reference
text lives in `school.description`; draft-only fields are not added to the
schema.

The building footprint is centered on the editor origin and sized to the
farthest included point, because the existing validator requires geometry
inside a centered floor. Elevation is required and is never guessed. Floors
without annotations are omitted. Doors without their wall, entrances without
their door, and stairs that are not already reciprocal are omitted with a
warning rather than invented.

Door openings in the viewer are gaps only where a door lies on that wall.
Navigation stays empty unless a valid stair pair exists. Those pairs get one
stair node each and one stair edge, which the validator requires. That is not
a route, and the description says the map is not wayfinding-ready. Preview
does not save. A later edit of the draft does not overwrite the published map.

## Separate colourful campus overviews from interior architectural plans

Campus overview fills describe building footprints, not interior walls, rooms
or navigable connections. The experimental `CampusFootprintDetector` is
separate from `FloorPlanDetector`. It shares local PDF/raster decoding and image
point types, but never invokes the interior publishing converter or writes the
Maps/draft stores. The existing metre-based school map schema is unchanged.

Start with blue colour segmentation, four-neighbor components, grid-edge
contours and simplified polygons. A one-pixel erosion reduces thin connectors;
its slight contour inset is disclosed. The longest processing side is capped
at 1024 in a cancellable worker. Blue fills are suggestions, not verified
buildings. White lettering is an internal hole, never a wall. Only the outer
contour is retained, so courtyards and touching section boundaries require
manual review rather than invented geometry. No OCR is claimed.

Campus experiment JSON stores source-image polygons and explicit approval
flags separately from validated published maps. The preview normalizes image
coordinates for display only: X follows image-right, Z follows image-down,
centered on the full image. Extrusion shape Y is negated before rotating -90
degrees around X, keeping scene Z aligned with the source without mirroring.
Height is always 2 illustrative display units, not metres or surveyed height.
Labels use browser-local canvas textures, with no remote font fetch.

Calibration is optional and recorded only after two reference points and a
measured distance are provided. `calibratedFootprint` reuses `pixelToPlan` for a
future metre-based conversion; image-up is not assumed to be verified north.
There is no direct campus-to-school publishing path while the school format
does not represent these arbitrary campus polygons accurately.

Barrie produced five candidates in the documented region: two individual
lettered sections (D, F), one merged nine-section complex, a residence, and a
false branding rectangle. Preserve this failure evidence. Recognizable broad
placement is not reliable eleven-section recognition; improve that real-input
result before advancing feature scope.

## Isolate the selected floor in the viewer

The school has two floors, but only the selected floor is rendered at a time.
This avoids upper-floor geometry obscuring the lower floor and makes room
selection and corridor layout easier to read.

## Use React Three Fiber and Drei for the interactive model

React Three Fiber keeps geometry declarative and aligned with the React data
flow. Drei's OrbitControls provides rotation, panning, touch gestures, and
wheel/pinch zoom without adding a separate camera-control dependency.

## Combine Tailwind setup with focused component CSS

Tailwind CSS v4 is integrated through `@tailwindcss/vite`. The application uses
component-specific CSS for its custom responsive dashboard and shared utility
classes can be added as the interface evolves.
