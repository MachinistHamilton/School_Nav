export const MAX_PLAN_FILE_BYTES = 20 * 1024 * 1024

export type PlanFileKind = 'image' | 'pdf'

export interface PlanFileInfo {
  name: string
  type: string
  size: number
}

export type PlanUploadInspection =
  | { ok: true; kind: 'image'; mediaType: 'image/png' | 'image/jpeg' }
  | { ok: true; kind: 'pdf'; mediaType: 'application/pdf' }
  | { ok: false; message: string }

const EXTENSIONS: Record<string, PlanUploadInspection & { ok: true }> = {
  png: { ok: true, kind: 'image', mediaType: 'image/png' },
  jpg: { ok: true, kind: 'image', mediaType: 'image/jpeg' },
  jpeg: { ok: true, kind: 'image', mediaType: 'image/jpeg' },
  pdf: { ok: true, kind: 'pdf', mediaType: 'application/pdf' },
}

const GENERIC_TYPES = new Set(['', 'application/octet-stream'])

/** Checks type and size before any bytes are decoded. Does not infer a scale. */
export function inspectPlanFile(file: PlanFileInfo): PlanUploadInspection {
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, message: 'That file is empty. Choose a PNG, JPG, or PDF floor plan.' }
  }
  if (file.size > MAX_PLAN_FILE_BYTES) {
    return { ok: false, message: 'That file is larger than 20 MB. Export a smaller PNG, JPG, or single-page PDF and try again.' }
  }
  const extension = file.name.trim().toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? ''
  const expected = EXTENSIONS[extension]
  if (!expected) {
    return { ok: false, message: 'Use a PNG, JPG, or PDF floor plan. Other file types are not opened.' }
  }
  const type = file.type.trim().toLowerCase()
  if (!GENERIC_TYPES.has(type) && type !== expected.mediaType) {
    return { ok: false, message: 'The file type does not match its extension, so it was not opened.' }
  }
  return expected
}

export interface DecodedPlanImage {
  fileName: string
  mediaType: 'image/png' | 'image/jpeg'
  width: number
  height: number
  bytes: ArrayBuffer
}

export interface PlanFileDecoder {
  decodeRaster(bytes: ArrayBuffer, mediaType: 'image/png' | 'image/jpeg'): Promise<{ width: number; height: number }>
  renderPdfFirstPage(bytes: ArrayBuffer): Promise<{ width: number; height: number; pngBytes: ArrayBuffer }>
}

export async function openPlanBytes(
  file: PlanFileInfo & { bytes: ArrayBuffer },
  decoder: PlanFileDecoder,
): Promise<{ ok: true; image: DecodedPlanImage } | { ok: false; message: string }> {
  const inspection = inspectPlanFile(file)
  if (!inspection.ok) return inspection
  try {
    if (inspection.kind === 'pdf') {
      const rendered = await decoder.renderPdfFirstPage(file.bytes)
      if (rendered.width < 1 || rendered.height < 1 || rendered.pngBytes.byteLength === 0) {
        return { ok: false, message: 'The PDF has no visible first page.' }
      }
      const baseName = file.name.replace(/\.pdf$/i, '') || 'floor-plan'
      return {
        ok: true,
        image: {
          fileName: `${baseName}-page-1.png`,
          mediaType: 'image/png',
          width: rendered.width,
          height: rendered.height,
          bytes: rendered.pngBytes,
        },
      }
    }
    const decoded = await decoder.decodeRaster(file.bytes, inspection.mediaType)
    if (decoded.width < 1 || decoded.height < 1) {
      return { ok: false, message: 'The image has no visible content.' }
    }
    return {
      ok: true,
      image: {
        fileName: file.name,
        mediaType: inspection.mediaType,
        width: decoded.width,
        height: decoded.height,
        bytes: file.bytes,
      },
    }
  } catch {
    return {
      ok: false,
      message: inspection.kind === 'pdf'
        ? 'That PDF could not be opened. It may be corrupt, encrypted, or not a valid floor-plan file.'
        : 'That image could not be opened. It may be corrupt or not a valid PNG or JPG.',
    }
  }
}
