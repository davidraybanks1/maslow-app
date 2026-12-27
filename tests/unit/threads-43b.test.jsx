// Phase 43b: Threads, the old entry, writing back, three blooms. Made-up
// data and a fixed date throughout: today is Saturday, December 26, 2026.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, within, waitFor, act } from '@testing-library/react'
import { MemoryRouter, Routes, Route, Link, useNavigate } from 'react-router-dom'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const TODAY = '2026-12-26'
const pad = n => String(n).padStart(2, '0')
const key = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const ago = n => key(new Date(new Date(`${TODAY}T12:00:00`).getTime() - n * 86400000))
let seq = 0
const entry = (n, extra = {}) => ({ id: `e${++seq}`, kind: null, entry: `written ${n} days ago`, date_key: ago(n), created_at: `${ago(n)}T09:00:00`, slot: 'morning', mood_band: 'good', mood_feeling: 'calm', need_id: null, custom: null, on_today: false, ...extra })
const bloom = (n, extra = {}) => ({ id: `b${++seq}`, kind: 'entry', entry: `a bloom from ${n} days ago`, date_key: ago(n), created_at: `${ago(n)}T15:00:00`, on_today: false, need_id: null, custom: null, ...extra })

const served = { rows: [], lines: [], days: [] }
const addLine = vi.fn()
const updateScrollItem = vi.fn(() => Promise.resolve({ error: null }))
const loadRowDays = vi.fn(() => Promise.resolve(served.days))
vi.mock('../../src/lib/store', () => ({
  loadScroll: vi.fn(() => Promise.resolve({ rows: served.rows, bloom: true })),
  loadCustomTags: vi.fn(() => Promise.resolve([{ id: 't1', label: 'kids' }, { id: 't2', label: 'work' }])),
  addOwnTag: vi.fn(),
  addLine: (...a) => addLine(...a),
  loadDayLines: vi.fn(() => Promise.resolve(served.lines)),
  loadRowDays: (...a) => loadRowDays(...a),
  setJournalOnToday: vi.fn(() => Promise.resolve({ error: null })),
  setJournalAnchor: vi.fn(() => Promise.resolve({ error: null })),
  loadRewriteFor: vi.fn(() => Promise.resolve(null)),
  updateScrollItem: (...a) => updateScrollItem(...a),
  deleteJournalEntry: vi.fn(() => Promise.resolve({ error: null })),
  updateJournalEntryTags: vi.fn(() => Promise.resolve({ error: null })),
  signedNoteImageUrl: vi.fn(() => Promise.resolve(null)),
  signedSoundUrl: vi.fn(() => Promise.resolve(null)),
  cachedSoundUrl: vi.fn(() => null),
  todayKey: () => '2026-12-26',
}))

// a phone: no media query matches
window.matchMedia = window.matchMedia || (q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))
// jsdom lays nothing out: an old entry's words "overflow" their six lines
// when there are more than 200 characters of them
Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get() { return /(^|\s)_entry_/.test(String(this.className)) && this.textContent.length > 200 ? 500 : 0 } })

const { default: Threads } = await import('../../src/screens/Threads')
const { default: OpenCard } = await import('../../src/screens/today/OpenCard')
const { default: DayLines } = await import('../../src/screens/today/DayLines')
const { default: MoodMark } = await import('../../src/components/bloom/MoodMark')
const { forgetThreadsData, forgetThreadsVisit, readBackDraft } = await import('../../src/screens/threads/useThreadsData')
const look = await import('../../src/lib/lookBack')
const { continuesLabel } = await import('../../src/lib/dayLines')

const STATE = { userId: 'u', canvas: { rest: 'nourishment', play: 'appreciation' }, onboardedAt: ago(200) }
const src = p => readFileSync(join(process.cwd(), 'src', p), 'utf8')

function Elsewhere() {
  const navigate = useNavigate()
  return <><Link to="/threads">to threads</Link><button type="button" onClick={() => navigate(-1)}>back</button></>
}
const mount = (state = STATE, at = '/threads') => render(
  <MemoryRouter initialEntries={[at]}>
    <Routes>
      <Route path="/threads" element={<Threads state={state} profileMenu={<div />} />} />
      <Route path="*" element={<Elsewhere />} />
    </Routes>
  </MemoryRouter>,
)
const block = () => document.querySelector('[data-old-entry]')
const view = () => document.querySelector('[data-write-back-view]')
const tiles = () => [...document.querySelectorAll('[data-bloom-tile]')].map(t => t.dataset.bloomTile)
const savedRow = (fields, day) => ({ id: 'a1', kind: null, entry: fields.entry, slot: fields.slot, custom: fields.custom, need_id: fields.needId, mood_band: fields.moodBand, mood_feeling: fields.moodFeeling, continues_id: fields.continuesId, date_key: day, created_at: '2026-12-26T10:00:00' })

beforeEach(() => {
  seq = 0
  served.rows = []; served.lines = []; served.days = []
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-26T10:00:00'))
  addLine.mockReset()
  addLine.mockImplementation(async (_u, day, fields) => ({ data: savedRow(fields, day), error: null }))
})
afterEach(() => { cleanup(); vi.useRealTimers(); localStorage.clear(); forgetThreadsData(); forgetThreadsVisit(); updateScrollItem.mockClear(); loadRowDays.mockClear() })

