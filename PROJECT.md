# School Navigator

## Vision

School Navigator helps students find rooms and understand the layout of their
school through a simple, interactive 3D map. The fictional two-floor campus
establishes the user experience. Milestone 2A adds a versioned, validated map
format, and Milestone 2B stores those maps in the browser. Milestone 3A adds a
local 2D floor-plan workspace so an administrator can upload a plan, measure a
scale, and correct annotations. Milestone 3B adds replaceable, browser-local
detection of dark axis-aligned walls and simple rectangular rooms. Suggestions
stay temporary until an administrator accepts them. The editor is the review
layer, not the long-term way schools create maps.

## Technology

- React 19 and TypeScript
- Vite
- Three.js with React Three Fiber v9 and `@react-three/drei`
- Tailwind CSS v4 through its Vite plugin, with component-specific CSS for the
  dashboard and map layout
- Vitest for focused map-data and persistence tests
- Browser IndexedDB for local map storage and floor-plan drafts, behind repository interfaces
- `pdfjs-dist` to rasterize the first page of a local PDF plan. The render scale is display-only and is never treated as a measurement.

## Architecture

- `src/types/school.ts` defines the version 1 school map: schools, buildings,
  floors, rooms and boundaries, wall segments, doors, entrances, staircases,
  corridors and other walkable spaces, and a navigation graph. Every important
  element has a stable id that is unique in the document.
- `src/map/coordinates.ts` maps plan `[x, z]` coordinates into the 3D scene.
  `+X` is east, `+Z` is north, and the origin is the center of a building.
  Metres are plan units multiplied by `coordinateSystem.scale`. The selected
  floor's elevation is shifted to scene Y = 0; other floors would sit at
  `(elevation - displayedElevation) * scale`.
- `src/map/validateSchoolMap.ts` checks imported and in-memory maps. The
  matching JSON Schema is `src/map/school-map.schema.json`. Semantic rules such
  as duplicate ids and stair pairs are enforced by the runtime validator.
- `school-navigator/src/map/serializeSchoolMap.ts` exports and imports a
  versioned JSON document. `school-navigator/src/data/willow-creek.school-map.json`
  is the fictional campus export.
- `school-navigator/src/data/fictionalSchool.ts` is the same campus as typed data
  for the viewer and the first-launch demo seed.
- `src/persistence/mapRepository.ts` is the storage contract. IndexedDB implements
  it today; a later Supabase repository can implement the same save, load, list,
  update, and delete operations. Preferences such as the one-time demo seed stay
  on the local library and are not part of the remote contract.
- `src/viewer/SchoolViewer.tsx` renders the supplied school/building/floor data
  and reports room selections. It draws axis-aligned room bounds and does not
  generate routes. It owns 3D geometry and camera controls, not school content.
- `src/App.tsx` composes the responsive dashboard, search, floor selector, and
  selected-room state. Maps opens the published-map library. Plans opens the 2D
  editor without changing the 3D scene style.
- `src/editor/` holds the floor-plan workspace. Image pixels stay separate from
  plan metres. Scale comes only from two image points and a user-supplied real
  distance. Draft annotations reuse the map object types and `[x, z]` frame.
  With scale 1, a later publisher can pass those metres through `mapPointToScene`.
  Saving a draft does not publish a 3D map.
  - `src/editor/detection/` suggests features without publishing a map.
    `FloorPlanDetector` is the replaceable boundary. The `local-image` detector
    runs off the UI thread when the browser allows a worker. It looks for dark
    axis-aligned lines and enclosed rectangles, and it returns pixel geometry
    plus confidence. Review conversion uses the calibrated `pixelToPlan`
    transform and refuses to invent a scale. Accepted geometry becomes ordinary
    draft walls and rooms. Unaccepted suggestions are not stored. A future AI
    detector implements the same interface.
- `src/persistence/planDraftRepository.ts` stores `school-navigator-plan-draft`
  documents and image bytes in IndexedDB stores `plan-drafts` and `plan-images`.
  The shared database is `school-navigator` version 2. Draft saves do not write
  the published `maps` store.

  The intended workflow is upload, automatic detection, administrator review,
  low-poly generation, then save and publish. Local detection and review exist
  now. 3D publishing does not.

The viewer isolates the chosen floor for readability. Rooms, doors, stairs,
entrances, walkable spaces, and navigation nodes are data, so a later import
can provide the same shape.

## Future features

These are not part of the current milestone:

- Reliable detection of doors, stairs, entrances, corridors, and symbols
- An AI-backed `FloorPlanDetector` for drawings the local line finder cannot read
- Publishing a reviewed draft as a complete 3D school map
- Remote storage and authentication; local IndexedDB is the current store
- Turn-by-turn indoor route generation from the stored navigation graph
- Polygon rendering for non-rectangular room boundaries
- Indoor positioning and AI-assisted plan interpretation