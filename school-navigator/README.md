# School Navigator application

React/TypeScript student-facing Barrie campus explorer with a phone-first
MapLibre/OpenFreeMap map, opt-in outdoor location, Street View for driving/arrival
and Campus View for buildings/services, service search and saved places. A direct
two-view switch shares one map, selection and location watch. Street View uses
native provider buildings and our parking information. Campus View hides all
provider layers and uses a clean neutral background with schematic building
markers and service cards, not an image floor. Low-poly, translucent grey shells show floor
divisions; selecting a building loads its interior in place on the same map.
Exterior/all-floor/individual-level controls and Top-down/3D camera presets let
users inspect the models without loading other interiors. Follow route adds a
guided third-person camera to the same scene, not a second floor viewer.
Building information expands separately. All 31 services are browsable; building
labels highlight places such as Tim Hortons at C/M and Library at K. Service
cards explicitly distinguish building assignments from unmapped floor positions.
Its initial camera and **Campus overview** fit the buildings.
The original PDF/legend remains a reference link.
Provider service points resolve to the same card as search when their name and
mapped building agree. GPS appears only in Street View, never on the schematic.
The earlier map builder and upload
tools remain available under About > Open map builder, without requiring a
floor-plan upload. They do not publish changes to the real-campus explorer.

Ten supplied building PDFs now provide 23 floor views with original images and
source-linework 3D cutaways in place. B has no supplied plan. F has 19 basic
selectable room floors, low perimeter walls, a corridor, washrooms and
source-marked entrances on the Campus map. Search **F114** to try the Building F pilot:
19 indexed rooms and corridor approaches to 11
destinations from two selected positions inside the main corridor near entrances.
Other room-code searches suggest a known building only. Typo suggestions require an explicit choice. Shared links retain
service identity, the chosen building and any unverified room-search context.
Top-down, 3D buildings and Follow route are cameras on that scene. Choose an
inside-corridor start and use Back/Next to move the guided preview marker; camera
changes preserve progress. The marker is not a sensed indoor position.
PDF links remain for reference; separate Simple floor / Original floor
navigation entry points have been removed. Camera framing works on desktop and phones.
F's internal doors and stair/lift connections are not confirmed or invented.
Other buildings retain the preceding source-based previews.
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

This retains complete PDFs and regenerates the reviewed crops and vector previews
in `public\campus-plans`. It is not a general automatic map-publishing pipeline.

The builder stores ordinary version-1 school maps through the existing IndexedDB
repository. There is no application backend; geographic basemap tiles require
internet, including initial map-style loading for Campus View. Phone location requires HTTPS and permission. Driving routes are not
calculated and real walking routes are not yet verified. See the workspace guide for geographic data attribution and
the distinction between simulated location tests and physical field validation.
