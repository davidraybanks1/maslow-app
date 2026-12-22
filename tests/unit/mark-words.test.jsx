import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react'

const updateScrollItem = vi.fn(() => Promise.resolve({ error: null }))
const updateNoteDeckCard = vi.fn((id, { text }) => Promise.resolve({ data: { id, text }, error: null }))
vi.mock('../../src/lib/store', () => ({
  loadCustomTags: vi.fn(() => Promise.resolve([])),
  addOwnTag: vi.fn(),
  loadRewriteFor: vi.fn(() => Promise.resolve(null)),
  updateScrollItem: (...a) => updateScrollItem(...a),
  updateNoteDeckCard: (...a) => updateNoteDeckCard(...a),
  deleteJournalEntry: vi.fn(() => Promise.resolve({ error: null })),
  signedNoteImageUrl: vi.fn(() => Promise.resolve(null)),
}))

const W = await import('../../src/lib/wordsStyle')
const { capturePayload } = await import('../../src/lib/capture')
const { scrollChanges, applyChanges } = await import('../../src/lib/scroll')
const { tileMarks } = await import('../../src/lib/todayBloom')
const { Tile } = await import('../../src/components/bloom/index.jsx')
const { default: MarkWords } = await import('../../src/components/bloom/MarkWords')
const { default: KeptOpen, NoteOpen } = await import('../../src/screens/today/KeptOpen')

afterEach(() => { cleanup(); updateScrollItem.mockClear(); updateNoteDeckCard.mockClear() })

const TEXT = 'Everything you want is on the other side of discomfort.'
const at = (text, words) => { const i = text.indexOf(words); return { s: i, e: i + words.length } }

describe('choosing words', () => {
  it('splits the words and runs a selection from the first word to the last, either way', () => {
    const words = W.wordSpans('  one two\nthree. ')
    expect(words).toEqual([{ s: 2, e: 5 }, { s: 6, e: 9 }, { s: 10, e: 16 }])
    expect(W.wordRange(words, 0, 2)).toEqual({ s: 2, e: 16 })
    expect(W.wordRange(words, 2, 0)).toEqual({ s: 2, e: 16 })
    expect(W.wordRange(words, 1, 1)).toEqual({ s: 6, e: 9 })
    expect(W.wordRange([], 0, 0)).toBeNull()
    expect(W.wordsIn(words, { s: 6, e: 16 })).toEqual([1, 2])
  })
})

describe('marks on the words', () => {
  const words = W.wordSpans(TEXT)
  const other = W.wordRange(words, 5, 7) // "the other side"

  it('marks a range with the words it covers', () => {
    const m = W.applyMark(TEXT, [], other, 'underline')
    expect(m).toEqual([{ ...at(TEXT, 'the other side'), k: 'underline', t: 'the other side' }])
  })
  it('one mark per range: a new mark over an old one replaces it', () => {
    let m = W.applyMark(TEXT, [], other, 'underline')
    m = W.applyMark(TEXT, m, W.wordRange(words, 7, 8), 'marker') // "side of" overlaps
    expect(m).toEqual([{ ...at(TEXT, 'side of'), k: 'marker', t: 'side of' }])
    m = W.applyMark(TEXT, m, W.wordRange(words, 0, 0), 'box')
    expect(m.map(x => x.t)).toEqual(['Everything', 'side of'])
  })
  it('clear takes off the marks a selection touches', () => {
    let m = W.applyMark(TEXT, [], W.wordRange(words, 0, 0), 'box')
    m = W.applyMark(TEXT, m, other, 'marker')
    expect(W.clearMarks(TEXT, m, W.wordRange(words, 7, 7)).map(x => x.t)).toEqual(['Everything'])
  })
  it('skips a mark whose words were edited since, and stores none then', () => {
    const m = [{ ...at(TEXT, 'discomfort.'), k: 'box', t: 'discomfort.' }, { s: 0, e: 4, k: 'marker', t: 'Nope' }, { s: 0, e: 3, k: 'red', t: 'Eve' }]
    expect(W.validMarks(TEXT, m).map(x => x.t)).toEqual(['discomfort.'])
    expect(W.markSegments(TEXT, m)).toEqual([{ t: 'Everything you want is on the other side of ', k: null }, { t: 'discomfort.', k: 'box' }])
    expect(W.storedMarks('Everything changed.', m)).toBeNull()
  })
  it('moves marks onto the words as saved (trimmed)', () => {
    const raw = '\n  take up space.'
    const m = [{ ...at(raw, 'space.'), k: 'marker', t: 'space.' }]
    expect(W.marksForTrimmed(raw, m)).toEqual([{ s: 8, e: 14, k: 'marker', t: 'space.' }])
    expect(capturePayload({ kind: 'entry', text: raw, marks: m })).toEqual({ entry: 'take up space.', kind: 'entry', marks: [{ s: 8, e: 14, k: 'marker', t: 'space.' }] })
    expect(capturePayload({ kind: 'entry', text: raw, marks: [] })).toEqual({ entry: 'take up space.', kind: 'entry' })
    expect(tileMarks({ entry: raw, marks: m })).toEqual([{ s: 8, e: 14, k: 'marker', t: 'space.' }])
    expect(tileMarks({ kind: 'photo', image_url: 'x', entry: raw, marks: m })).toBeUndefined()
  })
})

