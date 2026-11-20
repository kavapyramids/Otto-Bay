/** Photos are shrunk in the browser before upload: about 1600px on the long edge, JPEG at 0.8 (Phase 6). */
const LONG_EDGE = 1600
const QUALITY = 0.8

export function fitWithin(width: number, height: number, max = LONG_EDGE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height))
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

/**
 * Resizes and re-encodes a camera or gallery photo. Drawing it onto a canvas keeps only the pixels, so the
 * location and other EXIF data are left behind; createImageBitmap turns it the right way up first.
 */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const { width, height } = fitWithin(bitmap.width, bitmap.height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("That photo couldn't be read. Try another."))), 'image/jpeg', QUALITY),
  )
}
