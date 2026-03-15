export type SupportedImageExtension = 'jpg' | 'jpeg' | 'png' | 'webp' | 'heic'

export interface ImageEntry {
  id: string
  name: string
  file: File
  size: number
  type: string
  objectUrl: string
  relativePath?: string
}

export interface FolderMeta {
  label: string
  fileCount: number
  pickedAt: string
  source: 'directory-picker' | 'file-picker'
}

export interface ImageCatalogResult {
  images: ImageEntry[]
  folderMeta: FolderMeta
}

export interface ImageSource {
  pickFolder(): Promise<ImageCatalogResult>
  pickFolderFromFileInput(files: FileList | null): ImageCatalogResult
}

const SUPPORTED_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'heic'] as const

export class DirectoryPickerUnavailableError extends Error {
  constructor(message = 'Directory picker API is not available in this browser.') {
    super(message)
    this.name = 'DirectoryPickerUnavailableError'
  }
}

export class EmptyFolderError extends Error {
  constructor(message = 'No supported images found in selected folder.') {
    super(message)
    this.name = 'EmptyFolderError'
  }
}

function buildImageId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }

  return `${Date.now()}-${Math.random().toString(16).slice(2)}-${Math.random().toString(16).slice(2)}`
}

export function isSupportedImageFile(file: File): boolean {
  const name = file.name.toLowerCase()
  const hasSupportedExtension = SUPPORTED_EXTENSIONS.some((ext) =>
    name.endsWith(`.${ext}`),
  )

  const mime = file.type.toLowerCase()
  const hasSupportedType = mime.startsWith('image/')

  return hasSupportedExtension || hasSupportedType
}

export function createImageEntry(file: File, relativePath?: string): ImageEntry {
  return {
    id: `${buildImageId()}-${file.name}`,
    name: file.name,
    file,
    size: file.size,
    type: file.type,
    objectUrl: URL.createObjectURL(file),
    relativePath,
  }
}

export function releaseImageEntries(images: ImageEntry[]) {
  images.forEach((entry) => URL.revokeObjectURL(entry.objectUrl))
}

async function collectImageEntriesFromDirectory(
  directory: FileSystemDirectoryHandle,
  relativePath = '',
): Promise<ImageEntry[]> {
  const entries: ImageEntry[] = []

  for await (const handle of directory.values()) {
    if (handle.kind === 'file') {
      const file = await handle.getFile()
      if (!isSupportedImageFile(file)) {
        continue
      }

      const path = relativePath ? `${relativePath}/${handle.name}` : handle.name
      entries.push(createImageEntry(file, path))
      continue
    }

    if (handle.kind === 'directory') {
      const nestedPath = relativePath ? `${relativePath}/${handle.name}` : handle.name
      const nested = await collectImageEntriesFromDirectory(handle, nestedPath)
      entries.push(...nested)
    }
  }

  return entries
}

export class WebImageSource implements ImageSource {
  /**
   * TODO: Electron migration point - this method maps to directory picker.
   * Electron can implement the same interface with IPC + fs scanning.
   */
  async pickFolder(): Promise<ImageCatalogResult> {
    if (!('showDirectoryPicker' in window)) {
      throw new DirectoryPickerUnavailableError()
    }

    const directory = await window.showDirectoryPicker({
      mode: 'read',
      startIn: 'pictures',
    })

    const files = await collectImageEntriesFromDirectory(directory)

    if (files.length === 0) {
      throw new EmptyFolderError()
    }

    return {
      images: files,
      folderMeta: {
        label: directory.name,
        fileCount: files.length,
        pickedAt: new Date().toISOString(),
        source: 'directory-picker',
      },
    }
  }

  pickFolderFromFileInput(files: FileList | null): ImageCatalogResult {
    const incomingFiles = Array.from(files ?? [])
    const images = incomingFiles
      .filter((file) => isSupportedImageFile(file))
      .map((file) => createImageEntry(file))

    if (images.length === 0) {
      throw new EmptyFolderError()
    }

    const samplePath =
      images[0].relativePath || incomingFiles[0]?.webkitRelativePath || images[0].name
    const folderLabel = samplePath.split('/')[0] ?? 'Selected folder'

    return {
      images,
      folderMeta: {
        label: folderLabel,
        fileCount: images.length,
        pickedAt: new Date().toISOString(),
        source: 'file-picker',
      },
    }
  }
}
