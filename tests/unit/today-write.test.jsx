import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { useState } from 'react'
import { render, screen, cleanup, fireEvent, waitFor, act, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation, Link } from 'react-router-dom'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Phase 31b: the write section at the end of Today. Lines only, through the
// same hook as the write screen (/line).

let dayRows = []
let slotNow = 'midday'
const addLine = vi.fn((userId, dateKey, line) => Promise.resolve({ data: { id: 'new-line', date_key: dateKey, kind: null, entry: line.entry, created_at: `${dateKey}T14:05:00`, on_today: !!line.onToday, need_id: line.needId, custom: line.custom }, error: null }))
vi.mock('../../src/lib/store', () => ({
  addLine: (...a) => addLine(...a),
  todayKey: () => '2026-12-22',
  loadCustomTags: vi.fn(() => Promise.resolve([{ id: 't1', label: 'walks' }])),
  addOwnTag: vi.fn(),
  loadDayLines: vi.fn(() => Promise.resolve(dayRows)),
  setJournalOnToday: vi.fn(() => Promise.resolve({ error: null })),
  setJournalAnchor: vi.fn(() => Promise.resolve({ error: null })),
}))
vi.mock('../../src/lib/slots', async orig => ({ ...(await orig()), currentSlot: () => slotNow }))

const { default: TodayWrite } = await import('../../src/screens/today/TodayWrite')
const { default: DayLines } = await import('../../src/screens/today/DayLines')
const { default: LineWrite } = await import('../../src/screens/write/LineWrite')
const { readLineDraft, writeLineDraft } = await import('../../src/lib/dayLines')

const TODAY = '2026-12-22'
const BASE = { userId: 'u1', canvas: { rest: 'survival', play: 'appreciation' }, moods: [] }
const line = (id, over = {}) => ({ id, date_key: TODAY, kind: null, entry: `line ${id} has more words than five`, created_at: `${TODAY}T08:02:00`, on_today: false, ...over })

beforeEach(() => {
  localStorage.clear(); addLine.mockClear(); dayRows = []; slotNow = 'midday'
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => { cleanup(); vi.useRealTimers() })

// the end of Today as the page has it: your day, then write; with state that
// logMood updates, as App's does, and Today's own mood shown from that state
function Page({ moods = [], logMood }) {
  const [s, setS] = useState({ ...BASE, moods })
  const log = (userId, slot, mood, note, date, feeling) => {
    logMood?.(userId, slot, mood, note, date, feeling)
    setS(p => ({ ...p, moods: [{ date_key: date, prompt_time: slot, mood, feeling }, ...p.moods.filter(m => m.prompt_time !== slot)] }))
    return Promise.resolve({ error: null })
  }
  const top = s.moods.find(m => m.date_key === TODAY && m.prompt_time === slotNow)
  return (
    <>
      <span data-testid="todays-mood">{top?.mood || 'none'}</span>
      <button type="button" onClick={() => log('u1', slotNow, 'good', null, TODAY, null)}>today’s own mood ask: good</button>
      <DayLines userId="u1" dateKey={TODAY} />
      <TodayWrite state={s} logMood={log} />
      <Link to="/line">add, then write</Link>
    </>
  )
}
function Where() { const l = useLocation(); return <span data-testid="where">{l.pathname}</span> }
function mount({ moods, logMood, entry = '/today' } = {}) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/today" element={<Page moods={moods} logMood={logMood} />} />
        <Route path="/line" element={<><LineWrite state={{ ...BASE, moods: moods || [] }} logMood={logMood} /><Where /></>} />
      </Routes>
    </MemoryRouter>,
  )
}
const section = () => document.querySelector('[data-today-write]')
const field = () => screen.getByLabelText('write a line about your day')
const saveBtn = () => within(section()).getByRole('button', { name: /^(add|adding…)$/ })
const pressed = name => within(section()).getByRole('button', { name }).getAttribute('aria-pressed')

