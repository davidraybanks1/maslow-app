import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'

// a fake supabase: the journal table may not have tile_bg yet
const inserts = []
const selects = []
let hasStyle = false
const missing = name => ({ data: null, error: { code: '42703', message: `column journal.${name} does not exist` } })
vi.mock('../../src/lib/supabase', () => {
  const insert = row => {
    const res = async () => {
      inserts.push(row)
      if (!hasStyle && 'tile_bg' in row) return missing('tile_bg')
      return { data: { ...row }, error: null, status: 201 }
    }
    return { then: (ok, bad) => res().then(ok, bad), select: () => ({ single: res }) }
  }
  const select = cols => {
    selects.push(cols)
    const q = { eq: () => q, order: () => q, limit: async () => (!hasStyle && cols.includes('tile_bg') ? missing('tile_bg') : { data: [{ id: 'r', cols }], error: null }) }
    return q
  }
  return { supabase: { from: () => ({ insert, select }) } }
})
vi.mock('@sentry/capacitor', () => ({ captureException: () => {}, addBreadcrumb: () => {}, withScope: () => {} }))

const { addCapture, loadKeptForToday } = await import('../../src/lib/store')
// (phase 45) words are kept in the outbox and sent later: these send them
const { sendWaiting, waiting } = await import('./helpers/sendWaiting')
const { capturePayload } = await import('../../src/lib/capture')
const { storedBg, shownBg, onDark, lastBg, rememberBg, PALETTE } = await import('../../src/lib/wordsStyle')
const { noteField } = await import('../../src/lib/scrollWall')
const { Tile } = await import('../../src/components/bloom/index.jsx')
const { default: WordsSheet } = await import('../../src/screens/write/WordsSheet')

const STATE = { userId: 'u-1', canvas: { rest: 'function' }, customNeeds: [], moods: [], checkins: {} }

beforeEach(() => { inserts.length = 0; selects.length = 0; localStorage.clear() })
afterEach(cleanup)

describe('the palette', () => {
  it('seven backgrounds, no red; white words on green and ink only', () => {
    expect(PALETTE.map(p => p.key)).toEqual(['white', 'pink', 'blue', 'gold', 'sage', 'green', 'ink'])
    expect(PALETTE.map(p => p.hex)).toEqual(['#FFFFFF', '#F4C4D0', '#B4D0EA', '#F2AE1A', '#A8BFA0', '#1E3B2E', '#0C0C10'])
    expect(PALETTE.filter(p => onDark(p.key)).map(p => p.key)).toEqual(['green', 'ink'])
  })
  it('stores nothing for a tile’s own background', () => {
    expect(storedBg('entry', 'white')).toBeNull()
    expect(storedBg('quote', 'ink')).toBeNull()
    expect(storedBg('entry', 'ink')).toBe('ink')
    expect(storedBg('quote', 'white')).toBe('white')
    expect(storedBg('entry', 'red')).toBeNull()
    expect(shownBg('entry', null)).toBe('white')
    expect(shownBg('quote', null)).toBe('ink')
  })
  it('remembers the last choice on the device, and does without storage', () => {
    expect(lastBg()).toBeNull()
    rememberBg('sage')
    expect(lastBg()).toBe('sage')
    const get = Storage.prototype.getItem
    Storage.prototype.getItem = () => { throw new Error('no storage') }
    try { expect(lastBg()).toBeNull() } finally { Storage.prototype.getItem = get }
  })
  it('a note takes the background chosen for it', () => {
    expect(noteField({ id: 'n', tile_bg: 'gold' })).toBe('gold')
    expect(['white', 'pink', 'blue']).toContain(noteField({ id: 'n' }))
  })
})

describe('saving words', () => {
  it('unstyled words send no style column (only their kind)', () => {
    expect(capturePayload({ kind: 'entry', text: 'one line.', tileBg: 'white' })).toEqual({ entry: 'one line.', kind: 'entry' })
    expect(capturePayload({ kind: 'quote', text: 'begin.', tileBg: 'ink' })).toEqual({ entry: 'begin.', kind: 'quote' })
    expect(capturePayload({ kind: 'entry', text: 'one line.' })).toEqual({ entry: 'one line.', kind: 'entry' })
    expect(capturePayload({ kind: 'entry', text: 'one line.', tileBg: 'pink' })).toEqual({ entry: 'one line.', kind: 'entry', tile_bg: 'pink' })
    expect(capturePayload({ kind: 'link', linkUrl: 'example.test', tileBg: 'pink' })).not.toHaveProperty('tile_bg')
  })
  it('before the migration, styled words are kept plain', async () => {
    hasStyle = false
    const { data, error } = await addCapture('u-1', '2026-12-20', null, { entry: 'one line.', tile_bg: 'pink' })
    expect(error).toBeFalsy()
    expect(data.entry).toBe('one line.')
    const [answer] = await sendWaiting('u-1')
    expect(answer.error).toBeNull()
    expect(inserts).toHaveLength(2)
    expect(inserts[1]).not.toHaveProperty('tile_bg')
  })
  it('the wall still loads before the migration, without the style', async () => {
    hasStyle = false
    const rows = await loadKeptForToday('u-1')
    expect(rows).toHaveLength(1)
    expect(selects[0]).toContain('tile_bg')
    expect(selects[1]).not.toContain('tile_bg')
    hasStyle = true
    selects.length = 0
    await loadKeptForToday('u-1')
    expect(selects).toHaveLength(1)
  })
})

