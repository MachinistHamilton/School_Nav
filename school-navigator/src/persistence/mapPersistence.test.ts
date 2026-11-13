import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, it } from 'vitest'
import { fictionalSchool } from '../data/fictionalSchool'
import { serializeSchoolMap, toSchoolMapDocument } from '../map/serializeSchoolMap'
import { initialViewerSelection } from '../viewer/selection'
import { exportSchoolMap, importSchoolMap, planImport } from './importExport'
import { createIndexedDbMapLibrary } from './indexedDbMapRepository'
import { seedDemoMapIfNeeded } from './seedDemoMap'
import type { SchoolMapDocument } from '../types/school'

function library() {
  return createIndexedDbMapLibrary({
    indexedDB: new IDBFactory(),
    now: () => '2026-08-14T12:00:00.000Z',
  })
}

function renamed(document: SchoolMapDocument, name: string): SchoolMapDocument {
  return {
    ...document,
    school: { ...document.school, name },
  }
}

describe('indexedDB map repository', () => {
  const demo = toSchoolMapDocument(fictionalSchool)

  it('saves and retrieves a complete versioned map', async () => {
    const maps = library()
    expect(await maps.save(demo)).toEqual({ status: 'saved', id: fictionalSchool.id })

    const stored = await maps.load(fictionalSchool.id)
    expect(stored?.document).toEqual(demo)
    expect(stored?.savedAt).toBe('2026-08-14T12:00:00.000Z')
    expect(await maps.list()).toEqual([{
      id: fictionalSchool.id,
      name: fictionalSchool.name,
      savedAt: stored?.savedAt,
      updatedAt: stored?.updatedAt,
    }])
  })

  it('refuses to replace an existing map unless overwrite is confirmed', async () => {
    const maps = library()
    await maps.save(demo)
    const replacement = renamed(demo, 'Updated Willow Creek')

    expect(await maps.save(replacement)).toEqual({ status: 'duplicate', id: fictionalSchool.id })
    expect((await maps.load(fictionalSchool.id))?.name).toBe(fictionalSchool.name)

    expect(await maps.save(replacement, { overwrite: true })).toEqual({ status: 'saved', id: fictionalSchool.id })
    expect((await maps.load(fictionalSchool.id))?.name).toBe('Updated Willow Creek')
    expect(await maps.count()).toBe(1)
  })

  it('updates an existing map and rejects a missing or mismatched id', async () => {
    const maps = library()
    await maps.save(demo)
    const updated = renamed(demo, 'Willow Creek School')
    expect(await maps.update(fictionalSchool.id, updated)).toEqual({ status: 'updated', id: fictionalSchool.id })
    expect(await maps.update('missing-school', updated)).toEqual({ status: 'id-mismatch', id: 'missing-school' })
    expect(await maps.update('missing-school', renamed({ ...demo, school: { ...demo.school, id: 'missing-school' } }, 'Missing'))).toEqual({
      status: 'missing',
      id: 'missing-school',
    })
  })

  it('deletes a saved map without recreating it on a later seed', async () => {
    const maps = library()
    await seedDemoMapIfNeeded(maps, demo)
    expect(await maps.count()).toBe(1)

    await maps.delete(fictionalSchool.id)
    expect(await maps.count()).toBe(0)
    await seedDemoMapIfNeeded(maps, demo)
    expect(await maps.count()).toBe(0)
  })

  it('seeds the demo only when the library is empty and has never been seeded', async () => {
    const populated = library()
    const other = renamed({ ...demo, school: { ...demo.school, id: 'school-other' } }, 'Other School')
    await populated.save(other)
    await seedDemoMapIfNeeded(populated, demo)
    expect(await populated.count()).toBe(1)
    expect(await populated.load(fictionalSchool.id)).toBeNull()
  })
})

describe('school map import and export', () => {
  const exported = exportSchoolMap(fictionalSchool)

  it('imports valid JSON and preserves it through export', () => {
    const imported = importSchoolMap(exported.contents)
    expect(imported.ok).toBe(true)
    if (!imported.ok) return
    expect(imported.document.school).toEqual(fictionalSchool)
    expect(exportSchoolMap(imported.document.school).contents).toBe(serializeSchoolMap(fictionalSchool))
    expect(exported.filename).toBe('school-willow-creek.school-map.json')
  })

  it('rejects invalid JSON with a readable issue', () => {
    const imported = importSchoolMap('{')
    expect(imported.ok).toBe(false)
    if (imported.ok) return
    expect(imported.issues[0]?.message).toContain('not valid JSON')
  })

  it('rejects a map with duplicate element ids', () => {
    const document = structuredClone(toSchoolMapDocument(fictionalSchool))
    const floor = document.school.buildings[0].floors[0]
    floor.rooms[1] = { ...floor.rooms[1], id: floor.rooms[0].id }
    const imported = importSchoolMap(JSON.stringify(document))
    expect(imported.ok).toBe(false)
    if (imported.ok) return
    expect(imported.issues.some((issue) => issue.code === 'duplicate-id')).toBe(true)
  })

  it('requires confirmation before an import replaces a saved school id', () => {
    const first = planImport(exported.contents, [])
    const second = planImport(exported.contents, [fictionalSchool.id])
    expect(first.action).toBe('save')
    expect(second.action).toBe('confirm')
  })

  it('keeps viewer selection compatible with a stored map', async () => {
    const maps = library()
    await maps.save(toSchoolMapDocument(fictionalSchool))
    const stored = await maps.load(fictionalSchool.id)
    expect(stored).not.toBeNull()
    if (!stored) return
    expect(initialViewerSelection(stored.document.school)).toEqual(initialViewerSelection(fictionalSchool))
    expect(stored.document.school.coordinateSystem.scale).toBe(1)
    expect(stored.document.format).toBe('school-navigator-map')
  })
})
