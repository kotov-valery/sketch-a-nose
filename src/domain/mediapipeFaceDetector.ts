import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision'
import {
  BBox,
  DetectionResult,
  FaceDetection,
  FaceDetector,
} from './featureExtraction'

const WARMUP_WASM_PATH = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.20/wasm'
const WARMUP_WASM_PATH_FALLBACK = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.8/wasm'
const MODEL_ASSET_URL = 'https://storage.googleapis.com/mediapipe-assets/face_landmarker.task'

const LEFT_EYE_INDEXES = [33, 246, 161, 160, 159, 158, 157, 173, 133, 155]
const RIGHT_EYE_INDEXES = [362, 398, 384, 385, 386, 387, 388, 466, 263, 373]
const NOSE_INDEXES = [1, 2, 3, 4, 5, 6, 197, 196, 195, 168, 98, 327]
const MOUTH_INDEXES = [
  61,
  185,
  40,
  39,
  37,
  267,
  269,
  270,
  409,
  291,
  375,
  321,
  405,
  314,
]

const EYE_PAD_RATIO = 0.28
const NOSE_PAD_RATIO = 0.22
const MOUTH_PAD_RATIO = 0.2
type LandmarkPoint = { x: number; y: number; z?: number }

export class MediaPipeFaceDetector implements FaceDetector {
  readonly version = 'mediapipe-tasks-vision-face-landmarker-v1'

  private landmarkerPromise: Promise<FaceLandmarker> | null = null

  async ensureInitialized(): Promise<void> {
    if (!this.landmarkerPromise) {
      this.landmarkerPromise = this.initLandmarker()
    }
    await this.landmarkerPromise
  }

  async detect(image: HTMLImageElement): Promise<DetectionResult> {
    await this.ensureInitialized()

    const landmarker = await this.landmarkerPromise!

    if (!landmarker) {
      return {
        ok: false,
        error: 'Face detector not initialized.',
        details: 'Initialization promise resolved without a landmarker instance.',
      }
    }

    const rawResult = landmarker.detect(image)
    const result = await Promise.resolve(rawResult)
    const rawLandmarks = result.faceLandmarks?.[0] ?? []

    if (rawLandmarks.length === 0) {
      return {
        ok: false,
        error: 'No face detected.',
        details: 'The current image may not contain a visible face.',
      }
    }

    const imageWidth = image.naturalWidth || image.width || 1
    const imageHeight = image.naturalHeight || image.height || 1

    const landmarks = rawLandmarks as LandmarkPoint[]
    const normalizedLandmarks: number[][] = landmarks.map((point) => [
      point.x,
      point.y,
      point.z ?? 0,
    ])

    const eyes = this.extractEyesBox(landmarks, imageWidth, imageHeight)
    const nose = this.extractNoseBox(landmarks, imageWidth, imageHeight)
    const mouth = this.extractMouthBox(landmarks, imageWidth, imageHeight)

    return {
      ok: true,
      detection: {
        imageId: '',
        landmarks: normalizedLandmarks,
        confidence: 1,
        featureBoxes: {
          eyes,
          nose,
          mouth,
          ears: null,
        },
      },
    }
  }

  private async initLandmarker(): Promise<FaceLandmarker> {
    const wasmPaths = [WARMUP_WASM_PATH, WARMUP_WASM_PATH_FALLBACK]

    for (const wasmPath of wasmPaths) {
      try {
        const vision = await FilesetResolver.forVisionTasks(wasmPath)
        const landmarker = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: MODEL_ASSET_URL,
          },
          outputFaceBlendshapes: false,
          outputFacialTransformationMatrixes: false,
          runningMode: 'IMAGE',
          numFaces: 1,
        })

