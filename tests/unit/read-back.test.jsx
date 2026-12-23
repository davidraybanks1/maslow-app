import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react'

const updateJournalEntryTags = vi.fn(() => Promise.resolve({ error: null }))
const setJournalOnToday = vi.fn(() => Promise.resolve({ error: null }))
const updateScrollItem = vi.fn(() => Promise.resolve({ error: null }))
vi.mock('../../src/lib/store', () => ({
  loadCustomTags: vi.fn(() => Promise.resolve([])),
  addOwnTag: vi.fn(),
  updateJournalEntryTags: (...a) => updateJournalEntryTags(...a),
  setJournalOnToday: (...a) => setJournalOnToday(...a),
  updateScrollItem: (...a) => updateScrollItem(...a),
  deleteJournalEntry: vi.fn(() => Promise.resolve({ error: null })),
  signedSoundUrl: vi.fn(() => Promise.resolve(null)),
  cachedSoundUrl: vi.fn(() => null),
}))

const { default: ReadBack } = await import('../../src/screens/threads/ReadBack')

afterEach(() => { cleanup(); vi.clearAllMocks() })

const ROWS = [
  { id: 'a', kind: 'entry', entry: 'i walked without my phone.', mood_feeling: 'restless', need_id: 'rest', created_at: '2026-12-02T18:12:00Z', date_key: '2026-12-02' },
  { id: 'b', entry: 'slower is not behind.', mood_feeling: 'restless', need_id: 'rest', custom: 'ocean', created_at: '2026-12-01T08:00:00Z', date_key: '2026-12-01' },
]
const STATE = { userId: 'u', canvas: { rest: 'nourishment', play: 'appreciation' } }
const mount = (onStop = () => {}) => render(<ReadBack ids={['a', 'b']} rows={ROWS} label="restless and rest" state={STATE} tags={['ocean', 'mornings']} onStop={onStop} />)

describe('read it back (15c)', () => {
  it('one at a time: where it is, a dash each, the thing with its date and tags', () => {
    const { container } = mount()
    expect(screen.getByText('1 of 2 · restless and rest')).toBeTruthy()
    expect(container.querySelectorAll('[class*="dash"]').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('i walked without my phone.')).toBeTruthy()
    expect(screen.getByText('restless · rest')).toBeTruthy()
    for (const name of ['rewrite', 'retag', 'on today']) expect(screen.getByRole('button', { name })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'inspo' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'next →' }))
    expect(screen.getByText('2 of 2 · restless and rest')).toBeTruthy()
    expect(screen.getByText('restless · rest · ocean')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'back' }))
    expect(screen.getByText('1 of 2 · restless and rest')).toBeTruthy()
  })

  it('retag saves mood, need and your tag, and the end counts it; nothing is scored', async () => {
    const onStop = vi.fn()
    mount(onStop)
    fireEvent.click(screen.getByRole('button', { name: 'retag' }))
    const dialog = screen.getByRole('dialog', { name: 'retag' })
    fireEvent.click(within(within(dialog).getByRole('group', { name: 'mood' })).getByRole('button', { name: 'calm' }))
    fireEvent.click(within(within(dialog).getByRole('group', { name: 'your tags' })).getByRole('button', { name: 'mornings' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'save' }))
    await waitFor(() => expect(updateJournalEntryTags).toHaveBeenCalledWith('a', { moodFeeling: 'calm', moodBand: 'good', customLabel: 'mornings' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: 'next →' }))
    fireEvent.click(screen.getByRole('button', { name: 'done →' }))
    // the end: the plain count is the screen's only words (31c), then the way back
    expect(document.body.textContent).not.toMatch(/that’s all/)
    const summary = screen.getByText('you rewrote 0 and retagged 1.')
    expect(summary.tagName).toBe('P')
    expect(summary.className).toMatch(/readEndLine/)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '← stop' }))
    fireEvent.click(screen.getByRole('button', { name: 'back to threads' }))
    expect(onStop).toHaveBeenCalled()
  })

  it('on today, for a bloom: a toggle that writes only on_today; a plain line has none', async () => {
    const heard = vi.fn()
    window.addEventListener('maslow:entry-updated', heard)
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'on today' }))
    await waitFor(() => expect(setJournalOnToday).toHaveBeenCalledWith('a', true))
    await waitFor(() => expect(heard).toHaveBeenCalled())
    expect(heard.mock.calls[0][0].detail.entry).toMatchObject({ id: 'a', on_today: true, need_id: 'rest' })
    window.removeEventListener('maslow:entry-updated', heard)
    fireEvent.click(screen.getByRole('button', { name: 'next →' }))
    expect(screen.queryByRole('button', { name: 'on today' })).toBeNull()
  })

  it('rewrite opens the edit form in the card and counts a save', async () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'rewrite' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'your words' }), { target: { value: 'i walked. that was all.' } })
    fireEvent.click(screen.getByRole('button', { name: 'save' }))
    await waitFor(() => expect(updateScrollItem).toHaveBeenCalledWith('a', expect.objectContaining({ text: 'i walked. that was all.' })))
    await waitFor(() => expect(screen.getByRole('button', { name: 'next →' })).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'next →' }))
    fireEvent.click(screen.getByRole('button', { name: 'done →' }))
    expect(screen.getByText('you rewrote 1 and retagged 0.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'back to threads' })).toBeTruthy()
  })
})

describe('read it back ends quietly when nothing was changed (31d)', () => {
  const noEnd = () => {
    expect(document.body.textContent).not.toMatch(/you rewrote/)
    expect(screen.queryByRole('button', { name: 'back to threads' })).toBeNull()
  }

  it('past the last one with no changes: it stops, with no summary and no "back to threads"', () => {
    const onStop = vi.fn()
    mount(onStop)
    fireEvent.click(screen.getByRole('button', { name: 'next →' }))
    expect(onStop).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'done →' }))
    expect(onStop).toHaveBeenCalledTimes(1)
    noEnd()
    // it never moved on to an end screen: the last thing is still what is shown
    expect(screen.getByText('2 of 2 · restless and rest')).toBeTruthy()
  })

  it('back from the last one still works before it closes', () => {
    const onStop = vi.fn()
    mount(onStop)
    fireEvent.click(screen.getByRole('button', { name: 'next →' }))
    fireEvent.click(screen.getByRole('button', { name: 'back' }))
    expect(screen.getByText('1 of 2 · restless and rest')).toBeTruthy()
    expect(onStop).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'next →' }))
    fireEvent.click(screen.getByRole('button', { name: 'done →' }))
    expect(onStop).toHaveBeenCalledTimes(1)
    noEnd()
  })

  it('a single thing with no changes closes after that one', () => {
    const onStop = vi.fn()
    render(<ReadBack ids={['a']} rows={ROWS} label="rest" state={STATE} onStop={onStop} />)
    expect(screen.getByText('1 of 1 · rest')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'done →' }))
    expect(onStop).toHaveBeenCalledTimes(1)
    noEnd()
  })

  it('the only thing gone from the rows, nothing changed: it stops and draws no end', async () => {
    const onStop = vi.fn()
    const { rerender, container } = render(<ReadBack ids={['a']} rows={ROWS} label="rest" state={STATE} onStop={onStop} />)
    rerender(<ReadBack ids={['a']} rows={ROWS.slice(1)} label="rest" state={STATE} onStop={onStop} />)
    await waitFor(() => expect(onStop).toHaveBeenCalled())
    expect(container.textContent).toBe('')
  })
})
