import type { FeatureKind } from './featureExtraction'

export type { FeatureKind } from './featureExtraction'

export type TimerPreset = '2' | '5' | '10' | 'custom'

export type SessionStatus = 'idle' | 'running' | 'completed'

export interface SessionConfig {
  durationMs: number
  imageCount: number
  feature: FeatureKind
}

export interface SessionState {
  status: SessionStatus
  durationMs: number
  remainingMs: number
  imageCount: number
  currentImageIndex: number
  completedCount: number
  skippedCount: number
  elapsedMs: number
  startedAt: number | null
  lastTickAt: number | null
  endedAt: number | null
  feature: FeatureKind
}

export interface SessionSummary {
  completed: number
  skipped: number
  elapsedMs: number
}

export function calculateSessionDurationMs(
  selectedPreset: TimerPreset,
  customMinutes: number,
): number {
  if (selectedPreset === 'custom') {
    const clamped = Math.max(1, Math.floor(customMinutes))
    return clamped * 60 * 1000
  }

  return Number.parseInt(selectedPreset, 10) * 60 * 1000
}

export function initializeSession(config: SessionConfig): SessionState {
  return {
    status: 'idle',
    durationMs: config.durationMs,
    remainingMs: config.durationMs,
    imageCount: config.imageCount,
    currentImageIndex: 0,
    completedCount: 0,
    skippedCount: 0,
    elapsedMs: 0,
    startedAt: null,
    lastTickAt: null,
    endedAt: null,
    feature: config.feature,
  }
}

export function startSession(state: SessionState): SessionState {
  if (state.status === 'running' || state.imageCount < 1) {
    return state
  }

  const now = Date.now()

  return {
    ...state,
    status: 'running',
    remainingMs: state.durationMs,
    elapsedMs: 0,
    currentImageIndex: 0,
    completedCount: 0,
    skippedCount: 0,
    startedAt: now,
    lastTickAt: now,
    endedAt: null,
  }
}

export function stopSession(state: SessionState): SessionState {
  if (state.status !== 'running' || state.startedAt === null) {
    return state
  }

  const now = Date.now()
  const safeElapsed = Math.min(state.elapsedMs + Math.max(0, now - state.lastTickAt!), state.durationMs)

  return {
    ...state,
    status: 'completed',
    elapsedMs: safeElapsed,
    remainingMs: Math.max(state.durationMs - safeElapsed, 0),
    lastTickAt: now,
    endedAt: now,
  }
}

export function tickSession(state: SessionState, now = Date.now()): SessionState {
  if (state.status !== 'running' || state.startedAt === null || state.lastTickAt === null) {
    return state
  }

  const delta = now - state.lastTickAt
  const elapsed = Math.min(state.elapsedMs + Math.max(0, delta), state.durationMs)
  const remaining = Math.max(state.durationMs - elapsed, 0)
  const isCompleted = remaining <= 0

  return {
    ...state,
    elapsedMs: elapsed,
    remainingMs: remaining,
    lastTickAt: now,
    status: isCompleted ? 'completed' : 'running',
    endedAt: isCompleted ? now : null,
  }
}

export function nextImage(state: SessionState, didSkip = false): SessionState {
  if (state.status !== 'running' || state.imageCount < 1) {
    return state
  }

  return {
    ...state,
    currentImageIndex: (state.currentImageIndex + 1) % state.imageCount,
    completedCount: state.completedCount + (didSkip ? 0 : 1),
    skippedCount: state.skippedCount + (didSkip ? 1 : 0),
  }
}

export function previousImage(state: SessionState): SessionState {
  if (state.status !== 'running' || state.imageCount < 1) {
    return state
  }

  const previousIndex =
    state.currentImageIndex - 1 < 0 ? state.imageCount - 1 : state.currentImageIndex - 1

  return {
    ...state,
    currentImageIndex: previousIndex,
  }
}

export function toSummary(state: SessionState): SessionSummary {
  return {
    completed: state.completedCount,
    skipped: state.skippedCount,
    elapsedMs: state.elapsedMs,
  }
}
