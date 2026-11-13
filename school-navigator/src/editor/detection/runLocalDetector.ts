import { localImageDetector } from './localImageDetector'
import type { DetectionResult, DetectionSource, FloorPlanDetector } from './types'

/** Runs the local detector off the UI thread when the browser can start a worker. */
export function runFloorPlanDetector(
  detector: FloorPlanDetector,
  source: DetectionSource,
  signal?: AbortSignal,
): Promise<DetectionResult> {
  if (detector.id !== localImageDetector.id || typeof Worker === 'undefined') return detector.detect(source, signal)
  return detectLocalImageOffThread(source, signal).catch(() => detector.detect(source, signal))
}

export function detectLocalImageOffThread(source: DetectionSource, signal?: AbortSignal): Promise<DetectionResult> {
  if (signal?.aborted) return Promise.resolve(cancelled())
  const worker = new Worker(new URL('./detectWorker.ts', import.meta.url), { type: 'module' })
  const copy = new Uint8ClampedArray(source.rgba)
  return new Promise((resolve, reject) => {
    const finish = (callback: () => void) => {
      worker.terminate()
      signal?.removeEventListener('abort', onAbort)
      callback()
    }
    const onAbort = () => finish(() => resolve(cancelled()))
    signal?.addEventListener('abort', onAbort)
    worker.onmessage = (event: MessageEvent<DetectionResult | { error: string }>) => finish(() => {
      if ('error' in event.data) reject(new Error(event.data.error))
      else resolve(event.data)
    })
    worker.onerror = () => finish(() => reject(new Error('Floor-plan detection failed.')))
    worker.postMessage({ width: source.width, height: source.height, rgba: copy }, [copy.buffer])
  })
}

function cancelled(): DetectionResult {
  return { detectorId: localImageDetector.id, proposals: [], warnings: ['Detection was cancelled.'] }
}
