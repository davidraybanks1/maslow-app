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

const { default: TodayWrite, keepBoth } = await import('../../src/screens/today/TodayWrite')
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
      <TodayWrite state={s} logMood={log} />
      <DayLines userId="u1" dateKey={TODAY} />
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
  it('35: the write block comes first in the page’s last section, your day under it', () => {
    const src = readFileSync(join(process.cwd(), 'src/screens/Today.jsx'), 'utf8')
    // (phase 49: one layout; a desktop draws it in its sidebar)
    // (49b: on a desktop the page at the right is the writer, so the section
    // is not drawn in the sidebar; "your day" stays)
    const pairs = src.match(/\{!inFrame && <TodayWrite state=\{state\} logMood=\{logMood\} \/>\}\s*<DayLines userId=\{state\.userId\} dateKey=\{today\} \/>\s*<\/div>/g) || []
    expect(pairs).toHaveLength(1)
  })

  it('with no lines yet it is still there: the field empty, save disabled, never focused on its own', async () => {
    mount()
    await act(async () => {})
    expect(document.getElementById('your-day')).toBeNull()
    expect(within(section()).getByRole('heading', { name: 'write' })).toBeTruthy()
    expect(field().value).toBe('')
    // 35: no placeholder; the field is still named for a screen reader
    expect(field().hasAttribute('placeholder')).toBe(false)
    expect(screen.getByRole('textbox', { name: 'write a line about your day' })).toBe(field())
    expect(saveBtn().disabled).toBe(true)
    expect(document.activeElement).not.toBe(field())
    expect(field().hasAttribute('autofocus')).toBe(false)
    expect(within(section()).getByText('tags (optional)')).toBeTruthy()
    // 35: no "open full screen" link, and with no lines the write block alone
    expect(section().querySelector('a')).toBeNull()
    expect(document.body.textContent).not.toMatch(/open full screen|only you see|your day ·/)
    // lines only: nothing here adds a photo, a link, a sound or a quote
    expect(section().querySelector('input[type="file"]')).toBeNull()
    expect(section().textContent).not.toMatch(/photo|link|sound|quote|bloom/)
  })

  it('with lines, it comes before your day (35)', async () => {
    dayRows = [line('a'), line('b')]
    mount()
    await screen.findByRole('heading', { name: 'your day · 2 lines' })
    const day = document.getElementById('your-day')
    expect(section().compareDocumentPosition(day) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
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
    // (51e) nothing here makes a line a rose
    expect(within(section()).queryByRole('button', { name: /rose/ })).toBeNull()
    expect(within(section()).queryByRole('switch')).toBeNull()
    fireEvent.click(within(section()).getByRole('button', { name: 'add a need' }))
    fireEvent.click(within(section()).getByRole('button', { name: 'rest' }))
    fireEvent.click(within(section()).getByRole('button', { name: 'add your tag' }))
    fireEvent.click(await within(section()).findByRole('button', { name: 'walks' }))
    field().focus()
    await act(async () => { fireEvent.click(saveBtn()) })
    expect(addLine).toHaveBeenCalledTimes(1)
    expect(addLine).toHaveBeenCalledWith('u1', TODAY, { entry: 'walked home the long way.', slot: 'midday', moodBand: 'good', moodFeeling: 'steady', needId: 'rest', custom: 'walks', onToday: true, anchor: false, continuesId: null })
    expect(heard).toHaveBeenCalledTimes(1)
    // reset, the keyboard let go, nowhere else gone
    expect(field().value).toBe('')
    expect(saveBtn().disabled).toBe(true)
    expect(pressed('on today')).toBe('false')
    expect(within(section()).getByRole('button', { name: 'add a need' })).toBeTruthy()
    expect(within(section()).getByRole('button', { name: 'add your tag' })).toBeTruthy()
    expect(document.activeElement).not.toBe(field())
    expect(readLineDraft('u1')).toBeNull()
    expect(screen.queryByTestId('where')).toBeNull()
    // 35: the new line is first in your day, directly under the write block,
    // and nothing is scrolled to: no jump down the page
    expect(await screen.findByRole('heading', { name: 'your day · 2 lines' })).toBeTruthy()
    const row = document.querySelector('[data-line-id="new-line"]')
    expect(row.textContent).toContain('walked home the long way.')
    expect([...document.querySelectorAll('li[data-line-id]')].map(el => el.dataset.lineId)).toEqual(['new-line', 'a'])
    expect(section().nextElementSibling).toBe(document.getElementById('your-day'))
    await act(async () => { await new Promise(r => setTimeout(r, 60)) })
    expect(Element.prototype.scrollIntoView.mock.instances).not.toContain(row)
    window.removeEventListener('maslow:entry-added', heard)
  })

  // keepBoth: after an add, scroll only as far as shows the new line, and
  // never so far that the block's header leaves the top
  it('after an add: no scroll when the new line is in view; a short one when it is under the fold; never past the header', () => {
    const box = document.createElement('div')
    box.style.overflowY = 'auto'
    const head = document.createElement('div')
    const li = document.createElement('div')
    box.append(head, li)
    document.body.append(box)
    Object.defineProperty(box, 'scrollHeight', { value: 3000 })
    Object.defineProperty(box, 'clientHeight', { value: 800 })
    box.scrollBy = vi.fn()
    const rect = (el, top, bottom) => { el.getBoundingClientRect = () => ({ top, bottom, height: bottom - top }) }
    rect(box, 0, 800)
    // in view: nothing
    rect(head, 200, 260); rect(li, 420, 500)
    keepBoth(head, li)
    expect(box.scrollBy).not.toHaveBeenCalled()
    // its start 40px under the fold: enough to show it (its 80px), no more
    rect(li, 840, 920)
    keepBoth(head, li)
    expect(box.scrollBy).toHaveBeenLastCalledWith({ top: 120, behavior: 'smooth' })
    // a very long one: its first 120px only, not its whole length
    rect(li, 760, 4000)
    keepBoth(head, li)
    expect(box.scrollBy).toHaveBeenLastCalledWith({ top: 80, behavior: 'smooth' })
    // and never further than the header has room to rise
    rect(head, 30, 90); rect(li, 840, 920)
    keepBoth(head, li)
    expect(box.scrollBy).toHaveBeenLastCalledWith({ top: 30, behavior: 'smooth' })
    box.remove()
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

  it('the toast after a line from the write screen is "added to your day", with "see it ↓" (40a)', () => {
    const today = readFileSync(join(process.cwd(), 'src/screens/Today.jsx'), 'utf8')
    expect(today).toMatch(/message=\{lineToast \? 'added to your day' : null\}/)
    expect(today).toMatch(/action=\{\{ label: 'see it ↓', onClick: scrollToDay \}\}/)
    expect(today).not.toMatch(/saved? to today/)
  })

  it('"adding…" while it saves, and no second save; the old button words are gone (33a)', async () => {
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
    expect(document.body.textContent).not.toMatch(/saved? to today/)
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
    fireEvent.click(within(section()).getByRole('button', { name: 'on today' }))
    expect(readLineDraft('u1')).toBeNull()
    act(() => { vi.advanceTimersByTime(450) })
    expect(readLineDraft('u1')).toMatchObject({ text: 'half a thought', onToday: true, anchor: false, continuesId: null })
  })

  // 35: the "open full screen" link is gone; the write screen is reached from
  // the add cell, and leaving the field keeps the words at once
  it('Today to /line (add, then write): it opens with the words and tags, even inside the 400ms', async () => {
    mount()
    field().focus()
    fireEvent.change(field(), { target: { value: 'started on today' } })
    fireEvent.click(within(section()).getByRole('button', { name: 'on today' }))
    fireEvent.blur(field())
    fireEvent.click(screen.getByRole('link', { name: 'add, then write' }))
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
    // (51e) the draft is a rose already: it keeps that, the note says so, and it is saved as one
    expect(within(section()).getByText('this line is a rose: it shows on today each time you open the app')).toBeTruthy()
    expect(within(section()).queryByRole('button', { name: /rose/ })).toBeNull()
    expect(within(section()).getByRole('button', { name: 'need: play, change it' })).toBeTruthy()
    expect(saveBtn().disabled).toBe(false)
    expect(document.activeElement).not.toBe(field())
    await act(async () => { fireEvent.click(saveBtn()) })
    expect(addLine.mock.calls.at(-1)[2]).toMatchObject({ entry: 'from the write screen', anchor: true, needId: 'play' })
    // and the next line starts with nothing on
    expect(section().querySelector('[data-note="anchor"]')).toBeNull()
  })

  // (phase 49b2) an addition has its own place; one an older build left in
  // the page's place is moved there, and the page is then kept as usual
  it('an addition left in the page’s place by an older build is moved to its own; Today starts empty and is kept', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const theirs = { text: 'and then.', onToday: false, anchor: false, needId: null, custom: null, continuesId: 'l0', at: '2026-12-22T13:58:00Z' }
    localStorage.setItem('bloom.lineDraft.u1', JSON.stringify(theirs))
    const { unmount } = mount()
    expect(field().value).toBe('')
    expect(readLineDraft('u1.adds.l0')).toEqual(theirs)
    fireEvent.change(field(), { target: { value: 'something else' } })
    act(() => { vi.advanceTimersByTime(450) })
    // the page's words are kept, though an addition is unfinished
    expect(readLineDraft('u1')).toMatchObject({ text: 'something else', continuesId: null })
    expect(readLineDraft('u1.adds.l0')).toEqual(theirs)
    // saved from Today: the line goes (not as an addition), the addition stays
    await act(async () => { fireEvent.click(saveBtn()) })
    expect(addLine.mock.calls[0][2]).toMatchObject({ entry: 'something else', continuesId: null })
    expect(readLineDraft('u1')).toBeNull()
    expect(readLineDraft('u1.adds.l0')).toEqual(theirs)
    // and leaving Today keeps the page's last keys, and the addition
    fireEvent.change(field(), { target: { value: 'more' } })
    unmount()
    expect(readLineDraft('u1')).toMatchObject({ text: 'more' })
    expect(readLineDraft('u1.adds.l0')).toEqual(theirs)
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
  const ROSE_NOTE = 'this line is a rose: it shows on today each time you open the app'
  const note = text => within(section()).queryByText(text)
  it('"on today" has its note only while it is on; the rose note only for a draft that is one already (51e)', async () => {
    mount()
    expect(note(TODAY_NOTE)).toBeNull()
    expect(note(ROSE_NOTE)).toBeNull()
    fireEvent.click(within(section()).getByRole('button', { name: 'on today' }))
    expect(note(TODAY_NOTE)).toBeTruthy()
    expect(note(ROSE_NOTE)).toBeNull()
    fireEvent.click(within(section()).getByRole('button', { name: 'on today' }))
    expect(note(TODAY_NOTE)).toBeNull()
    cleanup()
    writeLineDraft('u1', { text: 'a rose from before', onToday: true, anchor: true, needId: null, custom: null, at: '2026-12-22T13:58:00Z' })
    mount()
    await act(async () => {})
    expect(note(ROSE_NOTE)).toBeTruthy()
    expect(note(TODAY_NOTE)).toBeTruthy()
  })
})