describe('the pure parts added for the page', () => {
  it('an entry answered today comes first, and "another" moves on from it', () => {
    const a = entry(119), b = entry(60), c = entry(45)
    const order = look.oldEntryOrder([a, b, c], TODAY).map(r => r.id)
    const pick = order[1]
    const answer = entry(0, { id: 'ans', continues_id: pick, mood_band: null })
    const rows = [a, b, c, answer]
    // eligibleOld has dropped it at once...
    expect(look.eligibleOld(rows, TODAY).map(r => r.id)).not.toContain(pick)
    // ...and the block still shows it, first
    expect(look.answeredToday(rows, TODAY).map(r => r.id)).toEqual([pick])
    expect(look.oldEntry(rows, TODAY, 0)).toMatchObject({ row: { id: pick }, count: 3, answered: true })
    const rest = order.filter(id => id !== pick)
    expect([1, 2, 3].map(n => look.oldEntry(rows, TODAY, n).row.id)).toEqual([rest[0], rest[1], pick])
    expect(look.oldEntry(rows, TODAY, 1).answered).toBe(false)
  })
  it('answered today means today: yesterday’s answer does not hold the block, nor does one to a bad or a young entry', () => {
    const a = entry(119), bad = entry(90, { mood_band: 'bad' }), young = entry(10), none = entry(80, { mood_band: null })
    const rows = [a, bad, young, none,
      entry(1, { continues_id: a.id }), entry(0, { continues_id: bad.id }), entry(0, { continues_id: young.id }), entry(0, { continues_id: none.id })]
    expect(look.answeredToday(rows, TODAY)).toEqual([])
    expect(look.oldEntry(rows, TODAY).row).toBeNull()
  })
  it('two answered today: the one answered last is first', () => {
    const a = entry(119), b = entry(60)
    const rows = [a, b, entry(0, { continues_id: a.id, created_at: `${TODAY}T08:00:00` }), entry(0, { continues_id: b.id, created_at: `${TODAY}T09:30:00` })]
    expect(look.answeredToday(rows, TODAY).map(r => r.id)).toEqual([b.id, a.id])
  })
  it('the words round an entry and its answers', () => {
    const root = entry(119)
    expect(look.shortDay('2026-08-29')).toBe('aug 29')
    expect(look.agoLabel(root, TODAY)).toBe('you, 119 days ago')
    expect(look.agoLabel(entry(1), TODAY)).toBe('you, yesterday')
    expect(look.agoLabel(entry(0), TODAY)).toBe('you, today')
    expect(look.answerLabel(root, entry(0))).toBe('you, 119 days later · dec 26')
    expect(look.answerLabel(root, entry(118))).toBe('you, the next day · aug 30')
    expect(look.answerLabel(root, entry(119))).toBe('you, the same day · aug 29')
  })
  it('the day in words, up to the thirtieth; counted from the day they began, or their first row', () => {
    expect([1, 2, 3, 21, 30].map(look.dayOrdinal)).toEqual(['first', 'second', 'third', 'twenty-first', 'thirtieth'])
    expect(look.dayOrdinal(31)).toBe('')
    expect(look.daysIn(ago(2), [], TODAY)).toBe(3)
    expect(look.daysIn(`${ago(2)}T07:00:00.000Z`, [], TODAY)).toBe(3)
    expect(look.daysIn(null, [entry(9), entry(4)], TODAY)).toBe(10)
    expect(look.daysIn(null, [], TODAY)).toBeNull()
    expect(look.daysIn(TODAY, [], TODAY)).toBe(1)
  })
  it('an entry’s thread is its own tag, else its need, else none', () => {
    expect(look.threadOf({ custom: 'kids', need_id: 'rest' })).toEqual({ type: 'tag', key: 'kids' })
    expect(look.threadOf({ need_id: 'rest' })).toEqual({ type: 'need', key: 'rest' })
    expect(look.threadOf({})).toBeNull()
    expect(look.threadPath('tag', 'the long way')).toBe('/threads/tag/tag/the%20long%20way')
  })
  it('deleting an entry that has an answer leaves the answer on its own', () => {
    const root = entry(119)
    const answer = entry(0, { continues_id: root.id })
    expect(look.answerGroups([root, answer]).under.get(root.id)).toEqual([answer])
    // the row has gone (here the id still points at it; the database sets it to null)
    for (const left of [[answer], [{ ...answer, continues_id: null }]]) {
      const g = look.answerGroups(left)
      expect(g.under.size).toBe(0)
      expect(g.rootOf.size).toBe(0)
    }
  })
})

