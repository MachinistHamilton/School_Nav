import { campusFootprintDetector } from './campusDetector'
import type { DetectionSource } from '../editor/detection/types'
import type { CampusRegion } from './campusGeometry'

self.onmessage = (event: MessageEvent<{ source: DetectionSource; region?: CampusRegion }>) => {
  try {
    self.postMessage({ ok: true, result: campusFootprintDetector.detect(event.data.source, event.data.region) })
  } catch (error) {
    self.postMessage({ ok: false, message: error instanceof Error ? error.message : 'Campus detection failed.' })
  }
}
