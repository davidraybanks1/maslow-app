// Phase 43d: a tag's page, all blooms, the card's mood, the old links.
// Made-up data and a fixed date: today is Saturday, December 26, 2026.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, within, waitFor, act } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const TODAY = '2026-12-26'
const pad = n => String(n).padStart(2, '0')
const key = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const ago = n => key(new Date(new Date(`${TODAY}T12:00:00`).getTime() - n * 86400000))
let seq = 0
const entry = (n, extra = {}) => ({ id: `e${++seq}`, kind: null, entry: `written ${n} days ago`, date_key: ago(n), created_at: `${ago(n)}T09:00:${pad(seq % 60)}`, slot: 'morning', mood_band: 'good', mood_feeling: 'calm', need_id: null, custom: null, on_today: false, ...extra })
const bloom = (n, extra = {}) => ({ id: `b${++seq}`, kind: 'entry', entry: `a bloom from ${n} days ago`, date_key: ago(n), created_at: `${ago(n)}T15:00:${pad(seq % 60)}`, on_today: false, need_id: null, custom: null, ...extra })

const served = { rows: [] }
const updateScrollItem = vi.fn(() => Promise.resolve({ error: null }))
vi.mock('../../src/lib/store', () => ({
  loadScroll: vi.fn(() => Promise.resolve({ rows: served.rows, bloom: true })),
  loadCustomTags: vi.fn(() => Promise.resolve([])),
  addOwnTag: vi.fn(),
  addLine: vi.fn(async (_u, day, f) => ({ data: { id: 'new1', kind: null, entry: f.entry, date_key: day, created_at: `${day}T10:00:00`, slot: f.slot, mood_band: null, mood_feeling: null, need_id: f.needId, custom: f.custom, continues_id: f.continuesId, on_today: false }, error: null })),
  loadRowDays: vi.fn(() => Promise.resolve([])),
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
window.matchMedia = window.matchMedia || (q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))

const { default: Threads } = await import('../../src/screens/Threads')
const { default: TagPage, anchorsLine } = await import('../../src/screens/threads/TagPage')
const { default: BloomsPage, noNeedLine } = await import('../../src/screens/threads/BloomsPage')
const { default: AddFlow } = await import('../../src/screens/today/AddFlow')
const { forgetThreadsData, forgetThreadsVisit } = await import('../../src/screens/threads/useThreadsData')
const look = await import('../../src/lib/lookBack')
const { scrollChanges, applyChanges } = await import('../../src/lib/scroll')

// Today's order: the survive row last, the passion need in the middle
const CANVAS = { movement: 'survival', nutrition: 'survival', rest: 'survival', reflection: 'nourishment', beauty: 'exploration', play: 'appreciation' }
const STATE = { userId: 'u', canvas: CANVAS, onboardedAt: ago(200) }
const src = p => readFileSync(join(process.cwd(), 'src', p), 'utf8')
let where = null
function Where() { where = useLocation(); return null }
const mount = at => render(
  <MemoryRouter initialEntries={[at]}>
    <div data-scroll="">
      <Where />
      <Routes>
        <Route path="/threads" element={<Threads state={STATE} profileMenu={<div />} />} />
        <Route path="/threads/blooms" element={<BloomsPage state={STATE} profileMenu={<div />} />} />
        <Route path="/threads/tag/:type/:key" element={<TagPage state={STATE} profileMenu={<div />} />} />
      </Routes>
    </div>
  </MemoryRouter>,
)
const tagPage = async (type, k) => { mount(`/threads/tag/${type}/${encodeURIComponent(k)}`); await waitFor(() => expect(screen.queryByText('loading…')).toBeNull()) }
const listed = () => [...document.querySelectorAll('[data-thread] [data-entry]')].map(el => el.dataset.entry)

beforeEach(() => {
  seq = 0; served.rows = []; where = null; updateScrollItem.mockClear()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-26T10:00:00'))
})
afterEach(() => { cleanup(); vi.useRealTimers(); localStorage.clear(); forgetThreadsData(); forgetThreadsVisit() })

describe('the pure parts of a tag’s page', () => {
  it('five months, a mark for each entry: good at the bottom, then fine, bad and not said', () => {
    const rows = [entry(1, { mood_band: null }), entry(2, { mood_band: 'bad' }), entry(3, { mood_band: 'fine' }), entry(4), entry(40), bloom(1), entry(300)]
    const cols = look.monthColumns(rows, TODAY)
    expect(cols.months.map(m => m.label)).toEqual(['aug', 'sep', 'oct', 'nov', 'dec'])
    expect(cols.months[4].marks).toEqual(['good', 'mid', 'bad', 'none'])
    expect(cols.months[3].marks).toEqual(['good'])
    expect(cols.counts).toEqual({ good: 2, mid: 1, bad: 1, none: 1 }) // the bloom and the one from long ago are not counted
    expect(cols.most).toBe(4)
  })
  it('a tall month makes every mark shorter by the same amount; none is cut off', () => {
    expect(look.markSize(4)).toEqual({ height: 14, gap: 3 })
    for (const most of [8, 20, 60, 200]) {
      const { height, gap } = look.markSize(most)
      expect(height).toBeGreaterThanOrEqual(1)
      if (most <= 120) expect(most * height + (most - 1) * gap).toBeLessThanOrEqual(look.COLUMN_MAX)
    }
  })
  it('"written": the parts of the day with their counts, in the day’s order', () => {
    expect(look.partsOfDay([entry(1, { slot: 'evening' }), entry(2), entry(3), bloom(1, { slot: 'midday' })])).toBe('morning 2, evening 1')
    expect(look.partsOfDay([entry(1, { slot: null })])).toBe('')
  })
  it('entries oldest first, answers under what they answer and not again at their own date', () => {
    const a = entry(50, { custom: 'kids' }), b = entry(20, { custom: 'kids' })
    const ans = entry(10, { custom: 'kids', continues_id: a.id })
    const lone = entry(5, { custom: 'kids', continues_id: 'not-loaded' })
    const other = entry(60, { custom: 'work' })
    const far = entry(3, { custom: 'kids', continues_id: other.id }) // answers one that is not on this page
    const all = [a, b, ans, lone, other, far]
    const list = look.threadEntries(all, all.filter(r => r.custom === 'kids'))
    expect(list.map(x => x.row.id)).toEqual([a.id, b.id, lone.id, far.id])
    expect(list[0].answers.map(r => r.id)).toEqual([ans.id])
  })
  it('the gap between two, read either way', () => {
    expect(look.gapWords(entry(10), entry(1))).toBe('9 days later')
    expect(look.gapBack(entry(10), entry(1))).toBe('9 days before')
    expect(look.gapBack(entry(2), entry(1))).toBe('the day before')
    expect(look.gapBack(entry(1), entry(1))).toBe('the same day')
    expect(look.gapBack(entry(100), entry(1))).toBe('3 months before')
  })
  it('the two old links: ?mode=inspo is all blooms, ?filter=anchors the anchors’ page; /scroll hands its search on', () => {
    expect(look.oldThreadsLink('?mode=inspo')).toBe('/threads/blooms')
    expect(look.oldThreadsLink('?filter=anchors')).toBe('/threads/tag/anchor/roses')
    expect(look.oldThreadsLink('?filter=roses')).toBe('/threads/tag/anchor/roses')
    expect(look.oldThreadsLink('')).toBe(null)
    expect(look.oldThreadsLink('?mode=full')).toBe(null)
    const app = src('App.jsx')
    expect(app).toMatch(/path="\/scroll" element=\{<Navigate to=\{\{ pathname: '\/threads', search: location\.search \}\} replace/)
    expect(app).toMatch(/path="\/threads" element=\{oldThreadsLink\(location\.search\)/)
    expect(app).toMatch(/path="\/log"/) // left alone
    expect(src('components/ProfileMenu.jsx')).toMatch(/\/threads\?filter=\$\{ANCHOR_WORD\}/)
  })
})

describe('a tag’s page', () => {
  const kids = () => {
    served.rows = [
      entry(120, { custom: 'kids', entry: 'the harbour was loud', mood_band: 'bad', mood_feeling: 'braced', slot: 'evening' }),
      entry(100, { custom: 'kids', entry: 'back to the harbour again' }),
      entry(80, { custom: 'kids', entry: 'harbour, third time', mood_band: 'fine', mood_feeling: 'flat' }),
      entry(60, { custom: 'kids', mood_band: null, mood_feeling: null }),
      entry(40, { custom: 'kids', need_id: 'rest' }),
      entry(30, { custom: 'kids' }),
      entry(20, { custom: 'kids' }),
      entry(9, { custom: 'kids' }),
      entry(5, { custom: 'work' }),
    ]
    served.rows.push(entry(2, { custom: 'work', entry: 'looking again at that first one', continues_id: 'e1', mood_band: null, mood_feeling: null }))
  }
  it('"← threads", "+ another tag", the name, the months and the key with its counts', async () => {
    kids()
    await tagPage('tag', 'kids')
    expect(screen.getByRole('link', { name: '← threads' }).getAttribute('href')).toBe('/threads')
    expect(screen.getByRole('button', { name: '+ another tag' })).toBeTruthy()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/^kids/)
    expect(document.querySelectorAll('[data-month-col]')).toHaveLength(5)
    expect(document.querySelectorAll('[data-col-mark]')).toHaveLength(8)
    expect(document.querySelector('[data-key]').textContent).toBe('good 5fine 1bad 1not said 1')
    expect(document.querySelector('[data-written]').textContent).toBe('writtenmorning 7, evening 1')
  })
  it('opens from the start: mark, date and feeling, the gap in a short line, the answer under its entry', async () => {
    kids()
    await tagPage('tag', 'kids')
    expect(screen.getByRole('button', { name: 'from the start' }).getAttribute('aria-pressed')).toBe('true')
    expect(listed()).toEqual(['e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7', 'e8'])
    const first = document.querySelector('[data-entry="e1"]')
    expect(first.querySelector('[data-mood]').dataset.mood).toBe('bad')
    expect(first.textContent).toMatch(/^aug 28 · bracedthe harbour was loud/)
    expect(within(first).getByText('looking again at that first one')).toBeTruthy() // written under another tag, still under what it answers
    expect(document.querySelector('[data-gap]').textContent).toBe('20 days later')
    fireEvent.click(screen.getByRole('button', { name: 'newest' }))
    expect(listed()[0]).toBe('e8')
    expect(document.querySelector('[data-gap]').textContent).toBe('11 days before')
  })
  it('an answer with the tag is not listed again at its own date', async () => {
    kids()
    served.rows[9].custom = 'kids'
    await tagPage('tag', 'kids')
    expect(listed()).not.toContain('e10')
    expect(document.querySelector('[data-entry="e1"]').textContent).toContain('looking again at that first one')
  })
  it('"words you used again": a tap keeps only those entries, a second undoes it; underlined below', async () => {
    kids()
    await tagPage('tag', 'kids')
    const group = screen.getByRole('group', { name: 'words you used again' })
    const word = within(group).getByRole('button', { name: /^harbour/ })
    expect(word.textContent).toBe('harbour 3')
    expect(document.querySelectorAll('[data-thread] mark, [data-thread] [class*="_again_"]').length).toBeGreaterThanOrEqual(3)
    fireEvent.click(word)
    expect(word.getAttribute('aria-pressed')).toBe('true')
    expect(listed()).toEqual(['e1', 'e2', 'e3'])
    fireEvent.click(word)
    expect(listed()).toHaveLength(8)
    expect(where.search).toBe('') // never in the address
  })
  it('fewer than eight entries: no words; a feeling’s page has no key and no feeling in the line', async () => {
    served.rows = [entry(3, { mood_feeling: 'calm' }), entry(9, { mood_feeling: 'calm', entry: 'harbour' })]
    await tagPage('mood', 'calm')
    expect(document.querySelector('[data-again]')).toBeNull()
    expect(document.querySelector('[data-key]')).toBeNull()
    expect(document.querySelector('[data-months]')).toBeTruthy()
    expect(document.querySelector('[data-entry="e2"]').textContent).toMatch(/^dec 17harbour/)
  })
  it('"+ another tag" offers only what leaves something, narrows to both, and comes off again', async () => {
    kids()
    await tagPage('tag', 'kids')
    fireEvent.click(screen.getByRole('button', { name: '+ another tag' }))
    const offered = [...document.querySelectorAll('#tag-page-add button')].map(b => b.textContent)
    expect(offered).toEqual(['calm 5', 'braced 1', 'flat 1', 'rest 1']) // no own tag (one is the page), none that would leave nothing
    fireEvent.click(screen.getByRole('button', { name: 'rest 1' }))
    expect(listed()).toEqual(['e5'])
    expect(document.querySelector('[data-key]').textContent).toBe('good 1fine 0bad 0not said 0')
    fireEvent.click(screen.getByRole('button', { name: 'take off rest' }))
    expect(listed()).toHaveLength(8)
    expect(src('screens/threads/TagPage.jsx')).toMatch(/filterRows\(base, picks\)/)
  })
  it('a need’s page has its blooms as a wall, then "what you wrote"', async () => {
    served.rows = [entry(3, { need_id: 'rest' }), bloom(4, { need_id: 'rest' }), bloom(6, { need_id: 'rest' }), entry(2, { need_id: 'play' })]
    await tagPage('need', 'rest')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/^rest/)
    const wall = document.querySelector('[data-tag-blooms]')
    expect(wall.querySelectorAll('[data-wall-id]')).toHaveLength(2)
    const head = screen.getByRole('heading', { level: 2, name: 'what you wrote' })
    expect(wall.compareDocumentPosition(head) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(listed()).toEqual(['e1'])
  })
  it('sixty entries: twenty, then "show more"; a month of sixty is not cut', async () => {
    served.rows = Array.from({ length: 60 }, (_, i) => entry(i % 20, { custom: 'kids' }))
    await tagPage('tag', 'kids')
    expect(listed()).toHaveLength(20)
    fireEvent.click(screen.getByRole('button', { name: 'show more' }))
    expect(listed()).toHaveLength(40)
    fireEvent.click(screen.getByRole('button', { name: 'show more' }))
    expect(listed()).toHaveLength(60)
    expect(screen.queryByRole('button', { name: 'show more' })).toBeNull()
    expect(document.querySelectorAll('[data-col-mark]')).toHaveLength(60)
  })
  it('an entry of 5,000 characters and a tag of 24 are shown whole', async () => {
    const long = 'word '.repeat(1000).trim(), tag = 'a-tag-of-twenty-four-chr'
    expect(tag).toHaveLength(24)
    served.rows = [entry(3, { custom: tag, entry: long })]
    await tagPage('tag', tag)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain(tag)
    expect(document.querySelector('[data-entry="e1"] button').textContent).toBe(long)
    const css = src('screens/threads/LookBack.module.css')
    expect(css).toMatch(/\.pageName \{[^}]*overflow-wrap: anywhere/)
    expect(css).toMatch(/\.itemText \{[^}]*overflow-wrap: anywhere/)
  })
  it('the anchors’ page: the profile’s link lands here, with the line about today’s review', async () => {
    served.rows = [entry(3, { anchor: true }), bloom(5, { anchor: true }), entry(8)]
    await tagPage('anchor', 'anchors')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/^roses/)
    expect(document.querySelector('[data-anchors-line]').textContent).toMatch(/^2 roses · \d shows? in today’s review$/)
    expect(listed()).toEqual(['e1'])
    expect(anchorsLine(1, 1)).toBe('1 rose · 1 shows in today’s review')
  })
  it('a tag nothing carries: a quiet line, and still the way back', async () => {
    served.rows = [entry(3)]
    await tagPage('tag', 'gone')
    expect(document.querySelector('[data-nothing]').textContent).toBe('nothing here now.')
    expect(screen.getByRole('link', { name: '← threads' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: '+ another tag' })).toBeNull()
  })
})

describe('opening an entry from a tag’s page', () => {
  it('the full-screen card, with edit and "what do you see now?"', async () => {
    served.rows = [entry(40, { custom: 'kids' })]
    await tagPage('tag', 'kids')
    fireEvent.click(document.querySelector('[data-entry="e1"] button'))
    const card = screen.getByRole('dialog')
    expect(within(card).getByRole('button', { name: 'edit' })).toBeTruthy()
    fireEvent.click(within(card).getByRole('button', { name: 'what do you see now?' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('textbox')).toBeTruthy() // the writing view, in place
  })
  it('its editor can change the mood, need, tag, anchor and "on today", rewrite and delete', async () => {
    served.rows = [entry(40, { custom: 'kids' })]
    await tagPage('tag', 'kids')
    fireEvent.click(document.querySelector('[data-entry="e1"] button'))
    const card = screen.getByRole('dialog')
    // ("on today" is a bloom's chip on the card, as on the old screen: open-card.test.jsx)
    fireEvent.click(within(card).getByRole('button', { name: 'edit' }))
    for (const name of ['mood', 'need']) expect(within(card).getByRole('group', { name }), name).toBeTruthy()
    expect(within(card).getByRole('switch', { name: /make it a rose/ }).getAttribute('aria-checked')).toBe('false')
    expect(within(card).getByText('your tag')).toBeTruthy()
    expect(within(card).getAllByRole('textbox')[0].value).toBe('written 40 days ago')
    expect(within(card).getByRole('button', { name: /delete/ })).toBeTruthy()
    const mood = within(card).getByRole('group', { name: 'mood' })
    expect(within(mood).getAllByRole('button')).toHaveLength(13) // "no mood" and the twelve
    expect(within(mood).getByRole('button', { name: 'calm' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(within(mood).getByRole('button', { name: 'braced' }))
    await act(async () => { fireEvent.click(within(card).getByRole('button', { name: 'save' })) })
    expect(updateScrollItem).toHaveBeenCalledWith('e1', { moodFeeling: 'braced', moodBand: 'mid' })
    await waitFor(() => expect(document.querySelector('[data-entry="e1"]').textContent).toMatch(/braced/))
  })
  it('the mood as a change: a feeling brings its band; "no mood" clears both; untouched, nothing', () => {
    const row = { id: 'a', entry: 'x', mood_band: 'good', mood_feeling: 'calm' }
    expect(scrollChanges(row, { text: 'x' })).toEqual({})
    expect(scrollChanges(row, { text: 'x', moodFeeling: 'calm' })).toEqual({})
    expect(scrollChanges(row, { text: 'x', moodFeeling: 'flat' })).toEqual({ moodFeeling: 'flat', moodBand: 'mid' })
    const cleared = scrollChanges(row, { text: 'x', moodFeeling: null })
    expect(cleared).toEqual({ moodFeeling: null, moodBand: null })
    expect(applyChanges(row, cleared)).toMatchObject({ mood_band: null, mood_feeling: null })
    expect(scrollChanges({ id: 'b', entry: 'x', mood_band: 'bad', mood_feeling: null }, { text: 'x', moodFeeling: null })).toEqual({ moodFeeling: null, moodBand: null })
  })
  it('Threads’ own card and the walls offer the mood too', () => {
    expect(src('screens/Threads.jsx')).toMatch(/<OpenCards[\s\S]*?\n\s+mood: true,\n/)
    expect(src('screens/threads/TagPage.jsx')).toMatch(/<KeptForToday[^>]* mood \/>/)
    expect(src('screens/threads/BloomsPage.jsx')).toMatch(/<KeptForToday[^>]* mood \/>/)
  })
})

describe('all blooms', () => {
  const some = () => {
    served.rows = [
      bloom(2, { need_id: 'rest', entry: 'the newest for rest' }), bloom(9, { need_id: 'rest' }), bloom(4, { need_id: 'play' }),
      bloom(3), bloom(6), entry(1, { need_id: 'movement' }),
    ]
  }
  const open = async () => { mount('/threads/blooms'); await waitFor(() => expect(document.querySelector('[data-blooms-count]')).toBeTruthy()) }
  it('"← threads", "blooms", the count; the needs in Today’s order, each with its newest bloom, name and count', async () => {
    some()
    await open()
    expect(screen.getByRole('link', { name: '← threads' })).toBeTruthy()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/^blooms/)
    expect(document.querySelector('[data-blooms-count]').textContent).toBe('5, by need')
    const cells = [...document.querySelectorAll('[data-need-cell]')]
    const { gridCells, placeNeeds } = await import('../../src/lib/mandala')
    const { needsWithPractices } = await import('../../src/lib/todayBloom')
    expect(cells.map(c => c.dataset.needCell)).toEqual(gridCells(placeNeeds(needsWithPractices(STATE))).filter(c => c.kind === 'need').map(c => c.group.need.id))
    const rest = document.querySelector('[data-need-cell="rest"]')
    expect(rest.tagName).toBe('A')
    expect(rest.getAttribute('href')).toBe('/threads/tag/need/rest')
    expect(rest.getAttribute('aria-label')).toBe('rest, 2 blooms')
    expect(rest.textContent).toContain('the newest for rest')
    expect(rest.textContent).toMatch(/rest 2$/)
  })
  it('a need with no bloom is a dashed tile, "no bloom yet", and opens the add flow with that need chosen', async () => {
    some()
    await open()
    const none = document.querySelector('[data-need-cell="movement"]') // an entry is not a bloom
    expect(none.tagName).toBe('BUTTON')
    expect(none.textContent).toBe('no bloom yetmovement')
    expect(src('screens/threads/LookBack.module.css')).toMatch(/\.needNone \{[^}]*1px dashed/)
    const heard = vi.fn()
    window.addEventListener('maslow:open-add', heard)
    fireEvent.click(none)
    expect(heard.mock.calls[0][0].detail).toEqual({ needId: 'movement' })
    window.removeEventListener('maslow:open-add', heard)
  })
  it('the add flow asked for a need goes straight to the kinds of bloom', () => {
    render(<MemoryRouter><AddFlow /></MemoryRouter>)
    act(() => { window.dispatchEvent(new CustomEvent('maslow:open-add', { detail: { needId: 'movement' } })) })
    expect(screen.queryByRole('group', { name: 'write or bloom' })).toBeNull()
    expect(screen.getByRole('dialog').textContent).toMatch(/photo/)
    expect(src('screens/today/AddFlow.jsx')).toMatch(/need \? \{ \.\.\.chosen, needId: need \} : chosen/)
  })
  it('"{n} blooms have no need yet →": one at a time, a need as a chip or "leave it"', async () => {
    some()
    await open()
    const line = document.querySelector('[data-no-need]')
    expect(line.textContent).toBe('2 blooms have no need yetgive each one a need, or leave it→')
    fireEvent.click(line)
    const give = () => document.querySelector('[data-give-need]')
    expect(give().dataset.giveNeed).toBe('b4')
    expect(give().textContent).toContain('1 of 2')
    const chips = within(within(give()).getByRole('group', { name: 'its need' })).getAllByRole('button')
    expect(chips.map(c => c.textContent)).toEqual(['beauty', 'play', 'reflection', 'movement', 'nutrition', 'rest'].sort((a, b) => chips.map(c => c.textContent).indexOf(a) - chips.map(c => c.textContent).indexOf(b)))
    expect(chips).toHaveLength(6)
    await act(async () => { fireEvent.click(within(give()).getByRole('button', { name: 'play' })) })
    expect(updateScrollItem).toHaveBeenCalledWith('b4', { needId: 'play' })
    expect(give().dataset.giveNeed).toBe('b5')
    expect(document.querySelector('[data-need-cell="play"]').textContent).toMatch(/play 2$/)
    fireEvent.click(within(give()).getByRole('button', { name: 'leave it' }))
    expect(give()).toBeNull()
    expect(updateScrollItem).toHaveBeenCalledTimes(1)
    expect(document.querySelector('[data-no-need]').textContent).toMatch(/^1 bloom has no need yet/)
    expect(noNeedLine(21)).toBe('21 blooms have no need yet')
  })
  it('a save that fails says so and stays on that bloom', async () => {
    some()
    updateScrollItem.mockResolvedValueOnce({ error: { message: 'no' } })
    await open()
    fireEvent.click(document.querySelector('[data-no-need]'))
    await act(async () => { fireEvent.click(within(document.querySelector('[data-give-need]')).getByRole('button', { name: 'rest' })) })
    expect(screen.getByRole('alert').textContent).toBe('couldn’t save that. try again.')
    expect(document.querySelector('[data-give-need]').dataset.giveNeed).toBe('b4')
  })
  it('then "newest": every bloom on the wall; none at all: the tiles and one quiet line', async () => {
    some()
    await open()
    expect(screen.getByRole('heading', { level: 2, name: 'newest' })).toBeTruthy()
    expect(document.querySelectorAll('[data-newest] [data-wall-id]')).toHaveLength(5)
    cleanup(); forgetThreadsData()
    served.rows = [entry(1)]
    await open()
    expect(document.querySelector('[data-blooms-count]').textContent).toBe('0, by need')
    expect(document.querySelector('[data-newest]')).toBeNull()
    expect(document.querySelector('[data-no-need]')).toBeNull()
    expect(document.querySelectorAll('button[data-need-cell]')).toHaveLength(6)
    expect(screen.getByText('no blooms yet. what you keep lands here.')).toBeTruthy()
  })
  it('a need’s page come to from here steps back here', async () => {
    some()
    await open()
    fireEvent.click(document.querySelector('[data-need-cell="rest"]'))
    await waitFor(() => expect(where.pathname).toBe('/threads/tag/need/rest'))
    fireEvent.click(screen.getByRole('link', { name: '← blooms' }))
    await waitFor(() => expect(where.pathname).toBe('/threads/blooms'))
  })
})

describe('accounts of every size', () => {
  const account = n => Array.from({ length: n }, (_, i) => entry(i, { custom: i % 3 ? 'kids' : null, need_id: i % 4 ? null : 'rest', mood_band: [null, 'good', 'fine', 'bad'][i % 4], mood_feeling: [null, 'calm', 'flat', 'braced'][i % 4] }))
  for (const n of [0, 3, 40, 400]) {
    it(`${n} entries: Threads, a tag’s page and all blooms all draw`, async () => {
      served.rows = n > 3 ? [...account(n), bloom(2, { need_id: 'rest' })] : account(n)
      mount('/threads')
      await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/^threads/))
      cleanup()
      await tagPage('tag', 'kids')
      expect(listed()).toHaveLength(Math.min(20, served.rows.filter(r => r.custom === 'kids').length))
      cleanup()
      mount('/threads/blooms')
      await waitFor(() => expect(document.querySelector('[data-blooms-count]')).toBeTruthy())
      expect(document.querySelectorAll('[data-need-cell]')).toHaveLength(6)
    })
  }
})

describe('phase 44: four small fixes', () => {
  const order = () => [...document.querySelectorAll('h1, [data-tag-blooms], [data-months], [data-key], [data-written], [data-thread]')].map(e => (e.tagName === 'H1' ? 'name' : Object.keys(e.dataset)[0]))
  it('a need’s page opens on its blooms: name, blooms, months, key, "written", then what was written', async () => {
    served.rows = [entry(3, { need_id: 'rest' }), bloom(4, { need_id: 'rest' }), entry(9, { need_id: 'rest', slot: 'evening' })]
    await tagPage('need', 'rest')
    expect(order()).toEqual(['name', 'tagBlooms', 'months', 'key', 'written', 'thread'])
    expect(screen.getByRole('heading', { level: 2, name: 'what you wrote' })).toBeTruthy()
  })
  it('an own tag, a feeling and the anchors keep the months first; with no blooms nothing changes', async () => {
    const rows = () => [entry(3, { custom: 'kids', anchor: true }), bloom(4, { custom: 'kids', anchor: true, mood_feeling: 'calm' }), entry(9, { custom: 'kids' })]
    for (const [type, k] of [['tag', 'kids'], ['mood', 'calm'], ['anchor', 'anchors']]) {
      served.rows = rows(); forgetThreadsData()
      await tagPage(type, k)
      expect(order().filter(x => x !== 'key'), type).toEqual(['name', 'months', 'written', 'tagBlooms', 'thread'])
      cleanup()
    }
    served.rows = [entry(3, { need_id: 'rest' })]; forgetThreadsData()
    await tagPage('need', 'rest')
    expect(order()).toEqual(['name', 'months', 'key', 'written', 'thread'])
  })

  // (jsdom lays nothing out: each entry is given a place, 100px apart, under a 60px bar)
  const places = () => vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
    const z = { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }
    if (this.hasAttribute?.('data-top-bar')) return { ...z, bottom: 60, height: 60 }
    if (this.dataset?.entry) { const i = [...document.querySelectorAll('[data-thread] [data-entry]')].indexOf(this); return { ...z, top: 400 + i * 100, bottom: 480 + i * 100, height: 80 } }
    return z
  })
  const thirty = () => { served.rows = Array.from({ length: 30 }, (_, i) => entry(100 - i, { custom: 'kids', entry: i % 2 ? `harbour ${i}` : `plain ${i}` })) }
  for (const how of ['add', 'close ✕']) {
    it(`back from writing by "${how}": the entry just under the top bar, focus on it; order, word and tags as they were`, async () => {
      thirty()
      await tagPage('tag', 'kids')
      fireEvent.click(screen.getByRole('button', { name: 'newest' }))
      const wordBtn = () => within(screen.getByRole('group', { name: 'words you used again' })).getByRole('button', { name: /^harbour/ })
      fireEvent.click(wordBtn())
      const before = listed()
      const id = before[6]
      fireEvent.click(document.querySelector(`[data-entry="${id}"] button`))
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'what do you see now?' }))
      expect(document.querySelector('[data-scroll]').scrollTop).toBe(0)
      const spy = places()
      if (how === 'add') {
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'looking at it now' } })
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'add' })) })
      } else fireEvent.click(screen.getByRole('button', { name: 'close ✕' }))
      await waitFor(() => expect(document.querySelector('[data-thread]')).toBeTruthy())
      const el = document.querySelector(`[data-entry="${id}"]`)
      // 400 + 6 × 100 down the page, less the 60px bar and 12px of air
      expect(document.querySelector('[data-scroll]').scrollTop).toBe(400 + 600 - 60 - 12)
      expect(document.activeElement).toBe(el.querySelector('button'))
      expect(listed()).toEqual(before)
      expect(screen.getByRole('button', { name: 'newest' }).getAttribute('aria-pressed')).toBe('true')
      expect(wordBtn().getAttribute('aria-pressed')).toBe('true')
      if (how === 'add') expect(el.textContent).toContain('looking at it now')
      spy.mockRestore()
    })
  }
  it('past the first twenty, enough is shown to include it', async () => {
    thirty()
    await tagPage('tag', 'kids')
    fireEvent.click(screen.getByRole('button', { name: 'show more' }))
    const id = listed()[24]
    fireEvent.click(document.querySelector(`[data-entry="${id}"] button`))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'what do you see now?' }))
    // (to open it here it had to be shown already, so this checks it is still
    // listed and focused; the widening itself is the line matched below)
    const spy = places()
    fireEvent.click(screen.getByRole('button', { name: 'close ✕' }))
    await waitFor(() => expect(document.querySelector('[data-thread]')).toBeTruthy())
    expect(listed()).toContain(id)
    expect(listed().length).toBeGreaterThanOrEqual(25)
    expect(document.activeElement).toBe(document.querySelector(`[data-entry="${id}"] button`))
    expect(src('screens/threads/TagPage.jsx')).toMatch(/if \(at >= shown\) \{ setShown\(Math\.ceil\(\(at \+ 1\) \/ AT_A_TIME\) \* AT_A_TIME\)/)
    spy.mockRestore()
  })

  it('a need’s tile made of words keeps them clear of its label; a photo fills the tile', async () => {
    const long = 'a long text bloom that goes on and on about the allotment, the shed and the rain barrel. '.repeat(3).trim()
    served.rows = [
      bloom(1, { need_id: 'rest', entry: long }),
      bloom(2, { need_id: 'play', kind: 'link', entry: '', link_url: 'https://example.test/a', link_title: 'the unreasonably long title of an article about slow mornings and why nobody has them any more' }),
      bloom(3, { need_id: 'beauty', kind: 'photo', entry: '', image_url: 'p.jpg' }),
    ]
    mount('/threads/blooms')
    await waitFor(() => expect(document.querySelector('[data-blooms-count]')).toBeTruthy())
    const tile = id => document.querySelector(`[data-need-cell="${id}"] > div`)
    expect(tile('rest').className).toMatch(/_needWords_/)
    expect(tile('play').className).toMatch(/_needWords_/)
    expect(tile('beauty').className).not.toMatch(/_needWords_/)
    // the words are all there for the styles to cut, at no size of the tile's own choosing
    expect(tile('rest').textContent).toBe(long)
    expect(tile('rest').querySelector('p').style.fontSize).toBe('')
    const css = src('screens/threads/LookBack.module.css').replace(/\/\*[\s\S]*?\*\//g, '')
    // they start at the top and stop above the label's room; long ones end in an ellipsis
    expect(css).toMatch(/\.needWords \[class\*='tileOpen'\] \{[^}]*justify-content: flex-start;[^}]*padding: 9px 9px 36px;[^}]*overflow: hidden/)
    expect(css).toMatch(/\.needWords p\[class\*='tileText'\], \.needCell \.needWords span\[class\*='tileLine'\] \{[^}]*-webkit-line-clamp: 5;[^}]*overflow: hidden;[^}]*font: 600 14px/)
    // a narrow phone (320): fewer lines, so they still end above it
    expect(css).toMatch(/@media \(max-width: 375px\) \{\s*\.needCell \.needWords p\[class\*='tileText'\] \{ -webkit-line-clamp: 4; \}\s*\.needCell \.needWords span\[class\*='tileLine'\] \{ -webkit-line-clamp: 2; \}/)
  })

  // (phase 49: the desktop headline is gone with the desktop layout; a
  // desktop draws the phone's "threads" in its sidebar)
  it('there is one headline, the phone’s', () => {
    const threads = src('screens/Threads.jsx')
    expect(threads.match(/<Headline\b/g)).toHaveLength(1)
    expect(threads).toMatch(/<Headline size=\{56\} className=\{s\.phoneHeadline\}>threads<\/Headline>/)
    expect(threads).not.toMatch(/isDesktop|BloomDesk/)
  })

  it('the wall sets its width only when it has changed', () => {
    expect(src('screens/today/KeptForToday.jsx')).toMatch(/if \(!w \|\| w === last\.current\) return/)
  })
})