describe('the mood marks are one component, Data’s and Threads’', () => {
  it('red for good, grey for fine, hollow for bad, a dot when none was given', () => {
    const cls = band => { const { container } = render(<MoodMark band={band} />); const c = container.firstChild.className; cleanup(); return c }
    expect(cls('good')).toMatch(/_mark_good_/)
    expect(cls('mid')).toMatch(/_mark_mid_/)
    expect(cls('fine')).toMatch(/_mark_mid_/)
    expect(cls('bad')).toMatch(/_mark_bad_/)
    expect(cls(null)).toMatch(/_mark_none_/)
    expect(cls(undefined)).toMatch(/_mark_none_/)
  })
  it('it says nothing to a screen reader: the feeling is in words beside it', () => {
    const { container } = render(<MoodMark band="good" />)
    expect(container.firstChild.getAttribute('aria-hidden')).toBe('true')
  })
  it('the README’s red rule covers Threads', () => {
    const readme = readFileSync(join(process.cwd(), 'design/bloom-scroll/README.md'), 'utf8')
    expect(readme).toMatch(/threads/i)
    expect(readme).toMatch(/MoodMark/)
  })
})

describe('the page', () => {
  it('the top bar carries today’s date; the headline is "threads"; then the old entry', async () => {
    served.rows = [entry(119, { entry: 'nobody rushed. it was enough.', custom: 'kids' })]
    mount()
    await waitFor(() => expect(block().dataset.oldEntry).toBe('e1'))
    expect(document.querySelector('[class*="_phoneTop_"]').textContent).toMatch(/sat · dec 26/)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/^threads/)
    const b = block()
    expect(b.textContent).toContain('you, 119 days ago')
    expect(b.textContent).toContain('nobody rushed. it was enough.')
    expect(within(b).getByRole('button', { name: 'what do you see now?' })).toBeTruthy()
    expect(b.textContent).toContain('aug 29 · kids')
    // gone: the mode bar, the tag tiles, "read it back", the old drafts link
    expect(document.body.textContent).not.toMatch(/switch to|read it back|old drafts|everything/)
  })
  it('its own need shows when it has no tag of its own; neither: the date alone', async () => {
    served.rows = [entry(119, { need_id: 'rest' })]
    mount()
    await waitFor(() => expect(block().textContent).toContain('aug 29 · rest'))
    cleanup(); forgetThreadsData()
    served.rows = [entry(119, { id: 'plain' })]
    mount()
    await waitFor(() => expect(block().dataset.oldEntry).toBe('plain'))
    expect(block().lastElementChild.lastElementChild.textContent).toBe('aug 29')
  })
  it('never one marked bad, with no mood, under 30 days or itself an answer', async () => {
    const root = entry(200, { mood_band: 'bad' })
    served.rows = [root, entry(90, { mood_band: null }), entry(29), entry(100, { continues_id: root.id })]
    mount()
    await waitFor(() => expect(block().dataset.oldEntry).toBe('none'))
  })
  it('the mood is not shown until the words are tapped (an entry that fits)', async () => {
    served.rows = [entry(119, { custom: 'kids' })]
    mount()
    await waitFor(() => expect(block().dataset.oldEntry).toBe('e1'))
    expect(document.querySelector('[data-felt]')).toBeNull()
    expect(document.querySelector('[data-mood]')).toBeNull()
    const words = within(block()).getByRole('button', { name: /written 119 days ago/ })
    expect(words.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(words)
    const felt = document.querySelector('[data-felt]')
    expect(felt.textContent).toBe('calm · morning · kidsaug 29')
    expect(felt.querySelector('[data-mood]').dataset.mood).toBe('good')
    // under the block, not in it
    expect(block().contains(felt)).toBe(false)
    fireEvent.click(within(block()).getByRole('button', { name: /written 119 days ago/ }))
    expect(document.querySelector('[data-felt]')).toBeNull()
  })
  it('longer than six lines: "read it all" opens it whole, with "less" in place of the date and how it felt under the block', async () => {
    const long = `${'a long day, set down as it went. '.repeat(12)}\n\nand a second paragraph.`
    served.rows = [entry(119, { entry: long, mood_band: 'fine', mood_feeling: 'flat', slot: 'evening' })]
    mount()
    const open = await screen.findByRole('button', { name: 'read it all' })
    expect(block().querySelector('p').className).toMatch(/_entry_/)
    expect(block().textContent).toContain('aug 29')
    expect(document.querySelector('[data-felt]')).toBeNull()
    fireEvent.click(open)
    expect(block().querySelector('p').className).toMatch(/_whole_/)
    expect(block().querySelector('p').textContent).toBe(long.trim())
    expect(screen.queryByRole('button', { name: 'read it all' })).toBeNull()
    expect(block().lastElementChild.textContent).toBe('what do you see now?less')
    const felt = document.querySelector('[data-felt]')
    expect(felt.textContent).toBe('flat · eveningaug 29')
    expect(felt.querySelector('[data-mood]').dataset.mood).toBe('mid')
    fireEvent.click(screen.getByRole('button', { name: 'less' }))
    expect(await screen.findByRole('button', { name: 'read it all' })).toBeTruthy()
    expect(document.querySelector('[data-felt]')).toBeNull()
  })
  it('"another" swaps the entry in place, wraps, and puts focus on what says which one it is', async () => {
    served.rows = [entry(119), entry(60), entry(45)]
    const order = look.oldEntryOrder(served.rows, TODAY).map(r => r.id)
    mount()
    await waitFor(() => expect(block().dataset.oldEntry).toBe(order[0]))
    const seen = []
    for (let i = 0; i < 3; i++) {
      fireEvent.click(screen.getByRole('button', { name: 'another →' }))
      await waitFor(() => expect(document.activeElement.id).toBe('old-entry-head'))
      seen.push(block().dataset.oldEntry)
      document.activeElement.blur()
    }
    expect(seen).toEqual([order[1], order[2], order[0]])
  })
  it('with one eligible entry there is no "another"', async () => {
    served.rows = [entry(119), entry(3)]
    mount()
    await waitFor(() => expect(block().dataset.oldEntry).toBe('e1'))
    expect(screen.queryByRole('button', { name: 'another →' })).toBeNull()
  })
})

