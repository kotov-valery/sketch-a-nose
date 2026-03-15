# Facial Feature Study App

A browser-first React + TypeScript + Vite app for timed facial-feature study sessions.

## Current Features

- Pick an image folder from:
  - Browser directory picker (when available)
  - Folder-style file picker fallback
- Detect supported image formats: `jpg`, `jpeg`, `png`, `webp`, `heic`
- Pick a study feature:
  - Full face
  - Eyes
  - Nose
  - Mouth
- Timed session presets:
  - `2`, `5`, `10` minutes
  - Custom minutes
- Session behavior:
  - Start / Stop
  - Next / Previous image
  - Image order is shuffled automatically at each session start
- Feature crop rendering:
  - Eyes / nose / mouth crops are generated from MediaPipe face landmarks
  - Falls back to full image if no valid feature crop is available
- Local persistence via `localStorage`
  - timer preset
  - custom minutes
  - selected feature
  - last selected folder metadata

## Tech Stack

- React 18
- TypeScript
- Vite
- MediaPipe Tasks Vision (`@mediapipe/tasks-vision`)

## Setup

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
npm run preview
```

## Project structure

- `src/App.tsx` — app shell, controls, image stage, and session flow
- `src/domain/session.ts` — session model and timer + image progression logic
- `src/domain/featureExtraction.ts` — feature types, crop mapping helpers, feature utilities
- `src/domain/mediapipeFaceDetector.ts` — face detection and feature box extraction
- `src/domain/imageCatalog.ts` — folder/file ingestion and validation
- `src/domain/crop.ts` — crop-to-`ObjectURL` helper for feature rendering
- `src/domain/storage.ts` — local settings persistence

## Notes

- This is currently a web-only MVP (no Electron dependencies yet).
- Ears support is intentionally not exposed in UI for V1.
