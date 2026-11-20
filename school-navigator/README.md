# School Navigator application

## Building F geographic overlay pilot

The overview and Building F now keep the real street basemap visible. F's custom
shell replaces only its provider polygon; selecting F loads its existing floor
in place. Try selecting **F** on the map or searching **F114** in To. Exterior,
Top-down, 3D buildings and Follow preview remain available without a second map.
Streets, parking and other provider buildings remain visible.

F is registered from two source-facade endpoints to its stored OSM footprint,
preserving plan proportions. Its labels, landmarks and reviewed corridor preview
share that transform. Alignment and heights are approximate, not surveyed.
The other building interiors are fitted to their footprints and shown on the same map.
There is no live location; the student chooses From. Routes cover mapped
outdoor paths to Building F and its reviewed corridor connections.

The provider merges F and neighbours under one feature ID. The bounded
`campusBuildingTiles.ts` protocol removes only F polygon parts, retaining other
buildings, holes, roads and all other layers. It forwards HTTP/cancellation
errors rather than returning a success-shaped fallback. Three vector-tile
utilities already used by MapLibre are declared as direct dependencies.
Source/provider geometry changes and physical-phone alignment need rechecking.

## Existing endpoints and other campus previews

Clicking a parking lot sets **From** without changing **To**. Try **Parking F**
to **F114**: the route is calculated over one graph of sidewalk, entrance,
corridor and room connections, not saved per destination. One green path runs
from the lot's sidewalk access into the room. Entrance access is not field-verified.
Other lots do not have a mapped walking connection yet.

Room numbers stay anchored to their floor-plan positions in plain 12px text.
Overlapping labels are hidden rather than moved; the selected room stays visible.
F110, F112 and F114 have routable openings based on the source plan. The
supplied F layout does not establish a staircase or another routable level.

The current journey UI has two searchable dropdowns, **From** and **To**.
Choose parking (including "parking lot D"), a building, a service branch or a
source-plan room. Room/floor search metadata is generated into
`src\campus\interiors\campusRooms.json` during import; tests keep it consistent
with the reviewed labels. Interior geometry remains selected-only.
Ambiguous floors and Tim Hortons branches require explicit choices. Room map
selection updates To, and shared room links retain their source floor.

Routes recalculate automatically for connected endpoints, including
**F / Corridor by washrooms → F114** and **F112 → F114**. If the destination
is disconnected, nothing is drawn. Missing outdoor, service-floor or
inter-floor connections are explicit, not straight-line fallbacks.
Choose Follow preview for manual Back/Next. From is not persisted or sent anywhere.

The manual-origin workflow does not add real indoor positioning. F's display
registration is described above; floor/door geometry is unchanged.

React/TypeScript student-facing Barrie campus explorer with a phone-first
MapLibre/OpenFreeMap map locked to the campus area, service search and saved
places. Choose **From** and **To**; the app calculates and shows a walking route
with distance and time. It has no live location and no driving directions.
Other selected building interiors hide provider layers and use a neutral
background with schematic building
markers and service cards, not an image floor. Low-poly, translucent grey shells show floor
divisions; selecting a building loads its first supplied above-ground floor
in place on the same map, initially overhead rather than stacked.
One floor selector and contextual Overhead control let users inspect the models
without loading other interiors. A guided third-person camera starts after a
supported F inside-corridor start is chosen, on the same scene rather than a
second floor viewer. Buildings & landmarks and Destination details expand
secondary information; nothing floats over the map.
All 31 services are browsable; building
labels highlight places such as Tim Hortons at C/M and Library at K. Service
cards explicitly distinguish building assignments from unmapped floor positions.
The map opens top-down at a 97.5-degree bearing; **Campus overview** and clearing
the destination return to that view. Parking lots and buildings are both tappable
(tapping a lot sets From). The original PDF/legend remains a reference link under About.
Provider service points resolve to the same card as search when their name and
mapped building agree.
Walking routes use OpenStreetMap sidewalks, paths and parking aisles from
`src/campus/campusWalkways.json`, refreshed with
`node scripts/importCampusWalkways.mjs`, from any of the 14 lots to every campus
building. Building F and nine other buildings have plan-derived doors, entrances,
corridors, stairs and lifts (about 370 of 380 rooms routable, not field-verified;
rebuild with `node scripts/buildCampusIndoor.mjs`, align floors with
`node scripts/alignCampusFloors.mjs`, positions from `node scripts/fitCampusRegistrations.mjs`).
Hand corrections live in `src/campus/interiors/campusOverrides.json`, made with About > Review
doors and stairs, so regenerating never loses them.
Anything else ends at an approximate
entrance (a footpath end at the wall, else the closest path) and says so. Step-by-step directions use relative turns.
`src/campus/CampusCharacter.css` holds the personality layer (greeting, quick picks, route
draw-in, destination pin), which respects reduced motion.