describe('writing back', () => {
  const start = async (extra = {}) => {
    served.rows = [entry(119, { entry: 'nobody rushed. it was enough.', custom: 'kids', need_id: 'rest', mood_band: 'good', mood_feeling: 'calm', ...extra }), bloom(5)]
    const r = mount()
    fireEvent.click(await screen.findByRole('button', { name: 'what do you see now?' }))
    return r
  }
  const type = text => fireEvent.change(screen.getByRole('textbox', { name: 'you, today' }), { target: { value: text } })

  it('the block becomes the writing view and the rest of the page is hidden', async () => {
    await start()
    const v = view()
    expect(v.dataset.writeBackView).toBe('e1')
    expect(v.textContent).toContain('you, 119 days ago')
    expect(v.textContent).toContain('nobody rushed. it was enough.')
    expect(v.querySelector('[class*="_fieldTop_"]').textContent).toBe('you, todaydec 26')
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'you, today' }))
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
    expect(document.querySelector('[data-three-blooms]')).toBeNull()
    expect(block()).toBeNull()
    // its own tag and need are on already; nothing is written for them
    const tags = within(v).getByRole('group', { name: 'tags' })
    expect(within(tags).getByRole('button', { name: 'kids' }).getAttribute('aria-pressed')).toBe('true')
    expect(within(tags).getByRole('button', { name: 'rest' }).getAttribute('aria-pressed')).toBe('true')
    expect(within(tags).getByRole('button', { name: '+ tag' })).toBeTruthy()
    expect(screen.getByRole('textbox', { name: 'you, today' }).value).toBe('')
    expect(screen.getByRole('textbox', { name: 'you, today' }).getAttribute('placeholder')).toBeNull()
    expect(screen.getByRole('button', { name: 'add' }).disabled).toBe(true)
  })
  it('saves a line that continues the old entry: today, this part of the day, its tag and need, and no mood', async () => {
    await start()
    type('  we have not had one since.  ')
    const heard = []
    const on = e => heard.push(e.detail)
    window.addEventListener('maslow:entry-added', on)
    fireEvent.click(screen.getByRole('button', { name: 'add' }))
    await waitFor(() => expect(addLine).toHaveBeenCalledTimes(1))
    window.removeEventListener('maslow:entry-added', on)
    expect(addLine).toHaveBeenCalledWith('u', TODAY, {
      entry: 'we have not had one since.',
      slot: 'morning', // 10:00
      moodBand: null,
      moodFeeling: null,
      needId: 'rest',
      custom: 'kids',
      onToday: false,
      anchor: false,
      continuesId: 'e1',
    })
    // the usual saved event, which Today's "your day" listens for
    await waitFor(() => expect(heard).toHaveLength(1))
    expect(heard[0]).toMatchObject({ dateKey: TODAY, entry: { id: 'a1', continues_id: 'e1', date_key: TODAY } })
  })
  it('a tag or the need taken off is not saved; another of their tags can take its place', async () => {
    await start()
    type('again')
    const tags = within(view()).getByRole('group', { name: 'tags' })
    fireEvent.click(within(tags).getByRole('button', { name: 'rest' }))
    expect(within(tags).getByRole('button', { name: 'rest' }).getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(within(tags).getByRole('button', { name: '+ tag' }))
    fireEvent.click(await screen.findByRole('button', { name: 'work' }))
    fireEvent.click(screen.getByRole('button', { name: 'add' }))
    await waitFor(() => expect(addLine).toHaveBeenCalled())
    expect(addLine.mock.calls[0][2]).toMatchObject({ needId: null, custom: 'work', moodBand: null, moodFeeling: null })
  })
  it('after: the old entry and the answer together, the answer with its rule, "see the whole thread", and one line under the block', async () => {
    await start()
    type('we have not had one since.')
    fireEvent.click(screen.getByRole('button', { name: 'add' }))
    await waitFor(() => expect(block()?.hasAttribute('data-answered')).toBe(true))
    const b = block()
    expect(view()).toBeNull()
    expect(b.textContent).toContain('nobody rushed. it was enough.')
    const answer = b.querySelector('[data-answer="a1"]')
    expect(answer.className).toMatch(/_answer_/)
    expect(answer.textContent).toBe('you, todaywe have not had one since.')
    expect(within(b).getByRole('link', { name: 'see the whole thread' }).getAttribute('href')).toBe('/threads/tag/tag/kids')
    expect(b.textContent).toContain('aug 29 · kids')
    expect(within(b).queryByRole('button', { name: 'what do you see now?' })).toBeNull()
    expect(screen.getAllByText('also on today, with your other entries.')).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 })).toBeTruthy()
    // the draft is gone with the save
    expect(readBackDraft('u', 'e1')).toBe('')
  })
  it('it stays like that after leaving and coming back, from what was saved', async () => {
    const root = entry(119, { custom: 'kids' })
    served.rows = [root, entry(60), entry(0, { id: 'ans', continues_id: root.id, entry: 'said this morning', mood_band: null, mood_feeling: null })]
    mount()
    await waitFor(() => expect(block()?.hasAttribute('data-answered')).toBe(true))
    expect(block().dataset.oldEntry).toBe(root.id)
    expect(block().textContent).toContain('said this morning')
    // "another" can move on from it, and comes back round to it
    fireEvent.click(screen.getByRole('button', { name: 'another →' }))
    await waitFor(() => expect(block().dataset.oldEntry).toBe('e2'))
    expect(block().hasAttribute('data-answered')).toBe(false)
    expect(screen.queryByText('also on today, with your other entries.')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'another →' }))
    await waitFor(() => expect(block().dataset.oldEntry).toBe(root.id))
  })
  it('no tag and no need: no "see the whole thread"', async () => {
    await start({ custom: null, need_id: null })
    type('plain')
    fireEvent.click(screen.getByRole('button', { name: 'add' }))
    await waitFor(() => expect(block()?.hasAttribute('data-answered')).toBe(true))
    expect(screen.queryByRole('link', { name: 'see the whole thread' })).toBeNull()
  })
  it('a need and no tag: the thread is the need’s page', async () => {
    await start({ custom: null })
    type('plain')
    fireEvent.click(screen.getByRole('button', { name: 'add' }))
    expect((await screen.findByRole('link', { name: 'see the whole thread' })).getAttribute('href')).toBe('/threads/tag/need/rest')
  })
  it('"close ✕" and Escape leave it, and the words are kept as a draft for that entry', async () => {
    await start()
    type('half a thought')
    fireEvent.click(screen.getByRole('button', { name: 'close ✕' }))
    expect(view()).toBeNull()
    expect(block().dataset.oldEntry).toBe('e1')
    expect(readBackDraft('u', 'e1')).toBe('half a thought')
    expect(addLine).not.toHaveBeenCalled()
    // focus is back on what opened it
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'what do you see now?' }))
    fireEvent.click(screen.getByRole('button', { name: 'what do you see now?' }))
    expect(screen.getByRole('textbox', { name: 'you, today' }).value).toBe('half a thought')
    type('half a thought, and the rest')
    fireEvent.keyDown(document.activeElement, { key: 'Escape' })
    expect(view()).toBeNull()
    expect(readBackDraft('u', 'e1')).toBe('half a thought, and the rest')
  })
  it('the draft is that entry’s alone', async () => {
    served.rows = [entry(119), entry(60)]
    const order = look.oldEntryOrder(served.rows, TODAY).map(r => r.id)
    mount()
    fireEvent.click(await screen.findByRole('button', { name: 'what do you see now?' }))
    type('for the first')
    fireEvent.click(screen.getByRole('button', { name: 'close ✕' }))
    fireEvent.click(screen.getByRole('button', { name: 'another →' }))
    await waitFor(() => expect(block().dataset.oldEntry).toBe(order[1]))
    fireEvent.click(screen.getByRole('button', { name: 'what do you see now?' }))
    expect(screen.getByRole('textbox', { name: 'you, today' }).value).toBe('')
    expect(readBackDraft('u', order[0])).toBe('for the first')
  })
  it('a failed save keeps the words and says so', async () => {
    addLine.mockImplementation(async () => ({ data: null, error: { message: 'boom' } }))
    await start()
    type('do not lose this')
    const heard = vi.fn()
    window.addEventListener('maslow:entry-added', heard)
    fireEvent.click(screen.getByRole('button', { name: 'add' }))
    expect((await screen.findByRole('alert')).textContent).toBe('couldn’t save that. try again.')
    window.removeEventListener('maslow:entry-added', heard)
    expect(heard).not.toHaveBeenCalled()
    expect(screen.getByRole('textbox', { name: 'you, today' }).value).toBe('do not lose this')
    expect(view()).not.toBeNull()
    // and trying again works
    addLine.mockImplementation(async (_u, day, fields) => ({ data: savedRow(fields, day), error: null }))
    fireEvent.click(screen.getByRole('button', { name: 'add' }))
    await waitFor(() => expect(block()?.hasAttribute('data-answered')).toBe(true))
  })
})

