import { TimerPreset } from './session'
import { FolderMeta } from './imageCatalog'
import type { FeatureKind } from './featureExtraction'

const STORAGE_KEY = 'facial-feature-study-app-settings-v1'

export interface AppSettings {
  selectedPreset: TimerPreset
  customMinutes: number
  selectedFeature: FeatureKind
  lastFolderMeta?: FolderMeta | null
}

const defaultSettings: AppSettings = {
  selectedPreset: '2',
  customMinutes: 2,
  selectedFeature: 'full',
  lastFolderMeta: null,
}

export function loadAppSettings(): AppSettings {
  if (typeof window === 'undefined') {
    return defaultSettings
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return defaultSettings
    }

    const parsed = JSON.parse(raw) as Partial<AppSettings>
    const preset = parsed.selectedPreset
    const validPresets: TimerPreset[] = ['2', '5', '10', 'custom']
    const feature = parsed.selectedFeature
    const validFeatures: FeatureKind[] = ['full', 'eyes', 'nose', 'mouth', 'ears']

    if (!preset || !validPresets.includes(preset)) {
      return defaultSettings
    }

    return {
      selectedPreset: preset,
      customMinutes: Number.isFinite(parsed.customMinutes) ? Math.max(1, Math.floor(parsed.customMinutes)) : defaultSettings.customMinutes,
      selectedFeature: feature && validFeatures.includes(feature) ? feature : defaultSettings.selectedFeature,
      lastFolderMeta: parsed.lastFolderMeta ?? null,
    }
  } catch {
    return defaultSettings
  }
}

export function saveAppSettings(settings: AppSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // Intentionally ignore storage write failures.
  }
}
