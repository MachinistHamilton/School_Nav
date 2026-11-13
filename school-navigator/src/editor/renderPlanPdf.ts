import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

let workerConfigured = false

function configureWorker(): void {
  if (workerConfigured) return
  GlobalWorkerOptions.workerSrc = workerUrl
  workerConfigured = true
}

/**
 * Renders only the first PDF page to a PNG raster.
 * The render scale is for screen readability. It is not a measured floor-plan scale.
 * Interactive PDF actions and form annotations are not executed or shown.
 */
export async function renderPdfFirstPage(bytes: ArrayBuffer): Promise<{ width: number; height: number; pngBytes: ArrayBuffer }> {
  configureWorker()
  const task = getDocument({
    data: new Uint8Array(bytes.slice(0)),
    disableRange: true,
    disableStream: true,
    disableAutoFetch: true,
    enableXfa: false,
    stopAtErrors: true,
    useSystemFonts: false,
  })
  try {
    const pdf = await task.promise
    if (pdf.numPages < 1) throw new Error('The PDF has no pages.')
    const page = await pdf.getPage(1)
    const base = page.getViewport({ scale: 1 })
    if (base.width < 1 || base.height < 1) throw new Error('The PDF page has no visible area.')
    const scale = Math.min(2, 4096 / Math.max(base.width, base.height))
    const viewport = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.ceil(viewport.width))
    canvas.height = Math.max(1, Math.ceil(viewport.height))
    const context = canvas.getContext('2d', { alpha: false })
    if (!context) throw new Error('The plan image could not be drawn.')
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvas, canvasContext: context, viewport, annotationMode: 0 }).promise
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('The plan image could not be stored.')
    return { width: canvas.width, height: canvas.height, pngBytes: await blob.arrayBuffer() }
  } finally {
    await task.destroy()
  }
}