describe('on Today the answer is a normal line, stamped for the day it was added to', () => {
  it('"added to aug 29" for an entry from another day; a clock time for one from the same day', () => {
    const parent = { id: 'p', date_key: '2026-08-29', created_at: '2026-08-29T08:10:00' }
    const answer = { id: 'a', date_key: TODAY, created_at: `${TODAY}T10:00:00`, continues_id: 'p' }
    expect(continuesLabel(answer, [answer], { p: parent })).toBe('added to aug 29')
    expect(continuesLabel(answer, [answer, parent])).toBe('added to aug 29')
    const same = { id: 's', date_key: TODAY, created_at: `${TODAY}T08:10:00` }
    expect(continuesLabel({ ...answer, continues_id: 's' }, [same, answer])).toBe('added to 8:10am')
    // what it continues is not known: nothing said
    expect(continuesLabel(answer, [answer])).toBe('')
    expect(continuesLabel(answer, [answer], { p: null })).toBe('')
    expect(continuesLabel({ id: 'x' }, [])).toBe('')
  })
  it('"your day" asks for the older entry’s day once and shows the stamp', async () => {
    served.lines = [{ id: 'a1', kind: null, entry: 'we have not had one since.', date_key: TODAY, created_at: `${TODAY}T10:00:00`, continues_id: 'old1', custom: 'kids' }]
    served.days = [{ id: 'old1', date_key: '2026-08-29', created_at: '2026-08-29T08:10:00' }]
    render(<MemoryRouter><DayLines userId="u" dateKey={TODAY} /></MemoryRouter>)
    await waitFor(() => expect(document.querySelector('[data-line-id="a1"]').textContent).toContain('10:00am · added to aug 29'))
    expect(loadRowDays).toHaveBeenCalledTimes(1)
    expect(loadRowDays).toHaveBeenCalledWith('u', ['old1'])
    expect(document.querySelector('[data-line-id="a1"]').textContent).not.toMatch(/added to \d+:\d\d/)
  })
  it('an answer written on Threads lands in "your day" with that stamp', async () => {
    served.lines = [{ id: 'l1', kind: null, entry: 'an earlier line', date_key: TODAY, created_at: `${TODAY}T08:00:00` }]
    served.days = [{ id: 'old1', date_key: '2026-08-29', created_at: '2026-08-29T08:10:00' }]
    render(<MemoryRouter><DayLines userId="u" dateKey={TODAY} /></MemoryRouter>)
    await waitFor(() => expect(document.querySelector('[data-line-id="l1"]')).toBeTruthy())
    expect(loadRowDays).not.toHaveBeenCalled()
    act(() => { window.dispatchEvent(new CustomEvent('maslow:entry-added', { detail: { dateKey: TODAY, entry: { id: 'a1', kind: null, entry: 'written back', date_key: TODAY, created_at: `${TODAY}T10:00:00`, continues_id: 'old1' } } })) })
    await waitFor(() => expect(document.querySelector('[data-line-id="a1"]').textContent).toContain('added to aug 29'))
  })
  it('the entry it answered has been deleted: an ordinary line, nothing asked for twice', async () => {
    served.lines = [{ id: 'a1', kind: null, entry: 'on its own now', date_key: TODAY, created_at: `${TODAY}T10:00:00`, continues_id: 'gone' }]
    served.days = []
    render(<MemoryRouter><DayLines userId="u" dateKey={TODAY} /></MemoryRouter>)
    await waitFor(() => expect(loadRowDays).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(document.querySelector('[data-line-id="a1"]').textContent).toContain('10:00am'))
    expect(document.querySelector('[data-line-id="a1"]').textContent).not.toContain('added to')
    expect(loadRowDays).toHaveBeenCalledTimes(1)
  })
})

