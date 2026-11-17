# School Navigator

Explore the Barrie campus on a custom campus map. Search 31 campus
services, find their buildings, save useful places and open the original source map.
The map also includes the residence and child-care buildings, 14 parking areas
and four campus road entrances. Search **parking**, **entrance** or **residence**
to find these landmarks. Geographically registered places can be focused;
unregistered entrances are source-only, not GPS positions. Source-marked
entrances and parking do not imply verified pedestrian access or available spaces.

## Choose your journey

Use the two searchable dropdowns:

- **From:** type or select your current location, such as **parking lot D**,
  **Library**, **Tim Hortons**, a building or a source-plan room.
- **To:** type or select your destination. A room opens its source floor and
  highlights its label. Choose a branch/floor when multiple results match.

Both Tim Hortons branches are explicit. Room search covers the supplied plans,
not just F; printed codes repeated across floors remain separate choices.
The dropdowns support arrow keys, Enter and Escape. Editing either endpoint
removes the previous route until a valid location is selected.

For a working route example, select **F / Corridor by washrooms** as From and
**F114** as To. The reviewed corridor approach displays automatically. You can
also choose supported F rooms as endpoints; the route starts in the corridor
alongside the starting room, not inside it. Select **Follow preview** in the
camera dropdown for manual Back/Next. A manual start does not request GPS.

Parking, services and other buildings can be selected now, but **their connected
walking routes are not mapped yet**. The app explains missing connections instead
of drawing a line through walls. A service's building is known, not necessarily
its floor. From is not saved; Copy link shares the destination and chosen room floor.
The Campus scene still needs geographic registration before displaying real GPS.

Map-display and camera dropdowns replace the large Map options panel. Source PDFs
and limitations remain under About and destination details.

Street View uses MapLibre and OpenFreeMap streets with OpenStreetMap building
and parking footprints. **Enable location** requests outdoor positioning and shows
a blue dot with an accuracy area in Street View only. Pan to inspect the map;
use **Stop location** to end tracking. With location enabled and Auto view selected,
the app chooses the view for you:

- **Street View / Parking & arrival:** the provider's roads, buildings and nearby
  places, plus campus parking overlays. Browsing shows parking. A selected building
  gets a simple marker and a **View building in Campus View** handoff.
- **Campus View / Buildings & services:**
  lightweight, semi-transparent grey 3D buildings and floor divisions on a clean
  neutral background, without an image floor or provider scenery. Tap a building
  to load its interior in place, initially overhead on its first above-ground
  floor. Select **Exterior**, **All floors** or an individual
  level through one floor selector. Indoor guidance and **Overhead** use cameras on
  this same scene, not another floor viewer. Services, including both Tim
  Hortons buildings, are searchable/browsable; selected services explicitly
  distinguish a building assignment from an unmapped floor or exact position.
  This is also the browsing default when location is not confirmed. Search finds
  destinations in either view without forcing an off-campus user out of Street View.

A reliable off-campus reading selects Street View; arrival within the approximate
mapped campus area selects Campus View automatically. Weak GPS or a reading near
the boundary holds the previous view. Denied/stale location is explained rather
than guessed. An existing browser permission grant resumes location; otherwise
**Enable location** asks permission. A stale watch can recover when returning to
the app, but explicit **Stop location** prevents that foreground restart.

**Road directions (Google Maps)** opens external driving navigation to the campus.
The app itself does not calculate a road route or confirm the final vehicle
entrance. The link does not include this app's GPS readings.

The main map-mode switch and camera button row have been replaced by compact
journey status and direct map-display/camera dropdowns. Destination cards keep the
building/floor visible; **Details & directions** expands secondary information.
Camera framing accounts for these overlays rather than placing the floor behind
them. Use the Map display dropdown to explore another
view, choose a camera, stop location or read the original PDF. Browsing pauses
automatic switching until you choose Automatic again; it does not stop GPS.

The original PDF is a reference document under About, not the Campus
background. The **Campus overview** camera choice frames the buildings.
Provider heights in Street View can include
estimates. Known provider service labels inside
their mapped buildings (including both Tim Hortons locations) open the same
destination cards as search. Unmatched places use a provider-labelled card.
No duplicate popup is opened alongside the destination card.

Selection and location tracking survive switching. Campus View stays within the
schematic building area; Street View stays unrestricted. GPS is shown only in Street View,
never on the schematic or an indoor floor. The original legend remains available
through its reference PDF link.
In-app driving routes are not calculated; verified campus-wide walking routes and travel times are
not available. No live AI extraction service is connected.

## Finding a building from a room code

Search **F114** in To and select its result to focus the room on the existing Campus
map after arrival, or use Map display to browse Campus View. Choose your actual
starting position in From; a supported corridor approach calculates automatically.
Select Follow preview and use **Back / Next** to move a marker along the highlighted
**plan-based corridor approach**. Use **Overhead** to see the same route
and room from above, without losing progress. This is manually stepped guidance,
not live indoor location. It stops alongside the room; check campus signs for
the final door. F has 19 indexed rooms and approaches to 11 destinations.
Unsupported rooms explicitly show no reviewed approach.

