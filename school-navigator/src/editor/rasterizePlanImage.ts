import type { DetectionSource } from './detection/types'

/** Reads stored plan bytes into pixels. This does not measure the drawing. */
export async function rasterizePlanImage(bytes: ArrayBuffer, mediaType: string): Promise<DetectionSource> {
  const bitmap = await createImageBitmap(new Blob([bytes.slice(0)], { type: mediaType }))
  try {
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('This browser could not read the plan image for detection.')
    context.drawImage(bitmap, 0, 0)
    const image = context.getImageData(0, 0, bitmap.width, bitmap.height)
    return { width: bitmap.width, height: bitmap.height, rgba: image.data }
  } finally {
    bitmap.close()
  }
}
