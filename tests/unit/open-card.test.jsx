import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, within, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Phase 37: one full-screen card for everything on a wall, on a phone.

const ROWS = [
  { id: 'b1', kind: 'entry', entry: 'rest is part of the work.', on_today: true, need_id: null, created_at: '2026-12-20T09:00:00Z', date_key: '2026-12-20' },
  { id: 'b2', kind: 'photo', image_url: 'x.jpg', entry: 'the long way home.', on_today: false, need_id: 'rest', created_at: '2026-12-19T09:00:00Z', date_key: '2026-12-19' },
  { id: 'b3', kind: 'quote', entry: 'begin where you are.', on_today: true, need_id: null, custom: 'walks', created_at: '2026-12-18T09:00:00Z', date_key: '2026-12-18' },
  { id: 'b4', kind: 'link', link_url: 'https://example.test/slow', link_title: 'a slow page', entry: '', on_today: false, need_id: null, created_at: '2026-12-17T09:00:00Z', date_key: '2026-12-17' },
  { id: 'b5', kind: 'sound', entry: 'rain on the roof', audio_path: 'u/s.wav', audio_ms: 9000, audio_peaks: [10, 40, 80, 30], on_today: true, need_id: null, created_at: '2026-12-16T09:00:00Z', date_key: '2026-12-16' },
]
const updateScrollItem = vi.fn(() => Promise.resolve({ error: null }))
vi.mock('../../src/lib/store', () => ({
  loadScroll: vi.fn(() => Promise.resolve({ rows: ROWS, bloom: true })),
  addOwnTag: vi.fn(),
  loadCustomTags: vi.fn(() => Promise.resolve([{ id: 't1', label: 'walks' }])),
  setJournalOnToday: vi.fn(() => Promise.resolve({ error: null })),
  setJournalAnchor: vi.fn(() => Promise.resolve({ error: null })),
  loadRewriteFor: vi.fn(() => Promise.resolve(null)),
  updateScrollItem: (...a) => updateScrollItem(...a),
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
const { default: KeptForToday } = await import('../../src/screens/today/KeptForToday')
const { default: OpenCard } = await import('../../src/screens/today/OpenCard')
const STATE = { userId: 'u', canvas: { rest: 'nourishment', play: 'appreciation' } }
afterEach(() => { cleanup(); localStorage.clear(); updateScrollItem.mockClear() })

const tileOf = id => document.querySelector(`[data-wall-id="${id}"] button`)
const card = () => screen.queryByRole('dialog')
const src = p => readFileSync(join(process.cwd(), 'src', p), 'utf8')

describe('one card for every kind, drawn into <body>', () => {
  const HEADS = { b1: 'words · dec 20', b2: 'photo · dec 19', b3: 'quote · dec 18', b4: 'link · dec 17', b5: 'sound · dec 16' }
  for (const row of ROWS) {
    it(`${HEADS[row.id].split(' ')[0]}: the kind and its date on top, "close ✕", its meta at the foot`, () => {
      const { container } = render(<KeptForToday rows={ROWS} onToggle={() => {}} onlyToday={false} scroll userId="u" editMode={false} onEditMode={() => {}} />)
      fireEvent.click(tileOf(row.id))
      const c = card()
      expect(c.parentElement).toBe(document.body)
      expect(container.contains(c)).toBe(false)
      expect(c.dataset.openCard).toBe(row.id)
      expect(c.getAttribute('aria-modal')).toBe('true')
      const [top, body, foot] = c.children
      expect(top.textContent).toBe(`${HEADS[row.id]}close ✕`)
      expect(document.getElementById(c.getAttribute('aria-labelledby')).textContent).toBe(HEADS[row.id])
      expect(foot.textContent).toMatch(new RegExp(`^${HEADS[row.id].split(' · ')[1]} · \\d{1,2}:\\d\\d[ap]m`, 'i'))
      // read-only: nothing in it changes anything
      expect(within(c).queryByRole('group')).toBeNull()
      expect(within(c).queryByRole('button', { name: 'edit' })).toBeNull()
      // the thing itself
      if (row.kind === 'photo') { expect(body.querySelector('figure')).toBeTruthy(); expect(body.querySelector('figcaption').textContent).toBe('the long way home.') }
      if (row.kind === 'link') expect(within(body).getByRole('link').getAttribute('href')).toBe('https://example.test/slow')
      if (row.kind === 'sound') { expect(within(body).getByRole('slider', { name: 'the sound' })).toBeTruthy(); expect(body.textContent).toContain('rain on the roof') }
      if (row.kind === 'quote') expect(body.textContent).toContain('“begin where you are.”')
      if (row.kind === 'entry') expect(body.textContent).toContain('rest is part of the work.')
    })
  }

  it('the same component is the anchors’ card: only `anchor` adds the label and the line about reading', () => {
    const row = ROWS[2]
    const { rerender } = render(<MemoryRouter><OpenCard anchor row={row} onClose={() => {}} /></MemoryRouter>)
    expect(card().firstElementChild.textContent).toBe('anchor · quoteclose ✕')
    expect(card().lastElementChild.textContent).toMatch(/^quote · dec 18.*counts as read$/)
    expect(card().hasAttribute('data-anchor-open')).toBe(true)
    rerender(<MemoryRouter><OpenCard anchor read row={row} onClose={() => {}} /></MemoryRouter>)
    expect(card().lastElementChild.textContent).toBe('quote · dec 18')
    rerender(<MemoryRouter><OpenCard row={row} onClose={() => {}} /></MemoryRouter>)
    expect(card().firstElementChild.textContent).toBe('quote · dec 18close ✕')
    expect(card().lastElementChild.textContent).not.toMatch(/counts as read/)
    expect(card().hasAttribute('data-anchor-open')).toBe(false)
    // an anchor never takes the edit options, whatever it is passed
    rerender(<MemoryRouter><OpenCard anchor editable row={row} onToggle={() => {}} onClose={() => {}} /></MemoryRouter>)
    expect(within(card()).queryByRole('button', { name: 'edit' })).toBeNull()
  })

  it('there is no second card: the anchors’ own file is gone, and Today and the need page use this one', () => {
    expect(() => src('screens/today/AnchorOpen.jsx')).toThrow()
    expect(src('screens/Today.jsx')).toMatch(/<OpenCard anchor /)
    // the need page: the card on a phone, the editor's sheet on a desktop
    const focus = src('screens/mandala/MandalaFocus.jsx')
    expect(focus).toMatch(/openRow && !isDesktop && \(\s*<OpenCard/)
    expect(focus).toMatch(/openRow && isDesktop && \(\s*<ScrollDetail/)
  })
})

describe('threads keeps its own record of the open card', () => {
  const mount = () => render(<MemoryRouter initialEntries={['/threads?mode=inspo']}><Threads state={STATE} profileMenu={<div />} /></MemoryRouter>)

  it('a tile opens the full-screen card, with the edit options (threads has no edit mode)', async () => {
    mount()
    await screen.findByText('5 blooms')
    fireEvent.click(tileOf('b3'))
    const c = card()
    expect(c.parentElement).toBe(document.body)
    expect(c.firstElementChild.textContent).toBe('quote · dec 18close ✕')
    expect(within(c).getByRole('button', { name: 'edit' })).toBeTruthy()
    expect(within(c).getByRole('button', { name: 'take off today' })).toBeTruthy()
    // the wall under it is whole
    expect(document.querySelectorAll('[data-wall-id]')).toHaveLength(5)
  })

  it('after a retag the same card is open again, showing the new need', async () => {
    mount()
    await screen.findByText('5 blooms')
    fireEvent.click(tileOf('b3'))
    fireEvent.click(within(card()).getByRole('button', { name: 'edit' }))
    fireEvent.click(within(within(card()).getByRole('group', { name: 'need' })).getByRole('button', { name: 'rest' }))
    fireEvent.click(within(card()).getByRole('button', { name: 'save' }))
    await waitFor(() => expect(updateScrollItem).toHaveBeenCalledWith('b3', { needId: 'rest' }))
    await waitFor(() => expect(within(card()).queryByRole('textbox')).toBeNull())
    expect(card().dataset.openCard).toBe('b3')
    expect(card().lastElementChild.textContent).toMatch(/dec 18 · \d{1,2}:\d\d[ap]m · rest · walks/i)
    // and after its words are rewritten
    fireEvent.click(within(card()).getByRole('button', { name: 'edit' }))
    fireEvent.change(within(card()).getByRole('textbox', { name: 'your words' }), { target: { value: 'begin anywhere.' } })
    fireEvent.click(within(card()).getByRole('button', { name: 'save' }))
    await waitFor(() => expect(card().textContent).toContain('“begin anywhere.”'))
    expect(card().dataset.openCard).toBe('b3')
    fireEvent.click(within(card()).getByRole('button', { name: 'close ✕' }))
    expect(card()).toBeNull()
  })

  it('a picked tag’s wall opens the same card', async () => {
    mount()
    await screen.findByText('5 blooms')
    fireEvent.click(within(screen.getByRole('group', { name: 'your mandala' })).getByRole('button', { name: /^rest, 1 bloom/ }))
    expect([...document.querySelectorAll('[data-wall-id]')].map(el => el.dataset.wallId)).toEqual(['b2'])
    fireEvent.click(tileOf('b2'))
    expect(card().dataset.openCard).toBe('b2')
    expect(card().parentElement).toBe(document.body)
  })
})
