import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react'
import { useState } from 'react'

vi.mock('../../src/lib/store', () => ({
  loadCustomTags: vi.fn(() => Promise.resolve([])),
  addOwnTag: vi.fn(),
  loadRewriteFor: vi.fn(() => Promise.resolve({ id: 'rw', one_line: 'one quiet hour is enough to start.' })),
  updateScrollItem: vi.fn(() => Promise.resolve({ error: null })),
  deleteJournalEntry: vi.fn(() => Promise.resolve({ error: null })),
  updateNoteDeckCard: vi.fn(() => Promise.resolve({ data: null, error: null })),
  signedNoteImageUrl: vi.fn(() => Promise.resolve(null)),
}))

const { default: KeptForToday } = await import('../../src/screens/today/KeptForToday')
const { packWall, wallOverlaps } = await import('../../src/lib/scrollWall')

afterEach(cleanup)

const ROWS = [
  { id: 'a', kind: 'entry', entry: 'slower is not the same as behind.', on_today: true, created_at: '2026-12-19T07:40:00Z', date_key: '2026-12-19' },
  { id: 'b', kind: 'photo', image_url: 'x.jpg', entry: '', on_today: true, created_at: '2026-12-18T07:40:00Z' },
  { id: 'c', kind: 'link', link_url: 'https://example.test/a', link_title: 'a page worth keeping', entry: '', on_today: true, created_at: '2026-12-17T07:40:00Z' },
]
const DECK = [{ id: 'n1', text: 'take up space.' }]

// Today's wall, holding the edit mode as Today does
function Wall({ onImage = () => {} }) {
  const [edit, setEdit] = useState(false)
  return <KeptForToday rows={ROWS} deck={DECK} onToggle={() => {}} onImage={onImage} scroll userId="u-1" editMode={edit} onEditMode={setEdit} />
}
const tile = id => document.querySelector(`[data-wall-id="${id}"] button`)
// (phase 37: on a phone the opened card is the full-screen dialog)
const openCard = () => screen.queryByRole('dialog')
const metaOf = card => card.querySelector('[class*="foot"] > span').textContent
const editBtn = () => screen.getByRole('button', { name: /^(edit|done)$/ })
const EDIT_OPTIONS = /^(edit|on today|take off today|put on today|delete)$|clear|sharp/

