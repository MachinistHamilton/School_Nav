import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, it } from 'vitest'
import { toSchoolMapDocument } from '../map/serializeSchoolMap'
import { validateSchoolMap } from '../map/validateSchoolMap'
import { createIndexedDbMapLibrary } from '../persistence/indexedDbMapRepository'
import type { School } from '../types/school'
import { addArea, addMapDoor, addWaypoint, connectNodes, createBlankMap, deleteFeature, type EditResult } from './manualMap'
import { findRoute, instructionSegments } from './routing'

function edited(result: EditResult): School {
  if (!result.ok) throw new Error(result.message)
  return result.school
}

function fixture() {
  let school = createBlankMap('test-school')
  school = edited(addArea(school, 'corridor', [-16, -2], [16, 2]))
  for (let i = 0; i < 5; i++) {
    school = edited(addArea(school, 'room', [-14 + i * 6, 2], [-10 + i * 6, 8]))
    school = edited(addMapDoor(school, [-12 + i * 6, 2], 'door'))
    school = edited(addWaypoint(school, [-12 + i * 6, 0]))
  }
  school = edited(addMapDoor(school, [-16, 0], 'entrance'))
  const entrance = school.navigation.nodes.find((node) => node.kind === 'entrance')!
  const waypoints = school.navigation.nodes.filter((node) => node.kind === 'corridor')
  school = edited(connectNodes(school, entrance.id, waypoints[0].id))
  waypoints.forEach((node, index) => {
    const door = school.navigation.nodes.filter((item) => item.kind === 'door')[index]
    school = edited(connectNodes(school, node.id, door.id))
    if (index > 0) school = edited(connectNodes(school, waypoints[index - 1].id, node.id))
  })
  return { school, entrance, waypoints }
}