describe('marks drawn on a tile', () => {
  it('draws each kind in the app’s own mark style, and skips a stale one', () => {
    const marks = [
      { ...at(TEXT, 'Everything'), k: 'marker', t: 'Everything' },
      { ...at(TEXT, 'the other side'), k: 'underline', t: 'the other side' },
      { ...at(TEXT, 'discomfort.'), k: 'box', t: 'discomfort.' },
      { s: 0, e: 3, k: 'box', t: 'xyz' },
    ]
    const { container } = render(<Tile kind="entry" text={TEXT} marks={marks} bare />)
    const drawn = [...container.querySelectorAll('[data-mark]')]
    expect(drawn.map(el => [el.dataset.mark, el.textContent])).toEqual([['marker', 'Everything'], ['underline', 'the other side'], ['box', 'discomfort.']])
    expect(drawn[0].className).toMatch(/markMarker/)
    expect(drawn[1].className).toMatch(/markUnderline/)
    expect(drawn[2].className).toMatch(/markBox/)
    expect(container.textContent).toBe(TEXT)
  })
  it('a note and a quote take their marks too', () => {
    const m = [{ ...at('Take up space.', 'space.'), k: 'marker', t: 'space.' }]
    const note = render(<Tile kind="note" text="Take up space." marks={m} field="pink" bare />).container
    expect(note.querySelector('[data-mark="marker"]').textContent).toBe('space.')
    cleanup()
    const quote = render(<Tile kind="quote" text="Take up space." marks={m} bare dark />).container
    expect(quote.textContent).toBe('“Take up space.”')
    expect(quote.querySelector('[data-mark]').textContent).toBe('space.')
  })
})

describe('the mark words screen', () => {
  const word = (i) => document.querySelector(`[data-w="${i}"]`)
  const tap = el => { fireEvent.pointerDown(el, { pointerId: 1, button: 0, pointerType: 'touch' }); fireEvent.pointerUp(el, { pointerId: 1 }) }

  it('a tap chooses a word; the bar marks it; done hands the marks back', () => {
    const onDone = vi.fn()
    render(<MarkWords text={TEXT} marks={[]} bg="pink" onDone={onDone} />)
    expect(screen.getByRole('heading', { name: 'mark words' })).toBeTruthy()
    expect(screen.getByText('drag across words, then choose a mark')).toBeTruthy()
    expect(screen.queryByRole('toolbar')).toBeNull()
    tap(word(9))
    const bar = screen.getByRole('toolbar')
    expect(within(bar).getAllByRole('button').map(b => b.getAttribute('aria-label'))).toEqual(['marker', 'underline', 'box', 'clear'])
    expect(within(bar).getAllByRole('button').every(b => b.textContent === 'ab')).toBe(true)
    fireEvent.click(within(bar).getByRole('button', { name: 'box' }))
    fireEvent.click(screen.getByRole('button', { name: 'done' }))
    expect(onDone).toHaveBeenCalledWith([{ ...at(TEXT, 'discomfort.'), k: 'box', t: 'discomfort.' }])
  })

  it('a drag runs across words', () => {
    const onDone = vi.fn()
    render(<MarkWords text={TEXT} marks={[]} onDone={onDone} />)
    const orig = document.elementFromPoint
    document.elementFromPoint = () => word(7)
    try {
      fireEvent.pointerDown(word(5), { pointerId: 1, button: 0, pointerType: 'touch' })
      fireEvent.pointerMove(word(5), { pointerId: 1, clientX: 10, clientY: 10 })
      fireEvent.pointerUp(word(7), { pointerId: 1 })
    } finally { document.elementFromPoint = orig }
    fireEvent.click(screen.getByRole('button', { name: 'underline' }))
    fireEvent.click(screen.getByRole('button', { name: 'done' }))
    expect(onDone.mock.calls[0][0]).toEqual([{ ...at(TEXT, 'the other side'), k: 'underline', t: 'the other side' }])
  })

  it('a tap on a marked word takes up its mark, to change or clear it', () => {
    const onDone = vi.fn()
    const marks = [{ ...at(TEXT, 'the other side'), k: 'underline', t: 'the other side' }]
    render(<MarkWords text={TEXT} marks={marks} onDone={onDone} />)
    tap(word(6))
    expect([5, 6, 7].every(i => word(i).className)).toBe(true)
    expect(word(8).className).toBeFalsy()
    expect(screen.getByRole('button', { name: 'underline' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'marker' }))
    tap(word(7))
    fireEvent.click(screen.getByRole('button', { name: 'clear' }))
    fireEvent.keyDown(screen.getByRole('button', { name: 'done' }), { key: 'Escape' })
    expect(onDone).toHaveBeenCalledWith([])
  })
})

