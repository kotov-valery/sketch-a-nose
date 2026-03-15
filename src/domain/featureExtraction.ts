export type FeatureKind = 'full' | 'eyes' | 'nose' | 'mouth' | 'ears'

export type DetectionStatus =
  | 'idle'
  | 'running'
  | 'ready'
  | 'fallback'
  | 'error'

export interface BBox {
  x: number
  y: number
  w: number
  h: number
  pad?: number
}

export interface FaceDetection {
  imageId: string
  landmarks: number[][]
  confidence: number
  featureBoxes: {
    eyes: BBox | null
    nose: BBox | null
    mouth: BBox | null
    ears: BBox[] | null
  }
  error?: string
}

export interface ImageFeatureState {
  feature: FeatureKind
  showFallback: boolean
  detectionStatus: DetectionStatus
  message?: string
}

export interface FaceDetectionSuccess {
  ok: true
  detection: FaceDetection
}

export interface FaceDetectionFailure {
  ok: false
  error: string
  details?: string
}

export type DetectionResult = FaceDetectionSuccess | FaceDetectionFailure

export interface FaceDetector {
  readonly version: string
  ensureInitialized(): Promise<void>
  detect(image: HTMLImageElement): Promise<DetectionResult>
}

export interface FeatureDisplayTarget {
  mode: 'full-image' | 'feature-crop'
  feature: FeatureKind
  box?: BBox
  showFallback: boolean
  reason?: string
}

export function getFeatureBox(
  detection: FaceDetection,
  feature: Exclude<FeatureKind, 'full'>,
): BBox | null {
  switch (feature) {
    case 'eyes':
      return detection.featureBoxes.eyes
    case 'nose':
      return detection.featureBoxes.nose
    case 'mouth':
      return detection.featureBoxes.mouth
    case 'ears': {
      const ears = detection.featureBoxes.ears
      if (!ears || ears.length === 0) {
        return null
      }
      return ears[0]
    }
    default:
      return null
  }
}

export function resolveDisplayTarget(
  feature: FeatureKind,
  detection: FaceDetection | null,
  hasAttemptedDetection = false,
  reason?: string,
): FeatureDisplayTarget {
  if (feature === 'full') {
    return {
      mode: 'full-image',
      feature,
      showFallback: false,
    }
  }

  if (!detection) {
    return {
      mode: 'full-image',
      feature,
      showFallback: hasAttemptedDetection,
      reason,
    }
  }

  const featureBox = getFeatureBox(detection, feature)
  if (!featureBox) {
    return {
      mode: 'full-image',
      feature,
      showFallback: true,
      reason: reason ?? 'No valid feature box was generated.',
    }
  }

  return {
    mode: 'feature-crop',
    feature,
    box: featureBox,
    showFallback: false,
  }
}

export const FEATURE_OPTIONS: FeatureKind[] = ['full', 'eyes', 'nose', 'mouth', 'ears']
export const FEATURE_OPTIONS_V1: FeatureKind[] = ['full', 'eyes', 'nose', 'mouth']
