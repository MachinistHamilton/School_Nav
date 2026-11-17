# School Navigator application

React/TypeScript student-facing Barrie campus explorer with a phone-first
MapLibre/OpenFreeMap map, opt-in outdoor location, Street View for driving/arrival
and Campus View for buildings/services, service search and saved places. A direct
two-view switch shares one map, selection and location watch. Street View uses
native provider buildings and our parking information. Campus View hides all
provider layers and uses the complete original campus map with source-aligned
building markers and service cards. Low-poly, translucent grey shells show floor
divisions; selecting a building loads its interior in place on the same map.
Exterior/all-floor/individual-level controls and top/3D views let users inspect
the models without loading other interiors. Building information expands separately.
Its initial camera fits the campus drawing;
**Full map & legend** shows the entire uncropped page.
Provider service points resolve to the same card as search when their name and
mapped building agree. GPS appears only in Street View, never on the schematic.
The earlier map builder and upload
tools remain available under About > Open map builder, without requiring a
floor-plan upload. They do not publish changes to the real-campus explorer.

Ten supplied building PDFs now provide 23 floor views with original images and
rotatable source-linework 3D cutaways. B has no supplied plan. Search **F114** to
try the Building F pilot: 19 indexed rooms and corridor approaches to 11
destinations from two selected positions inside the main corridor near entrances.
Other room-code searches suggest a known building only. Typo suggestions require an explicit choice. Shared links retain
service identity, the chosen building and any unverified room-search context.
The source floor viewer remains available for reading and comparison.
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
