import { localImageDetector } from './localImageDetector'
import type { DetectionSource } from './types'

const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<DetectionSource>) => void) | null
  postMessage: (message: unknown) => void
}

scope.onmessage = (event) => {
  void localImageDetector.detect(event.data).then(
    (result) => scope.postMessage(result),
    (error: unknown) => scope.postMessage({ error: error instanceof Error ? error.message : 'Floor-plan detection failed.' }),
  )
}
