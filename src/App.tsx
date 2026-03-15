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
  startSession,
  stopSession,
  tickSession,
  toSummary,
  type SessionState,
} from './domain/session'
import { FEATURE_OPTIONS, resolveDisplayTarget } from './domain/featureExtraction'
import type { FeatureDisplayTarget } from './domain/featureExtraction'
import { AppSettings, loadAppSettings, saveAppSettings } from './domain/storage'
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
}: {
  selectedFeature: FeatureKind
  onFeatureChange: (feature: FeatureKind) => void
}) {
  return (
    <div className="timer-panel">
      <div className="timer-presets" role="group" aria-label="Feature selection">
        {FEATURE_OPTIONS.map((feature) => (
          <button
            key={feature}
            className={selectedFeature === feature ? 'active' : ''}
            onClick={() => onFeatureChange(feature)}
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
  const folderInputRef = useRef<HTMLInputElement | null>(null)

  const settings: AppSettings = useMemo(() => loadAppSettings(), [])

  const [selectedPreset, setSelectedPreset] = useState<TimerPreset>(settings.selectedPreset)
  const [customMinutes, setCustomMinutes] = useState<number>(settings.customMinutes)
  const [selectedFeature, setSelectedFeature] = useState<FeatureKind>(settings.selectedFeature ?? 'full')
  const [images, setImages] = useState<ImageEntry[]>([])
  const [folderMeta, setFolderMeta] = useState<FolderMeta | null>(settings.lastFolderMeta ?? null)
  const [statusMessage, setStatusMessage] = useState('No folder selected. Use the button above to pick one.')
  const [sessionState, setSessionState] = useState<SessionState>(() =>
    initializeSession({
      durationMs: resolveDurationMs(settings.selectedPreset, settings.customMinutes),
      imageCount: 0,
      feature: settings.selectedFeature ?? 'full',
    }),
  )
  const [imageLoadError, setImageLoadError] = useState(false)

  const totalDurationMs = useMemo(
    () => resolveDurationMs(selectedPreset, customMinutes),
    [selectedPreset, customMinutes],
  )
  const featureDisplayTarget: FeatureDisplayTarget = resolveDisplayTarget(sessionState.feature, null)

  const currentImage = images[sessionState.currentImageIndex] ?? null
  const summary = toSummary(sessionState)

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
    }
  }, [images])

  const applyCatalogResult = useCallback(
    (result: ImageCatalogResult) => {
      setImages(result.images)

      setFolderMeta(result.folderMeta)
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
    [totalDurationMs, selectedFeature],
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
    setSessionState(startSession(initializeSession({
      durationMs: totalDurationMs,
      imageCount: images.length,
      feature: selectedFeature,
    })))
  }

  const handleStop = () => {
    setSessionState((current) => stopSession(current))
  }

  const handleNext = () => {
    setSessionState((current) => nextImage(current))
    setImageLoadError(false)
  }

  const statusLine =
    sessionState.status === 'running'
      ? `Remaining: ${formatMs(sessionState.remainingMs)} · Image ${currentImage ? sessionState.currentImageIndex + 1 : 0} / ${images.length}`
      : sessionState.status === 'completed'
      ? 'Session completed'
      : 'Session ready'

  const featureSubtitle =
    featureDisplayTarget.showFallback && sessionState.feature !== 'full'
      ? 'Using full-image fallback until feature extractor is implemented.'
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

          <FeaturePanel selectedFeature={selectedFeature} onFeatureChange={setSelectedFeature} />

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

            <button type="button" onClick={handleNext} disabled={sessionState.status !== 'running'}>
              Next image
            </button>

            <button type="button" onClick={handleStop} disabled={sessionState.status !== 'running'}>
              Stop
            </button>
          </div>

          <p className="status-line">{statusLine}</p>
          {featureSubtitle ? <p className="status-line">{featureSubtitle}</p> : null}

          <ErrorBanner message={statusMessage} />

          {sessionState.status === 'idle' ? (
            <div className="meta-block">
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
            {currentImage ? (
              <img
                key={currentImage.id}
                src={currentImage.objectUrl}
                alt={currentImage.name}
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
