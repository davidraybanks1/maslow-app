import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { useState } from 'react'
import { render, screen, cleanup, fireEvent, waitFor, act, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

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
const { default: AnchorOpen } = await import('../../src/screens/today/AnchorOpen')
const { useAnchors } = await import('../../src/screens/today/useAnchors')
const { default: Toast } = await import('../../src/components/bloom/Toast')

const pad = n => String(n).padStart(2, '0')
const now = new Date()
const TODAY = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
const READ_NOW = new Date(now.getTime() - 60000).toISOString()
const YESTERDAY = new Date(now.getTime() - 86400000 * 1.5).toISOString()

beforeEach(() => { localStorage.clear(); markAnchorRead.mockClear(); hapticTick.mockClear() })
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
const wall = props => render(<KeptForToday rows={[bloom('b1'), bloom('b2'), bloom('b3')]} onToggle={() => {}} scroll userId="u" today={TODAY} {...props} />)
const cell = id => document.querySelector(`[data-wall-id="${id}"]`)
const markOf = id => cell(id)?.querySelector('[data-bloom-mark]')?.getAttribute('data-bloom-mark') || null

describe('anchors on the wall', () => {
  it('weaves them in, and an anchor also on today is there once, as an anchor', () => {
    wall({ rows: [bloom('b1'), bloom('b2'), bloom('a1', { anchor: true })], anchors: [anchor('a1', { kind: 'photo', image_url: 'a1.jpg', on_today: true }), anchor('a2')] })
    const shown = [...document.querySelectorAll('[data-wall-id]')].map(el => el.dataset.wallId)
    expect([...shown].sort()).toEqual(['a1', 'a2', 'b1', 'b2'])
    expect(markOf('a1')).toBe('hollow')
  })
  it('an unread anchor is the tile with a hollow mark; read, its kind and a filled mark; a plain bloom has none', () => {
    wall({ anchors: [anchor('u'), anchor('r', { anchor_read_at: READ_NOW })] })
    expect(markOf('u')).toBe('hollow')
    expect(cell('u').textContent).toContain('the words of u')
    expect(markOf('r')).toBe('filled')
    expect(cell('r').textContent).toBe('quote')
    expect(markOf('b1')).toBeNull()
    // read yesterday is not read today
    cleanup()
    wall({ anchors: [anchor('y', { anchor_read_at: YESTERDAY })] })
    expect(markOf('y')).toBe('hollow')
  })
  it('a line anchor shows its first words only, on a white bordered tile', () => {
    wall({ anchors: [anchor('l', { kind: null, entry: 'walked to the river before work and the light was low' })] })
    expect(cell('l').textContent).toContain('walked to the river before…')
    expect(cell('l').textContent).not.toContain('light was low')
    expect(cell('l').firstElementChild.className).toMatch(/tileLineAnchor/)
  })
  it('the header no longer counts the anchors read (32a); each tile still says read or not', () => {
    wall({ anchors: [anchor('a'), anchor('b', { anchor_read_at: READ_NOW }), anchor('c'), anchor('d')] })
    expect(screen.queryByText(/anchors ·/)).toBeNull()
    expect(document.querySelector('[data-anchor-count]')).toBeNull()
    expect(markOf('a')).not.toBe('filled')
    expect(markOf('b')).toBe('filled')
  })
  it('the wall has no end text (31a): not while some are unread, and no black row when all are read', () => {
    const read = { anchor_read_at: READ_NOW }
    const noEnd = () => {
      expect(document.body.textContent).not.toMatch(/that’s all|practice marked/)
      expect(document.querySelector('[data-anchors-done]')).toBeNull()
    }
    wall({ anchors: [anchor('a', read), anchor('b')] })
    noEnd()
    cleanup()
    wall({ anchors: [anchor('a', read), anchor('b', read)] })
    noEnd()
    // read anchors still show the filled mark
    expect(markOf('a')).toBe('filled')
    expect(markOf('b')).toBe('filled')
    cleanup()
    wall({})
    noEnd()
  })
})

// Today's part of it: the wall, the card and the toast, with useAnchors.
function Day({ state, checked = [], checkIn = () => {} }) {
  const a = useAnchors({ userId: 'u', today: TODAY, state, checked, checkIn })
  return (
    <>
      <KeptForToday rows={[bloom('b1')]} onToggle={() => {}} scroll userId="u" today={TODAY} anchors={a.picked} onOpenAnchor={a.open} />
      <span data-testid="marked">{String(a.practiceMarked)}</span>
      {a.openRow && <AnchorOpen row={a.openRow} today={TODAY} onClose={a.close} />}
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
    expect(within(dialog).getByText('anchor · quote')).toBeTruthy()
    expect(dialog.textContent).toContain('“the words of a”')
    expect(dialog.textContent).toContain('quote · dec 4 · reflection')
    expect(dialog.textContent).toContain('close it and it counts as read')
    expect(document.activeElement.id).toBe('anchor-open-head')
    await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'close ✕' })) })
    expect(card()).toBeNull()
    expect(markAnchorRead).toHaveBeenCalledTimes(1)
    expect(markAnchorRead).toHaveBeenCalledWith('u', 'a', { readAt: null })
    expect(markOf('a')).toBe('filled')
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
    expect(dialog.getAttribute('aria-labelledby')).toBe('anchor-open-head')
    expect(dialog.contains(document.activeElement)).toBe(true)
    await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'close ✕' })) })
    expect(card()).toBeNull()
    expect(document.body.querySelector('[data-anchor-open]')).toBeNull()
    expect(markAnchorRead).toHaveBeenCalledTimes(1)
    expect(markOf('a')).toBe('filled')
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
  it('reopening one read today and closing it changes nothing', async () => {
    anchorRows = [anchor('a', { anchor_read_at: READ_NOW }), anchor('b')]
    await mountDay()
    openTile('a')
    expect(card().textContent).not.toContain('close it and it counts as read')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'close ✕' })) })
    expect(markAnchorRead).not.toHaveBeenCalled()
    expect(markOf('a')).toBe('filled')
  })
  it('a failed write puts it back, with a quiet message', async () => {
    anchorRows = [anchor('a')]
    markAnchorRead.mockImplementationOnce(() => Promise.resolve({ error: { message: 'no' }, changed: false }))
    await mountDay()
    openTile('a')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'close ✕' })) })
    expect(markOf('a')).toBe('hollow')
    expect(screen.getByRole('status').textContent).toContain('couldn’t save that. try again.')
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
    await waitFor(() => expect(markOf('b')).toBe('hollow'))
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
    expect(markOf('b')).toBe('filled')
    openTile('b')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'close ✕' })) })
    expect(checkIn).toHaveBeenCalledTimes(1)
  })
  it('already checked before the reading: not checked again, and not claimed as marked by it', async () => {
    anchorRows = [anchor('a', { anchor_read_at: READ_NOW })]
    const checkIn = vi.fn()
    await mountDay({ checkIn, checked: [{ need_id: 'reflection', practice_id: 'p1' }] })
    await waitFor(() => expect(markOf('a')).toBe('filled'))
    expect(checkIn).not.toHaveBeenCalled()
    expect(screen.getByTestId('marked').textContent).toBe('false')
  })
  it('with no practice that matches, nothing is marked and nothing asks', async () => {
    anchorRows = [anchor('a', { anchor_read_at: READ_NOW })]
    const checkIn = vi.fn()
    render(<MemoryRouter initialEntries={['/today']}><Day state={{ canvas: { reflection: 'appreciation' }, practicesDB: [{ id: 'p2', need_id: 'reflection', label: 'journal', archived_at: null }] }} checkIn={checkIn} /></MemoryRouter>)
    await waitFor(() => expect(markOf('a')).toBe('filled'))
    expect(checkIn).not.toHaveBeenCalled()
    expect(hapticTick).not.toHaveBeenCalled()
    expect(screen.getByTestId('marked').textContent).toBe('false')
  })
})
