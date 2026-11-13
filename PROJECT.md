# School Navigator

## Vision

School Navigator helps students find rooms and understand the layout of their
school through a simple, interactive 3D map. Milestone 1 is a fictional,
two-floor campus viewer that establishes the user experience and data model
before real school plans are introduced.

## Technology

- React 19 and TypeScript
- Vite
- Three.js with React Three Fiber v9 and `@react-three/drei`
- Tailwind CSS v4 through its Vite plugin, with component-specific CSS for the
  dashboard and map layout
- Vitest for focused map-data integrity tests

## Architecture

- `src/types/school.ts` defines the school, building, floor, room, wall, door,
  staircase, and entrance contracts. Horizontal coordinates use metres and
  `[x, z]` positions; rendering places the displayed floor at the scene origin.
- `src/data/fictionalSchool.ts` contains the sample campus as structured,
  replaceable data.
- `src/viewer/SchoolViewer.tsx` renders the supplied school/building/floor data
  and reports room selections. It owns 3D geometry and camera controls, not
  school content.
- `src/App.tsx` composes the responsive dashboard, search, floor selector, and
  selected-room state.

The viewer currently isolates the chosen floor for readability. Rooms, doors,
stairs, and entrances are described independently of the React rendering
components so a later import pipeline can provide the same data shape.

## Future features

These are not part of Milestone 1:

- Administrator upload and processing of PDF, PNG, or JPG floor plans
- Persistence and versioning of generated 3D models and navigation data
- Real school/campus selection and backend services
- Turn-by-turn indoor route generation
- Authentication, indoor positioning, and AI-assisted plan interpretation