describe('edit saves the background and marks', () => {
  it('scrollChanges sends only what changed, and drops marks the words lost', () => {
    const row = { id: 'a', entry: 'take up space.', tile_bg: null, marks: null }
    expect(scrollChanges(row, { text: row.entry, tileBg: null, marks: [] })).toEqual({})
    const m = [{ s: 8, e: 14, k: 'box', t: 'space.' }]
    const c = scrollChanges(row, { text: row.entry, tileBg: 'gold', marks: m })
    expect(c).toEqual({ tileBg: 'gold', marks: m })
    expect(applyChanges(row, c)).toMatchObject({ tile_bg: 'gold', marks: m })
    const marked = { ...row, marks: m }
    expect(scrollChanges(marked, { text: 'take up room.', marks: m })).toEqual({ text: 'take up room.', marks: null })
  })

  it('the opened card’s editor: background and mark words, then save', async () => {
    const heard = vi.fn()
    window.addEventListener('maslow:entry-updated', heard)
    const row = { id: 'a', entry: 'take up space.', on_today: true, created_at: '2026-12-19T07:40:00Z' }
    render(<KeptOpen row={row} id="kept-open-a" userId="u-1" canvas={{}} onToggle={() => {}} onFold={() => {}} />)
    const region = screen.getByRole('region', { name: 'the whole entry' })
    fireEvent.click(within(region).getByRole('button', { name: 'edit' }))
    expect(within(region).getByRole('radio', { name: 'white' }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(within(region).getByRole('radio', { name: 'sage' }))
    fireEvent.click(within(region).getByRole('button', { name: 'mark words' }))
    const w = document.querySelector('[data-w="2"]')
    fireEvent.pointerDown(w, { pointerId: 1, button: 0, pointerType: 'touch' })
    fireEvent.pointerUp(w, { pointerId: 1 })
    fireEvent.click(screen.getByRole('button', { name: 'marker' }))
    fireEvent.click(screen.getByRole('button', { name: 'done' }))
    fireEvent.click(within(region).getByRole('button', { name: 'save' }))
    const m = [{ s: 8, e: 14, k: 'marker', t: 'space.' }]
    await waitFor(() => expect(updateScrollItem).toHaveBeenCalledWith('a', { tileBg: 'sage', marks: m }))
    expect(heard.mock.calls.at(-1)[0].detail.entry).toMatchObject({ tile_bg: 'sage', marks: m })
    window.removeEventListener('maslow:entry-updated', heard)
  })

  it('a photo’s editor has no background or mark words', () => {
    const row = { id: 'p', kind: 'photo', image_url: 'x.jpg', entry: '', on_today: true }
    render(<KeptOpen row={row} id="kept-open-p" userId="u-1" canvas={{}} onToggle={() => {}} onFold={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'edit' }))
    expect(screen.queryByRole('radiogroup')).toBeNull()
    expect(screen.queryByRole('button', { name: 'mark words' })).toBeNull()
  })

  it('a note saves its background and marks, and shows them opened', async () => {
    const onSaved = vi.fn()
    const card = { id: 'n', text: 'Take up space.' }
    render(<NoteOpen card={card} field="pink" id="kept-open-n" userId="u-1" onSaved={onSaved} onFold={() => {}} />)
    const region = screen.getByRole('region', { name: 'the whole note' })
    fireEvent.click(within(region).getByRole('button', { name: 'edit' }))
    expect(within(region).getByRole('radio', { name: 'pink' }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(within(region).getByRole('radio', { name: 'green' }))
    fireEvent.click(within(region).getByRole('button', { name: 'mark words' }))
    const w = document.querySelector('[data-w="0"]')
    fireEvent.pointerDown(w, { pointerId: 1, button: 0, pointerType: 'touch' })
    fireEvent.pointerUp(w, { pointerId: 1 })
    fireEvent.click(screen.getByRole('button', { name: 'underline' }))
    fireEvent.click(screen.getByRole('button', { name: 'done' }))
    fireEvent.click(within(region).getByRole('button', { name: 'save' }))
    const m = [{ s: 0, e: 4, k: 'underline', t: 'Take' }]
    await waitFor(() => expect(updateNoteDeckCard).toHaveBeenCalledWith('n', expect.objectContaining({ text: 'Take up space.', tileBg: 'green', marks: m })))
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ tile_bg: 'green', marks: m })))
    cleanup()
    render(<NoteOpen card={{ ...card, tile_bg: 'green', marks: m }} field="green" id="kept-open-n" onFold={() => {}} />)
    const opened = screen.getByRole('region', { name: 'the whole note' })
    expect(opened.className).toMatch(/noteOpenGreen/)
    expect(opened.querySelector('[data-mark="underline"]').textContent).toBe('Take')
  })

  it('a note left as it was saves nothing', async () => {
    const card = { id: 'n', text: 'Take up space.' }
    const onFold = vi.fn()
    render(<NoteOpen card={card} field="pink" id="kept-open-n" userId="u-1" onFold={onFold} />)
    fireEvent.click(screen.getByRole('button', { name: 'edit' }))
    fireEvent.click(screen.getByRole('radio', { name: 'pink' }))
    fireEvent.click(screen.getByRole('button', { name: 'save' }))
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull())
    expect(updateNoteDeckCard).not.toHaveBeenCalled()
  })
})

