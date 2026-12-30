import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { useState } from 'react'
import { render, screen, cleanup, fireEvent, waitFor, act, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { readFileSync } from 'node:fs'

let anchorRows = []
const markAnchorRead = vi.fn((userId, id, { readAt } = {}) => Promise.resolve({ error: null, changed: true, readAt: new Date().toISOString() }))
const hapticTick = vi.fn()
vi.mock('../../src/lib/store', () => ({
  loadAnchors: vi.fn(() => Promise.resolve(anchorRows)),
  markAnchorRead: (...a) => markAnchorRead(...a),
  loadCustomTags: vi.fn(() => Promise.resolve([])),
  addOwnTag: vi.fn(),
  loadRewriteFor: vi.fn(() => Promise.resolve(null)),
  updateScrollItem: vi.fn(() => Promise.resolve({ error: null })),
  deleteJournalEntry: vi.fn(() => Promise.resolve({ error: null })),
  updateNoteDeckCard: vi.fn(),
  signedNoteImageUrl: vi.fn(() => Promise.resolve(null)),
  signedSoundUrl: vi.fn(() => Promise.resolve(null)),
  cachedSoundUrl: vi.fn(() => null),
}))
vi.mock('../../src/lib/native', () => ({ hapticTick: () => hapticTick() }))

const { weaveAnchors } = await import('../../src/lib/anchors')
const { default: KeptForToday } = await import('../../src/screens/today/KeptForToday')
// (phase 37: the anchors' card is the one full-screen card, with `anchor`)
const { default: OpenCard } = await import('../../src/screens/today/OpenCard')
const { useAnchors } = await import('../../src/screens/today/useAnchors')
const { createWallSeed, readThisVisit, AWAY_MS } = await import('../../src/lib/wallSeed')
const { ANCHOR_NOTE, ANCHOR_SHEET_NOTE, ANCHOR_LINE_NOTE, pickAnchors } = await import('../../src/lib/anchors')
const { default: Toast } = await import('../../src/components/bloom/Toast')

const pad = n => String(n).padStart(2, '0')
const now = new Date()
const TODAY = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
const READ_NOW = new Date(now.getTime() - 60000).toISOString()
const YESTERDAY = new Date(now.getTime() - 86400000 * 1.5).toISOString()

// this visit: a seed keeper of the test's own, on a clock the test moves
let clock = 0
let keeper = null
// away for ten minutes and back: a fresh open (a new seed)
const freshOpen = () => act(() => { keeper.away(); clock += AWAY_MS; keeper.back() })
beforeEach(() => {
  localStorage.clear(); markAnchorRead.mockClear(); hapticTick.mockClear()
  clock = 0
  keeper = createWallSeed({ now: () => clock })
})
afterEach(cleanup)

const ids = list => list.map(x => (typeof x === 'string' ? x : x.id))

describe('weaveAnchors', () => {
  const others = n => Array.from({ length: n }, (_, i) => `o${i}`)
  const anchors = n => Array.from({ length: n }, (_, i) => `A${i}`)
  const where = list => list.map((x, i) => (x.startsWith('A') ? i : -1)).filter(i => i >= 0)
  it('spreads four anchors through nine tiles: about 1, 3, 5, 7', () => {
    const out = weaveAnchors(others(5), anchors(4))
    expect(where(out)).toEqual([1, 3, 5, 7])
    expect(out.filter(x => x.startsWith('o'))).toEqual(others(5)) // the others keep their order
  })
  it('puts one anchor about the middle', () => {
    expect(where(weaveAnchors(others(8), anchors(1)))).toEqual([4])
  })
  it('with none it is the others as they were', () => {
    expect(weaveAnchors(others(3), [])).toEqual(others(3))
    expect(weaveAnchors([], [])).toEqual([])
  })
  it('with more anchors than others: an other between while there are any, then the rest together', () => {
    const out = weaveAnchors(others(2), anchors(5))
    expect(out).toHaveLength(7)
    expect(out.join(' ')).toBe('A0 o0 A1 o1 A2 A3 A4')
    expect(weaveAnchors([], anchors(2))).toEqual(anchors(2))
  })
  it('no two anchors touch while others remain to go between', () => {
    for (let m = 1; m < 12; m++) for (let n = 1; n <= Math.min(5, m + 1); n++) {
      const out = weaveAnchors(others(m), anchors(n))
      for (let i = 1; i < out.length; i++) if (out[i].startsWith('A') && out[i - 1].startsWith('A')) expect(out.slice(i).every(x => x.startsWith('A'))).toBe(true)
    }
  })
})

const bloom = (id, over = {}) => ({ id, kind: 'photo', image_url: `${id}.jpg`, entry: '', on_today: true, created_at: '2026-12-10T08:00:00Z', ...over })
const anchor = (id, over = {}) => ({ id, kind: 'quote', entry: `the words of ${id}`, anchor: true, anchor_read_at: null, created_at: '2026-12-01T08:00:00Z', ...over })
const wall = props => render(<KeptForToday rows={[bloom('b1'), bloom('b2'), bloom('b3')]} onToggle={() => {}} scroll userId="u" {...props} />)
const cell = id => document.querySelector(`[data-wall-id="${id}"]`)
// how a rose's tile stands (51c): 'waiting' (a red foot) or 'read' (the foot emptied); null for any other tile
const markOf = id => cell(id)?.querySelector('[data-rose]')?.getAttribute('data-rose') || null

describe('anchors on the wall', () => {
  it('weaves them in, and an anchor also on today is there once, as an anchor', () => {
    wall({ rows: [bloom('b1'), bloom('b2'), bloom('a1', { anchor: true })], anchors: [anchor('a1', { kind: 'photo', image_url: 'a1.jpg', on_today: true }), anchor('a2')] })
    const shown = [...document.querySelectorAll('[data-wall-id]')].map(el => el.dataset.wallId)
    expect([...shown].sort()).toEqual(['a1', 'a2', 'b1', 'b2'])
    expect(markOf('a1')).toBe('waiting')
  })
  it('51c: a rose is its card and a foot; waiting, the rose in white on red; read, "read", the rose in red, and its words still there; a plain bloom has none', () => {
    wall({ anchors: [anchor('u'), anchor('r')], anchorsRead: ['r'] })
    expect(markOf('u')).toBe('waiting')
    expect(cell('u').textContent).toContain('the words of u')
    expect(cell('u').querySelector('[data-rose-foot] [data-bloom-mark]').getAttribute('data-bloom-mark')).toBe('white')
    expect(cell('u').querySelector('[data-rose-read]')).toBeNull()
    expect(markOf('r')).toBe('read')
    // the content stays: the words, then the foot's "read"
    expect(cell('r').textContent).toBe('“the words of r”read')
    expect(cell('r').querySelector('[data-rose-foot] [data-bloom-mark]').getAttribute('data-bloom-mark')).toBe('red')
    expect(cell('r').querySelector('[data-rose-stripes]')).toBeTruthy()
    // the foot is not read out twice: the tile's name says it
    for (const id of ['u', 'r']) expect(cell(id).querySelector('[data-rose-foot]').getAttribute('aria-hidden')).toBe('true')
    // the foot is outside the card's own box, and one button still opens it
    for (const id of ['u', 'r']) {
      expect(cell(id).querySelectorAll('button').length).toBe(1)
      expect(cell(id).querySelector('button').contains(cell(id).querySelector('[data-rose-foot]'))).toBe(false)
    }
    expect(markOf('b1')).toBeNull()
    expect(cell('b1').querySelector('[data-rose-foot], [data-rose-stripes], [data-bloom-mark]')).toBeNull()
    expect(cell('u').querySelector('button').getAttribute('aria-label')).toBe('rose, quote, not read yet, the words of u')
    expect(cell('r').querySelector('button').getAttribute('aria-label')).toBe('rose, quote, read, the words of r')
    // the old corner mark, the tile that hid its words and its kind word are gone
    const css = readFileSync(`${process.cwd()}/src/components/bloom/bloom.module.css`, 'utf8')
    expect(css).not.toMatch(/\.anchorMark|\.anchorKind|\.tileAnchor/)
  })
  it('34: the tile follows this visit, not the day: read earlier today still shows its words', () => {
    wall({ anchors: [anchor('t', { anchor_read_at: READ_NOW }), anchor('y', { anchor_read_at: YESTERDAY })] })
    expect(markOf('t')).toBe('waiting')
    expect(cell('t').textContent).toContain('the words of t')
    expect(cell('t').querySelector('button').getAttribute('aria-label')).toContain('not read yet')
    expect(markOf('y')).toBe('waiting')
  })
  it('a line anchor shows its first words only, on a white bordered tile', () => {
    wall({ anchors: [anchor('l', { kind: null, entry: 'walked to the river before work and the light was low' })] })
    expect(cell('l').textContent).toContain('walked to the river before…')
    expect(cell('l').textContent).not.toContain('light was low')
    expect(cell('l').firstElementChild.className).toMatch(/tileLineAnchor/)
  })
  it('the header no longer counts the anchors read (32a); each tile still says read or not', () => {
    wall({ anchors: [anchor('a'), anchor('b'), anchor('c'), anchor('d')], anchorsRead: ['b'] })
    expect(screen.queryByText(/anchors ·/)).toBeNull()
    expect(document.querySelector('[data-anchor-count]')).toBeNull()
    expect(markOf('a')).not.toBe('read')
    expect(markOf('b')).toBe('read')
  })
  it('the wall has no end text (31a): not while some are unread, and no black row when all are read', () => {
    const read = { anchor_read_at: READ_NOW }
    const noEnd = () => {
      expect(document.body.textContent).not.toMatch(/that’s all|practice marked/)
      expect(document.querySelector('[data-anchors-done]')).toBeNull()
    }
    wall({ anchors: [anchor('a', read), anchor('b')], anchorsRead: ['a'] })
    noEnd()
    cleanup()
    wall({ anchors: [anchor('a', read), anchor('b', read)], anchorsRead: ['a', 'b'] })
    noEnd()
    // read anchors still show the filled mark
    expect(markOf('a')).toBe('read')
    expect(markOf('b')).toBe('read')
    cleanup()
    wall({})
    noEnd()
  })
})

// Today's part of it: the wall, the card and the toast, with useAnchors.
function Day({ state, checked = [], checkIn = () => {}, today = TODAY }) {
  const a = useAnchors({ userId: 'u', today, state, checked, checkIn, keeper })
  return (
    <>
      <KeptForToday rows={[bloom('b1')]} onToggle={() => {}} scroll userId="u" anchors={a.picked} anchorsRead={a.visitRead} onAnchorLeft={a.read} />
      <span data-testid="marked">{String(a.practiceMarked)}</span>
      <span data-testid="set">{a.picked.map(r => r.id).join(' ')}</span>
      <Toast message={a.toast} onDone={a.clearToast} />
    </>
  )
}
const STATE = { canvas: { reflection: 'appreciation' }, practicesDB: [{ id: 'p1', need_id: 'reflection', label: 'Read notes to self', archived_at: null }] }
async function mountDay(props = {}) {
  render(<MemoryRouter initialEntries={['/today']}><Day state={STATE} {...props} /></MemoryRouter>)
  await waitFor(() => expect(document.querySelectorAll('[data-bloom-mark]').length).toBeGreaterThan(0))
}
const openTile = id => fireEvent.click(cell(id).querySelector('button'))
const card = () => screen.queryByRole('dialog')

describe('the anchor card', () => {
  it('opens full screen; closing it marks it read once, and the tile shows it', async () => {
    anchorRows = [anchor('a', { need_id: 'reflection', date_key: '2026-12-04' })]
    await mountDay()
    openTile('a')
    const dialog = card()
    // (phase 50: and where it is in the wall's set)
    expect(within(dialog).getByText(/^rose · quote · \d of 2$/)).toBeTruthy()
    expect(dialog.textContent).toContain('“the words of a”')
    // its foot: its date and need (its kind is on the top line), and the rose as a line, not on red
    expect(dialog.querySelector('[data-rose-open-foot]').textContent).toBe('dec 4 · reflectioncounts as read when you move on or close')
    expect(dialog.querySelector('[data-rose-open-foot] [data-bloom-mark]').getAttribute('data-bloom-mark')).toBe('line')
    expect(dialog.textContent).toContain('counts as read when you move on or close')
    expect(document.activeElement.id).toBe('open-card-head')
    await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'close ✕' })) })
    expect(card()).toBeNull()
    expect(markAnchorRead).toHaveBeenCalledTimes(1)
    expect(markAnchorRead).toHaveBeenCalledWith('u', 'a', { readAt: null })
    expect(markOf('a')).toBe('read')
  })
  // 32b: on an iPhone the page's scroll container is its own layer, so a
  // fixed card inside it sits under the bottom bar. It is drawn into <body>.
  it('is a child of <body>, not of the page’s scroll container; closing marks it read and focus goes back to its tile', async () => {
    anchorRows = [anchor('a')]
    render(
      <MemoryRouter initialEntries={['/today']}>
        <div data-scroll="" data-testid="content"><Day state={STATE} /></div>
      </MemoryRouter>,
    )
    await waitFor(() => expect(document.querySelectorAll('[data-bloom-mark]').length).toBeGreaterThan(0))
    const content = screen.getByTestId('content')
    const tileBtn = cell('a').querySelector('button')
    expect(content.contains(tileBtn)).toBe(true)
    tileBtn.focus()
    openTile('a')
    const dialog = card()
    expect(dialog.parentElement).toBe(document.body)
    expect(content.contains(dialog)).toBe(false)
    expect(dialog.closest('[data-scroll]')).toBeNull()
    // it is still the dialog it was: modal, named by its head, focus inside
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(dialog.getAttribute('aria-labelledby')).toBe('open-card-head')
    expect(dialog.contains(document.activeElement)).toBe(true)
    await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'close ✕' })) })
    expect(card()).toBeNull()
    expect(document.body.querySelector('[data-anchor-open]')).toBeNull()
    expect(markAnchorRead).toHaveBeenCalledTimes(1)
    expect(markOf('a')).toBe('read')
    expect(document.activeElement).toBe(cell('a').querySelector('button'))
  })
  it('Escape closes it and marks it', async () => {
    anchorRows = [anchor('a')]
    await mountDay()
    openTile('a')
    await act(async () => { fireEvent.keyDown(document, { key: 'Escape' }) })
    expect(card()).toBeNull()
    expect(markAnchorRead).toHaveBeenCalledTimes(1)
  })
  // 37b: a tap anywhere on the card closes it, and counts exactly as the
  // control does: read for this visit, and in the row the first time today
  it('a tap on the card closes it and marks it read: this visit, and once in the row', async () => {
    anchorRows = [anchor('a'), anchor('b')]
    await mountDay()
    openTile('a')
    const words = within(card()).getByText(/the words of a/)
    fireEvent.pointerDown(words, { pointerId: 1, pointerType: 'touch', clientX: 120, clientY: 400 })
    fireEvent.pointerUp(words, { pointerId: 1, pointerType: 'touch', clientX: 121, clientY: 401 })
    await act(async () => { fireEvent.click(words, { clientX: 121, clientY: 401 }) })
    expect(card()).toBeNull()
    expect(markAnchorRead).toHaveBeenCalledTimes(1)
    expect(markAnchorRead).toHaveBeenCalledWith('u', 'a', { readAt: null })
    expect(markOf('a')).toBe('read')
    expect(readThisVisit(keeper.get(), TODAY)).toEqual(['a'])
    expect(markOf('b')).toBe('waiting')
    // again this visit: it opens without the line, a tap closes it, nothing is written
    openTile('a')
    expect(card().textContent).not.toContain('counts as read')
    await act(async () => { fireEvent.click(card().lastElementChild) })
    expect(card()).toBeNull()
    expect(markAnchorRead).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(document.activeElement).toBe(cell('a').querySelector('button')))
  })
  it('a drag across the card does not close it or mark it', async () => {
    anchorRows = [anchor('a')]
    await mountDay()
    openTile('a')
    const words = within(card()).getByText(/the words of a/)
    fireEvent.pointerDown(words, { pointerId: 1, pointerType: 'touch', clientX: 120, clientY: 400 })
    fireEvent.pointerMove(words, { pointerId: 1, pointerType: 'touch', clientX: 120, clientY: 340 })
    fireEvent.pointerUp(words, { pointerId: 1, pointerType: 'touch', clientX: 120, clientY: 340 })
    await act(async () => { fireEvent.click(words, { clientX: 120, clientY: 340 }) })
    expect(card()).toBeTruthy()
    expect(markAnchorRead).not.toHaveBeenCalled()
    expect(markOf('a')).toBe('waiting')
  })
  it('a swipe down on its top closes it and marks it', async () => {
    anchorRows = [anchor('a')]
    await mountDay()
    openTile('a')
    const top = card().firstElementChild
    fireEvent.pointerDown(top, { pointerId: 1, button: 0, pointerType: 'touch', clientY: 100 })
    fireEvent.pointerMove(top, { pointerId: 1, clientY: 260 })
    await act(async () => { fireEvent.pointerUp(top, { pointerId: 1, clientY: 260 }) })
    expect(card()).toBeNull()
    expect(markAnchorRead).toHaveBeenCalledTimes(1)
  })
  it('34: one read earlier today opens with the bottom line; closing it reads it for this visit and writes nothing', async () => {
    anchorRows = [anchor('a', { anchor_read_at: READ_NOW }), anchor('b')]
    await mountDay()
    expect(markOf('a')).toBe('waiting')
    openTile('a')
    expect(card().textContent).toContain('counts as read when you move on or close')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'close ✕' })) })
    expect(markAnchorRead).not.toHaveBeenCalled()
    expect(markOf('a')).toBe('read')
    // read this visit: the card opens still, without the line
    openTile('a')
    expect(card().textContent).not.toContain('counts as read when you move on or close')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'close ✕' })) })
    expect(markAnchorRead).not.toHaveBeenCalled()
    expect(markOf('a')).toBe('read')
  })
  it('a failed write puts it back, with a quiet message', async () => {
    anchorRows = [anchor('a')]
    markAnchorRead.mockImplementationOnce(() => Promise.resolve({ error: { message: 'no' }, changed: false }))
    await mountDay()
    openTile('a')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'close ✕' })) })
    expect(markOf('a')).toBe('waiting')
    expect(screen.getByRole('status').textContent).toContain('couldn’t save that. try again.')
    expect(readThisVisit(keeper.get(), TODAY)).toEqual([])
  })
})

