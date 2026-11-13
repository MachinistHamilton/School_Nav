import type { CoordinateSystem, Point2 } from '../types/school'

/**
 * Maps a plan point into the Three.js scene.
 *
 * Plan +X (east) becomes scene X. Plan +Z (north) becomes scene Z. Scene Y is
 * up. The viewer renders one floor at a time and places that floor's datum at
 * the scene origin, so `displayedFloorElevation` is the active floor:
 *
 *   sceneX = planX * scale
 *   sceneY = (floorElevation - displayedFloorElevation) * scale + localHeight
 *   sceneZ = planZ * scale
 *
 * `localHeight` is already in metres above the floor slab (a wall center, a
 * thin floor highlight, and similar viewer offsets). Plan dimensions such as
 * wall height are converted with `scale` before they are passed here.
 */
export function mapPointToScene(
  point: Point2,
  coordinateSystem: CoordinateSystem,
  floorElevation: number,
  displayedFloorElevation: number,
  localHeight = 0,
): [x: number, y: number, z: number] {
  const scale = coordinateSystem.scale
  return [
    point[0] * scale,
    (floorElevation - displayedFloorElevation) * scale + localHeight,
    point[1] * scale,
  ]
}

/** Converts a plan length to metres. */
export function planLengthToMetres(length: number, coordinateSystem: CoordinateSystem): number {
  return length * coordinateSystem.scale
}
