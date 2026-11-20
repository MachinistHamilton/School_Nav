# School Navigator

Explore the Barrie campus on a custom campus map. Search 31 campus
services, find their buildings, save useful places and open the original source map.
The map also includes the residence and child-care buildings, 14 parking areas
and four campus road entrances. Search **parking**, **entrance** or **residence**
to find these landmarks. Geographically registered places can be focused;
unregistered entrances are source-only, not GPS positions. Source-marked
entrances and parking do not imply verified pedestrian access or available spaces.

## Choose your journey

**New pilot: Building F over the street map.** The campus overview and F keep
roads, parking and neighbouring provider buildings visible. Tap F to open its
existing floor in place, or search F114 in To. Only F's provider polygon is
replaced, even where it shares a vector-tile feature ID with other buildings.
Exterior, Top-down, 3D buildings and Follow preview remain on the same map.
F's plan is proportionally aligned to its OSM facade; this is approximate,
not surveyed or proof of indoor GPS accuracy. Every other building with a plan is
now fitted to its footprint too (`scripts/fitCampusRegistrations.mjs`).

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
**F114** as To. The calculated path through the corridor and into the room
displays automatically. You can also choose supported F rooms as endpoints.
Select **Follow preview** in the
camera dropdown for manual Back/Next. A manual start does not request GPS.

Click a parking lot to fill **From**. **Parking F → F114** calculates one path
from the lot's sidewalk access through the plan's entrance and into the room.
Current entrance and room access are not field-verified. Other parking, service and cross-building walking
connections are not mapped yet. The app explains missing connections instead
of drawing a line through walls. A service's building is known, not necessarily
its floor. From is not saved; Copy link shares the destination and chosen room floor.
The remaining schematic interiors still need geographic registration before
displaying real GPS.

**Scope.** Choose **From** and **To**; the app shows the walking route with its
distance and an approximate time ("Walk 290 m, about 4 min"). It does not use GPS
or phone location (that can say you are on the property, not which building or
room), and it does not give driving directions. The map is locked to the campus
and a small margin, and opens top-down.

A route starts at the middle of the chosen lot and follows mapped OpenStreetMap
sidewalks, paths and parking aisles. In Building F and the nine other buildings with
plans, doors, entrances, corridors, stairs and lifts are **derived from the plan
drawings** (`node scripts/buildCampusIndoor.mjs`, then
`node scripts/alignCampusFloors.mjs`), so about 370 of 380 rooms route from any lot,
including upstairs rooms (the route says which stairs or lift to take). A room with no
way in on the plan is reached at the building's entrance and the route says so. Other
buildings and services end at an **approximate entrance**: the end of a footpath that
meets the building, else the closest path. The paths are community data and the doors
come from the plans; field-check both. Tap a parking lot on the map to set **From**,
or use the quick-pick chips. The route panel also lists **step-by-step** directions
(relative turns), the route draws itself from a start dot to a destination pin, and
you get a small "You made it!" moment when a Follow preview reaches the end.

The From/To panel holds the route summary and collapsible **Destination details**;
nothing floats over the map. The floor and camera menus and Follow Back/Next sit at
the map's bottom-left. **Buildings & landmarks** expands without a modal. The F
floor appears on the geographic map, as does every other registered building.

To refresh the walkway data: `node scripts/importCampusWalkways.mjs` (optionally
pass a saved Overpass JSON response when the public servers are busy).

The original PDF is a reference document under About, not the Campus
background. The **Campus overview** camera choice returns to the standard view.
Known provider service labels inside
their mapped buildings (including both Tim Hortons locations) open the same
destination details as search. Unmatched places use a provider-labelled summary.

Other schematic previews stay within their building area. The original legend
remains available through its reference PDF link.
Verified campus-wide walking routes are not available. No live AI extraction
service is connected.

## Finding a building from a room code

Search **F114** in To and select its result to focus the room on the existing Campus
map after arrival, or use Map display to browse Campus View. Choose your actual
starting position in From; a complete path calculates automatically for connected endpoints.
Select Follow preview and use **Back / Next** to move a marker along the highlighted
**plan-based route**. Use **Top-down** to see the same route
and room from above, without losing progress. This is manually stepped guidance,
not live indoor location. F has 19 indexed rooms; F110, F112 and F114 are
connected through source-plan thresholds. Unsupported rooms show no route.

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
across 23 floors, including repeated numbers. Labels stay anchored and declutter
when zooming out, rather than moving to callouts. Beyond the F pilot these are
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

## Map data

- There is no live location. The app never asks the browser for the device's
  position; the student chooses **From**. Nothing about a chosen start is stored
  or submitted. The basemap provider receives tile requests for the area in view.
- Campus field validation, geographically registered entrances and offline
  navigation are still pending.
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


# AI Usage and Tools used in development
for this project I used Github Copilot inside VScode to develope my app by prompting variouse models in the Agent Chat. ChatGPT Astra 6.0, Claude Saunet, Copilot Fusion where the models used most often. I started by asking the agent to create the project.md and decisions.md to track what is done each iteration to hold record of the current state of developement.

## sample of prompts used in chat
1)  
  befor expanding , i feel what we have is not        functioanlly there yet. no proof of concept . 

  the upload map and extract seems to be do hard and scope to large.

  maybe we pivot into a engine for me the Adim to build maps and save them , then the user has a Nav app version to guide them.

2) 
  We could have used the closer entrence , and the interior path goes throw walls to get to destination , we need to use the hallway.

3) 
  good, please test some edge cases and use cases for  review and deelopment

  # Future Improvements
  - I think the 3D building could be better and more detailed.
  origionaly all maps where 3D but i jsut couldent get interior maps to be accurate enough across the whole campus.

  - The  View could also be more intuitive, almost like a Car GPS aligning to where your facing.

  - Actual GPS or Mobile data location to pin point user location would be nice to develop.

  - A message and alert banner for school alerts like snow closures would be really good.


  # VIBE CODING REFLECTION
  1) What did AI do particularaly well ?
  AI did a really good job of getting a quick start template up and running.
  The architecture choice was normal and what i would have picked my self.

  2) What did AI do poorly ?
  AI did a really bad job with interpriting CAD 2D floor plans and extracting data to render a 3D model. I know it wa sasking a lot but i did not feel it was unreasonable task.

  3) How did you verify AI-generated code ?
  I verified functionality of the code by test running the Application and running a Vite virtual instance for the app, displaying usefull terminal output.

  4) How did your prompts evolve ?
  At the start is easy to prompt, but then after mutliple iterations i found i reached a point where AI just would not progess the situation anymore. It seamed to reach a maximum recall on the conversation and jsut started looking at the last prompt instead of the .MD documents to see what we are working on. So my prompts became hyper specific and rageful. 

  5) What did you learn ?
    I learned AI is very capeable but limited in how it interperates your vision.
    As in that AI knows everything about coding but cannot do anything origional.

    6) Would you trust AI to build a whole application without human supervision.
    Not at this time, no i would not trust AI to be unsupervised. 
    I have just experienced to many times where AI just goes off target and then doubles down on being off target. AI sometimes feels like being correct is second to making the user feel engauged.



![Screeen shot 1](C:\school\School_Nav\screenshot1.png)



![Screeen shot 1](C:\school\School_Nav\screenshot2.png)