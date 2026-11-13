# Architecture decisions

## Use structured school data instead of embedding the layout in the renderer

Rooms, walls, doors, stairs, and entrances are data objects with stable IDs.
The viewer consumes those objects through props, allowing a future plan-import
pipeline to replace the fictional fixture without rewriting geometry rendering.

## Model horizontal positions in metres

All map positions are `[x, z]` tuples and dimensions are metres. This keeps room
measurements, wall endpoints, and Three.js geometry on one consistent scale.
Each selected floor is placed at the scene origin to keep floor switching clear.

## Keep the first milestone client-only

The fictional campus is local TypeScript data. There is no backend,
authentication, plan processing, route generation, or indoor positioning in
this milestone.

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