describe('the mark bar never covers words (13d)', () => {
  const bar = { w: 208, h: 48 }
  const view = { w: 390, h: 844 }
  const box = (top, left = 40) => ({ top, bottom: top + 35, left })

  it('goes over the chosen words’ first line when the screen has room there', () => {
    const p = W.markBarPlace({ first: box(400), last: box(470), bar, view })
    expect(p.side).toBe('above')
    expect(p.top + bar.h).toBeLessThanOrEqual(400) // clear of the first chosen line
    expect(p.top).toBeGreaterThanOrEqual(8)
  })
  it('goes under their last line when there is no room above, inside the screen', () => {
    const p = W.markBarPlace({ first: box(20), last: box(90), bar, view })
    expect(p.side).toBe('below')
    expect(p.top).toBeGreaterThanOrEqual(90 + 35) // clear of the last chosen line
    expect(p.top + bar.h).toBeLessThanOrEqual(view.h - 8)
  })
  it('stays wholly inside the screen sideways', () => {
    expect(W.markBarPlace({ first: box(400, 300), last: box(400, 300), bar, view }).left).toBe(view.w - 8 - bar.w)
    expect(W.markBarPlace({ first: box(400, -20), last: box(400, -20), bar, view }).left).toBe(8)
  })
  it('opens a bar’s height of room on that side of the words, so no line sits under it', () => {
    render(<MarkWords text={TEXT} marks={[]} onDone={() => {}} />)
    const w = i => document.querySelector(`[data-w="${i}"]`)
    fireEvent.pointerDown(w(6), { pointerId: 1, button: 0, pointerType: 'touch' })
    expect(screen.queryByRole('toolbar')).toBeNull() // not while choosing
    fireEvent.pointerUp(w(6), { pointerId: 1 })
    const toolbar = screen.getByRole('toolbar')
    // (jsdom has no layout: every box is at 0, so the screen has no room above)
    expect(toolbar.dataset.side).toBe('below')
    expect(w(6).style.marginBottom).toBe(`${W.barRoom({ h: 48 })}px`)
    expect(w(6).style.display).toBe('inline-block')
  })
})

