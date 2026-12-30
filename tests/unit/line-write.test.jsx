import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { useState } from 'react'
import { render, screen, cleanup, fireEvent, waitFor, act, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'

const addLine = vi.fn(() => Promise.resolve({ data: { id: 'new-line' }, error: null }))
vi.mock('../../src/lib/store', () => ({
  addLine: (...a) => addLine(...a),
  todayKey: () => '2026-12-22',
  loadCustomTags: vi.fn(() => Promise.resolve([{ id: 't1', label: 'walks' }])),
  addOwnTag: vi.fn(),
}))
vi.mock('../../src/lib/slots', async orig => ({ ...(await orig()), currentSlot: () => 'midday' }))

const { default: LineWrite } = await import('../../src/screens/write/LineWrite')
const { readLineDraft, writeLineDraft } = await import('../../src/lib/dayLines')

beforeEach(() => { localStorage.clear(); addLine.mockClear() })
afterEach(() => { cleanup(); vi.useRealTimers() })

const BASE = { userId: 'u1', canvas: { rest: 'survival', play: 'appreciation' }, moods: [] }
function Where() { const l = useLocation(); return <span data-testid="where">{l.pathname}|{l.state?.lineSaved || ''}</span> }

// the screen with state that logMood updates, as App's does
function Harness({ moods = [], logMood }) {
  const [s, setS] = useState({ ...BASE, moods })
  const log = (userId, slot, mood, note, date, feeling) => {
    logMood?.(userId, slot, mood, note, date, feeling)
    setS(p => ({ ...p, moods: [{ date_key: date, prompt_time: slot, mood, feeling }, ...p.moods.filter(m => m.prompt_time !== slot)] }))
    return Promise.resolve({ error: null })
  }
  return <LineWrite state={s} logMood={log} />
}
function mount({ moods, logMood, entry = '/line', state } = {}) {
  return render(
    <MemoryRouter initialEntries={['/today', { pathname: entry, state }]} initialIndex={1}>
      <Routes>
        <Route path="/line" element={<Harness moods={moods} logMood={logMood} />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )
}
const field = () => screen.getByLabelText('write a line about your day')

describe('the write screen (/line, 25b)', () => {
  it('a stamp, close and save, and the field focused and empty', () => {
    mount()
    expect(screen.getByText(/^\d{1,2}:\d\d[ap]m · midday$/)).toBeTruthy()
    expect(screen.getByRole('button', { name: '✕ close' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'add' }).disabled).toBe(true)
    expect(document.activeElement).toBe(field())
    expect(field().value).toBe('')
    expect(screen.getByText('tags (optional)')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'on today' }).getAttribute('aria-pressed')).toBe('false')
  })

  it('no mood row when this part of the day has a mood; the line is stamped with it', async () => {
    mount({ moods: [{ date_key: '2026-12-22', prompt_time: 'midday', mood: 'good', feeling: 'steady' }] })
    expect(screen.queryByText('how are you feeling right now? (optional)')).toBeNull()
    expect(screen.getByText(/· midday · steady$/)).toBeTruthy()
    fireEvent.change(field(), { target: { value: 'a long walk.' } })
    fireEvent.click(screen.getByRole('button', { name: 'add' }))
    await waitFor(() => expect(addLine).toHaveBeenCalled())
    expect(addLine.mock.calls[0][2]).toMatchObject({ moodBand: 'good', moodFeeling: 'steady' })
  })

  it('a mood row when it has none (another day’s does not count); picking one saves it as Today does and stamps the line', async () => {
    const logMood = vi.fn()
    mount({ moods: [{ date_key: '2026-12-21', prompt_time: 'midday', mood: 'bad' }], logMood })
    const group = screen.getByRole('group', { name: 'how are you feeling right now? (optional)' })
    expect(within(group).getAllByRole('button').map(b => b.textContent)).toEqual(['good', 'fine', 'bad'])
    fireEvent.click(within(group).getByRole('button', { name: 'fine' }))
    expect(logMood).toHaveBeenCalledWith('u1', 'midday', 'mid', null, '2026-12-22', null)
    expect(within(group).getByRole('button', { name: 'fine' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.change(field(), { target: { value: 'fine, mostly.' } })
    fireEvent.click(screen.getByRole('button', { name: 'add' }))
    await waitFor(() => expect(addLine).toHaveBeenCalled())
    expect(addLine.mock.calls[0][2]).toMatchObject({ moodBand: 'mid' })
  })

  it('saves with no tags and no mood, then clears the draft, announces it and goes to today', async () => {
    const heard = vi.fn()
    window.addEventListener('maslow:entry-added', heard)
    mount()
    fireEvent.change(field(), { target: { value: '  a quiet morning.  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'add' }))
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/today|new-line'))
    expect(addLine).toHaveBeenCalledWith('u1', '2026-12-22', { entry: 'a quiet morning.', slot: 'midday', moodBand: null, moodFeeling: null, needId: null, custom: null, onToday: false, anchor: false, continuesId: null })
    expect(heard).toHaveBeenCalled()
    expect(readLineDraft('u1')).toBeNull()
    window.removeEventListener('maslow:entry-added', heard)
  })

  it('the tags go with it', async () => {
    mount()
    fireEvent.change(field(), { target: { value: 'rested.' } })
    fireEvent.click(screen.getByRole('button', { name: 'on today' }))
    fireEvent.click(screen.getByRole('button', { name: 'add a need' }))
    fireEvent.click(screen.getByRole('button', { name: 'rest' }))
    fireEvent.click(screen.getByRole('button', { name: 'add your tag' }))
    fireEvent.click(await screen.findByRole('button', { name: 'walks' }))
    fireEvent.click(screen.getByRole('button', { name: 'add' }))
    await waitFor(() => expect(addLine).toHaveBeenCalled())
    expect(addLine.mock.calls[0][2]).toMatchObject({ onToday: true, needId: 'rest', custom: 'walks' })
  })

  it('blank text does not save; a failed save keeps everything and says so', async () => {
    mount()
    fireEvent.change(field(), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'add' }))
    expect(addLine).not.toHaveBeenCalled()
    addLine.mockImplementationOnce(() => Promise.resolve({ data: null, error: { message: 'boom' } }))
    fireEvent.change(field(), { target: { value: 'keep me.' } })
    fireEvent.click(screen.getByRole('button', { name: 'add' }))
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'couldn’t save that. try again.')
    expect(field().value).toBe('keep me.')
  })

  it('closing with text keeps it as the draft; closing empty keeps nothing', () => {
    mount()
    fireEvent.change(field(), { target: { value: 'half a thought' } })
    fireEvent.click(screen.getByRole('button', { name: '✕ close' }))
    expect(readLineDraft('u1')).toMatchObject({ text: 'half a thought' })
    expect(screen.getByTestId('where').textContent).toBe('/today|')
    cleanup()
    localStorage.clear()
    mount()
    fireEvent.click(screen.getByRole('button', { name: '✕ close' }))
    expect(readLineDraft('u1')).toBeNull()
  })

  it('51e: no chip makes a line a rose here; a draft that already has it on keeps it, says so, and is saved as one', async () => {
    mount()
    // nothing here makes a line a rose: no chip, no switch, no note
    expect(screen.queryByRole('button', { name: /rose/ })).toBeNull()
    expect(screen.queryByRole('switch')).toBeNull()
    expect(document.querySelector('[data-note="anchor"]')).toBeNull()
    cleanup()
    // a draft from before the chip left, with it on
    writeLineDraft('u1', { text: 'keep this one close.', onToday: false, anchor: true, needId: null, custom: null, at: '2026-12-22T13:58:00Z' })
    mount()
    expect(field().value).toBe('keep this one close.')
    expect(document.querySelector('[data-note="anchor"]').textContent).toBe('this line is a rose: it shows on today each time you open the app')
    expect(screen.queryByRole('button', { name: /rose/ })).toBeNull()
    // closed and reopened: still on
    fireEvent.click(screen.getByRole('button', { name: '✕ close' }))
    expect(readLineDraft('u1')).toMatchObject({ text: 'keep this one close.', anchor: true })
    cleanup()
    mount()
    expect(document.querySelector('[data-note="anchor"]')).toBeTruthy()
  })

  it('the draft is written as it is typed, about 400ms after', () => {
    vi.useFakeTimers()
    mount()
    fireEvent.change(field(), { target: { value: 'typing' } })
    expect(readLineDraft('u1')).toBeNull()
    act(() => { vi.advanceTimersByTime(450) })
    expect(readLineDraft('u1')).toMatchObject({ text: 'typing' })
  })

  it('a draft waiting is restored, its text and tags', () => {
    writeLineDraft('u1', { text: 'from before', onToday: true, needId: 'play', custom: null, at: '2026-12-22T13:58:00Z' })
    mount()
    expect(field().value).toBe('from before')
    expect(screen.getByRole('button', { name: 'on today' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'need: play, change it' })).toBeTruthy()
  })

  it('add to this: the line it continues above the field, saved with continuesId; its draft carries it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const continues = { id: 'l0', entry: 'the first part of a thought that runs on', created_at: new Date(2026, 11, 22, 12, 40).toISOString(), mood_band: 'good', mood_feeling: 'steady' }
    mount({ state: { continues } })
    expect(screen.getByText('adding to · 12:40pm · steady')).toBeTruthy()
    expect(screen.getByText(continues.entry)).toBeTruthy()
    fireEvent.change(field(), { target: { value: 'and then.' } })
    act(() => { vi.advanceTimersByTime(450) })
    expect(readLineDraft('u1.adds.l0')).toMatchObject({ text: 'and then.', continuesId: 'l0' })
    expect(readLineDraft('u1')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'add' }))
    await waitFor(() => expect(addLine).toHaveBeenCalled())
    expect(addLine.mock.calls[0][2]).toMatchObject({ entry: 'and then.', continuesId: 'l0' })
    await waitFor(() => expect(readLineDraft('u1.adds.l0')).toBeNull())
  })

  // (phase 49b2) made-up words
  describe('an addition never touches the page’s draft', () => {
    const continues = { id: 'l0', entry: 'the first part', created_at: new Date(2026, 11, 22, 12, 40).toISOString() }
    const PAGE = { text: 'half a line on today', onToday: true, anchor: false, needId: 'rest', custom: 'walks', continuesId: null, at: '2026-12-22T13:58:00Z' }
    it('opening "add to this" and waiting does not delete it; nor does typing, closing, or saving', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      writeLineDraft('u1', PAGE)
      const first = mount({ state: { continues } })
      // it starts empty: the page's words are not this one's
      expect(field().value).toBe('')
      act(() => { vi.advanceTimersByTime(1000) })
      expect(readLineDraft('u1')).toEqual(PAGE)
      fireEvent.change(field(), { target: { value: 'and then.' } })
      act(() => { vi.advanceTimersByTime(450) })
      expect(readLineDraft('u1')).toEqual(PAGE)
      // closed unfinished: both are kept
      fireEvent.change(field(), { target: { value: 'and then. and more' } })
      fireEvent.click(screen.getByRole('button', { name: '✕ close' }))
      expect(readLineDraft('u1')).toEqual(PAGE)
      expect(readLineDraft('u1.adds.l0')).toMatchObject({ text: 'and then. and more', continuesId: 'l0' })
      first.unmount()
      // "add to this" on the same line brings the unfinished words back
      mount({ state: { continues } })
      expect(field().value).toBe('and then. and more')
      fireEvent.click(screen.getByRole('button', { name: 'add' }))
      await waitFor(() => expect(addLine).toHaveBeenCalled())
      await waitFor(() => expect(readLineDraft('u1.adds.l0')).toBeNull())
      expect(readLineDraft('u1')).toEqual(PAGE)
    })
    it('another line’s addition is not this one’s', () => {
      writeLineDraft('u1.adds.other', { text: 'for another line' })
      mount({ state: { continues } })
      expect(field().value).toBe('')
    })
    it('opened plain, the write screen is the page’s draft, with no line above it', () => {
      writeLineDraft('u1', PAGE)
      writeLineDraft('u1.adds.l0', { text: 'an addition' })
      mount()
      expect(field().value).toBe('half a line on today')
      expect(screen.queryByText(/adding to/)).toBeNull()
    })
  })
})
