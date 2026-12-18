import { describe, it, expect } from 'vitest'
import { fitWithin, canShrink, MAX_SIDE } from '../../src/lib/imageResize'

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
