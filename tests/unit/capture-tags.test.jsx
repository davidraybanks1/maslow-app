import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const addCapture = vi.fn(() => Promise.resolve({ data: { id: 'new' }, error: null }))
vi.mock('../../src/lib/store', () => ({
  todayKey: () => '2026-12-20',
  addCapture: (...a) => addCapture(...a),
  uploadNoteImage: vi.fn(),
  loadJournalEntries: vi.fn(() => Promise.resolve([])),
}))

const { default: BloomWrite } = await import('../../src/screens/write/BloomWrite')
const STATE = { userId: 'u-1', canvas: { rest: 'function', movement: 'function' }, customNeeds: [], moods: [], checkins: {} }

afterEach(() => { cleanup(); localStorage.clear(); addCapture.mockClear() })

const mount = preset => render(<MemoryRouter><BloomWrite state={STATE} variant="sheet" preset={preset} onClose={() => {}} /></MemoryRouter>)

describe('tags after the capture', () => {
  it('from the add square: for today on, + lens and + need, then "keep it"', async () => {
    mount({ kind: 'link', onToday: true, needId: null })
    expect(screen.getByRole('button', { name: /for today/ }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'add a lens' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'add a need' }))
    fireEvent.click(screen.getByRole('button', { name: 'rest' }))
    expect(screen.getByRole('button', { name: 'need: rest, change it' })).toBeTruthy()
    fireEvent.change(screen.getByPlaceholderText('example.com/something'), { target: { value: 'example.test/a' } })
    fireEvent.click(screen.getByRole('button', { name: 'keep it' }))
    await waitFor(() => expect(addCapture).toHaveBeenCalled())
    expect(addCapture.mock.calls[0][3]).toMatchObject({ kind: 'link', on_today: true, need_id: 'rest' })
  })

  it('a lens is optional and can be picked after', () => {
    mount({ kind: 'link', onToday: true, needId: null })
    fireEvent.click(screen.getByRole('button', { name: 'add a lens' }))
    fireEvent.click(screen.getByRole('button', { name: /calm/ }))
    expect(screen.getByRole('button', { name: 'lens: calm, change it' })).toBeTruthy()
  })

  it('offers no screenshot of its own: a photo is chosen from the photos', () => {
    mount({ kind: 'link', onToday: false, needId: null })
    expect(screen.queryByRole('button', { name: /screenshot/ })).toBeNull()
    expect(screen.getByRole('button', { name: '+ photo' })).toBeTruthy()
  })

  it('an image from the add square opens the camera or the photos at once', () => {
    const clicks = []
    const orig = HTMLInputElement.prototype.click
    HTMLInputElement.prototype.click = function () { clicks.push(this.getAttribute('capture')) }
    try {
      mount({ kind: 'photo', onToday: true, needId: null, source: 'camera' })
      cleanup()
      mount({ kind: 'photo', onToday: true, needId: null, source: 'library' })
    } finally { HTMLInputElement.prototype.click = orig }
    expect(clicks).toEqual(['environment', null])
  })
})