describe('manual map authoring and navigation', () => {
  it('builds a valid five-room map and routes through its entrance, corridor and destination door', () => {
    const { school, entrance } = fixture()
    expect(validateSchoolMap(school)).toEqual([])
    const room = school.navigation.nodes.filter((node) => node.kind === 'room')[4]
    const route = findRoute(school, entrance.id, room.id)
    expect(route.status).toBe('found')
    if (route.status !== 'found') return
    expect(route.nodes.map((node) => node.kind)).toEqual([
      'entrance', 'corridor', 'corridor', 'corridor', 'corridor', 'corridor', 'door', 'room',
    ])
    expect(route.distance).toBeCloseTo(33)
    expect(instructionSegments(route.nodes).map((segment) => segment.to.kind)).toEqual(['corridor', 'door', 'room'])
    expect(findRoute(school, room.id, entrance.id).status).toBe('found')
    expect(findRoute(school, entrance.id, entrance.id).status).toBe('arrived')
  })

  it('rejects overlapping rooms, corridor overlap with rooms, corners and doors away from corridors', () => {
    let school = createBlankMap('test')
    school = edited(addArea(school, 'room', [0, 0], [4, 4]))
    expect(addArea(school, 'room', [3, 3], [6, 6]).ok).toBe(false)
    expect(addArea(school, 'corridor', [1, 1], [5, 3]).ok).toBe(false)
    expect(addMapDoor(school, [2, 0], 'door').ok).toBe(false)
    school = edited(addArea(school, 'corridor', [0, -2], [4, 0]))
    expect(addMapDoor(school, [0, 0], 'door').ok).toBe(false)
    school = edited(addMapDoor(school, [2, 0], 'door'))
    expect(addMapDoor(school, [2, 0], 'door').ok).toBe(false)
    expect(addArea(school, 'room', [19, 0], [22, 3]).ok).toBe(false)
  })

  it('rejects wall shortcuts and connections across a narrow unmapped gap', () => {
    const { school, entrance } = fixture()
    const room = school.navigation.nodes.find((node) => node.kind === 'room')!
    expect(connectNodes(school, entrance.id, room.id).ok).toBe(false)
    let separated = createBlankMap('separated')
    separated = edited(addArea(separated, 'corridor', [-10, -1], [0, 1]))
    separated = edited(addArea(separated, 'corridor', [0.01, -1], [10, 1]))
    separated = edited(addWaypoint(separated, [-5, 0]))
    separated = edited(addWaypoint(separated, [5, 0]))
    const [a, b] = separated.navigation.nodes
    expect(connectNodes(separated, a.id, b.id).ok).toBe(false)
  })

  it('does not infer connections at crossings and reports disconnected destinations', () => {
    const { school, entrance } = fixture()
    const last = school.navigation.nodes.filter((node) => node.kind === 'room')[4]
    const edge = school.navigation.edges.find((item) => item.toNodeId === last.id || item.fromNodeId === last.id)!
    const disconnected = edited(deleteFeature(school, { kind: 'edge', id: edge.id }))
    expect(findRoute(disconnected, entrance.id, last.id).status).toBe('unreachable')
    expect(findRoute(disconnected, 'missing', last.id).status).toBe('invalid')
  })

  it('cleans linked geometry when deleting a room or corridor and rechecks stored route geometry', () => {
    const { school, entrance } = fixture()
    const floor = school.buildings[0].floors[0]
    const withoutRoom = edited(deleteFeature(school, { kind: 'room', id: floor.rooms[0].id }))
    expect(validateSchoolMap(withoutRoom)).toEqual([])
    expect(withoutRoom.buildings[0].floors[0].doors.some((door) => door.kind === 'room' && door.roomId === floor.rooms[0].id)).toBe(false)
    const withoutCorridor = edited(deleteFeature(school, { kind: 'corridor', id: floor.walkableSpaces[0].id }))
    expect(validateSchoolMap(withoutCorridor)).toEqual([])
    expect(withoutCorridor.buildings[0].floors[0].entrances).toEqual([])
    const last = school.navigation.nodes.filter((node) => node.kind === 'room')[4]
    expect(findRoute(withoutCorridor, entrance.id, last.id).status).not.toBe('found')
    const forged = structuredClone(school)
    forged.navigation.edges.push({ id: 'shortcut', kind: 'walk', fromNodeId: entrance.id, toNodeId: last.id })
    const route = findRoute(forged, entrance.id, last.id)
    expect(route.status).toBe('found')
    if (route.status === 'found') expect(route.nodes.length).toBeGreaterThan(2)
  })

  it('preserves a bend in directions and does not shortcut an L-shaped corridor', () => {
    let school = createBlankMap('bend')
    school = edited(addArea(school, 'corridor', [-10, -1], [1, 1]))
    school = edited(addArea(school, 'corridor', [-1, 1], [1, 10]))
    for (const point of [[-8, 0], [0, 0], [0, 8]] as const) school = edited(addWaypoint(school, point))
    const [a, b, c] = school.navigation.nodes
    expect(connectNodes(school, a.id, c.id).ok).toBe(false)
    school = edited(connectNodes(school, a.id, b.id))
    school = edited(connectNodes(school, b.id, c.id))
    const route = findRoute(school, a.id, c.id)
    expect(route.status).toBe('found')
    if (route.status === 'found') {
      expect(route.distance).toBe(16)
      expect(instructionSegments(route.nodes)).toHaveLength(2)
    }
  })

  it('removes the entrance wall on deletion so a replacement entrance can be placed', () => {
    const { school } = fixture()
    const floor = school.buildings[0].floors[0]
    const entrance = floor.entrances[0]
    const door = floor.doors.find((item) => item.id === entrance.doorId)!
    const deleted = edited(deleteFeature(school, { kind: 'entrance', id: entrance.id }))
    expect(deleted.buildings[0].floors[0].walls.some((wall) => wall.id === door.wallId)).toBe(false)
    const replaced = edited(addMapDoor(deleted, [-16, 1], 'entrance'))
    expect(validateSchoolMap(replaced)).toEqual([])
  })

  it('preserves the neighboring room walls when deleting a room with a shared edge', () => {
    let school = createBlankMap('shared-edge')
    school = edited(addArea(school, 'room', [-4, 0], [0, 4]))
    school = edited(addArea(school, 'room', [0, 0], [4, 4]))
    const room = school.buildings[0].floors[0].rooms[0]
    const deleted = edited(deleteFeature(school, { kind: 'room', id: room.id }))
    expect(deleted.buildings[0].floors[0].walls).toHaveLength(4)
    expect(validateSchoolMap(deleted)).toEqual([])
  })

  it('saves, reopens and updates route edits without changing the previously saved map', async () => {
    const { school, entrance } = fixture()
    const factory = new IDBFactory()
    const storage = createIndexedDbMapLibrary({ indexedDB: factory })
    expect((await storage.save(toSchoolMapDocument(school))).status).toBe('saved')
    const reopened = createIndexedDbMapLibrary({ indexedDB: factory })
    const saved = await reopened.load(school.id)
    expect(saved?.document.school).toEqual(school)
    const last = school.navigation.nodes.filter((node) => node.kind === 'room')[4]
    const edge = school.navigation.edges.find((item) => item.toNodeId === last.id || item.fromNodeId === last.id)!
    const changed = edited(deleteFeature(school, { kind: 'edge', id: edge.id }))
    expect(findRoute(saved!.document.school, entrance.id, last.id).status).toBe('found')
    expect((await reopened.save(toSchoolMapDocument(changed))).status).toBe('duplicate')
    expect((await reopened.update(school.id, toSchoolMapDocument(changed))).status).toBe('updated')
    const updated = await storage.load(school.id)
    expect(findRoute(updated!.document.school, entrance.id, last.id).status).toBe('unreachable')
  })
})