describe('the edit square', () => {
  it('closes the first row on the right, one cell, after that row’s cards in the DOM; no add tile (32a)', () => {
    render(<Wall />)
    const tiles = [...document.querySelectorAll('[data-wall="before"] > *')]
    const at = tiles.findIndex(el => el.matches('[data-edit-square]'))
    expect(tiles[at].textContent).toBe('edit')
    // the first bloom comes first, at the left edge; then the rest of the row; then edit
    expect(tiles[0].matches('[data-wall-id]')).toBe(true)
    expect([tiles[0].style.left, tiles[0].style.top]).toEqual(['0px', '0px'])
    expect(at).toBeGreaterThan(0)
    for (const el of tiles.slice(0, at)) {
      expect(el.style.top).toBe('0px')
      expect(parseFloat(el.style.left)).toBeLessThan(parseFloat(tiles[at].style.left))
    }
    for (const el of tiles.slice(at + 1)) expect(parseFloat(el.style.top)).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: 'add to your scroll' })).toBeNull()
    const wall = packWall([{ type: 'edit', id: 'edit' }, ...ROWS.map(r => ({ type: 'row', id: r.id, row: r }))], { cols: 4, width: 416 })
    const edit = wall.tiles.find(t => t.kind === 'edit')
    expect([edit.col, edit.top, edit.w, edit.h]).toEqual([3, 0, 1, 98])
  })

  // whatever the first bloom is, the first row is full: the bloom at the left
  // edge, nothing empty before the square, the square in the last column
  describe('the first row, for each kind of first bloom', () => {
    const J = (id, row) => ({ type: 'row', id, row: { id, entry: '', ...row } })
    const LONG = 'i keep saying i need more time. what i think i need is one quiet hour with nothing in it. not a plan, not a list. yesterday i got twenty minutes by accident, on the walk home.'
    const REST = [
      J('e1', { entry: 'rest is part of the work.' }), J('e2', { entry: 'take up space.' }), J('e3', { entry: 'slower.' }),
      J('p9', { kind: 'photo', image_url: 'u' }), J('k9', { kind: 'link', link_url: 'https://example.test', link_title: 'a line' }),
      J('e4', { entry: 'one quiet hour.' }), J('e5', { entry: 'begin.' }),
    ]
    const FIRSTS = {
      'a short line': J('f', { entry: 'begin.' }),
      'a quote (a full-width band)': J('f', { kind: 'quote', entry: 'you don’t have to be certain to begin.' }),
      'a long quote (two rows)': J('f', { kind: 'quote', entry: 'you don’t have to be certain to begin, and you don’t have to be finished to rest. both of those are allowed on the same day, more than once.' }),
      'a wide photo': J('f', { kind: 'photo', image_url: 'u' }),
      'a portrait photo': J('fp', { kind: 'photo', image_url: 'u' }),
      'a photo with the person’s words': J('f', { kind: 'photo', image_url: 'u', overlay: { texts: [{ text: 'did it.', x: 0.1, y: 0.7 }] } }),
      'a sound with its line (four columns)': J('f', { kind: 'sound', audio_ms: 9000, entry: 'rain on the roof' }),
      'a sound': J('f', { kind: 'sound', audio_ms: 9000 }),
      'a link': J('f', { kind: 'link', link_url: 'https://example.test', link_title: 'the case for slow mornings' }),
      'a long entry': J('f', { entry: LONG }),
      'an anchor': { type: 'row', id: 'anchor-f', anchor: true, row: { id: 'f', kind: 'quote', entry: 'an anchor to read each day.' }, source: { id: 'f' } },
    }
    for (const [cols, width] of [[4, 416], [7, 868]]) {
      for (const [name, first] of Object.entries(FIRSTS)) {
        it(`${name}, ${cols} columns`, () => {
          const ratios = { f: 1.78, fp: 0.75, p9: 1 }
          const wall = packWall([{ type: 'edit', id: 'edit' }, first, ...REST], { cols, width, ratios })
          const edit = wall.tiles.find(t => t.kind === 'edit')
          expect([edit.col, edit.top, edit.w]).toEqual([cols - 1, 0, 1])
          const f = wall.tiles.find(t => t.item === first)
          expect(f.top).toBe(0)
          // every column of the first row is taken: no hole at the left, none before the square
          const row = wall.tiles.filter(t => t.top === 0)
          const taken = new Set(row.flatMap(t => Array.from({ length: t.w }, (_, k) => t.col + k)))
          expect([...taken].sort((a, b) => a - b)).toEqual(Array.from({ length: cols }, (_, c) => c))
          // the first bloom starts the row (a photo with words on it stays off a phone's edge column)
          if (!(cols === 4 && /words/.test(name))) expect(f.col).toBe(0)
          expect(f.col + f.w).toBeLessThanOrEqual(cols - 1)
          // listed as seen: the first bloom first, the square after the row's cards
          expect(wall.tiles[0]).toBe(f)
          const at = wall.tiles.indexOf(edit)
          expect(wall.tiles.slice(0, at).every(t => t.top === 0)).toBe(true)
          expect(wall.tiles.slice(at + 1).every(t => t.top > 0)).toBe(true)
          expect(wallOverlaps(wall)).toBe(0)
          // a photo keeps its proportions
          if (f.kind === 'photo') expect(Math.abs(f.h - f.width / ratios[first.id])).toBeLessThanOrEqual(f.h * 0.13)
        })
      }
    }
    it('no blooms at all: the square alone, still in the last column', () => {
      const wall = packWall([{ type: 'edit', id: 'edit' }], { cols: 4, width: 416 })
      expect(wall.tiles).toHaveLength(1)
      expect(wall.tiles[0]).toMatchObject({ kind: 'edit', col: 3, top: 0 })
    })
  })

  it('stays where it is in edit mode and with a card open', () => {
    render(<Wall />)
    const where = () => { const b = document.querySelector('[data-edit-square]'); return [b.style.left, b.style.top, b.closest('[data-wall]').dataset.wall] }
    const start = where()
    fireEvent.click(editBtn())
    expect(where()).toEqual(start)
    fireEvent.click(editBtn())
    for (const id of ['a', 'b', 'c']) {
      fireEvent.click(tile(id))
      expect(where()).toEqual(start)
    }
  })

  it('toggles: off by default, on reads "done", pressed; nothing is stored', () => {
    const before = [localStorage.length, sessionStorage.length]
    render(<Wall />)
    expect(editBtn().getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(editBtn())
    expect(editBtn().textContent).toBe('done')
    expect(editBtn().getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(editBtn())
    expect(editBtn().textContent).toBe('edit')
    expect([localStorage.length, sessionStorage.length]).toEqual(before)
  })

  it('on: a quiet frame on every card, hidden from screen readers, no words; off: none', () => {
    const { container } = render(<Wall />)
    const cues = () => container.querySelectorAll('[data-wall-id] [data-edit-cue]')
    const n = container.querySelectorAll('[data-wall-id]').length
    expect(cues()).toHaveLength(0)
    fireEvent.click(editBtn())
    expect(cues()).toHaveLength(n)
    for (const c of cues()) { expect(c.getAttribute('aria-hidden')).toBe('true'); expect(c.textContent).toBe('') }
    // add and edit squares are not cards: no frame
    expect(container.querySelectorAll('[data-wall="before"] > button [data-edit-cue]')).toHaveLength(0)
  })

  it('is not on a wall without an edit mode (threads), where cards stay editable', () => {
    render(<KeptForToday rows={ROWS} deck={[]} onToggle={() => {}} scroll bare userId="u-1" />)
    expect(screen.queryByRole('button', { name: /^(edit|done)$/ })).toBeNull()
    fireEvent.click(tile('a'))
    expect(screen.getByRole('button', { name: 'edit' })).toBeTruthy()
    expect(screen.getByRole('group', { name: 'today' })).toBeTruthy()
  })
})