describe('write, at the end of Today (31b)', () => {
  it('is the last thing on the page, after your day, on the phone and on the desktop', () => {
    const src = readFileSync(join(process.cwd(), 'src/screens/Today.jsx'), 'utf8')
    const pairs = src.match(/<DayLines userId=\{state\.userId\} dateKey=\{today\} \/>\s*<TodayWrite state=\{state\} logMood=\{logMood\}( desk)? \/>\s*<\/div>/g) || []
    expect(pairs).toHaveLength(2)
  })

  it('with no lines yet it is still there: the field empty, save disabled, never focused on its own', async () => {
    mount()
    await act(async () => {})
    expect(document.getElementById('your-day')).toBeNull()
    expect(within(section()).getByRole('heading', { name: 'write' })).toBeTruthy()
    expect(field().value).toBe('')
    expect(field().getAttribute('placeholder')).toBe('a line about your day')
    expect(saveBtn().disabled).toBe(true)
    expect(document.activeElement).not.toBe(field())
    expect(field().hasAttribute('autofocus')).toBe(false)
    expect(within(section()).getByText('tags (optional)')).toBeTruthy()
    expect(within(section()).getByRole('link', { name: 'open full screen' }).getAttribute('href')).toBe('/line')
    // lines only: nothing here adds a photo, a link, a sound or a quote
    expect(section().querySelector('input[type="file"]')).toBeNull()
    expect(section().textContent).not.toMatch(/photo|link|sound|quote|bloom/)
  })

  it('with lines, it comes after your day', async () => {
    dayRows = [line('a'), line('b')]
    mount()
    await screen.findByRole('heading', { name: 'your day · 2 lines' })
    const day = document.getElementById('your-day')
    expect(day.compareDocumentPosition(section()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(document.activeElement).not.toBe(field())
  })

  it('typing enables save; saving sends the line as /line does, resets the field and tags, and shows it in your day', async () => {
    const heard = vi.fn()
    window.addEventListener('maslow:entry-added', heard)
    dayRows = [line('a')]
    mount({ moods: [{ date_key: TODAY, prompt_time: 'midday', mood: 'good', feeling: 'steady' }] })
    await screen.findByRole('heading', { name: 'your day · 1 line' })
    fireEvent.change(field(), { target: { value: '  walked home the long way.  ' } })
    expect(saveBtn().disabled).toBe(false)
    fireEvent.click(within(section()).getByRole('button', { name: 'on today' }))
    fireEvent.click(within(section()).getByRole('button', { name: 'anchors' }))
    fireEvent.click(within(section()).getByRole('button', { name: 'add a need' }))
    fireEvent.click(within(section()).getByRole('button', { name: 'rest' }))
    fireEvent.click(within(section()).getByRole('button', { name: 'add your tag' }))
    fireEvent.click(await within(section()).findByRole('button', { name: 'walks' }))
    field().focus()
    await act(async () => { fireEvent.click(saveBtn()) })
    expect(addLine).toHaveBeenCalledTimes(1)
    expect(addLine).toHaveBeenCalledWith('u1', TODAY, { entry: 'walked home the long way.', slot: 'midday', moodBand: 'good', moodFeeling: 'steady', needId: 'rest', custom: 'walks', onToday: true, anchor: true, continuesId: null })
    expect(heard).toHaveBeenCalledTimes(1)
    // reset, the keyboard let go, nowhere else gone
    expect(field().value).toBe('')
    expect(saveBtn().disabled).toBe(true)
    expect(pressed('on today')).toBe('false')
    expect(pressed('anchors')).toBe('false')
    expect(within(section()).getByRole('button', { name: 'add a need' })).toBeTruthy()
    expect(within(section()).getByRole('button', { name: 'add your tag' })).toBeTruthy()
    expect(document.activeElement).not.toBe(field())
    expect(readLineDraft('u1')).toBeNull()
    expect(screen.queryByTestId('where')).toBeNull()
    // the new line is in your day, above, and is brought into view
    expect(await screen.findByRole('heading', { name: 'your day · 2 lines' })).toBeTruthy()
    const row = document.querySelector('[data-line-id="new-line"]')
    expect(row.textContent).toContain('walked home the long way.')
    await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled())
    expect(Element.prototype.scrollIntoView.mock.instances).toContain(row)
    window.removeEventListener('maslow:entry-added', heard)
  })

  it('the first line of the day brings your day into being', async () => {
    mount()
    await act(async () => {})
    fireEvent.change(field(), { target: { value: 'the first one.' } })
    await act(async () => { fireEvent.click(saveBtn()) })
    expect(await screen.findByRole('heading', { name: 'your day · 1 line' })).toBeTruthy()
  })

  it('the part of the day and its mood are the ones when it is saved, not when Today opened', async () => {
    slotNow = 'morning'
    mount({ moods: [{ date_key: TODAY, prompt_time: 'evening', mood: 'bad', feeling: 'tired' }] })
    await act(async () => {})
    fireEvent.change(field(), { target: { value: 'hours later.' } })
    slotNow = 'evening' // the page sat open all day
    await act(async () => { fireEvent.click(saveBtn()) })
    expect(addLine.mock.calls[0][2]).toMatchObject({ slot: 'evening', moodBand: 'bad', moodFeeling: 'tired' })
  })

  it('"adding…" while it saves, and no second save; never "save to today" (33a)', async () => {
    let done
    addLine.mockImplementationOnce(() => new Promise(res => { done = res }))
    mount()
    fireEvent.change(field(), { target: { value: 'slowly.' } })
    fireEvent.click(saveBtn())
    expect(saveBtn().textContent).toBe('adding…')
    expect(saveBtn().disabled).toBe(true)
    fireEvent.click(saveBtn())
    expect(addLine).toHaveBeenCalledTimes(1)
    await act(async () => { done({ data: { id: 'x', kind: null, entry: 'slowly.', date_key: TODAY, created_at: `${TODAY}T10:00:00` }, error: null }) })
    expect(saveBtn().textContent).toBe('add')
    expect(document.body.textContent).not.toMatch(/save to today/)
  })

  it('a failed save keeps the words and the tags and says so, announced', async () => {
    addLine.mockImplementationOnce(() => Promise.resolve({ data: null, error: { message: 'boom' } }))
    mount()
    fireEvent.change(field(), { target: { value: 'keep me.' } })
    fireEvent.click(within(section()).getByRole('button', { name: 'on today' }))
    await act(async () => { fireEvent.click(saveBtn()) })
    const alert = within(section()).getByRole('alert')
    expect(alert.textContent).toBe('couldn’t save that. try again.')
    expect(field().value).toBe('keep me.')
    expect(pressed('on today')).toBe('true')
    expect(saveBtn().disabled).toBe(false)
    // and the next try goes through and clears the error
    await act(async () => { fireEvent.click(saveBtn()) })
    expect(within(section()).queryByRole('alert')).toBeNull()
    expect(field().value).toBe('')
  })

  it('blank words do not save', () => {
    mount()
    fireEvent.change(field(), { target: { value: '   ' } })
    expect(saveBtn().disabled).toBe(true)
    fireEvent.click(saveBtn())
    expect(addLine).not.toHaveBeenCalled()
  })
})

describe('one draft, shared with /line', () => {
  it('words and tags typed on Today are kept about 400ms after the last key', () => {
    vi.useFakeTimers()
    mount()
    fireEvent.change(field(), { target: { value: 'half a thought' } })
    fireEvent.click(within(section()).getByRole('button', { name: 'anchors' }))
    expect(readLineDraft('u1')).toBeNull()
    act(() => { vi.advanceTimersByTime(450) })
    expect(readLineDraft('u1')).toMatchObject({ text: 'half a thought', anchor: true, continuesId: null })
  })

  it('Today to /line: "open full screen" opens it with the words and tags, even inside the 400ms', async () => {
    mount()
    fireEvent.change(field(), { target: { value: 'started on today' } })
    fireEvent.click(within(section()).getByRole('button', { name: 'on today' }))
    fireEvent.click(within(section()).getByRole('link', { name: 'open full screen' }))
    expect(screen.getByTestId('where').textContent).toBe('/line')
    expect(field().value).toBe('started on today')
    expect(screen.getByRole('button', { name: 'on today' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: '✕ close' })).toBeTruthy()
  })

  it('/line to Today: a draft left on the write screen is in the field, with its tags', async () => {
    writeLineDraft('u1', { text: 'from the write screen', onToday: false, anchor: true, needId: 'play', custom: null, at: '2026-12-22T13:58:00Z' })
    mount()
    await act(async () => {})
    expect(field().value).toBe('from the write screen')
    expect(pressed('anchors')).toBe('true')
    expect(within(section()).getByRole('button', { name: 'need: play, change it' })).toBeTruthy()
    expect(saveBtn().disabled).toBe(false)
    expect(document.activeElement).not.toBe(field())
  })

  it('a draft that adds to an earlier line is /line’s: Today starts empty and never overwrites or clears it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const theirs = { text: 'and then.', onToday: false, anchor: false, needId: null, custom: null, continuesId: 'l0', at: '2026-12-22T13:58:00Z' }
    writeLineDraft('u1', theirs)
    const { unmount } = mount()
    expect(field().value).toBe('')
    fireEvent.change(field(), { target: { value: 'something else' } })
    act(() => { vi.advanceTimersByTime(450) })
    expect(readLineDraft('u1')).toEqual(theirs)
    // saved from Today: the line goes (not as an addition), their draft stays
    await act(async () => { fireEvent.click(saveBtn()) })
    expect(addLine.mock.calls[0][2]).toMatchObject({ entry: 'something else', continuesId: null })
    expect(readLineDraft('u1')).toEqual(theirs)
    // and leaving Today leaves it too
    fireEvent.change(field(), { target: { value: 'more' } })
    unmount()
    expect(readLineDraft('u1')).toEqual(theirs)
  })

  it('leaving Today with nothing typed keeps nothing', () => {
    const { unmount } = mount()
    fireEvent.change(field(), { target: { value: 'x' } })
    fireEvent.change(field(), { target: { value: '' } })
    unmount()
    expect(readLineDraft('u1')).toBeNull()
  })
})

