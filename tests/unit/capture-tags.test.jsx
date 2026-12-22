import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const addCapture = vi.fn(() => Promise.resolve({ data: { id: 'new' }, error: null }))
const loadCustomTags = vi.fn(() => Promise.resolve([{ id: 't1', label: 'quotes' }, { id: 't2', label: 'walks' }]))
const addOwnTag = vi.fn((userId, raw) => Promise.resolve({ tag: { id: 't-new', label: raw.trim().toLowerCase() }, error: null }))
vi.mock('../../src/lib/store', () => ({
  loadCustomTags: (...a) => loadCustomTags(...a),
  addOwnTag: (...a) => addOwnTag(...a),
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
  it('from the add square: on today on, + need, both kept together', async () => {
    mount({ kind: 'link', onToday: true, needId: null })
    expect(screen.getByRole('button', { name: 'on today' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByRole('button', { name: 'inspo' })).toBeNull()
    expect(screen.queryByText('where should it show?')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'add a need' }))
    fireEvent.click(screen.getByRole('button', { name: 'rest' }))
    expect(screen.getByRole('button', { name: 'need: rest, change it' })).toBeTruthy()
    fireEvent.change(screen.getByPlaceholderText('example.com/something'), { target: { value: 'example.test/a' } })
    fireEvent.click(screen.getByRole('button', { name: 'keep it' }))
    await waitFor(() => expect(addCapture).toHaveBeenCalled())
    expect(addCapture.mock.calls[0][3]).toMatchObject({ kind: 'link', on_today: true, need_id: 'rest' })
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

  it('on today off, no need: neither column', async () => {
    mount({ kind: 'link', onToday: true, needId: null })
    fireEvent.change(screen.getByPlaceholderText('example.com/something'), { target: { value: 'example.test/a' } })
    fireEvent.click(screen.getByRole('button', { name: 'on today' }))
    expect(screen.getByRole('button', { name: 'on today' }).getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(screen.getByRole('button', { name: 'keep it' }))
    await waitFor(() => expect(addCapture).toHaveBeenCalled())
    expect(addCapture.mock.calls[0][3]).not.toHaveProperty('on_today')
    expect(addCapture.mock.calls[0][3]).not.toHaveProperty('need_id')
    expect(addCapture.mock.calls[0][3]).not.toHaveProperty('inspo_need')
  })

  it('a need only, then cleared by tapping it again', async () => {
    mount({ kind: 'link', onToday: false, needId: null })
    fireEvent.click(screen.getByRole('button', { name: 'add a need' }))
    fireEvent.click(screen.getByRole('button', { name: 'movement' }))
    fireEvent.click(screen.getByRole('button', { name: 'need: movement, change it' }))
    fireEvent.click(screen.getByRole('button', { name: 'movement' }))
    expect(screen.getByRole('button', { name: 'add a need' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'add a need' }))
    fireEvent.click(screen.getByRole('button', { name: 'rest' }))
    fireEvent.change(screen.getByPlaceholderText('example.com/something'), { target: { value: 'example.test/b' } })
    fireEvent.click(screen.getByRole('button', { name: 'keep it' }))
    await waitFor(() => expect(addCapture).toHaveBeenCalled())
    expect(addCapture.mock.calls[0][3]).toMatchObject({ need_id: 'rest' })
    expect(addCapture.mock.calls[0][3]).not.toHaveProperty('on_today')
  })
})

describe('your own tag after the capture (23)', () => {
  it('opens the person’s own tags after the need; one chosen is kept as custom, beside the others', async () => {
    mount({ kind: 'link', onToday: true, needId: null })
    const chips = [...document.querySelectorAll('button')].map(b => b.textContent)
    expect(chips.indexOf('+ your tag')).toBe(chips.indexOf('+ need') + 1)
    fireEvent.click(screen.getByRole('button', { name: 'add your tag' }))
    await screen.findByRole('button', { name: 'quotes' })
    expect(loadCustomTags).toHaveBeenCalledWith('u-1')
    fireEvent.click(screen.getByRole('button', { name: 'quotes' }))
    expect(screen.getByRole('button', { name: 'your tag: quotes, change it' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'add a need' }))
    fireEvent.click(screen.getByRole('button', { name: 'rest' }))
    fireEvent.change(screen.getByPlaceholderText('example.com/something'), { target: { value: 'example.test/c' } })
    fireEvent.click(screen.getByRole('button', { name: 'keep it' }))
    await waitFor(() => expect(addCapture).toHaveBeenCalled())
    expect(addCapture.mock.calls[0][3]).toMatchObject({ on_today: true, need_id: 'rest', custom: 'quotes' })
  })

  it('a new tag is the person’s own: short, lowercase, added to their tags and chosen', async () => {
    mount({ kind: 'link', onToday: false, needId: null })
    fireEvent.click(screen.getByRole('button', { name: 'add your tag' }))
    const field = await screen.findByRole('textbox', { name: 'new tag' })
    expect(field.getAttribute('maxLength')).toBe('24')
    fireEvent.change(field, { target: { value: 'Small Joys' } })
    expect(field.value).toBe('small joys')
    fireEvent.click(screen.getByRole('button', { name: 'add' }))
    await screen.findByRole('button', { name: 'your tag: small joys, change it' })
    expect(addOwnTag).toHaveBeenCalledWith('u-1', 'small joys', expect.any(Array))
    fireEvent.change(screen.getByPlaceholderText('example.com/something'), { target: { value: 'example.test/d' } })
    fireEvent.click(screen.getByRole('button', { name: 'keep it' }))
    await waitFor(() => expect(addCapture).toHaveBeenCalled())
    expect(addCapture.mock.calls[0][3]).toMatchObject({ custom: 'small joys' })
  })

  it('tapping the chosen tag again clears it: no custom column', async () => {
    mount({ kind: 'link', onToday: false, needId: null })
    fireEvent.click(screen.getByRole('button', { name: 'add your tag' }))
    fireEvent.click(await screen.findByRole('button', { name: 'walks' }))
    fireEvent.click(screen.getByRole('button', { name: 'your tag: walks, change it' }))
    fireEvent.click(screen.getByRole('button', { name: 'walks' }))
    expect(screen.getByRole('button', { name: 'add your tag' })).toBeTruthy()
    fireEvent.change(screen.getByPlaceholderText('example.com/something'), { target: { value: 'example.test/e' } })
    fireEvent.click(screen.getByRole('button', { name: 'keep it' }))
    await waitFor(() => expect(addCapture).toHaveBeenCalled())
    expect(addCapture.mock.calls[0][3]).not.toHaveProperty('custom')
  })
})
