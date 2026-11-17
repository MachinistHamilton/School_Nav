# School Navigator application

The current journey UI has two searchable dropdowns, **From** and **To**.
Choose parking (including "parking lot D"), a building, a service branch or a
source-plan room. Room/floor search metadata is generated into
`src\campus\interiors\campusRooms.json` during import; tests keep it consistent
with the reviewed labels. Interior geometry remains selected-only.
Ambiguous floors and Tim Hortons branches require explicit choices. Room map
selection updates To, and shared room links retain their source floor.

Routes recalculate automatically where the existing F corridor is connected:
two reviewed inside starts or supported room-side corridor positions. Try
**F / Corridor by washrooms** to **F114**, or **F112** to **F115**. Room-origin
routes start alongside that room; doors are not inferred. Missing outdoor,
service-floor or inter-floor connections are explicit, not straight-line fallbacks.
Choose Follow preview for manual Back/Next. From is not persisted or sent anywhere.

Direct map-display/camera dropdowns replace the large Map options overlay.
This manual-origin workflow does not geographically align the synthetic Campus
scene or add real indoor positioning. Floor/door geometry is unchanged.

React/TypeScript student-facing Barrie campus explorer with a phone-first
MapLibre/OpenFreeMap map, opt-in outdoor location, Street View for driving/arrival
and Campus View for buildings/services, service search and saved places. A direct
location-led handoff shares one map, selection and location watch. Street View uses
native provider buildings and our parking information. Campus View hides all
provider layers and uses a clean neutral background with schematic building
markers and service cards, not an image floor. Low-poly, translucent grey shells show floor
divisions; selecting a building loads its first supplied above-ground floor
in place on the same map, initially overhead rather than stacked.
One floor selector and contextual Overhead control let users inspect the models
without loading other interiors. A guided third-person camera starts after a
supported F inside-corridor start is chosen, on the same scene rather than a
second floor viewer. Direct map-display/camera dropdowns handle view changes.
Compact journey status and Details & directions expand secondary information.
Actual overlay sizes determine camera clearance; no permanent footer covers the map.
All 31 services are browsable; building
labels highlight places such as Tim Hortons at C/M and Library at K. Service
cards explicitly distinguish building assignments from unmapped floor positions.
Its initial camera and **Campus overview** fit the buildings.
The original PDF/legend remains a reference link under About.
Provider service points resolve to the same card as search when their name and
mapped building agree. GPS appears only in Street View, never on the schematic.
With location enabled, a reliable off-campus reading chooses Street View and an
on-campus reading chooses Campus View. Detection uses the approximate geographic
extent, reported accuracy <= 50 m and 15 m additional edge clearance. Uncertain
or weak readings retain the prior zone; denied/stale fixes are surfaced and not
used to infer a new view. Campus browsing is the default without a confirmed fix.
Existing permission grants resume the one dashboard-owned watch; otherwise
Enable location requests permission. A stale watch can recover on foreground
return, but explicit Stop disables that foreground restart for the current visit.
Map display provides an explicitly labelled browsing override without disabling GPS.
Road directions opens Google Maps to the campus, without including the app's GPS
readings or pretending the app calculates road routes.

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
codes and source-numbering anomalies. Nearby numbers use leader-line callouts
instead of collision hiding, and labels have no zoom cutoff. Other buildings'
labels now form a searchable source-plan index, not additional verified routing.
Level 0 means Basement, below Level 1, not another above-ground storey. Select it
explicitly to show a raised cutaway; exterior/above-ground models omit it.
Reviewed per-floor landmark pairs align floors in one schematic building frame
without changing their proportions. Registrations and heights are approximate,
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
internet, including initial map-style loading for Campus View. Phone location requires HTTPS and permission. Driving routes are not
calculated and real walking routes are not yet verified. See the workspace guide for geographic data attribution and
the distinction between simulated location tests and physical field validation.