describe('the mood ask in the section', () => {
  it('shows when this part of the day has no mood; answering it answers Today’s', async () => {
    const logMood = vi.fn()
    mount({ moods: [{ date_key: '2026-12-21', prompt_time: 'midday', mood: 'bad' }], logMood })
    const group = within(section()).getByRole('group', { name: 'how are you feeling right now? (optional)' })
    expect(within(group).getAllByRole('button').map(b => b.textContent)).toEqual(['good', 'fine', 'bad'])
    expect(screen.getByTestId('todays-mood').textContent).toBe('none')
    fireEvent.click(within(group).getByRole('button', { name: 'fine' }))
    expect(logMood).toHaveBeenCalledWith('u1', 'midday', 'mid', null, TODAY, null)
    expect(screen.getByTestId('todays-mood').textContent).toBe('mid')
    // it stays, so it can be changed, and the line is stamped with it
    expect(within(group).getByRole('button', { name: 'fine' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.change(field(), { target: { value: 'fine, mostly.' } })
    await act(async () => { fireEvent.click(saveBtn()) })
    expect(addLine.mock.calls[0][2]).toMatchObject({ moodBand: 'mid' })
  })

  it('and the other way round: Today’s own answer shows here', () => {
    mount()
    const group = within(section()).getByRole('group', { name: 'how are you feeling right now? (optional)' })
    expect(within(group).getByRole('button', { name: 'good' }).getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(screen.getByRole('button', { name: 'today’s own mood ask: good' }))
    expect(within(group).getByRole('button', { name: 'good' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('is not there when this part of the day already had a mood', () => {
    mount({ moods: [{ date_key: TODAY, prompt_time: 'midday', mood: 'good', feeling: 'steady' }] })
    expect(within(section()).queryByText('how are you feeling right now? (optional)')).toBeNull()
  })
})

describe('the notes under the section’s tags (33b)', () => {
  const TODAY_NOTE = 'also shows in your blooms on today, until you take it off'
  const ANCHOR_NOTE = 'shows on today’s wall until you’ve read it'
  const note = text => within(section()).queryByText(text)
  it('each shows only while its own chip is on', () => {
    mount()
    expect(note(TODAY_NOTE)).toBeNull()
    expect(note(ANCHOR_NOTE)).toBeNull()
    fireEvent.click(within(section()).getByRole('button', { name: 'on today' }))
    expect(note(TODAY_NOTE)).toBeTruthy()
    expect(note(ANCHOR_NOTE)).toBeNull()
    fireEvent.click(within(section()).getByRole('button', { name: 'anchors' }))
    expect(note(TODAY_NOTE)).toBeTruthy()
    expect(note(ANCHOR_NOTE)).toBeTruthy()
    fireEvent.click(within(section()).getByRole('button', { name: 'on today' }))
    expect(note(TODAY_NOTE)).toBeNull()
    expect(note(ANCHOR_NOTE)).toBeTruthy()
    fireEvent.click(within(section()).getByRole('button', { name: 'anchors' }))
    expect(note(ANCHOR_NOTE)).toBeNull()
  })
})
