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

## Milestone 3A — Floor-plan upload and editor (complete)

- [x] Upload a local PNG, JPG, or first-page PDF and show it with zoom, pan, fit, reset, and opacity.
- [x] Calibrate real-world scale from two image points and a measured distance. Do not infer dimensions from pixels, DPI, or PDF page size.
- [x] Annotate walls, rooms, doors, entrances, stairs, and corridors in the existing plan-metre frame.
- [x] Save and reopen drafts separately from published school maps.
- [x] Keep the dashboard, room search, floor switching, and 3D viewer working.

## Milestone 3B — Assisted plan interpretation (complete)

- [x] Detect dark axis-aligned walls and simple rectangular rooms from a calibrated plan.
- [x] Review, accept, or reject suggestions without overwriting manual annotations or publishing a 3D map.
- [x] Keep detection behind `FloorPlanDetector` so a later AI implementation can replace the local detector.
- [x] Leave doors, stairs, entrances, corridors, and symbols for manual annotation.

## Milestone 3C — Publish a reviewed plan (not started)

- [ ] Convert an approved draft into the versioned school-map format and a low-poly 3D model.
- [ ] Validate the published map with the Milestone 2A rules before saving it.

## Milestone 4 — Student wayfinding (not started)

- [ ] Add route generation after a student selects a destination.
- [ ] Evaluate indoor positioning only after map and route quality are proven.