import {
  ChangeEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  DirectoryPickerUnavailableError,
  EmptyFolderError,
  FolderMeta,
  ImageCatalogResult,
  ImageEntry,
  WebImageSource,
  releaseImageEntries,
} from './domain/imageCatalog'
import {
  TimerPreset,
  type FeatureKind,
  calculateSessionDurationMs,
  initializeSession,
  nextImage,
  previousImage,
  startSession,
  stopSession,
  tickSession,
  toSummary,
  type SessionState,
} from './domain/session'
import {
  FEATURE_OPTIONS_V1,
  type FaceDetection,
  type FeatureDisplayTarget,
  resolveDisplayTarget,
} from './domain/featureExtraction'
import { AppSettings, loadAppSettings, saveAppSettings } from './domain/storage'
import { MediaPipeFaceDetector } from './domain/mediapipeFaceDetector'
import { cropImageToObjectUrl } from './domain/crop'
import './index.css'

const PRESET_OPTIONS: TimerPreset[] = ['2', '5', '10', 'custom']
const FEATURE_LABELS: Record<FeatureKind, string> = {
  full: 'Full Face',
  eyes: 'Eyes',
  nose: 'Nose',
  mouth: 'Mouth',
  ears: 'Ears',
}

function formatMs(ms: number) {
  const safeMs = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(safeMs / 60)
  const seconds = String(safeMs % 60).padStart(2, '0')

  return `${String(minutes).padStart(2, '0')}:${seconds}`
}

