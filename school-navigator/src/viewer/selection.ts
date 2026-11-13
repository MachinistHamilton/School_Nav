import type { School } from '../types/school'

export interface ViewerSelection {
  buildingId: string
  floorId: string
  roomId: string
}

/** Defaults used by the dashboard when a stored map is opened. */
export function initialViewerSelection(school: School): ViewerSelection | null {
  const building = school.buildings[0]
  const floor = building?.floors[0]
  if (!building || !floor) return null
  return {
    buildingId: building.id,
    floorId: floor.id,
    roomId: floor.rooms[0]?.id ?? '',
  }
}