describe('edit off: an opened card is read-only', () => {
  const noOptions = region => {
    expect(within(region).queryAllByRole('button').map(b => b.textContent.trim()).filter(t => EDIT_OPTIONS.test(t))).toEqual([])
    expect(within(region).queryByRole('group')).toBeNull()
  }

  it('words: what is saved (date, time, the words, the person’s line), no edit options', async () => {
    render(<Wall />)
    fireEvent.click(tile('a'))
    const card = openCard()
    expect(metaOf(card)).toMatch(/^dec 19 · \d{1,2}:\d\d[AP]M/i)
    expect(metaOf(card)).not.toMatch(/[○△□]|calm/)
    expect(card.textContent).toContain('slower is not the same as behind.')
    expect(await within(card).findByText('one quiet hour is enough to start.')).toBeTruthy()
    noOptions(card)
    // the one control: "close ✕" (and, phase 50, the two buttons to the
    // one before and the next, which change nothing)
    expect(within(card).getAllByRole('button').map(b => b.textContent).filter(t => t !== '←' && t !== '→')).toEqual(['close ✕'])
  })

  it('photo: the whole photo, no edit options, and no lightbox', () => {
    const onImage = vi.fn()
    render(<Wall onImage={onImage} />)
    fireEvent.click(tile('b'))
    const card = openCard()
    noOptions(card)
    expect(card.querySelector('figure')).toBeTruthy()
    expect(within(card).queryByRole('button', { name: 'view photo' })).toBeNull()
    expect(onImage).not.toHaveBeenCalled()
  })

  it('link: its title, its site and "read it", no edit options and no box to add words (47)', () => {
    render(<Wall />)
    fireEvent.click(tile('c'))
    const card = openCard()
    expect(card.textContent).toContain('a page worth keeping')
    noOptions(card)
    expect(within(card).getByRole('button', { name: 'read it, example.test' })).toBeTruthy()
    expect(within(card).queryByRole('button', { name: /words from it/ })).toBeNull()
  })

  it('"close ✕" and Escape close it, and focus goes back to its tile', async () => {
    render(<Wall />)
    tile('a').focus()
    fireEvent.click(tile('a'))
    expect(document.activeElement.id).toBe('open-card-head')
    fireEvent.click(screen.getByRole('button', { name: 'close ✕' }))
    expect(openCard()).toBeNull()
    expect(document.activeElement).toBe(tile('a'))
    fireEvent.click(tile('a'))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(openCard()).toBeNull()
  })

  it('one card open at a time: opening another closes the first', () => {
    render(<Wall />)
    fireEvent.click(tile('a'))
    fireEvent.click(tile('c'))
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(openCard().dataset.openCard).toBe('c')
  })
})

describe('edit on: an opened card has all its edit options', () => {
  it('the today chip and "edit", at the card’s foot', () => {
    render(<Wall />)
    fireEvent.click(editBtn())
    fireEvent.click(tile('a'))
    const card = openCard()
    const foot = card.querySelector('[class*="footTools"]')
    expect(within(foot).getByRole('button', { name: 'edit' })).toBeTruthy()
    const chips = within(foot).getByRole('group', { name: 'today' })
    expect(within(chips).getByRole('button', { name: 'take off today' })).toBeTruthy()
  })

  it('edit opens the editor in the same card, on the ground, with delete', () => {
    render(<Wall />)
    fireEvent.click(editBtn())
    fireEvent.click(tile('a'))
    fireEvent.click(within(openCard()).getByRole('button', { name: 'edit' }))
    const card = openCard()
    expect(card.parentElement).toBe(document.body)
    expect(card.className).toMatch(/editing/)
    expect(card.style.background).toBe('')
    expect(within(card).getByRole('textbox', { name: 'your words' })).toBeTruthy()
    expect(within(card).getByRole('button', { name: /delete/ })).toBeTruthy()
    expect(within(card).getByRole('button', { name: 'close ✕' })).toBeTruthy()
  })

  it('turning edit mode on or off keeps an open card open, showing or hiding its options', () => {
    render(<Wall />)
    fireEvent.click(tile('a'))
    expect(screen.queryByRole('group', { name: 'today' })).toBeNull()
    fireEvent.click(editBtn())
    expect(openCard()).toBeTruthy()
    expect(screen.getByRole('group', { name: 'today' })).toBeTruthy()
    // off again while the editor is open: back to the card as saved
    fireEvent.click(within(openCard()).getByRole('button', { name: 'edit' }))
    fireEvent.click(editBtn())
    const card = openCard()
    expect(card.textContent).toContain('slower is not the same as behind.')
    expect(within(card).queryByRole('textbox')).toBeNull()
    expect(within(card).queryByRole('group')).toBeNull()
  })
})
