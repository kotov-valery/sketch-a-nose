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
  imageOrder: number[]
  deckIndex: number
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

function createImageOrder(imageCount: number): number[] {
  const order = Array.from({ length: imageCount }, (_, index) => index)

  for (let index = order.length - 1; index > 0; index -= 1) {
    const swapWith = Math.floor(Math.random() * (index + 1))
    const value = order[index]
    order[index] = order[swapWith]
    order[swapWith] = value
  }

  return order
}

function safeImageOrder(state: SessionState): number[] {
  if (state.imageOrder.length === state.imageCount) {
    return state.imageOrder
  }

  return Array.from({ length: state.imageCount }, (_, index) => index)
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
    imageOrder: Array.from({ length: config.imageCount }, (_, index) => index),
    deckIndex: 0,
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
  const imageOrder = createImageOrder(state.imageCount)
  const currentImageIndex = imageOrder[0] ?? 0

  return {
    ...state,
    status: 'running',
    remainingMs: state.durationMs,
    elapsedMs: 0,
    imageOrder,
    deckIndex: 0,
    completedCount: 0,
    skippedCount: 0,
    currentImageIndex,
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

function completeSession(state: SessionState, now = Date.now()): SessionState {
  return {
    ...state,
    status: 'completed',
    remainingMs: 0,
    lastTickAt: now,
    endedAt: now,
  }
}

export function tickSession(state: SessionState, now = Date.now()): SessionState {
  if (state.status !== 'running' || state.startedAt === null || state.lastTickAt === null) {
    return state
  }

  const delta = now - state.lastTickAt
  const safeDelta = Math.max(0, delta)
  const imageElapsed = Math.min(safeDelta, state.remainingMs)
  const nextElapsed = state.elapsedMs + imageElapsed
  const nextRemaining = state.remainingMs - imageElapsed

  if (nextRemaining > 0) {
    return {
      ...state,
      elapsedMs: nextElapsed,
      remainingMs: nextRemaining,
      lastTickAt: now,
      status: 'running',
      endedAt: null,
    }
  }

  const imageOrder = safeImageOrder(state)
  const isLastImage = state.deckIndex >= state.imageCount - 1

  if (isLastImage) {
    return {
      ...completeSession(state, now),
      elapsedMs: nextElapsed,
      completedCount: state.completedCount + 1,
    }
  }

  const deckIndex = state.deckIndex + 1
  const currentImageIndex = imageOrder[deckIndex] ?? 0

  return {
    ...state,
    elapsedMs: nextElapsed,
    remainingMs: state.durationMs,
    deckIndex,
    currentImageIndex,
    completedCount: state.completedCount + 1,
    lastTickAt: now,
    endedAt: null,
    status: 'running',
  }
}

export function nextImage(state: SessionState, didSkip = false, now = Date.now()): SessionState {
  if (state.status !== 'running' || state.imageCount < 1) {
    return state
  }

  const imageOrder = safeImageOrder(state)
  const isLastImage = state.deckIndex >= state.imageCount - 1

  if (isLastImage) {
    const nowMs = now
    const delta = state.lastTickAt === null ? 0 : Math.max(0, nowMs - state.lastTickAt)
    const imageElapsed = Math.min(delta, state.remainingMs)

    return {
      ...completeSession(state, nowMs),
      elapsedMs: state.elapsedMs + imageElapsed,
      completedCount: state.completedCount + (didSkip ? 0 : 1),
      skippedCount: state.skippedCount + (didSkip ? 1 : 0),
      remainingMs: 0,
      lastTickAt: nowMs,
    }
  }

  const deckIndex = (state.deckIndex + 1) % state.imageCount
  const currentImageIndex = imageOrder[deckIndex] ?? 0
  const nowMs = now
  const delta = state.lastTickAt === null ? 0 : Math.max(0, nowMs - state.lastTickAt)
  const imageElapsed = Math.min(delta, state.remainingMs)

  return {
    ...state,
    deckIndex,
    currentImageIndex,
    elapsedMs: state.elapsedMs + imageElapsed,
    remainingMs: state.durationMs,
    lastTickAt: nowMs,
    completedCount: state.completedCount + (didSkip ? 0 : 1),
    skippedCount: state.skippedCount + (didSkip ? 1 : 0),
  }
}

export function previousImage(state: SessionState): SessionState {
  if (state.status !== 'running' || state.imageCount < 1) {
    return state
  }

  const imageOrder = safeImageOrder(state)
  if (state.deckIndex <= 0) {
    return {
      ...state,
      remainingMs: state.durationMs,
      lastTickAt: Date.now(),
      elapsedMs: state.elapsedMs,
    }
  }

  const deckIndex = state.deckIndex - 1 < 0 ? state.imageCount - 1 : state.deckIndex - 1
  const currentImageIndex = imageOrder[deckIndex] ?? 0

  return {
    ...state,
    deckIndex,
    currentImageIndex,
    remainingMs: state.durationMs,
    lastTickAt: Date.now(),
  }
}

export function toSummary(state: SessionState): SessionSummary {
  return {
    completed: state.completedCount,
    skipped: state.skippedCount,
    elapsedMs: state.elapsedMs,
  }
}