describe('a tile with no background chosen', () => {
  it('renders exactly as before', () => {
    const plain = render(<Tile kind="entry" text="one line." bare dark />).container.firstElementChild.className
    cleanup()
    const nulled = render(<Tile kind="entry" bg={undefined} text="one line." bare dark />).container.firstElementChild.className
    expect(nulled).toBe(plain)
    expect(plain).not.toMatch(/tileBg|field/)
    cleanup()
    const quote = render(<Tile kind="quote" text="begin." bare dark />).container.firstElementChild.className
    expect(quote).toMatch(/tileDark/)
    expect(quote).not.toMatch(/tileBg/)
  })
  it('a chosen one sets its field, white words on the dark ones', () => {
    const cls = bg => { cleanup(); return render(<Tile kind="entry" bg={bg} text="one line." bare dark />).container.firstElementChild.className }
    expect(cls('pink')).toMatch(/tileBg.*fieldPink/)
    expect(cls('green')).toMatch(/fieldGreen/)
    expect(cls('ink')).toMatch(/fieldInk/)
  })
})

describe('the words screen', () => {
  const mount = () => render(<WordsSheet state={STATE} preset={{ kind: 'words', onToday: true, needId: null }} onClose={() => {}} />)
  const tile = () => document.querySelector('[data-shape] > div > div')

  it('one field, someone else’s, a preview, the background, the tags and keep it', () => {
    mount()
    expect(screen.getByRole('heading', { name: 'words' })).toBeTruthy()
    const box = screen.getByRole('textbox', { name: 'your words' })
    expect(document.activeElement).toBe(box)
    expect(box.maxLength).toBe(20000)
    expect(screen.getByRole('switch', { name: /someone else’s/ }).getAttribute('aria-checked')).toBe('false')
    expect(screen.getByText('how it will sit on the wall')).toBeTruthy()
    expect(screen.getAllByRole('radio')).toHaveLength(7)
    expect(screen.getByRole('button', { name: 'on today' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'keep it' }).disabled).toBe(true)
  })

  it('the background row picks one and the preview follows', () => {
    mount()
    fireEvent.change(screen.getByRole('textbox', { name: 'your words' }), { target: { value: 'take up space.' } })
    expect(screen.getByRole('radio', { name: 'white' }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getByRole('radio', { name: 'pink' }))
    expect(screen.getByRole('radio', { name: 'pink' }).getAttribute('aria-checked')).toBe('true')
    expect(tile().className).toMatch(/fieldPink/)
    expect(tile().textContent).toBe('take up space.')
    fireEvent.click(screen.getByRole('radio', { name: 'green' }))
    expect(tile().className).toMatch(/fieldGreen/)
    expect(lastBg()).toBe('green')
  })

  it('length decides the tile: a short line is type, a long one an entry with read more', () => {
    mount()
    const box = screen.getByRole('textbox', { name: 'your words' })
    fireEvent.change(box, { target: { value: 'take up space.' } })
    expect(['S', 'W', 'T', 'M']).toContain(document.querySelector('[data-shape]').dataset.shape)
    fireEvent.change(box, { target: { value: 'i keep saying i need more time. '.repeat(8) } })
    expect(document.querySelector('[data-shape]').dataset.shape).toBe('L')
  })

  it('someone else’s: a source line, ink by default, saved as a quote', async () => {
    mount()
    fireEvent.change(screen.getByRole('textbox', { name: 'your words' }), { target: { value: 'you don’t have to be certain to begin.' } })
    fireEvent.click(screen.getByRole('switch', { name: /someone else’s/ }))
    expect(screen.getByRole('radio', { name: 'ink' }).getAttribute('aria-checked')).toBe('true')
    fireEvent.change(screen.getByPlaceholderText('book, person, where you heard it'), { target: { value: 'a friend' } })
    hasStyle = true
    fireEvent.click(screen.getByRole('button', { name: 'keep it' }))
    await waitFor(() => expect(waiting('u-1')).toHaveLength(1))
    await sendWaiting('u-1')
    expect(inserts).toHaveLength(1)
    expect(inserts[0]).toMatchObject({ entry: 'you don’t have to be certain to begin.', kind: 'quote', link_title: 'a friend', on_today: true })
    expect(inserts[0]).not.toHaveProperty('tile_bg')
  })

  it('plain words with no styling save only the words and their kind', async () => {
    mount()
    fireEvent.change(screen.getByRole('textbox', { name: 'your words' }), { target: { value: 'one line.' } })
    fireEvent.click(screen.getByRole('button', { name: 'on today' }))
    fireEvent.click(screen.getByRole('button', { name: 'keep it' }))
    await waitFor(() => expect(waiting('u-1')).toHaveLength(1))
    await sendWaiting('u-1')
    expect(inserts).toHaveLength(1)
    // (its id and its moment are made on the phone, phase 45)
    expect(Object.keys(inserts[0]).sort()).toEqual(['created_at', 'date_key', 'entry', 'id', 'kind', 'slot', 'user_id'])
    expect(inserts[0].kind).toBe('entry')
  })
})
