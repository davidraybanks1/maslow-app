import { describe, it, expect } from 'vitest'
import { cleanOverlay, clampRect, rectBetween, overlayText, overlayUpdate, stepSize, hasOverlay, MAX_TEXTS, MAX_MARKS, MAX_TEXT_LENGTH } from '../../src/lib/overlay'
import { capturePayload } from '../../src/lib/capture'
import { scrollChanges, applyChanges } from '../../src/lib/scroll'

describe('overlay: what is stored', () => {
  it('keeps a text and a mark as given, positions as fractions', () => {
    const o = cleanOverlay({
      texts: [{ text: 'slower is not\nbehind.', style: 'headline', size: 'l', color: 'white', x: 0.06, y: 0.62 }],
      marks: [{ type: 'spotlight', color: 'red', rect: { x: 0.1, y: 0.3, w: 0.8, h: 0.2 } }],
    })
    expect(o).toEqual({
      texts: [{ text: 'slower is not\nbehind.', style: 'headline', size: 'l', color: 'white', x: 0.06, y: 0.62 }],
      marks: [{ type: 'spotlight', color: 'red', rect: { x: 0.1, y: 0.3, w: 0.8, h: 0.2 } }],
    })
    // and it survives a round trip through JSON, as it does through the database
    expect(cleanOverlay(JSON.parse(JSON.stringify(o)))).toEqual(o)
  })
  it('clamps positions to 0..1 and cuts a rect to fit the image', () => {
    const o = cleanOverlay({ texts: [{ text: 'x', x: -3, y: 7 }], marks: [{ type: 'box', rect: { x: 0.9, y: -0.2, w: 0.5, h: 2 } }] })
    expect(o.texts[0]).toMatchObject({ x: 0, y: 1 })
    expect(o.marks[0].rect).toEqual({ x: 0.9, y: 0, w: 0.1, h: 1 })
    expect(clampRect({ x: 'a', y: null, w: NaN, h: -1 })).toEqual({ x: 0, y: 0, w: 0, h: 0 })
  })
  it('caps the number of texts and marks, and a text\'s length', () => {
    const o = cleanOverlay({
      texts: Array.from({ length: 20 }, (_, i) => ({ text: `t${i}` })),
      marks: Array.from({ length: 50 }, () => ({ type: 'marker', rect: { x: 0, y: 0, w: 0.5, h: 0.1 } })),
    })
    expect(o.texts).toHaveLength(MAX_TEXTS)
    expect(o.marks).toHaveLength(MAX_MARKS)
    expect(cleanOverlay({ texts: [{ text: 'a'.repeat(900) }] }).texts[0].text).toHaveLength(MAX_TEXT_LENGTH)
  })
  it('drops empty texts, unknown styles, slips and junk; nothing left is null', () => {
    const o = cleanOverlay({
      texts: [{ text: '   ' }, { text: 'ok', style: 'comic', size: 'xl', color: 'green' }, null, 5],
      marks: [{ type: 'laser', rect: { x: 0, y: 0, w: 1, h: 1 } }, { type: 'marker', rect: { x: 0, y: 0, w: 0.001, h: 0.5 } }, { type: 'underline', color: 'blue', rect: { x: 0.1, y: 0.5, w: 0.4, h: 0 } }],
    })
    expect(o.texts).toEqual([{ text: 'ok', style: 'headline', size: 'm', color: 'white', x: 0, y: 0 }])
    expect(o.marks).toEqual([{ type: 'underline', color: 'red', rect: { x: 0.1, y: 0.5, w: 0.4, h: 0 } }])
    expect(cleanOverlay({ texts: [], marks: [] })).toBeNull()
    expect(cleanOverlay('nope')).toBeNull()
    expect(hasOverlay(null)).toBe(false)
  })
})

describe('overlay: helpers', () => {
  it('a drag either way makes the same rect', () => {
    expect(rectBetween({ x: 0.8, y: 0.6 }, { x: 0.2, y: 0.4 })).toEqual({ x: 0.2, y: 0.4, w: 0.6, h: 0.2 })
    expect(rectBetween({ x: -1, y: 0.5 }, { x: 2, y: 0.5 })).toEqual({ x: 0, y: 0.5, w: 1, h: 0 })
  })
  it('the overlay\'s words make the alt text', () => {
    expect(overlayText({ texts: [{ text: 'this is the part\ni needed.' }, { text: 'mine' }] })).toBe('this is the part i needed. · mine')
    expect(overlayText(null)).toBe('')
  })
  it('sizes step and stop at the ends', () => {
    expect(stepSize('m', 1)).toBe('l')
    expect(stepSize('l', 1)).toBe('l')
    expect(stepSize('s', -1)).toBe('s')
  })
})

describe('saving an edit never touches the image', () => {
  it('an overlay edit writes only overlay', () => {
    const u = overlayUpdate({ texts: [{ text: 'x' }], image_url: 'https://evil.example/x.png' })
    expect(Object.keys(u)).toEqual(['overlay'])
    expect(u.overlay).not.toHaveProperty('image_url')
    expect(overlayUpdate({})).toEqual({ overlay: null })
  })
  it('a photo saved with an overlay keeps its original image_url', () => {
    const IMG = 'https://x.supabase.co/storage/v1/object/public/note-images/u/1.jpg'
    const row = capturePayload({ kind: 'photo', imageUrl: IMG, overlay: { texts: [{ text: 'slower is not behind.', x: 2 }] } })
    expect(row.image_url).toBe(IMG)
    expect(row.overlay.texts[0]).toMatchObject({ text: 'slower is not behind.', x: 1 })
  })
  it('an edit from the detail view changes the overlay, not the picture', () => {
    const row = { id: 'x', entry: '', image_url: 'https://x/1.jpg', overlay: null, kind: 'photo' }
    const c = scrollChanges(row, { text: '', overlay: { marks: [{ type: 'box', rect: { x: 0.1, y: 0.1, w: 0.3, h: 0.2 } }] } })
    expect(Object.keys(c)).toEqual(['overlay'])
    const next = applyChanges(row, c)
    expect(next.image_url).toBe('https://x/1.jpg')
    expect(next.overlay.marks[0].type).toBe('box')
    // the same overlay again is no change at all
    expect(scrollChanges(next, { overlay: next.overlay })).toEqual({})
  })
})
