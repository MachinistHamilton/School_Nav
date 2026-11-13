import type { ImagePoint } from '../planCoordinates'

/**
 * Pixel input for a floor-plan detector. These values are image pixels, not metres.
 * A future AI detector can implement {@link FloorPlanDetector} and return the same
 * proposal shape. Detection metadata is not part of a published school map.
 */
export interface DetectionSource {
  width: number
  height: number
  rgba: Uint8ClampedArray
}

export type DetectionProposalKind = 'wall' | 'room'

export interface DetectionProposal {
  id: string
  kind: DetectionProposalKind
  /** 0 to 1. This heuristic never reports certainty. */
  confidence: number
  warnings: string[]
  /** Axis-aligned image geometry. Walls use start/end. Rooms use four corners. */
  pixels: {
    start?: ImagePoint
    end?: ImagePoint
    corners?: ImagePoint[]
  }
}

export interface DetectionResult {
  detectorId: string
  proposals: DetectionProposal[]
  warnings: string[]
}

export interface FloorPlanDetector {
  readonly id: string
  detect(source: DetectionSource, signal?: AbortSignal): Promise<DetectionResult>
}