describe('an answered entry on the full-screen card', () => {
  const root = { id: 'r', kind: null, entry: 'nobody rushed.', date_key: '2026-08-29', created_at: '2026-08-29T08:10:00', custom: 'kids' }
  const answers = [
    { id: 'a0', kind: null, entry: 'a week on', date_key: '2026-09-05', created_at: '2026-09-05T08:00:00', continues_id: 'r' },
    { id: 'a1', kind: null, entry: 'and today', date_key: TODAY, created_at: `${TODAY}T10:00:00`, continues_id: 'r' },
  ]
  it('its answers show under it, oldest first, each with how much later', () => {
    render(<OpenCard row={root} editable userId="u" canvas={{}} onClose={() => {}} answers={answers} todayKey={TODAY} />)
    const shown = [...document.querySelectorAll('[role="dialog"] [data-answer]')]
    expect(shown.map(a => a.textContent)).toEqual(['you, 7 days later · sep 5a week on', 'you, todayand today'])
    // (without today given, today's reads like the others)
    cleanup()
    render(<OpenCard row={root} editable userId="u" canvas={{}} onClose={() => {}} answers={answers} />)
    expect(document.querySelector('[data-answer="a1"]').textContent).toBe('you, 119 days later · dec 26and today')
  })
  it('"what do you see now?" asks the screen to open its writing view; a tap on it does not close the card', () => {
    const onAnswer = vi.fn(), onClose = vi.fn()
    render(<OpenCard row={root} editable userId="u" canvas={{}} onClose={onClose} onAnswer={onAnswer} />)
    fireEvent.click(screen.getByRole('button', { name: 'what do you see now?' }))
    expect(onAnswer).toHaveBeenCalledTimes(1)
    expect(onClose).not.toHaveBeenCalled()
  })
  it('no answers and no way to answer: the card as it was; an anchor never offers it', () => {
    render(<OpenCard row={root} onClose={() => {}} />)
    expect(document.querySelector('[data-answer]')).toBeNull()
    expect(screen.queryByRole('button', { name: 'what do you see now?' })).toBeNull()
    cleanup()
    render(<OpenCard row={root} anchor onClose={() => {}} answers={answers} onAnswer={() => {}} />)
    expect(document.querySelector('[data-answer]')).toBeNull()
    expect(screen.queryByRole('button', { name: 'what do you see now?' })).toBeNull()
  })
})