// jsdom draws nothing, so the room a box needs is read from the styles that
// draw it: every box that clips the words must leave the box's full reach
// (outline offset + outline width, less the box's own side margin) inside it.
describe('a box on the first word is drawn whole (13e)', () => {
  const { readFileSync } = require('node:fs')
  const { join } = require('node:path')
  const css = f => readFileSync(join(__dirname, '../../src', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const rules = text => [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ sel: m[1].trim(), body: m[2] }))
  const px = (v, em = 12) => (v.endsWith('em') ? parseFloat(v) * em : parseFloat(v)) || 0
  const sides = v => { const p = v.trim().split(/\s+/); return { t: p[0], r: p[1] ?? p[0], b: p[2] ?? p[0], l: p[3] ?? p[1] ?? p[0] } }
  const get = (body, prop) => body.match(new RegExp(`(?:^|;|\\s)${prop}\\s*:\\s*([^;]+)`))?.[1].trim()
  const bloom = rules(css('components/bloom/bloom.module.css'))
  const box = bloom.find(r => r.sel === '.markBox').body
  // the reach past the word's edge, at the smallest type a tile sets (12px)
  const ring = px(get(box, 'outline-offset')) + px(get(box, 'outline').split(/\s+/)[0])
  const m = sides(get(box, 'margin'))
  const reach = { t: ring - px(m.t), l: ring - px(m.l), r: ring - px(m.r) }

  it('the tile’s words leave room for it on top and both sides, and give it back', () => {
    const base = bloom.find(r => r.sel === '.tileText').body
    const pad = sides(get(base, 'padding'))
    const mar = sides(get(base, 'margin'))
    for (const k of ['t', 'l', 'r']) expect(px(pad[k])).toBeGreaterThanOrEqual(reach[k])
    // the words do not move: the room comes back out of the side margins
    expect(px(mar.l)).toBe(-px(pad.l))
    expect(px(mar.r)).toBe(-px(pad.r))
  })

  it('every rule that clips a tile’s words keeps that room', () => {
    const clipping = bloom.filter(r => /\.tileText\b/.test(r.sel) && /overflow\s*:\s*hidden/.test(r.body))
    expect(clipping.length).toBeGreaterThan(0)
    for (const r of clipping) {
      const own = get(r.body, 'padding')
      const pad = sides(own || get(bloom.find(x => x.sel === '.tileText').body, 'padding'))
      for (const k of ['t', 'l', 'r']) expect(px(pad[k]), `${r.sel} ${k}`).toBeGreaterThanOrEqual(reach[k])
    }
    // no rule takes the room away again
    for (const r of bloom.filter(x => /\.tileText\b/.test(x.sel))) {
      const p = get(r.body, 'padding')
      if (p) for (const k of ['t', 'l', 'r']) expect(px(sides(p)[k]), r.sel).toBeGreaterThanOrEqual(reach[k])
    }
  })

  it('a note tile with a box on its first word draws it inside the words’ box', () => {
    const t = 'Slower is not the same as behind.'
    const c = render(<Tile kind="note" text={t} marks={[{ ...at(t, 'Slower'), k: 'box', t: 'Slower' }]} bare />).container
    const mark = c.querySelector('[data-mark="box"]')
    expect(mark.textContent).toBe('Slower')
    expect(mark.className).toMatch(/markBox/)
    expect(mark.closest('[class*="tileText"]')).toBeTruthy()
  })

  it('the opened card never clips its words', () => {
    const open = rules(css('screens/today/TodayBloom.module.css'))
      .filter(r => /noteOpen|openWords|openText|openDark/.test(r.sel))
    expect(open.length).toBeGreaterThan(0)
    for (const r of open) expect(r.body, r.sel).not.toMatch(/overflow(-[xy])?\s*:\s*(hidden|clip)/)
    const t = 'Slower is not the same as behind.'
    const card = { id: 'n', text: t, tile_bg: 'pink', marks: [{ ...at(t, 'Slower'), k: 'box', t: 'Slower' }] }
    render(<NoteOpen card={card} field="pink" id="kept-open-n" onFold={() => {}} />)
    const region = document.getElementById('kept-open-n')
    expect(region.querySelector('[data-mark="box"]').textContent).toBe('Slower')
  })
})
