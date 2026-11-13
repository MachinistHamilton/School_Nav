# Architecture decisions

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
