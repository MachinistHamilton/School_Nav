import { readFile, mkdir, writeFile, copyFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createCanvas } from '@napi-rs/canvas'
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { multiply, pathRings, ringArea } from './planVectors.mjs'
import { sourceRoomLabels, roomDirectoryEntries } from './campusRoomLabels.mjs'

// Reviewed regions of the supplied single-sheet PDFs, not detected floor numbers.
const layouts = {
  A: [[2, .12, .17, .58, .225], [1, .13, .45, .51, .34]],
  C: [[3, .10, .095, .61, .24], [2, .12, .365, .62, .235], [1, .10, .635, .61, .235]],
  D: [[1, .13, .24, .78, .535]],
  E: [[2, .085, .10, .55, .225], [1, .12, .355, .52, .235], [0, .34, .615, .25, .235]],
  F: [[1, .065, .28, .87, .395]],
  H: [[2, .12, .155, .48, .275], [1, .11, .525, .485, .31]],
  J: [[2, .16, .185, .53, .265], [1, .165, .50, .53, .29]],
  K: [[3, .10, .115, .715, .165], [2, .19, .315, .60, .235], [1, .30, .58, .415, .275]],
  M: [[3, .078, .144, .635, .096], [2, .10, .35, .625, .10], [1, .08, .55, .635, .145]],
  N: [[3, .10, .175, .70, .14], [2, .10, .35, .70, .25], [1, .09, .63, .70, .21]],
}
const input = resolve(process.argv[2] ?? '..\\..')
const output = resolve('public', 'campus-plans')
const roomFill = (color) => {
  if (typeof color !== 'string' || !/^#[\da-f]{6}$/i.test(color)) return false
  const channels = [1, 3, 5].map((offset) => parseInt(color.slice(offset, offset + 2), 16))
  return Math.min(...channels) > 120 && Math.max(...channels) < 205 && Math.max(...channels) - Math.min(...channels) < 28
}
await mkdir(output, { recursive: true })
const manifest = []
const roomDirectory = []
for (const [buildingId, levels] of Object.entries(layouts)) {
  const source = join(input, `${buildingId}.pdf`)
  const task = getDocument({ data: new Uint8Array(await readFile(source)), useSystemFonts: false, stopAtErrors: true })
  try {
    const pdf = await task.promise
    if (pdf.numPages !== 1) throw new Error(`${buildingId}: expected the reviewed single-sheet source`)
    const page = await pdf.getPage(1)
    const viewport = page.getViewport({ scale: 1 })
    const operators = await page.getOperatorList()
    let matrix = viewport.transform, color = '#000000', stroke = '#000000'
    const stack = [], areas = [], wallPaths = []
    const paints = new Set([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke])
    for (let i = 0; i < operators.fnArray.length; i++) {
      const op = operators.fnArray[i], args = operators.argsArray[i]
      if (op === OPS.save) stack.push({ matrix, color, stroke })
      else if (op === OPS.restore) {
        const saved = stack.pop()
        if (!saved) throw new Error(`${buildingId}: unbalanced PDF state`)
        matrix = saved.matrix; color = saved.color; stroke = saved.stroke
      } else if (op === OPS.transform) matrix = multiply(matrix, args)
      else if (op === OPS.setFillRGBColor) color = args[0]
      else if (op === OPS.setStrokeRGBColor) stroke = args[0]
      else if (op === OPS.constructPath && args[2]) {
        if (paints.has(args[0]) && (roomFill(color) || color === '#ffffff')) {
          const rings = pathRings(args[1][0], matrix).filter((ring) => ringArea(ring) > 15)
          if (rings.length) areas.push({ color, rings })
        }
        if ([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke].includes(args[0]) && stroke === '#005d9b') {
          wallPaths.push(...pathRings(args[1][0], matrix, 2, true))
        }
        // Some supplied sheets expand blue wall strokes into filled outlines.
        // Exclude small lettering/icons; these remain on the source texture.
        if (paints.has(args[0]) && color === '#005d9b') {
          const outlines = pathRings(args[1][0], matrix, 2, true).filter((path) => {
            const xs = path.map((point) => point[0]), ys = path.map((point) => point[1])
            return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) > 80
          })
          wallPaths.push(...outlines)
        }
      }
    }
    const floors = []
    for (const [level, x, y, w, h] of levels) {
      const crop = [x * viewport.width, y * viewport.height, w * viewport.width, h * viewport.height]
      const shapes = areas.flatMap((area) => {
        const rings = area.rings.filter((ring) => ring.every(([px, py]) =>
          px >= crop[0] && py >= crop[1] && px <= crop[0] + crop[2] && py <= crop[1] + crop[3]))
        return rings.length ? [{ color: area.color, rings }] : []
      })
      const walls = wallPaths.filter((path) => path.every(([px, py]) =>
        px >= crop[0] && py >= crop[1] && px <= crop[0] + crop[2] && py <= crop[1] + crop[3]))
      if (!shapes.some((shape) => shape.color !== '#ffffff')) throw new Error(`${buildingId} ${level}: no source room silhouettes in reviewed crop`)
      const scale = Math.min(2, 2048 / Math.max(crop[2], crop[3]))
      const canvas = createCanvas(Math.ceil(crop[2] * scale), Math.ceil(crop[3] * scale))
      const context = canvas.getContext('2d')
      const croppedViewport = page.getViewport({ scale, offsetX: -crop[0] * scale, offsetY: -crop[1] * scale })
      await page.render({ canvas, canvasContext: context, viewport: croppedViewport, annotationMode: 0 }).promise
      const image = `${buildingId}-${level}.png`
      await writeFile(join(output, image), canvas.toBuffer('image/png'))
      floors.push({ id: `${buildingId}-${level}`, level, crop, imageUrl: `/campus-plans/${image}`, shapes, walls,
        labels: sourceRoomLabels(buildingId, level, crop) })
    }
    await copyFile(source, join(output, `${buildingId}.pdf`))
    const model = { buildingId, sourceUrl: `/campus-plans/${buildingId}.pdf`, units: 'PDF points, not metres', floors: floors.sort((a, b) => a.level - b.level) }
    await writeFile(join(output, `${buildingId}.json`), JSON.stringify(model))
    roomDirectory.push(...roomDirectoryEntries(model))
    manifest.push({ buildingId, levels: model.floors.map((floor) => floor.level), surfaces: floors.reduce((sum, floor) => sum + floor.shapes.reduce((count, shape) => count + shape.rings.length, 0), 0) })
  } finally { await task.destroy() }
}
await writeFile(resolve('src', 'campus', 'interiors', 'campusRooms.json'), JSON.stringify(roomDirectory))
console.log(JSON.stringify(manifest, null, 2))
