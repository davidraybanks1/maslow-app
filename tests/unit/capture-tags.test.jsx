import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react'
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
  it('from the add square: inspo (on today) on, + lens and + need, then "keep it"', async () => {
    mount({ kind: 'link', onToday: true, needId: null })
    expect(screen.getByRole('button', { name: 'inspo' }).getAttribute('aria-pressed')).toBe('true')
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

  it('inspo asks where it shows; with a need waits for one of the mandala’s needs', async () => {
    mount({ kind: 'link', onToday: true, needId: null })
    fireEvent.change(screen.getByPlaceholderText('example.com/something'), { target: { value: 'example.test/a' } })
    expect(screen.getByText('where should it show?')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'on today' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'with a need' }))
    expect(screen.getByRole('button', { name: 'keep it' }).disabled).toBe(true)
    expect(screen.getByText('choose a need for it.')).toBeTruthy()
    fireEvent.click(within(screen.getByRole('group', { name: 'which need' })).getByRole('button', { name: 'rest' }))
    fireEvent.click(screen.getByRole('button', { name: 'keep it' }))
    await waitFor(() => expect(addCapture).toHaveBeenCalled())
    const row = addCapture.mock.calls[0][3]
    expect(row).toMatchObject({ inspo_need: 'rest' })
    expect(row).not.toHaveProperty('on_today')
  })

  it('inspo off: neither column', async () => {
    mount({ kind: 'link', onToday: true, needId: null })
    fireEvent.change(screen.getByPlaceholderText('example.com/something'), { target: { value: 'example.test/a' } })
    fireEvent.click(screen.getByRole('button', { name: 'inspo' }))
    expect(screen.queryByText('where should it show?')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'keep it' }))
    await waitFor(() => expect(addCapture).toHaveBeenCalled())
    expect(addCapture.mock.calls[0][3]).not.toHaveProperty('on_today')
    expect(addCapture.mock.calls[0][3]).not.toHaveProperty('inspo_need')
  })
})
