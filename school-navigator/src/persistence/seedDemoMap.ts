import type { SchoolMapDocument } from '../types/school'
import type { MapLibrary } from './mapRepository'

/**
 * Inserts the demo map once, and only into an empty library.
 * Later launches do not recreate or overwrite saved maps, even if the user
 * deleted the demo.
 */
export async function seedDemoMapIfNeeded(library: MapLibrary, demo: SchoolMapDocument): Promise<void> {
  if (await library.hasSeededDemo()) return
  if (await library.count() === 0) {
    const saved = await library.save(demo)
    if (saved.status === 'invalid') {
      throw new Error(`Demo map is invalid: ${saved.issues[0]?.message ?? 'unknown validation error'}`)
    }
  }
  await library.markDemoSeeded()
}
