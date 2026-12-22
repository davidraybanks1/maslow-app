import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react'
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
  updateNoteDeckCard: vi.fn(),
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
