export interface CropSource {
  src: string
  x: number
  y: number
  w: number
  h: number
}

export async function cropImageToObjectUrl(source: CropSource): Promise<string> {
  const { src, x, y, w, h } = source

  return new Promise((resolve, reject) => {
    const image = new Image()
    image.decoding = 'async'

    image.onload = async () => {
      const safeW = Math.max(1, Math.floor(w))
      const safeH = Math.max(1, Math.floor(h))
      const safeX = Math.max(0, Math.floor(x))
      const safeY = Math.max(0, Math.floor(y))
      const maxW = Math.max(0, image.naturalWidth - safeX)
      const maxH = Math.max(0, image.naturalHeight - safeY)
      const drawW = Math.max(1, Math.min(safeW, maxW))
      const drawH = Math.max(1, Math.min(safeH, maxH))

      const canvas = document.createElement('canvas')
      canvas.width = drawW
      canvas.height = drawH

      const context = canvas.getContext('2d')
      if (!context) {
        reject(new Error('Canvas 2D context unavailable.'))
        return
      }

      context.drawImage(image, safeX, safeY, drawW, drawH, 0, 0, drawW, drawH)

      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('Failed to generate cropped image blob.'))
            return
          }
          const objectUrl = URL.createObjectURL(blob)
          resolve(objectUrl)
        },
        'image/jpeg',
        0.92,
      )
    }

    image.onerror = () => {
      reject(new Error('Unable to load image for cropping.'))
    }

    image.src = src
  })
}
