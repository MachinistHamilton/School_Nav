import { parseSchoolMap, serializeSchoolMap, toSchoolMapDocument } from '../map/serializeSchoolMap'
import type { MapValidationIssue } from '../map/validateSchoolMap'
import type { School, SchoolMapDocument } from '../types/school'

export type ImportSchoolMapResult =
  | { ok: true; document: SchoolMapDocument }
  | { ok: false; issues: MapValidationIssue[] }

export type ImportPlan =
  | { action: 'save'; document: SchoolMapDocument }
  | { action: 'confirm'; document: SchoolMapDocument }
  | { action: 'reject'; issues: MapValidationIssue[] }

export function importSchoolMap(json: string): ImportSchoolMapResult {
  const parsed = parseSchoolMap(json)
  if (!parsed.ok) return { ok: false, issues: parsed.issues }
  return { ok: true, document: toSchoolMapDocument(parsed.school) }
}

/** Saving an id that already exists must be confirmed before the repository overwrite flag is set. */
export function planImport(json: string, existingIds: readonly string[]): ImportPlan {
  const imported = importSchoolMap(json)
  if (!imported.ok) return { action: 'reject', issues: imported.issues }
  if (existingIds.includes(imported.document.school.id)) {
    return { action: 'confirm', document: imported.document }
  }
  return { action: 'save', document: imported.document }
}

export function exportSchoolMap(school: School): { filename: string; contents: string } {
  const cleaned = school.id.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '')
  return {
    filename: `${cleaned || 'school-map'}.school-map.json`,
    contents: serializeSchoolMap(school),
  }
}

export function formatMapIssues(issues: readonly MapValidationIssue[], limit = 8): string[] {
  const lines = issues.slice(0, limit).map((issue) => issue.path ? `${issue.path}: ${issue.message}` : issue.message)
  if (issues.length > limit) lines.push(`${issues.length - limit} more issues.`)
  return lines
}

export function downloadTextFile(filename: string, contents: string): void {
  const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
