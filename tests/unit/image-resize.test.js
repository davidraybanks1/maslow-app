import { describe, it, expect, vi, afterEach } from 'vitest'
import { fitWithin, canShrink, shrinkImage, MAX_SIDE } from '../../src/lib/imageResize'

// jsdom draws nothing: stand in for the decoder and the canvas, and note what
// the canvas was asked to do
function fakeCanvas({ width, height, out = 'redrawn' } = {}) {
  const calls = { filled: false, drawn: null, type: null, quality: undefined, size: null }
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width, height, close: () => {} })))
  const real = document.createElement.bind(document)
  vi.spyOn(document, 'createElement').mockImplementation(tag => {
    if (tag !== 'canvas') return real(tag)
    const canvas = {
      width: 0, height: 0,
      getContext: () => ({
        fillStyle: '',
        fillRect: () => { calls.filled = true },
        drawImage: (_b, _x, _y, w, h) => { calls.drawn = [w, h] },
      }),
      toBlob: (cb, type, quality) => {
        calls.type = type; calls.quality = quality; calls.size = [canvas.width, canvas.height]
        cb(out == null ? null : new Blob([out], { type }))
      },
    }
    return canvas
  })
  return calls
}
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('every photo is redrawn before it goes up (30a, H2)', () => {
  it('a small JPEG comes back as a new file, not the original', async () => {
    const calls = fakeCanvas({ width: 800, height: 600 })
    const original = new File(['x'], 'IMG_0001.jpeg', { type: 'image/jpeg' })
    const out = await shrinkImage(original)
    expect(out).not.toBe(original)
    expect(out).toBeInstanceOf(File)
    expect(out.type).toBe('image/jpeg')
    expect(out.name).toBe('IMG_0001.jpg')
    expect(calls.size).toEqual([800, 600]) // not scaled, only redrawn
    expect(calls.drawn).toEqual([800, 600])
    expect(calls.quality).toBe(0.85)
  })

  it('a small PNG comes back as a new PNG, its transparency kept', async () => {
    const calls = fakeCanvas({ width: 390, height: 844 })
    const original = new File(['x'], 'screenshot.png', { type: 'image/png' })
    const out = await shrinkImage(original)
    expect(out).not.toBe(original)
    expect(out.type).toBe('image/png')
    expect(out.name).toBe('screenshot.png')
    expect(calls.type).toBe('image/png')
    expect(calls.filled).toBe(false)
  })

  it('the redrawn copy is used even when it is the larger file', async () => {
    fakeCanvas({ width: 10, height: 10, out: 'a much longer body than the original had' })
    const original = new File(['x'], 'tiny.jpg', { type: 'image/jpeg' })
    const out = await shrinkImage(original)
    expect(out).not.toBe(original)
    expect(out.size).toBeGreaterThan(original.size)
  })

  it('a large photo is shrunk to 2000px and becomes a JPEG on white (a PNG too)', async () => {
    const calls = fakeCanvas({ width: 4032, height: 3024 })
    const out = await shrinkImage(new File(['x'], 'big.png', { type: 'image/png' }))
    expect(calls.size).toEqual([2000, 1500])
    expect(calls.filled).toBe(true)
    expect(out.type).toBe('image/jpeg')
    expect(out.name).toBe('big.jpg')
  })

  it('a GIF is untouched: never decoded, the same file back', async () => {
    fakeCanvas({ width: 100, height: 100 })
    const gif = new File(['x'], 'moving.gif', { type: 'image/gif' })
    expect(await shrinkImage(gif)).toBe(gif)
    expect(globalThis.createImageBitmap).not.toHaveBeenCalled()
  })

  it('a photo the browser cannot decode goes up as it is', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn(async () => { throw new Error('cannot decode') }))
    const heic = new File(['x'], 'IMG_0002.heic', { type: 'image/heic' })
    expect(await shrinkImage(heic)).toBe(heic)
  })

  it('and so does one the canvas could not encode', async () => {
    fakeCanvas({ width: 100, height: 100, out: null })
    const jpg = new File(['x'], 'a.jpg', { type: 'image/jpeg' })
    expect(await shrinkImage(jpg)).toBe(jpg)
  })
})

describe('fitting a photo within 2000px', () => {
  it('leaves a small photo alone', () => {
    expect(fitWithin(1200, 900)).toEqual({ width: 1200, height: 900, scale: 1 })
    expect(fitWithin(2000, 1500)).toEqual({ width: 2000, height: 1500, scale: 1 })
  })
  it('shrinks a landscape photo by its width', () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: 2000, height: 1500, scale: 2000 / 4032 })
  })
  it('shrinks a portrait photo by its height', () => {
    const r = fitWithin(3024, 4032)
    expect([r.width, r.height]).toEqual([1500, 2000])
  })
  it('keeps a very tall screenshot in proportion, never below 1px', () => {
    expect(fitWithin(1170, 25000)).toMatchObject({ width: 94, height: 2000 })
    expect(fitWithin(10, 90000)).toMatchObject({ width: 1, height: 2000 })
  })
  it('a square, and odd sizes, round to whole pixels', () => {
    expect(fitWithin(3001, 3001)).toMatchObject({ width: 2000, height: 2000 })
    expect(fitWithin(2001, 1001)).toMatchObject({ width: 2000, height: 1000 })
  })
  it('a missing size is left alone', () => {
    expect(fitWithin(0, 0)).toEqual({ width: 0, height: 0, scale: 1 })
    expect(MAX_SIDE).toBe(2000)
  })
  it('only redraws photos the browser can (not gifs)', () => {
    expect(canShrink({ type: 'image/jpeg' })).toBe(true)
    expect(canShrink({ type: 'image/png' })).toBe(true)
    expect(canShrink({ type: 'image/gif' })).toBe(false)
    expect(canShrink(null)).toBe(false)
  })
})
