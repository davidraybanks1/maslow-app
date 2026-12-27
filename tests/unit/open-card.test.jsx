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
    it(`${HEADS[row.id].split(' ')[0]}: the kind alone on top (40b), "close ✕", its date once, in the meta at the foot`, () => {
      const { container } = render(<KeptForToday rows={ROWS} onToggle={() => {}} onlyToday={false} scroll userId="u" editMode={false} onEditMode={() => {}} />)
      fireEvent.click(tileOf(row.id))
      const c = card()
      expect(c.parentElement).toBe(document.body)
      expect(container.contains(c)).toBe(false)
      expect(c.dataset.openCard).toBe(row.id)
      expect(c.getAttribute('aria-modal')).toBe('true')
      const [top, body, foot] = c.children
      expect(top.textContent).toBe(`${HEADS[row.id].split(' · ')[0]}close ✕`)
      expect(c.textContent.split(HEADS[row.id].split(' · ')[1])).toHaveLength(2) // the date once
      expect(document.getElementById(c.getAttribute('aria-labelledby')).textContent).toBe(HEADS[row.id].split(' · ')[0])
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
    expect(card().firstElementChild.textContent).toBe('quoteclose ✕')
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

// 37b: a tap anywhere on the card closes it; a control, a drag, a long
// press, a scroll or a selection does not; nor anything in edit mode.
describe('a tap closes the card', () => {
  const LINE = { id: 'l1', kind: null, entry: 'slower is not the same as behind.', on_today: true, anchor: false, created_at: '2026-12-21T21:00:00', date_key: '2026-12-21' }
  const Wall = ({ edit = false, onToggle = () => {} }) => (
    <MemoryRouter>
      <KeptForToday rows={[...ROWS, LINE]} onToggle={onToggle} onlyToday={false} scroll lines userId="u" canvas={{ rest: 'nourishment' }} editMode={edit} onEditMode={() => {}} />
    </MemoryRouter>
  )
  // a touch as the browser reports it: down, perhaps moves, up, then its click
  const touch = (el, { from = [120, 400], moves = [], to = from, held = 0 } = {}) => {
    fireEvent.pointerDown(el, { pointerId: 1, pointerType: 'touch', clientX: from[0], clientY: from[1] })
    for (const [x, y] of moves) fireEvent.pointerMove(el, { pointerId: 1, pointerType: 'touch', clientX: x, clientY: y })
    if (held) vi.advanceTimersByTime(held)
    fireEvent.pointerUp(el, { pointerId: 1, pointerType: 'touch', clientX: to[0], clientY: to[1] })
    fireEvent.click(el, { clientX: to[0], clientY: to[1] })
  }
  const open = id => { tileOf(id).focus(); fireEvent.click(tileOf(id)); return card() }

  it('on the words, the photo, the foot or empty space: it closes, and focus is back on its tile', async () => {
    render(<Wall />)
    for (const [id, pick] of [['b1', c => within(c).getByText('rest is part of the work.')], ['b2', c => c.querySelector('figure')], ['b3', c => c.lastElementChild], ['b4', c => c.children[1]], ['b5', c => c], ['l1', c => within(c).getByText(LINE.entry)]]) {
      const c = open(id)
      expect(c.dataset.openCard).toBe(id)
      touch(pick(c))
      expect(card()).toBeNull()
      await waitFor(() => expect(document.activeElement).toBe(tileOf(id)))
    }
  })

  it('a few points of wobble is still a tap', () => {
    render(<Wall />)
    touch(open('b1').children[1], { from: [120, 400], moves: [[123, 403]], to: [124, 404] })
    expect(card()).toBeNull()
  })

  it('on the link, the play control, the waveform, a chip or "add to this": it stays open', () => {
    const onToggle = vi.fn()
    render(<Wall onToggle={onToggle} />)
    let c = open('b4')
    within(c).getByRole('link').addEventListener('click', e => e.preventDefault())
    touch(within(c).getByRole('link'))
    expect(card()).toBeTruthy()
    fireEvent.click(within(c).getByRole('button', { name: 'close ✕' }))
    c = open('b5')
    touch(within(c).getByRole('button', { name: /^(play|pause)$/ }))
    touch(within(c).getByRole('slider', { name: 'the sound' }))
    touch(within(c).getByRole('button', { name: 'loop' }))
    expect(card().dataset.openCard).toBe('b5')
    fireEvent.click(within(c).getByRole('button', { name: 'close ✕' }))
    c = open('l1')
    touch(within(c).getByRole('button', { name: 'take off today' }))
    expect(onToggle).toHaveBeenCalledTimes(1)
    touch(within(c).getByRole('button', { name: 'anchors' }))
    expect(card().dataset.openCard).toBe('l1')
    // ("add to this" leaves for the write screen: its tap is its own too)
    expect(within(c).getByRole('button', { name: 'add to this ↓' }).matches('button')).toBe(true)
  })

  it('a drag, a drag out and back, a long press, and a scroll of the text do not close it', () => {
    vi.useFakeTimers()
    try {
      render(<Wall />)
      const c = open('b1')
      const body = c.children[1]
      touch(body, { from: [120, 400], moves: [[120, 380]], to: [120, 360] })
      expect(card()).toBeTruthy()
      touch(body, { from: [120, 400], moves: [[120, 340], [120, 400]], to: [120, 400] })
      expect(card()).toBeTruthy()
      touch(body, { held: 700 })
      expect(card()).toBeTruthy()
      // the text scrolled under the finger
      fireEvent.pointerDown(body, { pointerId: 1, clientX: 120, clientY: 400 })
      body.scrollTop = 60
      fireEvent.scroll(body)
      fireEvent.pointerUp(body, { pointerId: 1, clientX: 120, clientY: 400 })
      fireEvent.click(body, { clientX: 120, clientY: 400 })
      expect(card()).toBeTruthy()
      // a touch that stops a scroll still moving
      touch(body)
      expect(card()).toBeTruthy()
      // the browser took the touch for a scroll
      fireEvent.pointerDown(body, { pointerId: 1, clientX: 120, clientY: 400 })
      fireEvent.pointerCancel(body, { pointerId: 1 })
      fireEvent.click(body, { clientX: 120, clientY: 400 })
      expect(card()).toBeTruthy()
      // and once it is still, a clean tap closes it
      vi.advanceTimersByTime(400)
      touch(body)
      expect(card()).toBeNull()
    } finally { vi.useRealTimers() }
  })

  it('a tap that ends a text selection does not close it', () => {
    render(<Wall />)
    const c = open('b1')
    const p = within(c).getByText('rest is part of the work.')
    const range = document.createRange()
    range.selectNodeContents(p)
    window.getSelection().removeAllRanges()
    window.getSelection().addRange(range)
    touch(p)
    expect(card()).toBeTruthy()
    window.getSelection().removeAllRanges()
    touch(p)
    expect(card()).toBeNull()
  })

  it('edit mode on, the editor not open (40b): a tap on its content closes it; the chip and "edit" keep their own taps', () => {
    const onToggle = vi.fn()
    render(<Wall edit onToggle={onToggle} />)
    // the card only shows its foot band: not in the middle of a change
    for (const where of [c => c.children[1], c => within(c).getByText('rest is part of the work.'), c => c.lastElementChild.firstElementChild]) {
      const c = open('b1')
      expect(within(c).getByRole('button', { name: 'edit' })).toBeTruthy()
      expect(c.className).toMatch(/taps/)
      touch(where(c))
      expect(card()).toBeNull()
    }
    // the chip and the "edit" link are controls
    const c = open('b1')
    touch(within(c).getByRole('button', { name: 'take off today' }))
    expect(onToggle).toHaveBeenCalledTimes(1)
    expect(card()).toBeTruthy()
    touch(within(c).getByRole('button', { name: 'edit' }))
    expect(within(card()).getByRole('textbox', { name: 'your words' })).toBeTruthy()
  })

  it('the editor open: a tap on empty space, or in a field, does not close it; "close ✕" and Escape do', () => {
    render(<Wall edit />)
    let c = open('b1')
    fireEvent.click(within(c).getByRole('button', { name: 'edit' }))
    c = card()
    expect(c.className).not.toMatch(/taps/)
    touch(c.firstElementChild)
    touch(within(c).getByRole('textbox', { name: 'your words' }))
    touch(c.children[1])
    touch(within(c).getByRole('button', { name: 'no need' }))
    expect(card()).toBeTruthy()
    expect(within(card()).getByRole('textbox', { name: 'your words' })).toBeTruthy()
    // the options' own cancel goes back to the card; "close ✕" closes it
    fireEvent.click(within(c).getByRole('button', { name: 'cancel' }))
    expect(within(card()).queryByRole('textbox')).toBeNull()
    fireEvent.click(within(card()).getByRole('button', { name: 'close ✕' }))
    expect(card()).toBeNull()
    open('b1')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(card()).toBeNull()
  })

  it('a line’s card closes on a tap in edit mode too: it has no editor to lose', () => {
    render(<Wall edit />)
    const c = open('l1')
    expect(within(c).queryByRole('button', { name: 'edit' })).toBeNull()
    touch(within(c).getByText(LINE.entry))
    expect(card()).toBeNull()
  })

  it('"close ✕" is on every card, a real button a keyboard reaches; a read-only bloom gets no instruction line', () => {
    render(<Wall />)
    for (const id of ['b1', 'b2', 'b3', 'b4', 'b5', 'l1']) {
      const c = open(id)
      const close = within(c).getByRole('button', { name: 'close ✕' })
      expect(close.tagName).toBe('BUTTON')
      expect(c.textContent).not.toMatch(/tap to close|counts as read/)
      fireEvent.click(close)
      expect(card()).toBeNull()
    }
  })
})

// The card as Threads and a need's page open it: always with the edit
// options (neither has an edit mode). Tested on the card itself.
describe('the card with its edit options always on (Threads, a need’s page): 40b', () => {
  const tap = el => { fireEvent.pointerDown(el, { pointerId: 1, clientX: 120, clientY: 400 }); fireEvent.pointerUp(el, { pointerId: 1, clientX: 120, clientY: 400 }); fireEvent.click(el, { clientX: 120, clientY: 400 }) }
  const mount = (row = ROWS[2]) => {
    const onClose = vi.fn()
    const onToggle = vi.fn()
    render(<MemoryRouter><OpenCard row={row} editable userId="u" canvas={STATE.canvas} onToggle={onToggle} onClose={onClose} /></MemoryRouter>)
    return { onClose, onToggle }
  }
  it('a tap on its content closes it', () => {
    for (const where of [c => c.children[1], c => within(c).getByText('“begin where you are.”'), c => c.lastElementChild.firstElementChild]) {
      const { onClose } = mount()
      tap(where(card()))
      expect(onClose).toHaveBeenCalledTimes(1)
      cleanup()
    }
  })
  it('every kind closes on a tap', () => {
    for (const row of ROWS) {
      const { onClose } = mount(row)
      tap(card().children[1])
      expect(onClose, row.kind).toHaveBeenCalledTimes(1)
      cleanup()
    }
  })
  it('the chip, "edit" and "close ✕" are controls: each does its own job once', () => {
    const { onClose, onToggle } = mount()
    tap(within(card()).getByRole('button', { name: 'take off today' }))
    expect(onToggle).toHaveBeenCalledTimes(1)
    expect(onClose).not.toHaveBeenCalled()
    tap(within(card()).getByRole('button', { name: 'close ✕' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
  it('with the editor open it does not close on a tap; cancel goes back, and then a tap closes it', () => {
    const { onClose } = mount()
    fireEvent.click(within(card()).getByRole('button', { name: 'edit' }))
    tap(card().children[1])
    tap(card().firstElementChild)
    tap(within(card()).getByRole('textbox', { name: 'your words' }))
    expect(onClose).not.toHaveBeenCalled()
    expect(within(card()).getByRole('textbox', { name: 'your words' })).toBeTruthy()
    fireEvent.click(within(card()).getByRole('button', { name: 'cancel' }))
    expect(within(card()).queryByRole('textbox')).toBeNull()
    tap(card().children[1])
    expect(onClose).toHaveBeenCalledTimes(1)
  })
  it('a drag or a held press on it still does not close it', () => {
    const { onClose } = mount()
    const body = card().children[1]
    fireEvent.pointerDown(body, { pointerId: 1, clientX: 120, clientY: 400 })
    fireEvent.pointerMove(body, { pointerId: 1, clientX: 120, clientY: 340 })
    fireEvent.pointerUp(body, { pointerId: 1, clientX: 120, clientY: 340 })
    fireEvent.click(body, { clientX: 120, clientY: 340 })
    expect(onClose).not.toHaveBeenCalled()
  })
  it('the need page and Threads open it this way', () => {
    expect(src('screens/mandala/MandalaFocus.jsx')).toMatch(/<OpenCard[\s\S]{0,200}editable/)
    // the rule is in the card, not in what opens it
    expect(src('screens/today/OpenCard.jsx')).toMatch(/useTapToClose\(\{ on: !editing, bodyRef, onClose \}\)/)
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
    expect(c.firstElementChild.textContent).toBe('quoteclose ✕')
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
