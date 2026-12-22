import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

// No network: the page only reads today's entries.
vi.mock('../../src/lib/store', () => ({
  loadCustomTags: vi.fn(() => Promise.resolve([])),
  addOwnTag: vi.fn(),
  todayKey: () => '2026-12-18',
  addCapture: vi.fn(),
  uploadNoteImage: vi.fn(),
  loadJournalEntries: vi.fn(() => Promise.resolve([])),
}))

const { default: BloomWrite } = await import('../../src/screens/write/BloomWrite')
const { default: WordsSheet } = await import('../../src/screens/write/WordsSheet')

const STATE = { userId: 'u-1', canvas: { rest: 'function' }, customNeeds: [], moods: [], checkins: {} }

function mountWrite(variant, onClose, preset = { kind: 'link', onToday: true, needId: 'rest' }) {
  return render(
    <MemoryRouter>
      <BloomWrite state={STATE} variant={variant} preset={preset} onClose={onClose} />
    </MemoryRouter>,
  )
}

function listen(name) {
  const seen = []
  const on = e => seen.push(e.detail)
  window.addEventListener(name, on)
  return { seen, stop: () => window.removeEventListener(name, on) }
}

afterEach(() => { cleanup(); localStorage.clear() })

describe('one way to write (13d)', () => {
  it('the words screen opens the writing rooms, and closes itself', () => {
    const onClose = vi.fn()
    render(<WordsSheet state={STATE} preset={{ kind: 'words', onToday: false }} onClose={onClose} />)
    const ev = listen('maslow:open-shapes')
    fireEvent.click(screen.getByRole('button', { name: 'the writing rooms →' }))
    ev.stop()
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(ev.seen).toEqual([{}])
  })

  it('the photo and link sheet writes no words of its own: "+ words" opens the words screen with the same tags', () => {
    const onClose = vi.fn()
    mountWrite('sheet', onClose)
    expect(screen.queryByRole('button', { name: '+ quote' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'words only' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'free write' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'the writing rooms →' })).toBeNull()
    const ev = listen('maslow:open-capture')
    fireEvent.click(screen.getByRole('button', { name: '+ words' }))
    ev.stop()
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(ev.seen).toEqual([{ kind: 'words', onToday: true, needId: 'rest' }])
  })

  it('the desktop page is for a photo or a link too, and has no link to /write', () => {
    const { container } = mountWrite('page', undefined, { kind: 'link', onToday: false, needId: null })
    expect(container.querySelector('a[href="/write"]')).toBeNull()
    expect(screen.getByText('a link')).toBeTruthy()
    expect(screen.getByRole('button', { name: '+ words' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: '+ quote' })).toBeNull()
  })

  it('words left in the old write sheet move to the words screen, nothing lost', () => {
    localStorage.setItem('bloom_write_draft', JSON.stringify({ kind: 'quote', text: 'begin where you are.', source: 'a friend' }))
    render(<WordsSheet state={STATE} preset={{ kind: 'words', onToday: false }} onClose={() => {}} />)
    expect(screen.getByLabelText('the quote').value).toBe('begin where you are.')
    expect(screen.getByRole('switch', { name: /someone else/ }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByPlaceholderText('book, person, where you heard it').value).toBe('a friend')
    expect(localStorage.getItem('bloom_write_draft')).toBeNull()
  })

  it('a free write left in the old sheet moves over when a link is opened first', () => {
    localStorage.setItem('bloom_write_draft', JSON.stringify({ kind: 'entry', text: 'still thinking about it' }))
    mountWrite('sheet', () => {})
    expect(JSON.parse(localStorage.getItem('bloom_words_draft'))).toEqual({ text: 'still thinking about it', quote: false, source: '' })
  })

  it('a photo or link draft stays with the photo and link sheet', () => {
    localStorage.setItem('bloom_write_draft', JSON.stringify({ kind: 'link', linkUrl: 'example.test/a' }))
    render(<WordsSheet state={STATE} preset={{ kind: 'words', onToday: false }} onClose={() => {}} />)
    expect(JSON.parse(localStorage.getItem('bloom_write_draft')).linkUrl).toBe('example.test/a')
    expect(screen.getByLabelText('your words').value).toBe('')
  })

  it('the old composer’s words carry over too', () => {
    localStorage.setItem('loam_composer_draft', 'an old line')
    render(<WordsSheet state={STATE} preset={{ kind: 'words', onToday: false }} onClose={() => {}} />)
    expect(screen.getByLabelText('your words').value).toBe('an old line')
    expect(localStorage.getItem('loam_composer_draft')).toBeNull()
  })
})
