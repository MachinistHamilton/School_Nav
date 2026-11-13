import { describe, expect, it } from 'vitest'
import sampleMap from '../data/willow-creek.school-map.json?raw'
import schemaText from './school-map.schema.json?raw'
import { fictionalSchool } from '../data/fictionalSchool'
import { mapPointToScene, planLengthToMetres } from './coordinates'
import { parseSchoolMap, serializeSchoolMap } from './serializeSchoolMap'
import { SCHOOL_MAP_FORMAT_VERSION, SCHOOL_MAP_SCHEMA_ID } from '../types/school'
import { validateSchoolMap } from './validateSchoolMap'

describe('school map coordinates', () => {
  it('places the displayed floor at the scene origin and scales plan units', () => {
    const coordinateSystem = fictionalSchool.coordinateSystem

    expect(mapPointToScene([2, -4], coordinateSystem, 3.2, 3.2, 0.5)).toEqual([2, 0.5, -4])
    expect(mapPointToScene([2, -4], { ...coordinateSystem, scale: 2 }, 3.2, 0, 0.5)).toEqual([4, 6.9, -8])
    expect(planLengthToMetres(2.8, { ...coordinateSystem, scale: 2 })).toBe(5.6)
  })
})

describe('school map schema', () => {
  it('publishes version 1 of the school map schema', () => {
    const schema = JSON.parse(schemaText) as { $id: string; properties: { formatVersion: { const: number } } }

    expect(schema.$id).toBe(SCHOOL_MAP_SCHEMA_ID)
    expect(schema.properties.formatVersion.const).toBe(SCHOOL_MAP_FORMAT_VERSION)
  })
})

describe('school map serialization', () => {
  it('round-trips the fictional school and matches the sample export', () => {
    const exported = serializeSchoolMap(fictionalSchool)
    const parsed = parseSchoolMap(exported)

    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.school).toEqual(fictionalSchool)
    expect(sampleMap.replace(/\r\n/g, '\n')).toBe(exported)
  })

  it('rejects malformed JSON and an unsupported document version', () => {
    expect(parseSchoolMap('{').issues).toEqual([
      expect.objectContaining({ code: 'invalid-document' }),
    ])

    const document = JSON.parse(serializeSchoolMap(fictionalSchool)) as { formatVersion: number }
    document.formatVersion = 2
    const parsed = parseSchoolMap(JSON.stringify(document))

    expect(parsed.ok).toBe(false)
    if (parsed.ok) return
    expect(parsed.issues.some((entry) => entry.code === 'unsupported-version')).toBe(true)
  })
})

describe('school map validation', () => {
  it('accepts the fictional school', () => {
    expect(validateSchoolMap(fictionalSchool)).toEqual([])
  })

  it('reports a missing id', () => {
    const school = structuredClone(fictionalSchool)
    school.buildings[0].floors[0].rooms[0].id = ' '

    expect(validateSchoolMap(school)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'missing-id' })]),
    )
  })

  it('reports a duplicate id', () => {
    const school = structuredClone(fictionalSchool)
    school.buildings[0].floors[1].rooms[0].id = school.buildings[0].floors[0].rooms[0].id

    expect(validateSchoolMap(school)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'duplicate-id' })]),
    )
  })

  it('reports invalid dimensions and coordinates', () => {
    const school = structuredClone(fictionalSchool)
    school.buildings[0].floors[0].rooms[1].width = 0
    school.buildings[0].floors[0].rooms[2].position = [Number.NaN, 0]
    school.coordinateSystem.scale = -1

    const issues = validateSchoolMap(school)
    expect(issues.some((entry) => entry.code === 'invalid-dimension')).toBe(true)
    expect(issues.some((entry) => entry.code === 'invalid-coordinate')).toBe(true)
  })

  it('reports references to a missing room or floor', () => {
    const school = structuredClone(fictionalSchool)
    const floor = school.buildings[0].floors[0]
    const roomDoor = floor.doors.find((door) => door.kind === 'room')
    if (!roomDoor || roomDoor.kind !== 'room') throw new Error('Expected a room door')
    roomDoor.roomId = 'room-missing'
    floor.staircases[0].connectsToFloorId = 'floor-missing'

    const issues = validateSchoolMap(school)
    expect(issues.some((entry) => entry.code === 'missing-reference' && entry.path.endsWith('/roomId'))).toBe(true)
    expect(issues.some((entry) => entry.code === 'missing-reference' && entry.path.endsWith('/connectsToFloorId'))).toBe(true)
  })

  it('accepts an open walkable space inside the footprint', () => {
    const school = structuredClone(fictionalSchool)
    school.buildings[0].floors[0].walkableSpaces.push({
      id: 'floor-1-lobby',
      name: 'Entrance lobby',
      kind: 'open',
      boundary: [[-2, -6], [2, -6], [2, -2], [-2, -2]],
    })

    expect(validateSchoolMap(school)).toEqual([])
  })

  it('reports a walk connection that crosses floors', () => {
    const school = structuredClone(fictionalSchool)
    const walk = school.navigation.edges.find((edge) => edge.kind === 'walk')
    const otherFloorNode = school.navigation.nodes.find((node) => node.floorId === 'floor-2')
    if (!walk || !otherFloorNode) throw new Error('Expected a walk edge and an upper-floor node')
    walk.toNodeId = otherFloorNode.id

    expect(validateSchoolMap(school)).toEqual(
      expect.arrayContaining([expect.objectContaining({
        code: 'invalid-navigation',
        message: 'Walk and door connections must stay on one floor.',
      })]),
    )
  })

  it('reports an invalid navigation connection', () => {
    const school = structuredClone(fictionalSchool)
    school.navigation.edges[0].toNodeId = 'node-missing'

    expect(validateSchoolMap(school)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'invalid-navigation' })]),
    )
  })

  it('reports a stair edge that does not cross floors', () => {
    const school = structuredClone(fictionalSchool)
    const stairEdge = school.navigation.edges.find((edge) => edge.kind === 'stair')
    if (!stairEdge) throw new Error('Expected a stair edge')
    const floorOneStairNode = school.navigation.nodes.find((node) => node.refId === 'floor-1-staircase')
    if (!floorOneStairNode) throw new Error('Expected a stair node')
    stairEdge.toNodeId = floorOneStairNode.id
    stairEdge.fromNodeId = floorOneStairNode.id

    const issues = validateSchoolMap(school)
    expect(issues.some((entry) => entry.code === 'invalid-navigation' || entry.code === 'invalid-stair-connection')).toBe(true)
  })

  it('reports staircases that share an elevation', () => {
    const school = structuredClone(fictionalSchool)
    school.buildings[0].floors[1].elevation = 0

    expect(validateSchoolMap(school)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'invalid-stair-connection' })]),
    )
  })
})