describe('someone new', () => {
  const words = () => block().textContent
  it('"your third day": their real day, and what this space is for', async () => {
    served.rows = [entry(2), entry(1), entry(0)]
    mount({ ...STATE, onboardedAt: ago(2) })
    await waitFor(() => expect(block()?.dataset.oldEntry).toBe('none'))
    await waitFor(() => expect(words()).toContain('your third day'))
    expect(words()).toContain('what you write now comes back to you here, once it’s had some time.')
    expect(within(block()).getByRole('link', { name: 'write something' }).getAttribute('href')).toBe('/line')
    expect(words()).toContain('from day 30')
    expect(screen.queryByRole('button', { name: 'what do you see now?' })).toBeNull()
  })
  it('the first day and the thirtieth', async () => {
    mount({ ...STATE, onboardedAt: TODAY })
    await waitFor(() => expect(words()).toContain('your first day'))
    cleanup(); forgetThreadsData()
    mount({ ...STATE, onboardedAt: ago(29) })
    await waitFor(() => expect(words()).toContain('your thirtieth day'))
  })
  it('after 30 days with nothing eligible it says which entries come back', async () => {
    served.rows = [entry(40, { mood_band: 'bad' }), entry(35, { mood_band: null })]
    mount({ ...STATE, onboardedAt: ago(40) })
    await waitFor(() => expect(words()).toContain('entries you mark good or fine come back here after a month.'))
    expect(words()).not.toMatch(/your .* day|from day 30|comes back to you here/)
    expect(within(block()).getByRole('link', { name: 'write something' })).toBeTruthy()
  })
  it('no start date known: counted from their first row', async () => {
    served.rows = [entry(4)]
    mount({ ...STATE, onboardedAt: null })
    await waitFor(() => expect(words()).toContain('your fifth day'))
  })
})

describe('blooms', () => {
  it('the section’s header with "all blooms →" at its right, then three tiles in one row', async () => {
    served.rows = [bloom(1), bloom(2), bloom(3), bloom(4), bloom(5), entry(119)]
    mount()
    await waitFor(() => expect(tiles()).toHaveLength(3))
    const head = document.querySelector('[data-three-blooms] [data-section-head]')
    expect(head.querySelector('h2').textContent).toBe('blooms')
    expect(within(head).getByRole('link', { name: 'all blooms →' }).getAttribute('href')).toBe('/threads/blooms')
    // blooms only, each once
    expect(new Set(tiles()).size).toBe(3)
    expect(tiles().every(id => id.startsWith('b'))).toBe(true)
    expect(src('screens/threads/LookBack.module.css')).toMatch(/\.three \{[^}]*height: 168px/)
  })
  it('fewer than three: what there is; none: one dashed "+ add a bloom" that opens the add flow', async () => {
    served.rows = [bloom(1), bloom(2), entry(119)]
    mount()
    await waitFor(() => expect(tiles()).toHaveLength(2))
    expect(screen.queryByRole('button', { name: '+ add a bloom' })).toBeNull()
    cleanup(); forgetThreadsData(); forgetThreadsVisit()
    served.rows = [entry(119)]
    mount()
    const add = await screen.findByRole('button', { name: '+ add a bloom' })
    expect(tiles()).toHaveLength(0)
    const heard = vi.fn()
    window.addEventListener('maslow:open-add', heard)
    fireEvent.click(add)
    window.removeEventListener('maslow:open-add', heard)
    expect(heard).toHaveBeenCalledTimes(1)
  })
  it('a tile opens the full-screen card with its edit options, and the same three are there after', async () => {
    served.rows = [bloom(1, { kind: 'quote', entry: 'begin where you are.', custom: 'walks', on_today: true }), bloom(2), bloom(3)]
    mount()
    await waitFor(() => expect(tiles()).toHaveLength(3))
    const before = tiles()
    fireEvent.click(document.querySelector('[data-bloom-tile="b1"] button'))
    const card = screen.getByRole('dialog')
    expect(card.parentElement).toBe(document.body)
    expect(card.dataset.openCard).toBe('b1')
    expect(within(card).getByRole('button', { name: 'edit' })).toBeTruthy()
    expect(within(card).getByRole('button', { name: 'take off today' })).toBeTruthy()
    // a bloom is not written back to
    expect(within(card).queryByRole('button', { name: 'what do you see now?' })).toBeNull()
    // after a change the same card is open, showing it
    fireEvent.click(within(card).getByRole('button', { name: 'edit' }))
    fireEvent.click(within(within(screen.getByRole('dialog')).getByRole('group', { name: 'need' })).getByRole('button', { name: 'rest' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'save' }))
    await waitFor(() => expect(updateScrollItem).toHaveBeenCalledWith('b1', { needId: 'rest' }))
    await waitFor(() => expect(within(screen.getByRole('dialog')).queryByRole('textbox')).toBeNull())
    expect(screen.getByRole('dialog').dataset.openCard).toBe('b1')
    expect(screen.getByRole('dialog').lastElementChild.textContent).toMatch(/dec 25 · \d{1,2}:\d\d[ap]m · rest · walks/i)
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'close ✕' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(tiles()).toEqual(before)
  })
  it('they change on each visit, never the same three; back from another page they are the same', async () => {
    served.rows = [bloom(1), bloom(2), bloom(3), bloom(4), entry(119)]
    mount(STATE, '/today')
    fireEvent.click(screen.getByRole('link', { name: 'to threads' }))
    await waitFor(() => expect(tiles()).toHaveLength(3))
    const first = tiles()
    // on to all blooms, and a step back: the same three, in the same order
    fireEvent.click(screen.getByRole('link', { name: 'all blooms →' }))
    fireEvent.click(await screen.findByRole('button', { name: 'back' }))
    await waitFor(() => expect(tiles()).toHaveLength(3))
    expect(tiles()).toEqual(first)
    // coming to the page again (the tab): another three
    const sets = [first]
    for (let i = 0; i < 6; i++) {
      cleanup()
      mount(STATE, '/today')
      fireEvent.click(screen.getByRole('link', { name: 'to threads' }))
      await waitFor(() => expect(tiles()).toHaveLength(3))
      sets.push(tiles())
    }
    for (let i = 1; i < sets.length; i++) expect([...sets[i]].sort()).not.toEqual([...sets[i - 1]].sort())
  })
  it('back from another page: the same old entry too, where "another" had left it', async () => {
    served.rows = [entry(119), entry(60), entry(45), bloom(1)]
    const order = look.oldEntryOrder(served.rows, TODAY).map(r => r.id)
    mount(STATE, '/today')
    fireEvent.click(screen.getByRole('link', { name: 'to threads' }))
    await waitFor(() => expect(block()?.dataset.oldEntry).toBe(order[0]))
    fireEvent.click(screen.getByRole('button', { name: 'another →' }))
    await waitFor(() => expect(block().dataset.oldEntry).toBe(order[1]))
    fireEvent.click(screen.getByRole('link', { name: 'all blooms →' }))
    fireEvent.click(await screen.findByRole('button', { name: 'back' }))
    await waitFor(() => expect(block()?.dataset.oldEntry).toBe(order[1]))
  })
})

