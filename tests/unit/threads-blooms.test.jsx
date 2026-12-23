import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, within, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

// the person's scroll: blooms of each kind, and plain written lines
const ROWS = [
  { id: 'b1', kind: 'entry', entry: 'rest is part of the work.', on_today: true, need_id: 'rest', created_at: '2026-12-20T09:00:00Z', date_key: '2026-12-20' },
  { id: 'b2', kind: 'photo', image_url: 'x.jpg', entry: '', on_today: false, need_id: 'rest', created_at: '2026-12-19T09:00:00Z', date_key: '2026-12-19' },
  { id: 'b3', kind: 'quote', entry: 'begin where you are.', on_today: true, need_id: null, created_at: '2026-12-18T09:00:00Z', date_key: '2026-12-18' },
  { id: 'b4', kind: 'link', link_url: 'https://example.test', link_title: 'a slow page', entry: '', on_today: false, need_id: null, created_at: '2026-12-17T09:00:00Z', date_key: '2026-12-17' },
  { id: 'l1', kind: null, entry: 'a plain line about rest.', on_today: true, need_id: 'rest', created_at: '2026-12-20T10:00:00Z', date_key: '2026-12-20' },
  { id: 'l2', entry: 'another line.', need_id: 'play', created_at: '2026-12-16T10:00:00Z', date_key: '2026-12-16' },
]
const scroll = { rows: ROWS } // a test may swap in its own rows
vi.mock('../../src/lib/store', () => ({
  loadScroll: vi.fn(() => Promise.resolve({ rows: scroll.rows, bloom: true })),
  addOwnTag: vi.fn(),
  loadCustomTags: vi.fn(() => Promise.resolve([])),
  setJournalOnToday: vi.fn(() => Promise.resolve({ error: null })),
  loadRewriteFor: vi.fn(() => Promise.resolve(null)),
  updateScrollItem: vi.fn(() => Promise.resolve({ error: null })),
  deleteJournalEntry: vi.fn(() => Promise.resolve({ error: null })),
  todayKey: () => '2026-12-22',
  updateJournalEntryTags: vi.fn(() => Promise.resolve({ error: null })),
  signedNoteImageUrl: vi.fn(() => Promise.resolve(null)),
  signedSoundUrl: vi.fn(() => Promise.resolve(null)),
  cachedSoundUrl: vi.fn(() => null),
}))

// a phone: no media query matches
window.matchMedia = window.matchMedia || (q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))

const { default: Threads } = await import('../../src/screens/Threads')
const STATE = { userId: 'u', canvas: { rest: 'nourishment', play: 'appreciation' } }
afterEach(() => { cleanup(); localStorage.clear(); scroll.rows = ROWS })

const mount = (path = '/threads?mode=inspo') => render(<MemoryRouter initialEntries={[path]}><Threads state={STATE} profileMenu={<div />} /></MemoryRouter>)
const shown = () => [...document.querySelectorAll('[data-wall-id]')].map(el => el.dataset.wallId).sort()

describe('threads: blooms (22)', () => {
  it('?mode=inspo still opens it, shown as "blooms", with a switch to "everything"', async () => {
    mount()
    expect(await screen.findByText('blooms')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'switch to everything' })).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/inspo/i)
  })

  it('lists every bloom, and no plain written line; the count says blooms', async () => {
    mount()
    expect(await screen.findByText('4 blooms')).toBeTruthy()
    expect(screen.getByText('all blooms · 4 blooms')).toBeTruthy()
    expect(shown()).toEqual(['b1', 'b2', 'b3', 'b4'])
  })

  it('a need lists its blooms, those on today too; on today lists those on today', async () => {
    mount()
    const mandala = await screen.findByRole('group', { name: 'your mandala' })
    expect(within(mandala).getByRole('button', { name: 'rest, 2 blooms' })).toBeTruthy()
    fireEvent.click(within(mandala).getByRole('button', { name: 'rest, 2 blooms' }))
    expect(screen.getByText('rest · 2 blooms')).toBeTruthy()
    expect(shown()).toEqual(['b1', 'b2']) // b1 is on today as well
    fireEvent.click(screen.getByRole('button', { name: 'another need' }))
    fireEvent.click(within(screen.getByRole('group', { name: 'your mandala' })).getByRole('button', { name: 'on today, 2 blooms' }))
    expect(shown()).toEqual(['b1', 'b3'])
  })

  it('no today mark on a bloom’s tile', async () => {
    mount()
    await screen.findByText('4 blooms')
    const faces = [...document.querySelectorAll('[data-wall]')].map(g => g.textContent).join(' ')
    expect(faces).not.toMatch(/on today|today/i)
    expect(document.querySelectorAll('[data-wall] [aria-label="take off today"]').length).toBe(0)
  })

  it('switching shows "everything", which still has the plain lines', async () => {
    mount()
    fireEvent.click(await screen.findByRole('button', { name: 'switch to everything' }))
    expect(screen.getByText('everything')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'switch to blooms' })).toBeTruthy()
    expect(localStorage.getItem('bloom.threads.mode')).toBe('full')
  })
})