The earlier map builder and upload
tools remain available under About > Open map builder, without requiring a
floor-plan upload. They do not publish changes to the real-campus explorer.

Ten supplied building PDFs now provide 23 floor views with original reference
images and simplified low-poly cutaways in place. Opaque pale room floors,
white corridors and low grey walls replace translucent CAD-style interiors.
Room contours are simplified; long source partitions remain where filled areas
merge rooms, while symbol-sized paths and short details are filtered.
B has no supplied plan. F has 19 basic
selectable room floors, low perimeter walls, a corridor, washrooms and
source-marked entrances on the Campus map. Search **F114** to try the Building F pilot:
19 indexed rooms and corridor approaches to 11
destinations from two selected positions inside the main corridor near entrances.
Other source-plan rooms are searchable by code and floor. Typo suggestions require an explicit choice. Shared links retain
service identity, the chosen building and any unverified room-search context.
Camera presets remain available through the camera dropdown. Choose a supported
From/To pair to calculate the approach, then select Follow preview for Back/Next; camera
changes preserve progress. The marker is not a sensed indoor position.
PDF links remain for reference; separate Simple floor / Original floor
navigation entry points have been removed. Camera framing works on desktop and phones.
F's internal doors and stair/lift connections are not confirmed or invented.
All 23 floors show 387 reviewed printed label occurrences, including repeated
codes and source-numbering anomalies. Labels stay anchored and declutter as you
zoom out. Other buildings'
labels now form a searchable source-plan index, not additional verified routing.
Level 0 means Basement, below Level 1, not another above-ground storey. Select it
explicitly to show a raised cutaway; exterior/above-ground models omit it.
Reviewed per-floor landmark pairs align the other floors in a schematic building
frame; F uses the geographic facade registration above. Both preserve proportions.
Registrations and heights are approximate,
not surveyed; source silhouettes can differ from the campus outlines. Loading is
abortable, stale interiors are cleared, and failures are visible with retry.
Final doors,
current access and room use need campus checks. No indoor GPS, cross-floor routes,
distance/ETA or accessible/emergency route guarantees are provided.

See the [workspace guide](../README.MD) for authoring instructions and limitations.

From this directory:

```powershell
npm run dev
npm test
npm run lint
npm run build
```

Reimport the supplied sheets (using the existing PDF.js/canvas dependencies):

```powershell
node scripts\importCampusPlans.mjs C:\school
```

This retains complete PDFs and regenerates the reviewed crops, vector previews
and explicit reviewed room-label tables from `scripts\campusRoomLabels.mjs`
in `public\campus-plans`. It is not a general automatic map-publishing pipeline.

The builder stores ordinary version-1 school maps through the existing IndexedDB
repository. There is no application backend; geographic basemap tiles require
internet, including initial map-style loading for Campus View. Driving routes are not
calculated and real walking routes are not yet verified. See the workspace guide for geographic data attribution and
field validation.
