import {
  SCHOOL_MAP_FORMAT,
  SCHOOL_MAP_FORMAT_VERSION,
  SCHOOL_MAP_SCHEMA_ID,
  type School,
  type SchoolMapDocument,
} from '../types/school'
import { schoolFromValidation, validateSchoolMap, validateSchoolMapDocument, type MapValidationIssue } from './validateSchoolMap'

export interface SchoolMapParseSuccess {
  ok: true
  school: School
  issues: []
}

export interface SchoolMapParseFailure {
  ok: false
  school: null
  issues: MapValidationIssue[]
}

export type SchoolMapParseResult = SchoolMapParseSuccess | SchoolMapParseFailure

export function toSchoolMapDocument(school: School): SchoolMapDocument {
  return {
    format: SCHOOL_MAP_FORMAT,
    formatVersion: SCHOOL_MAP_FORMAT_VERSION,
    schema: SCHOOL_MAP_SCHEMA_ID,
    school,
  }
}

export function serializeSchoolMap(school: School): string {
  const issues = validateSchoolMap(school)
  if (issues.length > 0) {
    throw new Error(`Cannot export an invalid school map: ${issues[0].path} ${issues[0].message}`)
  }
  return `${JSON.stringify(toSchoolMapDocument(school), null, 2)}\n`
}

export function parseSchoolMap(input: string): SchoolMapParseResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(input)
  } catch {
    return {
      ok: false,
      school: null,
      issues: [{
        code: 'invalid-document',
        path: '',
        message: 'School map JSON is not valid JSON.',
      }],
    }
  }
  return parseSchoolMapValue(parsed)
}

export function parseSchoolMapValue(value: unknown): SchoolMapParseResult {
  const issues = validateSchoolMapDocument(value)
  const document = typeof value === 'object' && value !== null ? value as SchoolMapDocument : null
  const school = document ? schoolFromValidation(document.school, issues) : null
  if (issues.length > 0 || !school) {
    return { ok: false, school: null, issues }
  }
  return { ok: true, school, issues: [] }
}