describe('threads: no "that’s all" at the end of a wall (31c)', () => {
  it('the end of a month: only its count and the way to other months', async () => {
    mount('/threads')
    const foot = await waitFor(() => { const el = document.querySelector('[data-month-end]'); expect(el).not.toBeNull(); return el })
    expect(foot.textContent).toContain('6 things · only yours')
    expect(document.body.textContent).not.toMatch(/that’s all/)
  })

  it('a picked tag’s wall: every tile shown, and nothing said after them', async () => {
    mount('/threads')
    await waitFor(() => expect(document.querySelector('[data-month-end]')).not.toBeNull())
    const rest = screen.getAllByRole('button').find(b => /^rest, need/.test(b.getAttribute('aria-label') || '') || /^rest\b/.test(b.getAttribute('aria-label') || ''))
    fireEvent.click(rest)
    fireEvent.click(screen.getByRole('button', { name: /^show 3 things/ }))
    expect(shown()).toEqual(['b1', 'b2', 'l1'])
    expect(screen.getByRole('button', { name: 'read it back · 3' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'show more' })).toBeNull()
    expect(document.querySelector('[data-month-end]')).toBeNull()
    expect(document.body.textContent).not.toMatch(/that’s all/)
  })
})

describe('threads: blooms by your own tag (23)', () => {
  const TAGGED = [
    { ...ROWS[0], custom: 'quotes' }, // rest, on today
    { ...ROWS[1], custom: 'walks' }, // rest
    { ...ROWS[2], custom: 'quotes' }, // no need
    ROWS[3],
    { ...ROWS[4], custom: 'lines only' }, // a plain line: never a bloom chip
    ROWS[5],
  ]

  it('no tags in use on a bloom: no row', async () => {
    mount()
    await screen.findByText('4 blooms')
    expect(screen.queryByRole('group', { name: 'your tags' })).toBeNull()
    expect(screen.queryByText('your tags')).toBeNull()
  })

  it('a row of the tags in use, after the need filter, most used first; one picked filters the blooms', async () => {
    scroll.rows = TAGGED
    mount()
    const row = await screen.findByRole('group', { name: 'your tags' })
    expect(within(row).getAllByRole('button').map(b => b.textContent)).toEqual(['quotes', 'walks'])
    const mandala = screen.getByRole('group', { name: 'your mandala' })
    expect(mandala.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.click(within(row).getByRole('button', { name: 'quotes' }))
    expect(shown()).toEqual(['b1', 'b3'])
    expect(screen.getByText('quotes · 2 blooms')).toBeTruthy()
    // with a need as well: both
    fireEvent.click(within(screen.getByRole('group', { name: 'your mandala' })).getByRole('button', { name: 'rest, 2 blooms' }))
    expect(shown()).toEqual(['b1'])
    expect(screen.getByText('rest · quotes · 1 bloom')).toBeTruthy()
    // tapped again: every tag
    fireEvent.click(within(screen.getByRole('group', { name: 'your tags' })).getByRole('button', { name: 'quotes' }))
    expect(shown()).toEqual(['b1', 'b2'])
  })
})

describe('threads: the anchors chip (26d)', () => {
  // seven anchors (two blooms, a line, and four more lines) so that today's
  // review (five at most) is smaller than the whole set
  const extra = Array.from({ length: 4 }, (_, i) => ({ id: `a${i}`, kind: null, entry: `anchor line ${i}.`, anchor: true, need_id: null, created_at: `2026-12-1${i}T08:00:00Z`, date_key: `2026-12-1${i}` }))
  const ANCHORED = [
    { ...ROWS[0], anchor: true }, // b1: rest, on today
    ROWS[1],
    { ...ROWS[2], anchor: true, anchor_read_at: '2026-12-22T08:00:00' }, // b3: read today
    ROWS[3],
    { ...ROWS[4], anchor: true }, // l1: a line
    ROWS[5],
    ...extra,
  ]
  const chips = () => screen.getByRole('group', { name: 'show' })

  it('comes after "all"; picked, it lists the blooms tagged an anchor, with the count line', async () => {
    scroll.rows = ANCHORED
    mount()
    await screen.findByText('4 blooms')
    expect(within(chips()).getAllByRole('button').map(b => b.textContent)).toEqual(['all', 'anchors'])
    expect(within(chips()).getByRole('button', { name: 'all' }).getAttribute('aria-pressed')).toBe('true')
    expect(document.querySelector('[data-anchors-line]')).toBeNull()
    fireEvent.click(within(chips()).getByRole('button', { name: 'anchors' }))
    expect(within(chips()).getByRole('button', { name: 'anchors' }).getAttribute('aria-pressed')).toBe('true')
    expect(shown()).toEqual(['b1', 'b3'])
    expect(document.querySelector('[data-anchors-line]').textContent).toBe('7 anchors · 5 show in today’s review')
    expect(screen.getByText('anchors · 2 blooms')).toBeTruthy()
    // "all" again: every bloom
    fireEvent.click(within(chips()).getByRole('button', { name: 'all' }))
    expect(shown()).toEqual(['b1', 'b2', 'b3', 'b4'])
    expect(document.querySelector('[data-anchors-line]')).toBeNull()
  })

  it('composes with a need and with your own tag, as the need tiles do', async () => {
    scroll.rows = ANCHORED.map(r => (r.id === 'b2' ? { ...r, anchor: true, custom: 'walks' } : r))
    mount()
    await screen.findByText('4 blooms')
    fireEvent.click(within(chips()).getByRole('button', { name: 'anchors' }))
    const mandala = screen.getByRole('group', { name: 'your mandala' })
    // the need tiles count only anchors now: rest has b1 and b2
    fireEvent.click(within(mandala).getByRole('button', { name: 'rest, 2 blooms' }))
    expect(shown()).toEqual(['b1', 'b2'])
    fireEvent.click(within(screen.getByRole('group', { name: 'your tags' })).getByRole('button', { name: 'walks' }))
    expect(shown()).toEqual(['b2'])
  })

  it('in everything it lists the lines tagged an anchor too, and no today mark on any tile', async () => {
    scroll.rows = ANCHORED
    mount('/threads?mode=full')
    await screen.findByRole('group', { name: 'show' })
    fireEvent.click(within(chips()).getByRole('button', { name: 'anchors' }))
    expect(shown()).toEqual(['a0', 'a1', 'a2', 'a3', 'b1', 'b3', 'l1'])
    const faces = [...document.querySelectorAll('[data-wall]')].map(g => g.textContent).join(' ')
    expect(faces).not.toMatch(/today/i)
  })

  it('?filter=anchors (the profile tile) opens on the chip', async () => {
    scroll.rows = ANCHORED
    mount('/threads?mode=inspo&filter=anchors')
    await screen.findByText('7 anchors · 5 show in today’s review')
    expect(within(chips()).getByRole('button', { name: 'anchors' }).getAttribute('aria-pressed')).toBe('true')
    expect(shown()).toEqual(['b1', 'b3'])
  })

  it('no anchors: the chip shows a quiet line, nothing else', async () => {
    mount('/threads?mode=inspo&filter=anchors')
    expect(await screen.findByText(/no anchors here/)).toBeTruthy()
    expect(document.querySelector('[data-anchors-line]').textContent).toBe('0 anchors · 0 show in today’s review')
    expect(shown()).toEqual([])
  })
})
