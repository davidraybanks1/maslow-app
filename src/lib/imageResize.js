// Redraw a photo on the device before it is uploaded: longest side at most
// 2000px, JPEG at about 0.85. Every photo the browser can draw is redrawn,
// whatever its size, because the redrawn copy carries no EXIF and no location;
// the copy is used even when it is the larger file. (A PNG that needs no
// shrinking stays a PNG, so a screenshot's text is not smudged.) Only a GIF, or
// a file the browser cannot decode (a HEIC on a desktop browser, say), goes up
// as it is. The original on the device is never touched. The 5 MB cap in
// uploadNoteImage stays as the safety net.

export const MAX_SIDE = 2000
export const JPEG_QUALITY = 0.85

// The size to draw at so the longest side is at most max, keeping the shape.
// { width, height, scale }; scale 1 means "leave it as it is".
export function fitWithin(width, height, max = MAX_SIDE) {
  const w = Math.max(0, Math.round(width || 0))
  const h = Math.max(0, Math.round(height || 0))
  const longest = Math.max(w, h)
  if (!longest || longest <= max) return { width: w, height: h, scale: 1 }
  const scale = max / longest
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
    scale,
  }
}

// Only photos the browser can redraw; an animated GIF would lose its motion.
export function canShrink(file) {
  return !!file && /^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type || '')
}

export async function shrinkImage(file, { max = MAX_SIDE, quality = JPEG_QUALITY } = {}) {
  if (!canShrink(file) || typeof createImageBitmap !== 'function' || typeof document === 'undefined') return file
  let bitmap
  try { bitmap = await createImageBitmap(file) } catch { return file }
  try {
    const { width, height, scale } = fitWithin(bitmap.width, bitmap.height, max)
    if (!width || !height) return file
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    // a PNG that needs no shrinking is redrawn as a PNG (lossless, its
    // transparency kept); everything else becomes a JPEG
    const asPng = scale === 1 && /^image\/png$/i.test(file.type || '')
    if (!asPng) {
      // a screenshot's transparent edges come out white, not black
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, width, height)
    }
    ctx.drawImage(bitmap, 0, 0, width, height)
    const type = asPng ? 'image/png' : 'image/jpeg'
    const blob = await new Promise(res => canvas.toBlob(res, type, asPng ? undefined : quality))
    if (!blob) return file
    // the redrawn copy always replaces the original, even when it is larger:
    // the original is the one that still carries EXIF and location
    const name = (file.name || 'photo').replace(/\.[^.]+$/, '') + (asPng ? '.png' : '.jpg')
    return new File([blob], name, { type, lastModified: Date.now() })
  } finally {
    bitmap.close?.()
  }
}

// A picture's size in pixels ({ width, height }), or null when it can't be read.
// Used to keep a photo's own proportions on Today's scroll.
export async function imageSize(file) {
  if (!file || typeof createImageBitmap !== 'function') return null
  try {
    const bitmap = await createImageBitmap(file)
    const size = { width: bitmap.width, height: bitmap.height }
    bitmap.close?.()
    return size.width > 0 && size.height > 0 ? size : null
  } catch { return null }
}