// Phase 34: every anchor comes back, unread, each time the app is opened.
describe('read this visit', () => {
  const five = () => ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id, i) => anchor(id, { created_at: `2026-12-0${i + 1}T08:00:00Z` }))
  const read = async id => {
    openTile(id)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'close ✕' })) })
  }
  // the mocked store, keeping what was written as the database would
  const keepWrites = () => markAnchorRead.mockImplementation((userId, id) => {
    const at = new Date().toISOString()
    anchorRows = anchorRows.map(r => (r.id === id ? { ...r, anchor_read_at: at } : r))
    return Promise.resolve({ error: null, changed: true, readAt: at })
  })
  afterEach(() => markAnchorRead.mockImplementation(() => Promise.resolve({ error: null, changed: true, readAt: new Date().toISOString() })))

  it('the keeper: reads go with the seed, and with the day', () => {
    keeper.read('a', '2026-12-23'); keeper.read('b', '2026-12-23'); keeper.read('a', '2026-12-23')
    expect(readThisVisit(keeper.get(), '2026-12-23')).toEqual(['a', 'b'])
    // a short time away: the same visit
    keeper.away(); clock += AWAY_MS - 1; keeper.back()
    expect(readThisVisit(keeper.get(), '2026-12-23')).toEqual(['a', 'b'])
    // a new day, with no time away at all: a new visit
    expect(readThisVisit(keeper.get(), '2026-12-24')).toEqual([])
    keeper.read('c', '2026-12-24')
    expect(readThisVisit(keeper.get(), '2026-12-24')).toEqual(['c'])
    expect(readThisVisit(keeper.get(), '2026-12-23')).toEqual([])
    // ten minutes away: a new seed, and nothing read
    const seed = keeper.get().seed
    keeper.away(); clock += AWAY_MS; keeper.back()
    expect(keeper.get().seed).not.toBe(seed)
    expect(readThisVisit(keeper.get(), '2026-12-24')).toEqual([])
    // a cold start: another keeper, nothing read
    expect(readThisVisit(createWallSeed().get(), '2026-12-24')).toEqual([])
    // taken back
    keeper.read('d', '2026-12-24'); keeper.unread('d')
    expect(readThisVisit(keeper.get(), '2026-12-24')).toEqual([])
  })

  it('read, then a tab change: still read; a fresh open: its words again', async () => {
    keepWrites()
    anchorRows = [anchor('a'), anchor('b')]
    await mountDay()
    await read('a')
    expect(markOf('a')).toBe('read')
    expect(cell('a').textContent).toBe('“the words of a”read')
    // a tab change: Today is thrown away and drawn again, in the same visit
    cleanup()
    await mountDay()
    expect(markOf('a')).toBe('read')
    expect(markOf('b')).toBe('waiting')
    // back after ten minutes, Today still on screen
    freshOpen()
    expect(markOf('a')).toBe('waiting')
    expect(cell('a').textContent).toContain('the words of a')
    expect(cell('a').querySelector('button').getAttribute('aria-label')).toContain('not read yet')
    // and a cold start (a new keeper), after reading it once more
    await read('a')
    expect(markOf('a')).toBe('read')
    cleanup()
    keeper = createWallSeed({ now: () => clock })
    await mountDay()
    expect(markOf('a')).toBe('waiting')
  })

  it('anchor_read_at is written on the first read of the day and not again', async () => {
    keepWrites()
    anchorRows = [anchor('a'), anchor('b')]
    await mountDay()
    await read('a')
    expect(markAnchorRead).toHaveBeenCalledTimes(1)
    await read('a')
    freshOpen()
    await read('a')
    expect(markOf('a')).toBe('read')
    cleanup()
    keeper = createWallSeed({ now: () => clock })
    await mountDay()
    await read('a')
    expect(markAnchorRead).toHaveBeenCalledTimes(1)
  })

  it('the practice is marked once; after a fresh open the tiles are unread, it is still marked, and reading them all again changes nothing', async () => {
    keepWrites()
    anchorRows = [anchor('a'), anchor('b')]
    const checkIn = vi.fn()
    let checked = []
    function Live() {
      const [list, setList] = useState(checked)
      const onCheck = (...a) => { checkIn(...a); checked = [{ need_id: 'reflection', practice_id: 'p1', practice_text: 'Read notes to self' }]; setList(checked) }
      return <Day state={STATE} checked={list} checkIn={onCheck} />
    }
    const mountLive = async () => {
      render(<MemoryRouter initialEntries={['/today']}><Live /></MemoryRouter>)
      await waitFor(() => expect(document.querySelectorAll('[data-bloom-mark]').length).toBe(2))
    }
    await mountLive()
    await read('a')
    expect(checkIn).not.toHaveBeenCalled()
    await read('b')
    await waitFor(() => expect(checkIn).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.getByTestId('marked').textContent).toBe('true'))
    // back after ten minutes
    freshOpen()
    expect(markOf('a')).toBe('waiting')
    expect(markOf('b')).toBe('waiting')
    expect(screen.getByTestId('marked').textContent).toBe('true')
    await read('a'); await read('b')
    expect(markOf('a')).toBe('read')
    expect(markOf('b')).toBe('read')
    // and a cold start
    cleanup()
    keeper = createWallSeed({ now: () => clock })
    await mountLive()
    expect(markOf('a')).toBe('waiting')
    expect(screen.getByTestId('marked').textContent).toBe('true')
    await read('a'); await read('b')
    expect(checkIn).toHaveBeenCalledTimes(1)
    expect(hapticTick).toHaveBeenCalledTimes(1)
    expect(markAnchorRead).toHaveBeenCalledTimes(2)
    expect(screen.getByTestId('marked').textContent).toBe('true')
  })

  it('the day’s set is the same five before and after a fresh open', async () => {
    keepWrites()
    anchorRows = five()
    await mountDay()
    const set = () => screen.getByTestId('set').textContent.split(' ').sort().join(' ')
    expect(set()).toBe('a b c d e')
    await read('c'); await read('e')
    freshOpen()
    expect(set()).toBe('a b c d e')
    expect(['a', 'b', 'c', 'd', 'e'].map(markOf)).toEqual(Array(5).fill('waiting'))
    // a cold start loads and picks again: the same five
    cleanup()
    keeper = createWallSeed({ now: () => clock })
    await mountDay()
    expect(set()).toBe('a b c d e')
    expect(['a', 'b', 'c', 'd', 'e'].map(markOf)).toEqual(Array(5).fill('waiting'))
  })

  it('a new day resets both: the set is picked again and nothing is read', async () => {
    keepWrites()
    anchorRows = five()
    const view = render(<MemoryRouter initialEntries={['/today']}><Day state={STATE} /></MemoryRouter>)
    await waitFor(() => expect(document.querySelectorAll('[data-bloom-mark]').length).toBe(5))
    for (const id of ['a', 'b', 'c', 'd', 'e']) await read(id)
    expect(['a', 'b', 'c', 'd', 'e'].map(markOf)).toEqual(Array(5).fill('read'))
    // midnight passes with the app open: no time away, no new seed
    const seed = keeper.get().seed
    const next = new Date(now.getTime() + 86400000)
    const TOMORROW = `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`
    view.rerender(<MemoryRouter initialEntries={['/today']}><Day state={STATE} today={TOMORROW} /></MemoryRouter>)
    // the two never shown yesterday come first; then the longest since read
    await waitFor(() => expect(screen.getByTestId('set').textContent.split(' ').slice(0, 2)).toEqual(['f', 'g']))
    expect(screen.getByTestId('set').textContent).toBe(pickAnchors(anchorRows, TOMORROW).map(r => r.id).join(' '))
    expect(keeper.get().seed).toBe(seed)
    expect(document.querySelectorAll('[data-rose="read"]').length).toBe(0)
    expect(document.querySelectorAll('[data-rose="waiting"]').length).toBe(5)
  })
})

