# School Navigator

## Vision

School Navigator helps students find rooms and understand the layout of their
school through a simple, interactive 3D map. The fictional two-floor campus
establishes the user experience. Milestone 2A adds a versioned, validated map
format so later plan imports can replace that campus without changing the viewer.

## Technology

- React 19 and TypeScript
- Vite
- Three.js with React Three Fiber v9 and `@react-three/drei`
- Tailwind CSS v4 through its Vite plugin, with component-specific CSS for the
  dashboard and map layout
- Vitest for focused map-data integrity tests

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
  for the viewer.
- `src/viewer/SchoolViewer.tsx` renders the supplied school/building/floor data
  and reports room selections. It draws axis-aligned room bounds and does not
  generate routes. It owns 3D geometry and camera controls, not school content.
- `src/App.tsx` composes the responsive dashboard, search, floor selector, and
  selected-room state.

The viewer isolates the chosen floor for readability. Rooms, doors, stairs,
entrances, walkable spaces, and navigation nodes are data, so a later import
can provide the same shape.

## Future features

These are not part of the current milestone:

- Administrator upload and processing of PDF, PNG, or JPG floor plans
- Persistence of generated maps
- Real school/campus selection and backend services
- Turn-by-turn indoor route generation from the stored navigation graph
- Polygon rendering for non-rectangular room boundaries
- Authentication, indoor positioning, and AI-assisted plan interpretation