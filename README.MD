# School Navigator

Explore the Barrie campus on a custom campus map. Search 31 campus
services, find their buildings, save useful places and open the original source map.
The map also includes the residence and child-care buildings, 14 parking areas
and four campus road entrances. Search **parking**, **entrance** or **residence**
to find these landmarks. Geographically registered places can be focused;
unregistered entrances are source-only, not GPS positions. Source-marked
entrances and parking do not imply verified pedestrian access or available spaces.

Street View uses MapLibre and OpenFreeMap streets with OpenStreetMap building
and parking footprints. **Use my location** in Street View requests outdoor positioning and
shows a blue dot with an accuracy area. Pan to stop following, recenter or stop
location entirely. Switch directly between two views on the same map:

- **Street View / Parking & arrival:** the provider's roads, buildings and nearby
  places, plus campus parking overlays. Browsing shows parking. A selected building
  gets a simple marker and a **View building in Campus View** handoff.
- **Campus View / Buildings & services:** the original campus drawing with
  lightweight, semi-transparent grey 3D buildings and floor divisions. No provider
  basemap layers are displayed. Tap a building to load its interior in place;
  select **Exterior**, **All floors** or an individual level. Expand its information
  for services, or **Open source floor viewer** for readable original plans.
  This is the default. Search still finds destinations in either view.

**Original map & legend** opens the complete original PDF as a reference document.
The complete image is also Campus View's floor; **Full map & legend** fits the
whole page without cropping it. Provider heights in Street View can include
estimates. Known provider service labels inside
their mapped buildings (including both Tim Hortons locations) open the same
destination cards as search. Unmatched places use a provider-labelled card.
No duplicate popup is opened alongside the destination card.

Selection and location tracking survive switching. Campus View stays within the
source page; Street View stays unrestricted. GPS is shown only in Street View,
never on the schematic or an indoor floor. The campus drawing is framed initially;
the full legend remains available by panning/zooming or **Full map & legend**.
Driving routes are not calculated; verified walking routes and travel times are
not available. No live AI extraction service is connected.

## Finding a building from a room code

Search **F114** to try the new indoor pilot. Open its Level 1 floor, select your
actual starting position inside the corridor near an entrance, then follow the
highlighted **plan-based corridor approach**. It stops alongside the room; check
campus signs for the final door. F has 19 indexed rooms and approaches to 11
destinations. Unsupported rooms explicitly show no reviewed approach.

There are 23 floor layouts across A, C, D, E, F, H, J, K, M and N, including E's
Level 0. Only the selected interior is loaded; changing buildings cancels stale
requests. B has no supplied floor plan. **Top view**, **3D view** and **Campus
overview** help inspect the buildings. In the source viewer, toggle a rotatable
3D cutaway or the original floor and open the complete PDF.

Floors share reviewed schematic anchors and retain their original proportions,
not independently stretched crops. Alignment, scale and heights are approximate;
some real floor silhouettes differ from the simplified campus outlines. These are
not surveyed architectural models. Other buildings' rooms are not indexed yet.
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