describe('the look and the words, in the source', () => {
  const css = src('screens/threads/LookBack.module.css')
  const files = ['screens/Threads.jsx', 'screens/threads/OldEntry.jsx', 'screens/threads/WriteBack.jsx', 'screens/threads/ThreeBlooms.jsx']
  it('no type under 12px; no red, no field colours and no hex in the page’s own styles', () => {
    const sizes = [...css.matchAll(/font(?:-size)?:[^;]*?(\d+(?:\.\d+)?)px/g)].map(m => Number(m[1]))
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(12)
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, '')
    expect(rules).not.toMatch(/bloom-signal|field-(pink|blue|gold|sage|green)|#[0-9a-f]{3,6}\b/i)
  })
  it('the old entry is 25px and clamps at six lines; opened and in the writing view it is 18px', () => {
    expect(css).toMatch(/\.entry \{[^}]*font: 500 25px[^}]*-webkit-line-clamp: 6/)
    expect(css).toMatch(/\.whole \{[^}]*font: 400 18px/)
    expect(css).toMatch(/\.writeOld \{[^}]*font: 400 18px/)
  })
  it('the writing view is no taller than the room above the keyboard, and Escape goes through the one layer stack', () => {
    expect(css).toMatch(/\.write \{[^}]*max-height: calc\(100dvh[^;]*var\(--kb/)
    expect(src('screens/threads/WriteBack.jsx')).toMatch(/useEscapeLayer\(onClose, true\)/)
    expect(src('screens/threads/WriteBack.jsx')).not.toMatch(/addEventListener\('keydown'/)
  })
  it('copy is lowercase, and says nothing about the person: no causes, advice or praise', () => {
    for (const f of files) {
      // (what the screen says, not the notes about it)
      const text = src(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
      const said = [...text.matchAll(/>([^<>{}\n]*[a-z][^<>{}\n]*)</g)].map(m => m[1].trim()).filter(Boolean)
      for (const line of said) expect(line, `${f}: ${line}`).toBe(line.toLowerCase())
      expect(text).not.toMatch(/\b(because you|you should|try to|well done|great job|proud|streak|in a row|anxiety|you seem|you tend)\b/i)
    }
  })
  it('nothing is suggested or filled in where the answer is written', () => {
    expect(src('screens/threads/WriteBack.jsx')).not.toMatch(/placeholder=/)
  })
  it('the words being written are kept on the device only', () => {
    const keep = src('screens/threads/useThreadsData.js')
    expect(keep).toMatch(/bloom\.threads\.backDrafts\./)
    expect(src('screens/threads/WriteBack.jsx')).not.toMatch(/supabase|fetch\(/)
  })
})