describe('the words about anchors (34)', () => {
  it('one note, the same under each name', () => {
    expect(ANCHOR_NOTE).toBe('shows on today each time you open the app')
    expect(ANCHOR_SHEET_NOTE).toBe(ANCHOR_NOTE)
    // (51e) on a writing screen it is only said of a draft that is a rose already
    expect(ANCHOR_LINE_NOTE).toBe(`this line is a rose: it ${ANCHOR_NOTE}`)
  })
})

describe('the practice', () => {
  it('is checked once when the last one is read, and not twice', async () => {
    anchorRows = [anchor('a', { anchor_read_at: READ_NOW }), anchor('b')]
    const checkIn = vi.fn()
    function Live() {
      const [checked, setChecked] = useState([])
      const onCheck = (...a) => { checkIn(...a); setChecked([{ need_id: 'reflection', practice_id: 'p1', practice_text: 'Read notes to self' }]) }
      return <Day state={STATE} checked={checked} checkIn={onCheck} />
    }
    render(<MemoryRouter initialEntries={['/today']}><Live /></MemoryRouter>)
    await waitFor(() => expect(markOf('b')).toBe('waiting'))
    expect(checkIn).not.toHaveBeenCalled()
    openTile('b')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'close ✕' })) })
    await waitFor(() => expect(checkIn).toHaveBeenCalledTimes(1))
    expect(checkIn).toHaveBeenCalledWith('reflection', 'Read notes to self', 'appreciation', undefined, 'p1')
    expect(hapticTick).toHaveBeenCalledTimes(1)
    // marked, and the wall says nothing about it
    await waitFor(() => expect(screen.getByTestId('marked').textContent).toBe('true'))
    expect(document.querySelector('[data-anchors-done]')).toBeNull()
    expect(document.body.textContent).not.toMatch(/that’s all|practice marked/)
    expect(markOf('b')).toBe('read')
    openTile('b')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'close ✕' })) })
    expect(checkIn).toHaveBeenCalledTimes(1)
  })
  it('already checked before the reading: not checked again, and not claimed as marked by it', async () => {
    anchorRows = [anchor('a', { anchor_read_at: READ_NOW })]
    const checkIn = vi.fn()
    await mountDay({ checkIn, checked: [{ need_id: 'reflection', practice_id: 'p1' }] })
    await waitFor(() => expect(markOf('a')).toBe('waiting'))
    expect(checkIn).not.toHaveBeenCalled()
    expect(screen.getByTestId('marked').textContent).toBe('false')
  })
  it('with no practice that matches, nothing is marked and nothing asks', async () => {
    anchorRows = [anchor('a', { anchor_read_at: READ_NOW })]
    const checkIn = vi.fn()
    render(<MemoryRouter initialEntries={['/today']}><Day state={{ canvas: { reflection: 'appreciation' }, practicesDB: [{ id: 'p2', need_id: 'reflection', label: 'journal', archived_at: null }] }} checkIn={checkIn} /></MemoryRouter>)
    await waitFor(() => expect(markOf('a')).toBe('waiting'))
    expect(checkIn).not.toHaveBeenCalled()
    expect(hapticTick).not.toHaveBeenCalled()
    expect(screen.getByTestId('marked').textContent).toBe('false')
  })
})
