import { openPlanBytes, type DecodedPlanImage } from './planUpload'

export async function openPlanFile(file: File): Promise<{ ok: true; image: DecodedPlanImage } | { ok: false; message: string }> {
  const bytes = await file.arrayBuffer()
  return openPlanBytes({ name: file.name, type: file.type, size: file.size, bytes }, {
    decodeRaster: async (imageBytes, mediaType) => {
      const bitmap = await createImageBitmap(new Blob([imageBytes], { type: mediaType }))
      try {
        if (bitmap.width < 1 || bitmap.height < 1) throw new Error('The image has no visible content.')
        return { width: bitmap.width, height: bitmap.height }
      } finally {
        bitmap.close()
      }
    },
    renderPdfFirstPage: async (pdfBytes) => {
      const pdf = await import('./renderPlanPdf')
      return pdf.renderPdfFirstPage(pdfBytes)
    },
  })
}
