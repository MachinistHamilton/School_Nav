import type { DetectionSource } from '../editor/detection/types'
import type { CampusDetectionResult } from './campusDetector'
import type { CampusRegion } from './campusGeometry'

export function runCampusDetector(source: DetectionSource, region: CampusRegion | undefined, signal: AbortSignal): Promise<CampusDetectionResult> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new DOMException('Detection cancelled.', 'AbortError')); return }
    const worker = new Worker(new URL('./campusWorker.ts', import.meta.url), { type: 'module' })
    const cleanup = () => { worker.terminate(); signal.removeEventListener('abort', cancel) }
    const cancel = () => { cleanup(); reject(new DOMException('Detection cancelled.', 'AbortError')) }
    signal.addEventListener('abort', cancel, { once: true })
    worker.onmessage = (event: MessageEvent<{ ok: true; result: CampusDetectionResult } | { ok: false; message: string }>) => {
      cleanup()
      if (event.data.ok) resolve(event.data.result)
      else reject(new Error(event.data.message))
    }
    worker.onerror = () => { cleanup(); reject(new Error('The campus detection worker failed. Try a smaller image.')) }
    worker.postMessage({ source, region }, [source.rgba.buffer])
  })
}