        return landmarker
      } catch (error) {
        console.warn(`Failed to initialize MediaPipe runtime from ${wasmPath}`, error)
      }
    }

    throw new Error('Failed to initialize MediaPipe Vision runtime. Check network connectivity and CDN access.')
  }

  private extractEyesBox(
    landmarks: LandmarkPoint[],
    imageWidth: number,
    imageHeight: number,
  ): BBox | null {
    const allEyes = [...LEFT_EYE_INDEXES, ...RIGHT_EYE_INDEXES]
    const selectedPoints = allEyes
      .map((index) => landmarks[index])
      .filter((point): point is LandmarkPoint => Boolean(point))
      .map((point) => ({
        x: Math.max(0, Math.min(point.x, 1)) * imageWidth,
        y: Math.max(0, Math.min(point.y, 1)) * imageHeight,
      }))

    if (selectedPoints.length < 4) {
      return null
    }

    const xs = selectedPoints.map((point) => point.x)
    const ys = selectedPoints.map((point) => point.y)
    const minX = Math.min(...xs)
    const minY = Math.min(...ys)
    const maxX = Math.max(...xs)
    const maxY = Math.max(...ys)

    const w = maxX - minX
    const h = maxY - minY
    const padX = w * EYE_PAD_RATIO
    const padY = h * EYE_PAD_RATIO

    const x = Math.max(0, Math.floor(minX - padX))
    const y = Math.max(0, Math.floor(minY - padY))
    const boxW = Math.min(imageWidth - x, Math.floor(w + padX * 2))
    const boxH = Math.min(imageHeight - y, Math.floor(h + padY * 2))

    if (boxW < 1 || boxH < 1) {
      return null
    }

    return {
      x,
      y,
      w: boxW,
      h: boxH,
      pad: EYE_PAD_RATIO,
    }
  }

  private extractNoseBox(
    landmarks: LandmarkPoint[],
    imageWidth: number,
    imageHeight: number,
  ): BBox | null {
    const selectedPoints = NOSE_INDEXES.map((index) => landmarks[index])
      .filter((point): point is LandmarkPoint => Boolean(point))
      .map((point) => ({
        x: Math.max(0, Math.min(point.x, 1)) * imageWidth,
        y: Math.max(0, Math.min(point.y, 1)) * imageHeight,
      }))

    if (selectedPoints.length < 4) {
      return null
    }

    const xs = selectedPoints.map((point) => point.x)
    const ys = selectedPoints.map((point) => point.y)
    const minX = Math.min(...xs)
    const minY = Math.min(...ys)
    const maxX = Math.max(...xs)
    const maxY = Math.max(...ys)

    const w = maxX - minX
    const h = maxY - minY
    const padX = w * NOSE_PAD_RATIO
    const padY = h * NOSE_PAD_RATIO

    const x = Math.max(0, Math.floor(minX - padX))
    const y = Math.max(0, Math.floor(minY - padY))
    const boxW = Math.min(imageWidth - x, Math.floor(w + padX * 2))
    const boxH = Math.min(imageHeight - y, Math.floor(h + padY * 2))

    if (boxW < 1 || boxH < 1) {
      return null
    }

    return {
      x,
      y,
      w: boxW,
      h: boxH,
      pad: NOSE_PAD_RATIO,
    }
  }

  private extractMouthBox(
    landmarks: LandmarkPoint[],
    imageWidth: number,
    imageHeight: number,
  ): BBox | null {
    const selectedPoints = MOUTH_INDEXES.map((index) => landmarks[index])
      .filter((point): point is LandmarkPoint => Boolean(point))
      .map((point) => ({
        x: Math.max(0, Math.min(point.x, 1)) * imageWidth,
        y: Math.max(0, Math.min(point.y, 1)) * imageHeight,
      }))

    if (selectedPoints.length < 4) {
      return null
    }

    const xs = selectedPoints.map((point) => point.x)
    const ys = selectedPoints.map((point) => point.y)
    const minX = Math.min(...xs)
    const minY = Math.min(...ys)
    const maxX = Math.max(...xs)
    const maxY = Math.max(...ys)

    const w = maxX - minX
    const h = maxY - minY
    const padX = w * MOUTH_PAD_RATIO
    const padY = h * MOUTH_PAD_RATIO

    const x = Math.max(0, Math.floor(minX - padX))
    const y = Math.max(0, Math.floor(minY - padY))
    const boxW = Math.min(imageWidth - x, Math.floor(w + padX * 2))
    const boxH = Math.min(imageHeight - y, Math.floor(h + padY * 2))

    if (boxW < 1 || boxH < 1) {
      return null
    }

    return {
      x,
      y,
      w: boxW,
      h: boxH,
      pad: MOUTH_PAD_RATIO,
    }
  }
}