describe('what went, and the words: 43d', () => {
  it('the mode bar, the tag tiles, ReadBack and the retag sheet are gone; /log stays', () => {
    for (const f of ['screens/threads/ReadBack.jsx', 'screens/threads/RetagSheet.jsx', 'screens/threads/TagTiles.jsx', 'screens/threads/ThreadSheet.jsx', 'screens/threads/Threads.module.css']) expect(existsSync(join(process.cwd(), 'src', f)), f).toBe(false)
    expect(src('lib/threads.js')).not.toMatch(/rememberMode|MODE_KEY|tagIndex|tileSpan/)
    expect(src('screens/Threads.jsx')).not.toMatch(/old drafts|to="\/log"/)
    expect(existsSync(join(process.cwd(), 'src/screens/Log.jsx'))).toBe(true)
  })
  it('the name is 56px, an entry 18px, nothing under 12px, and no red but the mark’s own', () => {
    expect(src('screens/threads/TagPage.jsx')).toMatch(/<Headline plain size=\{56\}/)
    expect(src('screens/threads/BloomsPage.jsx')).toMatch(/<Headline plain size=\{56\}/)
    const css = src('screens/threads/LookBack.module.css')
    expect(css).toMatch(/\.itemBig \{ font-size: 18px/)
    const sizes = [...css.matchAll(/font(?:-size)?:[^;]*?(\d+(?:\.\d+)?)px/g)].map(m => Number(m[1]))
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(12)
    expect(css.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/bloom-signal|field-(pink|blue|gold|sage|green)|#[0-9a-f]{3,6}\b/i)
  })
  it('copy is lowercase and only counts and quotes', () => {
    for (const f of ['screens/threads/TagPage.jsx', 'screens/threads/BloomsPage.jsx', 'screens/threads/ThreadsFrame.jsx']) {
      const text = src(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '')
      const said = [...text.matchAll(/>([^<>{}\n]*[a-z][^<>{}\n]*)</g), ...text.matchAll(/(?:\? |: |return )'([a-z’.,← →]+ [a-z’.,← →]+)'/gi)].map(m => m[1].trim()).filter(Boolean)
      for (const line of said) expect(line, `${f}: ${line}`).toBe(line.toLowerCase())
      expect(text).not.toMatch(/\b(because you|you should|try to|well done|great job|proud|streak|in a row|anxiety|you seem|you tend|most often when)\b/i)
    }
  })
})
