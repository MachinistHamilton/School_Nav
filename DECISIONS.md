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
version 1), not React components or Three.js objects. `MapRepository` covers
list, load, save, update, and delete so Supabase can replace IndexedDB later
without changing the viewer. Save refuses an existing school id unless the
caller passes `overwrite` after the user confirms. The demo is inserted only
when the library is empty and has never been seeded; deleting it does not bring
it back. There is still no backend, authentication, plan upload, route
generation, or indoor positioning.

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