F has basic selectable room floors, low grey cutaway walls, a white corridor,
washrooms and source-marked entrances. Internal doors and stair/lift connections
are not confirmed or invented. The original building PDFs remain reference links;
there are no competing Simple floor / Original floor navigation modes.

There are 23 floor layouts across A, C, D, E, F, H, J, K, M and N, including E's
Basement (source Level 0). Basements are excluded from above-ground building stacks;
select **Basement** for a separately labelled, raised cutaway. Only the selected interior is loaded; changing buildings cancels stale
requests. B has no supplied floor plan. The camera dropdown helps inspect
the buildings. Interiors use solid pale room floors, white corridors and low grey
cutaway walls, with simplified outlines instead of extruding every CAD detail.
Complete source PDFs remain available for comparison.

All supplied floors show reviewed printed room numbers: 387 label occurrences
across 23 floors, including repeated numbers. Labels do not disappear when zooming
out; nearby labels use compact leader-line callouts. Beyond the F pilot these are
searchable source-plan locations, not newly verified routes. Printed numbers
do not establish floor identity, current room use or access.

Floors share reviewed schematic anchors and retain their original proportions,
not independently stretched crops. Alignment, scale and heights are approximate;
some real floor silhouettes differ from the simplified campus outlines. These are
not surveyed architectural models. Searchable room labels do not establish doorway connections.
There is no indoor positioning, cross-floor routing, guaranteed accessible route,
emergency guidance or verified current room use.

Unindexed room-shaped codes still resolve conservatively. For example, `C102`, `C 102`
and `Room C-102` offer **Building C only**, with an explicit warning that the room,
floor and entrance are not verified. This example is not a confirmed classroom.
Unknown building letters do not produce a destination. Typo searches such as
`libary` offer a suggestion rather than silently changing the search.

Destination cards keep building identifiers visible on phones. **Copy link**
preserves the selected service and building, including the chosen branch of a
multi-location service. Room-search links preserve their unverified context.
Links work only for people who can access the hosted app.

## Phone location and map data

- Actual phone location requires an **HTTPS deployment** and browser permission.
  The current `127.0.0.1` preview is local to the development computer; opening
  that address on a phone does not open this app. Plain HTTP over the LAN is
  generally insufficient for location permission.
- Coordinates are not stored or submitted by this app. The basemap provider
  receives tile requests for the area in view. Stop location clears the watch;
  stale readings disappear after 30 seconds. GPS does not locate indoor rooms.
- Positioning was tested using simulated browser readings. Campus field
  validation, geographically registered entrances, turn-by-turn instructions
  and offline navigation are still pending.
- Initial map-style loading still requires internet, even though Campus View hides
  provider layers. If loading fails, retry or open the complete source PDF.
- [Geographic footprint data](school-navigator/src/campus/barrieGeography.json)
  is derived from OpenStreetMap, retrieved 2026-11-15, and available under
  [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
  Attribution: [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
  Preserve attribution and the database licence when redistributing this data.
  Hosted maps also credit OpenFreeMap and OpenMapTiles in the map controls.

## Run

From PowerShell:

```powershell
Set-Location C:\school\School_Nav\school-navigator
npm install
npm run dev
```

Use the URL printed by Vite. Search for **Library** (Building K), **Financial
Aid** (C), or **Marketplace Cafeteria** (C and F). Select a building to focus it.
Bookmarks persist on this browser. **Original map** opens the supplied PDF.

## Supporting map workspace

Open **About > Open map builder** for the existing single-floor proof of concept:

- **Admin builder:** create rooms/corridors, place doors and entrances, connect
  route points, test a route and save.
- **User navigation:** search saved destinations, choose a starting point, and
  follow the highlighted route and written directions.

No floor-plan upload is required to use this builder. It remains a separate local
workspace; saving there does not publish rooms or routes into the Barrie explorer.
A future real-campus pilot needs checked room/entrance information, which could
come from a campus walkthrough rather than architectural drawings.

Choose **Admin builder > New blank map** to begin. Room/corridor drawing uses
two corner clicks, not dragging. Coordinate entry is also available. Connect
entrances and doors through corridor route points; intersections do not connect
automatically. Use **Select** to rename/delete objects or disconnect routes.
Shape changes currently require delete/redraw; Undo can restore recent edits.

**Save & open navigation** saves the current version and opens user mode.
**Saved maps > Export** creates a JSON backup. To edit an existing saved map,
open it in Saved maps, close the dialog and choose **Edit saved map**.

## Supporting workspace scope

This proof of concept supports one building/floor on a 40 x 28 metre canvas.
Maps are schematic, not surveyed. Admins must verify real-world routes.
There are no accounts, cloud publishing, live location, accessibility routing
or emergency-navigation guarantees. Data stays in this browser's IndexedDB;
clearing site data removes it. Export backups before clearing data or moving
between browsers.

The older two-floor 3D viewer and upload/detection experiments are preserved
under **Admin builder > Legacy tools**. The seeded Willow Creek map uses that
legacy viewer; it is not a single-floor builder example.

## Validate

```powershell
Set-Location C:\school\School_Nav\school-navigator
npm test
npm run lint
npm run build
```

See [PROJECT.md](PROJECT.md), [TASKS.md](TASKS.md) and [DECISIONS.md](DECISIONS.md)
for the current direction, proof-of-concept evidence and architectural decisions.