function formatBytes(bytes: number) {
  if (bytes < 1024) {
    return `${bytes} B`
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`
  }
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function resolveDurationMs(preset: TimerPreset, customMinutes: number) {
  return calculateSessionDurationMs(preset, customMinutes)
}

function AppHeader() {
  return (
    <header className="top-bar">
      <div>
        <h1>Facial Feature Study</h1>
        <p>Browser-first timer practice</p>
      </div>
    </header>
  )
}

function TimerButtonPanel({
  selectedPreset,
  customMinutes,
  onPresetChange,
  onCustomMinutesChange,
}: {
  selectedPreset: TimerPreset
  customMinutes: number
  onPresetChange: (preset: TimerPreset) => void
  onCustomMinutesChange: (value: number) => void
}) {
  return (
    <div className="timer-panel">
      <div className="timer-presets" role="group" aria-label="Timer presets">
        {PRESET_OPTIONS.map((preset) => {
          const label = preset === 'custom' ? 'Custom' : `${preset} min`

          return (
            <button
              key={preset}
              className={selectedPreset === preset ? 'active' : ''}
              onClick={() => onPresetChange(preset)}
              type="button"
            >
              {label}
            </button>
          )
        })}
      </div>

      <label className="custom-input">
        <span>Custom (minutes)</span>
        <input
          type="number"
          min="1"
          max="120"
          step="1"
          value={customMinutes}
          onChange={(event) => onCustomMinutesChange(Number.parseInt(event.currentTarget.value, 10) || 1)}
        />
      </label>
    </div>
  )
}

function FeaturePanel({
  selectedFeature,
  onFeatureChange,
  disabled,
}: {
  selectedFeature: FeatureKind
  onFeatureChange: (feature: FeatureKind) => void
  disabled: boolean
}) {
  return (
    <div className="timer-panel">
      <div className="timer-presets" role="group" aria-label="Feature selection">
        {FEATURE_OPTIONS_V1.map((feature) => (
          <button
            key={feature}
            className={selectedFeature === feature ? 'active' : ''}
            onClick={() => onFeatureChange(feature)}
            disabled={disabled}
            type="button"
          >
            {FEATURE_LABELS[feature]}
          </button>
        ))}
      </div>
    </div>
  )
}

function ErrorBanner({ message }: { message: string }) {
  if (!message) {
    return null
  }

  return <p className="error-banner">{message}</p>
}

export function App() {
  const imageSource = useMemo(() => new WebImageSource(), [])
  const detector = useMemo(() => new MediaPipeFaceDetector(), [])
  const folderInputRef = useRef<HTMLInputElement | null>(null)
  const activeCropUrl = useRef<string | null>(null)

  const settings: AppSettings = useMemo(() => loadAppSettings(), [])
  const initialFeature: FeatureKind =
    settings.selectedFeature === 'full' ||
    settings.selectedFeature === 'eyes' ||
    settings.selectedFeature === 'nose' ||
    settings.selectedFeature === 'mouth'
      ? settings.selectedFeature
      : 'full'

  const [selectedPreset, setSelectedPreset] = useState<TimerPreset>(settings.selectedPreset)
  const [customMinutes, setCustomMinutes] = useState<number>(settings.customMinutes)
  const [selectedFeature, setSelectedFeature] = useState<FeatureKind>(initialFeature)
  const [images, setImages] = useState<ImageEntry[]>([])
  const [folderMeta, setFolderMeta] = useState<FolderMeta | null>(settings.lastFolderMeta ?? null)
  const [statusMessage, setStatusMessage] = useState('No folder selected. Use the button above to pick one.')
  const [sessionState, setSessionState] = useState<SessionState>(() =>
    initializeSession({
      durationMs: resolveDurationMs(settings.selectedPreset, settings.customMinutes),
      imageCount: 0,
      feature: initialFeature,
    }),
  )
  const [imageLoadError, setImageLoadError] = useState(false)
  const [displayImageSrc, setDisplayImageSrc] = useState<string>('')
  const [detections, setDetections] = useState<Map<string, FaceDetection | null>>(new Map())
  const [detectionAttempted, setDetectionAttempted] = useState<Set<string>>(new Set())
  const [detectionInProgress, setDetectionInProgress] = useState<Set<string>>(new Set())
  const [detectionErrors, setDetectionErrors] = useState<Map<string, string>>(new Map())

  const totalDurationMs = useMemo(
    () => resolveDurationMs(selectedPreset, customMinutes),
    [selectedPreset, customMinutes],
  )

  const currentImage = images[sessionState.currentImageIndex] ?? null
  const currentImageId = currentImage?.id ?? null
  const summary = toSummary(sessionState)

  const isDetectingCurrent =
    currentImageId !== null ? detectionInProgress.has(currentImageId) : false
  const isSessionRunning = sessionState.status === 'running'

  const currentDetection =
    currentImageId !== null ? detections.get(currentImageId) ?? null : null
  const currentDetectionError =
    currentImageId !== null ? detectionErrors.get(currentImageId) : null
  const currentHasAttemptedDetection =
    currentImageId !== null ? detectionAttempted.has(currentImageId) : false

  const featureDisplayTarget: FeatureDisplayTarget = resolveDisplayTarget(
    sessionState.feature,
    currentDetection,
    currentHasAttemptedDetection,
    currentDetectionError ?? undefined,
  )

  useEffect(() => {
    if (folderInputRef.current) {
      folderInputRef.current.setAttribute('webkitdirectory', '')
      folderInputRef.current.setAttribute('directory', '')
    }
  }, [])

  useEffect(() => {
    if (sessionState.status !== 'running') {
      setSessionState(
        initializeSession({
          durationMs: totalDurationMs,
          imageCount: images.length,
          feature: selectedFeature,
        }),
      )
    }
  }, [totalDurationMs, images.length, selectedFeature, sessionState.status])

  useEffect(() => {
    setImageLoadError(false)
  }, [sessionState.currentImageIndex, sessionState.status])

  useEffect(() => {
    if (sessionState.status !== 'running') {
      return
    }

    const timer = window.setInterval(() => {
      setSessionState((prev) => tickSession(prev))
    }, 200)

    return () => {
      window.clearInterval(timer)
    }
  }, [sessionState.status])

  useEffect(() => {
    saveAppSettings({
      selectedPreset,
      customMinutes,
      selectedFeature,
      lastFolderMeta: folderMeta,
    })
  }, [selectedPreset, customMinutes, selectedFeature, folderMeta])

  useEffect(() => {
    return () => {
      releaseImageEntries(images)
      if (activeCropUrl.current) {
        URL.revokeObjectURL(activeCropUrl.current)
      }
    }
  }, [images])

  useEffect(() => {
    const image = currentImage

    if (!image || sessionState.feature === 'full') {
      return
    }

    if (detections.has(image.id) || detectionAttempted.has(image.id) || detectionInProgress.has(image.id)) {
      return
    }

    let isCancelled = false

    const runDetection = async () => {
      setDetectionInProgress((previous) => {
        const next = new Set(previous)
        next.add(image.id)
        return next
      })

      const detectionImage = new Image()
      detectionImage.decoding = 'async'

      try {
        const loaded = new Promise<void>((resolve, reject) => {
          detectionImage.onload = () => resolve()
          detectionImage.onerror = () => reject(new Error('Failed to load image for face detection.'))
          detectionImage.src = image.objectUrl
        })

        await loaded

        if (isCancelled) {
          return
        }

        const result = await detector.detect(detectionImage)
        if (isCancelled) {
          return
        }

        setDetections((previous) => {
          const next = new Map(previous)
          next.set(image.id, result.ok ? { ...result.detection, imageId: image.id } : null)
          return next
        })

        if (result.ok) {
          setDetectionErrors((previous) => {
            const next = new Map(previous)
            next.delete(image.id)
            return next
          })
        } else {
          setDetectionErrors((previous) => {
            const next = new Map(previous)
            const details = result.details ? `${result.error}: ${result.details}` : result.error
            next.set(image.id, details)
            return next
          })
        }
      } catch (error) {
        if (isCancelled) {
          return
        }

        const details = error instanceof Error ? error.message : 'Face detection failed.'
        setDetections((previous) => {
          const next = new Map(previous)
          next.set(image.id, null)
          return next
        })
        setDetectionErrors((previous) => {
          const next = new Map(previous)
          next.set(image.id, details)
          return next
        })
      } finally {
        if (!isCancelled) {
          setDetectionAttempted((previous) => {
            const next = new Set(previous)
            next.add(image.id)
            return next
          })
        }

        setDetectionInProgress((previous) => {
          const next = new Set(previous)
          next.delete(image.id)
          return next
        })
      }
    }

    runDetection()

    return () => {
      isCancelled = true
    }
  }, [currentImageId, sessionState.feature, detector])

  useEffect(() => {
    const image = currentImage
    if (!image) {
      setDisplayImageSrc('')
      return
    }

    if (featureDisplayTarget.mode !== 'feature-crop' || !featureDisplayTarget.box) {
      if (activeCropUrl.current) {
        URL.revokeObjectURL(activeCropUrl.current)
        activeCropUrl.current = null
      }
      setDisplayImageSrc(image.objectUrl)
      return
    }

    let isCancelled = false
    const { box } = featureDisplayTarget

    const generateCrop = async () => {
      try {
        const croppedSrc = await cropImageToObjectUrl({
          src: image.objectUrl,
          x: box.x,
          y: box.y,
          w: box.w,
          h: box.h,
        })

        if (isCancelled) {
          URL.revokeObjectURL(croppedSrc)
          return
        }

        if (activeCropUrl.current) {
          URL.revokeObjectURL(activeCropUrl.current)
        }

        activeCropUrl.current = croppedSrc
        setDisplayImageSrc(croppedSrc)
      } catch {
        if (!isCancelled) {
          setDisplayImageSrc(image.objectUrl)
        }
      }
    }

    generateCrop()

    return () => {
      isCancelled = true
    }
  }, [currentImageId, featureDisplayTarget])

  const applyCatalogResult = useCallback(
    (result: ImageCatalogResult) => {
      releaseImageEntries(images)
      setImages(result.images)
      setFolderMeta(result.folderMeta)
      setDetections(new Map())
      setDetectionAttempted(new Set())
      setDetectionInProgress(new Set())
      setDetectionErrors(new Map())
      setDisplayImageSrc('')
      if (activeCropUrl.current) {
        URL.revokeObjectURL(activeCropUrl.current)
        activeCropUrl.current = null
      }

      setSessionState(
        initializeSession({
          durationMs: totalDurationMs,
          imageCount: result.images.length,
          feature: selectedFeature,
        }),
      )
      setStatusMessage(`Loaded ${result.images.length} image(s) from ${result.folderMeta.label}.`)
      setImageLoadError(false)
    },
    [totalDurationMs, selectedFeature, images],
  )

  const fallbackPickFolder = () => {
    folderInputRef.current?.click()
  }

  const handlePickFolder = async () => {
    setStatusMessage('')

    try {
      const result = await imageSource.pickFolder()
      applyCatalogResult(result)
      return
    } catch (error) {
      if (error instanceof DirectoryPickerUnavailableError) {
        setStatusMessage('Directory picker is not available in this browser. Using folder upload fallback.')
        fallbackPickFolder()
        return
      }

      if (error instanceof EmptyFolderError) {
        setStatusMessage('No supported images in the selected folder.')
        return
      }

      if (error instanceof Error && (error.name === 'AbortError' || error.name === 'NotAllowedError')) {
        setStatusMessage('Folder access canceled.')
        return
      }

      setStatusMessage('Unable to pick folder. Use fallback file picker if needed.')
    }
  }

  const handleFallbackPickFolder = (event: ChangeEvent<HTMLInputElement>) => {
    try {
      const result = imageSource.pickFolderFromFileInput(event.currentTarget.files)
      applyCatalogResult(result)
    } catch (error) {
      if (error instanceof EmptyFolderError) {
        setStatusMessage('No supported images selected from folder.')
      } else {
        setStatusMessage('Failed to load selected files from fallback picker.')
      }
    }

    event.currentTarget.value = ''
  }

  const handleCustomMinutesChange = (minutes: number) => {
    const clamped = Math.max(1, Math.min(120, Math.floor(minutes || 1)))
    setCustomMinutes(clamped)
    setSelectedPreset('custom')
  }

  const handleStart = () => {
    if (images.length < 1) {
      setStatusMessage('Choose a folder with supported images before starting.')
      return
    }

    setImageLoadError(false)
    setSessionState(
      startSession(
        initializeSession({
          durationMs: totalDurationMs,
          imageCount: images.length,
          feature: selectedFeature,
        }),
      ),
    )
  }

  const handleStop = () => {
    setSessionState((current) => stopSession(current))
  }

  const handleNext = () => {
    setSessionState((current) => nextImage(current))
    setImageLoadError(false)
  }

  const handlePrevious = () => {
    setSessionState((current) => previousImage(current))
    setImageLoadError(false)
  }

  const statusLine =
    sessionState.status === 'running'
      ? `Remaining: ${formatMs(sessionState.remainingMs)} · Image ${currentImage ? sessionState.currentImageIndex + 1 : 0} / ${images.length}`
      : sessionState.status === 'completed'
      ? 'Session completed'
      : 'Session ready'

  const featureStatus =
    isDetectingCurrent && sessionState.feature !== 'full'
      ? `Detecting ${sessionState.feature} for current image...`
      : featureDisplayTarget.showFallback && selectedFeature !== 'full'
      ? featureDisplayTarget.reason ?? 'Feature extraction fallback to full image.'
      : null

  return (
    <div className="app-shell">
      <AppHeader />

      <main className="app-grid">
        <section className="panel">
          <div className="panel-row">
            <button type="button" className="primary" onClick={handlePickFolder}>
              Pick Image Folder
            </button>

            <input
              ref={folderInputRef}
              type="file"
              multiple
              onChange={handleFallbackPickFolder}
              className="hidden-input"
            />
          </div>

          <FeaturePanel
            selectedFeature={selectedFeature}
            onFeatureChange={setSelectedFeature}
            disabled={isSessionRunning}
          />

          <TimerButtonPanel
            selectedPreset={selectedPreset}
            customMinutes={customMinutes}
            onPresetChange={setSelectedPreset}
            onCustomMinutesChange={handleCustomMinutesChange}
          />

          <div className="controls">
            <button
              type="button"
              className="primary"
              onClick={handleStart}
              disabled={images.length < 1 || sessionState.status === 'running'}
            >
              Start
            </button>

            <button type="button" onClick={handlePrevious} disabled={sessionState.status !== 'running'}>
              Previous image
            </button>
            <button type="button" onClick={handleNext} disabled={sessionState.status !== 'running'}>
              Next image
            </button>

            <button type="button" onClick={handleStop} disabled={sessionState.status !== 'running'}>
              Stop
            </button>
          </div>

          <p className="status-line">{statusLine}</p>
          {featureStatus ? <p className="status-line">{featureStatus}</p> : null}

          <ErrorBanner message={statusMessage} />

          {sessionState.status === 'idle' ? (
            <div className="meta-block">
              <p>Feature: {FEATURE_LABELS[sessionState.feature]}</p>
              <p>Folder: {folderMeta?.label ?? 'Not selected'}</p>
              <p>Images: {images.length}</p>
            </div>
          ) : null}

          {sessionState.status === 'running' && folderMeta ? <p className="folder-hint">Source: {folderMeta.label}</p> : null}

          {sessionState.status === 'completed' ? (
            <div className="summary-card">
              <h2>Session Summary</h2>
              <p>
                Completed: <strong>{summary.completed}</strong>
              </p>
              <p>
                Skipped: <strong>{summary.skipped}</strong>
              </p>
              <p>
                Elapsed: <strong>{formatMs(summary.elapsedMs)}</strong>
              </p>
              <button type="button" className="primary" onClick={handleStart}>
                Start again
              </button>
            </div>
          ) : null}
        </section>

        <section className="panel image-stage" aria-live="polite">
          <div className="image-wrap">
            {displayImageSrc ? (
              <img
                key={currentImage?.id ?? 'empty'}
                src={displayImageSrc}
                alt={currentImage?.name ?? 'No image'}
                onError={() => setImageLoadError(true)}
                onLoad={() => setImageLoadError(false)}
              />
            ) : (
              <div className="image-empty">
                <p>No image available</p>
              </div>
            )}

            {imageLoadError ? (
              <p className="error-banner image-error">Could not display this image. Try Next.</p>
            ) : null}

            {currentImage ? (
              <div className="image-caption">
                <p>{currentImage.name}</p>
                <small>{formatBytes(currentImage.size)}</small>
              </div>
            ) : null}
          </div>
        </section>
      </main>
    </div>
  )
}
