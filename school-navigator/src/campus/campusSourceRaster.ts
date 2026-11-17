import { campusSource } from './barrieCampus'

type Raster = { width: number; height: number; pngBytes: ArrayBuffer }
let sourceRaster: Promise<Raster> | undefined

export function loadCampusSource(): Promise<Raster> {
  if (!sourceRaster) {
    sourceRaster = (async () => {
      const response = await fetch(campusSource.url)
      if (!response.ok) throw new Error(`Campus PDF could not be loaded (${response.status}).`)
      const { renderPdfFirstPage } = await import('../editor/renderPlanPdf')
      return renderPdfFirstPage(await response.arrayBuffer())
    })().catch((error: unknown) => {
      sourceRaster = undefined
      throw error
    })
  }

  return sourceRaster
}

export async function loadCampusFloor(): Promise<HTMLCanvasElement> {
  const raster = await loadCampusSource()
  if (raster.width !== campusSource.rasterSize.width || raster.height !== campusSource.rasterSize.height) {
    throw new Error('The source PDF dimensions have changed; building alignment must be checked.')
  }
  const image = await createImageBitmap(new Blob([raster.pngBytes], { type: 'image/png' }))
  try {
    const canvas = document.createElement('canvas')
    canvas.width = raster.width
    canvas.height = raster.height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('The original map image could not be prepared by this browser.')
    context.drawImage(image, 0, 0)
    return canvas
  } finally {
    image.close()
  }
}
