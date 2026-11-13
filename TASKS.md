# Development milestones

## Milestone 1 — Fictional 3D school viewer (complete)

- [x] Establish school/building/floor/room geometry data types.
- [x] Add a fictional two-floor school with rooms, partitions, doors, stairs,
  and a marked entrance.
- [x] Render the selected floor with orbit, pan, zoom, and reset controls.
- [x] Add room selection, room search, and floor switching.
- [x] Build a responsive desktop dashboard and mobile room-directory drawer.
- [x] Configure Tailwind CSS using the Vite plugin.
- [x] Add focused tests for room layout and map-data relationships.
- [x] Document the architecture and project decisions.
- [x] Verify the production build, tests, and lint.

## Milestone 2A — Map data architecture (complete)

- [x] Extend the school model with boundaries, walkable spaces, stair pairs,
  and a navigation graph.
- [x] Document the plan coordinate system, scale, floor elevation, and scene
  mapping.
- [x] Add versioned JSON Schema plus runtime validation for ids, dimensions,
  references, navigation edges, and stair connections.
- [x] Refactor the fictional campus to the new format without changing the
  viewer interaction.
- [x] Export `willow-creek.school-map.json` and cover serialization and
  validation with unit tests.

## Milestone 2B — Local map persistence (complete)

- [x] Save, load, list, update, and delete versioned map documents in IndexedDB.
- [x] Reject accidental duplicate school ids unless the user confirms replacement.
- [x] Import and export validated JSON, with visible errors for invalid files.
- [x] Seed Willow Creek once into an empty library and do not recreate deleted maps.
- [x] Keep a repository interface separate from rendering and validation.
- [x] Add a map library dialog while preserving room search, floor switching, and the 3D viewer.

## Milestone 3 — Plan upload and processing (not started)

- [ ] Support floor-plan uploads and preview/validation.
- [ ] Convert reviewed plans into the established structured map data.

## Milestone 4 — Student wayfinding (not started)

- [ ] Add route generation after a student selects a destination.
- [ ] Evaluate indoor positioning only after map and route quality are proven.