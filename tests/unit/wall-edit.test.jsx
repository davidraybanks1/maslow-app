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
const { packWall } = await import('../../src/lib/scrollWall')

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
  return <KeptForToday rows={ROWS} deck={DECK} onToggle={() => {}} onImage={onImage} scroll userId="u-1" onAdd={() => {}} editMode={edit} onEditMode={setEdit} />
}
const tile = id => document.querySelector(`[aria-controls="kept-open-${id}"]`)
const editBtn = () => screen.getByRole('button', { name: /^(edit|done)$/ })
const EDIT_OPTIONS = /^(edit|on today|take off today|put on today|delete)$|clear|sharp/

describe('the edit square', () => {
  it('sits second, after add, the same size (one cell)', () => {
    render(<Wall />)
    const tiles = [...document.querySelectorAll('[data-wall="before"] > *')]
    expect(tiles[0].getAttribute('aria-label')).toBe('add to your scroll')
    expect(tiles[1].textContent).toBe('edit')
    const wall = packWall([{ type: 'add', id: 'add' }, { type: 'edit', id: 'edit' }, ...ROWS.map(r => ({ type: 'row', id: r.id, row: r }))], { cols: 4, width: 416 })
    const [add, edit] = wall.tiles
    expect([add.kind, add.col, add.top, add.w]).toEqual(['add', 0, 0, 1])
    expect([edit.kind, edit.col, edit.top, edit.w]).toEqual(['edit', 1, 0, 1])
    expect([edit.width, edit.h]).toEqual([add.width, add.h])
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
    const region = screen.getByRole('region', { name: 'the whole entry' })
    expect(region.firstElementChild.textContent).toMatch(/^dec 19 · \d{1,2}:\d\d[AP]M/i)
    expect(region.firstElementChild.textContent).not.toMatch(/[○△□]|calm/)
    expect(region.textContent).toContain('slower is not the same as behind.')
    expect(await within(region).findByText('one quiet hour is enough to start.')).toBeTruthy()
    noOptions(region)
    expect(within(region).getByRole('button', { name: 'fold ↑' })).toBeTruthy()
  })

  it('photo: the photo and "view photo", no edit options; "view photo" does not fold', () => {
    const onImage = vi.fn()
    render(<Wall onImage={onImage} />)
    fireEvent.click(tile('b'))
    const region = screen.getByRole('region', { name: 'the photo' })
    noOptions(region)
    fireEvent.click(within(region).getByRole('button', { name: 'view photo' }))
    expect(onImage).toHaveBeenCalledWith('x.jpg')
    expect(screen.getByRole('region', { name: 'the photo' })).toBeTruthy()
  })

  it('link: its title, address and "open link →", no edit options; the link does not fold', () => {
    render(<Wall />)
    fireEvent.click(tile('c'))
    const region = screen.getByRole('region', { name: 'the link' })
    expect(region.textContent).toContain('a page worth keeping')
    noOptions(region)
    fireEvent.click(within(region).getByRole('link', { name: 'open link →' }))
    expect(screen.getByRole('region', { name: 'the link' })).toBeTruthy()
  })

  it('note: its words, no "edit"', () => {
    render(<Wall />)
    fireEvent.click(tile('note-n1'))
    const region = screen.getByRole('region', { name: 'the whole note' })
    expect(region.textContent).toContain('take up space.')
    noOptions(region)
  })

  it('a tap on the card folds it; so do "fold ↑" and Escape', () => {
    render(<Wall />)
    fireEvent.click(tile('a'))
    fireEvent.click(screen.getByText('slower is not the same as behind.'))
    expect(screen.queryByRole('region', { name: 'the whole entry' })).toBeNull()
    fireEvent.click(tile('note-n1'))
    fireEvent.click(screen.getByRole('region', { name: 'the whole note' }))
    expect(screen.queryByRole('region', { name: 'the whole note' })).toBeNull()
    fireEvent.click(tile('a'))
    fireEvent.click(screen.getByRole('button', { name: 'fold ↑' }))
    expect(screen.queryByRole('region', { name: 'the whole entry' })).toBeNull()
    fireEvent.click(tile('a'))
    fireEvent.keyDown(screen.getByRole('region', { name: 'the whole entry' }), { key: 'Escape' })
    expect(screen.queryByRole('region', { name: 'the whole entry' })).toBeNull()
  })

  it('one card open at a time: opening another folds the first', () => {
    render(<Wall />)
    fireEvent.click(tile('a'))
    fireEvent.click(tile('c'))
    expect(screen.queryByRole('region', { name: 'the whole entry' })).toBeNull()
    expect(screen.getByRole('region', { name: 'the link' })).toBeTruthy()
    expect(tile('a').getAttribute('aria-expanded')).toBe('false')
  })
})

describe('edit on: an opened card has all its edit options', () => {
  it('the today chip and "edit"; a tap on the card does not fold it', () => {
    render(<Wall />)
    fireEvent.click(editBtn())
    fireEvent.click(tile('a'))
    const region = screen.getByRole('region', { name: 'the whole entry' })
    expect(within(region).getByRole('button', { name: 'edit' })).toBeTruthy()
    const chips = within(region).getByRole('group', { name: 'today' })
    expect(within(chips).getByRole('button', { name: 'take off today' })).toBeTruthy()
    fireEvent.click(screen.getByText('slower is not the same as behind.'))
    expect(screen.getByRole('region', { name: 'the whole entry' })).toBeTruthy()
  })

  it('edit opens the editor, with delete', () => {
    render(<Wall />)
    fireEvent.click(editBtn())
    fireEvent.click(tile('a'))
    fireEvent.click(within(screen.getByRole('region', { name: 'the whole entry' })).getByRole('button', { name: 'edit' }))
    expect(screen.getByRole('button', { name: /delete/ })).toBeTruthy()
  })

  it('turning edit mode on or off keeps an open card open, showing or hiding its options', () => {
    render(<Wall />)
    fireEvent.click(tile('a'))
    expect(screen.queryByRole('group', { name: 'today' })).toBeNull()
    fireEvent.click(editBtn())
    expect(screen.getByRole('region', { name: 'the whole entry' })).toBeTruthy()
    expect(screen.getByRole('group', { name: 'today' })).toBeTruthy()
    // off again while the editor is open: back to the card as saved
    fireEvent.click(within(screen.getByRole('region', { name: 'the whole entry' })).getByRole('button', { name: 'edit' }))
    fireEvent.click(editBtn())
    const region = screen.getByRole('region', { name: 'the whole entry' })
    expect(region.textContent).toContain('slower is not the same as behind.')
    expect(within(region).queryByRole('textbox')).toBeNull()
    expect(within(region).queryByRole('group')).toBeNull()
  })

  it('the tiles keep aria-expanded and aria-controls', () => {
    render(<Wall />)
    expect(tile('a').getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(editBtn())
    expect(tile('a').getAttribute('aria-expanded')).toBe('false')
    expect(tile('c').getAttribute('aria-controls')).toBe('kept-open-c')
  })
})
