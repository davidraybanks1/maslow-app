// Phase 43c: by day, by tag, most active, search. Made-up data and a fixed
// date: today is Saturday, December 26, 2026.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, within, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route, Link, useNavigate, useLocation } from 'react-router-dom'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const TODAY = '2026-12-26'
const pad = n => String(n).padStart(2, '0')
const key = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const ago = n => key(new Date(new Date(`${TODAY}T12:00:00`).getTime() - n * 86400000))
let seq = 0
const entry = (n, extra = {}) => ({ id: `e${++seq}`, kind: null, entry: `written ${n} days ago`, date_key: ago(n), created_at: `${ago(n)}T09:00:${pad(seq % 60)}`, slot: 'morning', mood_band: 'good', mood_feeling: 'calm', need_id: null, custom: null, on_today: false, ...extra })
const bloom = (n, extra = {}) => ({ id: `b${++seq}`, kind: 'entry', entry: `a bloom from ${n} days ago`, date_key: ago(n), created_at: `${ago(n)}T15:00:${pad(seq % 60)}`, on_today: false, need_id: null, custom: null, ...extra })

const served = { rows: [] }
vi.mock('../../src/lib/store', () => ({
  loadScroll: vi.fn(() => Promise.resolve({ rows: served.rows, bloom: true })),
  loadCustomTags: vi.fn(() => Promise.resolve([])),
  addOwnTag: vi.fn(),
  addLine: vi.fn(),
  setJournalOnToday: vi.fn(() => Promise.resolve({ error: null })),
  setJournalAnchor: vi.fn(() => Promise.resolve({ error: null })),
  loadRewriteFor: vi.fn(() => Promise.resolve(null)),
  updateScrollItem: vi.fn(() => Promise.resolve({ error: null })),
  deleteJournalEntry: vi.fn(() => Promise.resolve({ error: null })),
  updateJournalEntryTags: vi.fn(() => Promise.resolve({ error: null })),
  signedNoteImageUrl: vi.fn(() => Promise.resolve(null)),
  signedSoundUrl: vi.fn(() => Promise.resolve(null)),
  cachedSoundUrl: vi.fn(() => null),
  todayKey: () => '2026-12-26',
}))
window.matchMedia = window.matchMedia || (q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))
// jsdom lays nothing out: a list entry "overflows" its eight lines past 400 characters
Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get() { return /_clamp8_/.test(String(this.className)) && this.textContent.length > 400 ? 900 : 0 } })

const { default: Threads } = await import('../../src/screens/Threads')
const { forgetThreadsData, forgetThreadsVisit } = await import('../../src/screens/threads/useThreadsData')
const look = await import('../../src/lib/lookBack')
const { wordRanges } = await import('../../src/screens/threads/Entries')

const STATE = { userId: 'u', canvas: { rest: 'nourishment', play: 'appreciation' }, onboardedAt: ago(200) }
const src = p => readFileSync(join(process.cwd(), 'src', p), 'utf8')
let where = null
function Elsewhere() {
  const navigate = useNavigate()
  where = useLocation()
  return <><Link to="/threads">to threads</Link><button type="button" onClick={() => navigate(-1)}>back</button></>
}
function Scroller({ children }) { return <div data-scroll="" style={{ overflow: 'auto' }}>{children}</div> }
const mount = (at = '/threads') => render(
  <MemoryRouter initialEntries={[at]}>
    <Scroller>
      <Routes>
        <Route path="/threads" element={<Threads state={STATE} profileMenu={<div />} />} />
        <Route path="*" element={<Elsewhere />} />
      </Routes>
    </Scroller>
  </MemoryRouter>,
)
const part = name => screen.getByRole('button', { name: new RegExp(`^${name}`) })
const scroller = () => document.querySelector('[data-scroll]')
const find = () => screen.getByRole('textbox', { name: 'find a word' })
const found = () => [...document.querySelectorAll('[data-found]')].map(el => el.dataset.found)

beforeEach(() => {
  seq = 0; served.rows = []; where = null
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-26T10:00:00'))
})
afterEach(() => { cleanup(); vi.useRealTimers(); localStorage.clear(); forgetThreadsData(); forgetThreadsVisit() })

describe('the pure parts for by day and most active', () => {
  it('a month as a calendar, Monday first; days hold their entries and blooms', () => {
    const rows = [entry(0), entry(0), bloom(3), entry(10), { id: 'x', kind: 'checkin', date_key: ago(1) }]
    const days = look.byDay(rows)
    expect([...days.keys()].sort()).toEqual([ago(10), ago(3), ago(0)])
    expect(days.get(TODAY).entries).toHaveLength(2)
    expect(days.get(ago(3))).toMatchObject({ entries: [], blooms: [{ id: 'b3' }] })
    const grid = look.monthGrid(days, '2026-12')
    // December 1, 2026 is a Tuesday
    expect(grid[0].map(c => c?.day || null)).toEqual([null, 1, 2, 3, 4, 5, 6])
    expect(grid.every(w => w.length === 7)).toBe(true)
    expect(grid.flat().filter(Boolean)).toHaveLength(31)
    expect(look.monthEntries(days, '2026-12')).toBe(3)
    expect(look.daysDown(days, '2026-12', ago(3)).map(d => d.key)).toEqual([ago(3), ago(10)])
  })
  it('the months that have something, newest first, and their names', () => {
    const days = look.byDay([entry(0), entry(40), bloom(400)])
    expect(look.monthsWith(days)).toEqual(['2026-12', '2026-11', '2025-11'])
    expect(look.monthTitle('2026-11', TODAY)).toBe('november')
    expect(look.monthTitle('2025-11', TODAY)).toBe('november 2025')
    expect(look.weekdayOf('2026-12-16')).toBe('wed')
    expect(look.longDay('2026-12-06')).toBe('december 6')
  })
  it('a thread’s newest line, and how lately it has been used', () => {
    expect(look.firstLine({ entry: 'one line\nand another' })).toBe('one line')
    expect(look.firstLine({ kind: 'photo', entry: '' })).toBe('a photo')
    expect(look.firstLine({ kind: 'sound' })).toBe('a sound')
    expect(look.firstLine({ kind: 'link', link_title: 'a slow page' })).toBe('a slow page')
    expect(look.activeLine({ recent: 4, last: ago(1) }, TODAY)).toBe('4 in the last 30 days, last one yesterday')
    expect(look.activeLine({ recent: 1, last: TODAY }, TODAY)).toBe('1 in the last 30 days, last one today')
    expect(look.activeLine({ recent: 0, last: '2026-10-06' }, TODAY)).toBe('none in the last 30 days, last one oct 6')
  })
  it('whole words in a text, whatever their case', () => {
    expect(wordRanges('Tired, not retired. tired', ['tired'])).toEqual([{ start: 0, end: 5 }, { start: 20, end: 25 }])
    expect(wordRanges('nothing here', [])).toEqual([])
  })
})

describe('three rows under the blooms', () => {
  const some = () => { served.rows = [entry(1, { custom: 'kids' }), entry(2, { custom: 'kids' }), entry(40, { need_id: 'rest' }), entry(50), bloom(3, { need_id: 'rest' })] }
  it('each is a real button with aria-expanded, saying what it holds', async () => {
    some()
    mount()
    await waitFor(() => expect(document.querySelector('[data-looking]')).toBeTruthy())
    const names = [...document.querySelectorAll('[data-part] > button')].map(b => `${b.textContent}|${b.getAttribute('aria-expanded')}`)
    expect(names).toEqual(['by day4 entries →|false', 'by tag3 tags →|false', 'most active2 threads →|false'])
    expect(document.querySelector('[data-looking]').querySelector('h2')).toBeNull()
  })
  it('one opens in place with "close ✕"; another closes it; the others stay', async () => {
    some()
    mount()
    await waitFor(() => expect(document.querySelector('[data-looking]')).toBeTruthy())
    fireEvent.click(part('by day'))
    expect(part('by day').getAttribute('aria-expanded')).toBe('true')
    expect(part('by day').textContent).toBe('by dayclose ✕')
    expect(document.getElementById(part('by day').getAttribute('aria-controls'))).toBeTruthy()
    expect(document.querySelectorAll('[data-part]')).toHaveLength(3)
    fireEvent.click(part('by tag'))
    expect(part('by day').getAttribute('aria-expanded')).toBe('false')
    expect(document.querySelector('[data-by-day]')).toBeNull()
    expect(document.querySelector('[data-by-tag]')).toBeTruthy()
    fireEvent.click(part('by tag'))
    expect(document.querySelector('[data-by-tag]')).toBeNull()
  })
  it('"most active" is left out when nothing qualifies', async () => {
    served.rows = [entry(1, { custom: 'kids' }), entry(200, { custom: 'work' }), entry(210, { custom: 'work' })]
    mount()
    await waitFor(() => expect(document.querySelector('[data-looking]')).toBeTruthy())
    expect([...document.querySelectorAll('[data-part]')].map(p => p.dataset.part)).toEqual(['day', 'tag'])
  })
})

describe('by day', () => {
  it('opens on the latest day with something; one mark per entry; a day with only blooms has no mark; empty days are not buttons', async () => {
    served.rows = [entry(2, { mood_band: 'bad' }), entry(2, { mood_band: null }), entry(5), bloom(4), entry(40)]
    mount()
    await waitFor(() => expect(document.querySelector('[data-looking]')).toBeTruthy())
    fireEvent.click(part('by day'))
    const cal = document.querySelector('[data-by-day]')
    expect(cal.querySelector('[data-month]').textContent).toBe('december')
    expect(cal.textContent).toContain('3 entries')
    const days = [...cal.querySelectorAll('button[data-day]')]
    expect(days.map(b => b.dataset.day)).toEqual([ago(5), ago(4), ago(2)])
    const pressed = cal.querySelector('[aria-pressed="true"]')
    expect(pressed.dataset.day).toBe(ago(2))
    expect(pressed.getAttribute('aria-label')).toBe('december 24, 2 entries')
    expect([...pressed.querySelectorAll('[data-mood]')].map(m => m.dataset.mood)).toEqual(['bad', 'none'])
    const onlyBloom = cal.querySelector(`[data-day="${ago(4)}"]`)
    expect(onlyBloom.querySelectorAll('[data-mood]')).toHaveLength(0)
    expect(onlyBloom.getAttribute('aria-label')).toBe('december 22, 1 bloom')
    // that day and the days before it in the month
    expect([...document.querySelectorAll('[data-day-row]')].map(r => r.dataset.dayRow)).toEqual([ago(2), ago(4), ago(5)])
    expect(document.querySelector(`[data-day-row="${ago(4)}"] [data-small-bloom]`)).toBeTruthy()
    const row = document.querySelector(`[data-day-row="${ago(5)}"]`)
    expect(row.textContent).toBe('21monwritten 5 days agocalm · morning')
  })
  it('a day picked: it and the days before it; ← and → move between months that have something', async () => {
    served.rows = [entry(2), entry(5), entry(40), entry(100)]
    mount()
    await waitFor(() => expect(document.querySelector('[data-looking]')).toBeTruthy())
    fireEvent.click(part('by day'))
    fireEvent.click(document.querySelector(`button[data-day="${ago(5)}"]`))
    expect([...document.querySelectorAll('[data-day-row]')].map(r => r.dataset.dayRow)).toEqual([ago(5)])
    expect(screen.getByRole('button', { name: 'the month after' }).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'the month before' }))
    expect(document.querySelector('[data-month]').textContent).toBe('november')
    expect(document.querySelector('[data-by-day] [aria-pressed="true"]').dataset.day).toBe(ago(40))
    // october has nothing: the next one back is september
    fireEvent.click(screen.getByRole('button', { name: 'the month before' }))
    expect(document.querySelector('[data-month]').textContent).toBe('september')
    expect(screen.getByRole('button', { name: 'the month before' }).disabled).toBe(true)
  })
  it('ten days, then "show more"; an entry over eight lines ends in "read it all"', async () => {
    served.rows = [...Array.from({ length: 14 }, (_, i) => entry(i + 1)), entry(1, { id: 'long', entry: 'a long one. '.repeat(60) })]
    mount()
    await waitFor(() => expect(document.querySelector('[data-looking]')).toBeTruthy())
    fireEvent.click(part('by day'))
    expect(document.querySelectorAll('[data-day-row]')).toHaveLength(10)
    const long = document.querySelector('[data-entry="long"]')
    fireEvent.click(await within(long).findByRole('button', { name: 'read it all' }))
    expect(within(long).queryByRole('button', { name: 'read it all' })).toBeNull()
    expect(long.querySelector('[class*="_itemText_"]').className).not.toMatch(/_clamp8_/)
    fireEvent.click(screen.getByRole('button', { name: 'show more' }))
    expect(document.querySelectorAll('[data-day-row]')).toHaveLength(14)
    expect(screen.queryByRole('button', { name: 'show more' })).toBeNull()
  })
  it('an answered entry shows its answers under it; a tap on an entry opens the card with "what do you see now?"', async () => {
    const root = entry(20, { entry: 'nobody rushed.' })
    served.rows = [root, entry(13, { id: 'ans', continues_id: root.id, entry: 'a week on', mood_band: null, mood_feeling: null })]
    mount()
    await waitFor(() => expect(document.querySelector('[data-looking]')).toBeTruthy())
    fireEvent.click(part('by day'))
    const item = document.querySelector(`[data-day-row="${ago(20)}"] [data-entry]`)
    expect(item.querySelector('[data-answer="ans"]').textContent).toBe('you, 7 days later · dec 13a week on')
    fireEvent.click(within(item).getByRole('button', { name: 'nobody rushed.' }))
    const card = screen.getByRole('dialog')
    expect(card.dataset.openCard).toBe(root.id)
    expect(card.querySelector('[data-answer="ans"]')).toBeTruthy()
    expect(within(card).getByRole('button', { name: 'what do you see now?' })).toBeTruthy()
    expect(within(card).getByRole('button', { name: 'edit' })).toBeTruthy()
  })
  it('deleting an entry that has an answer: the answer stays, on its own', async () => {
    const root = entry(20, { entry: 'nobody rushed.' })
    served.rows = [root, entry(13, { id: 'ans', continues_id: root.id, entry: 'a week on' })]
    mount()
    await waitFor(() => expect(document.querySelector('[data-looking]')).toBeTruthy())
    fireEvent.click(part('by day'))
    expect(document.querySelectorAll('[data-day-row]')).toHaveLength(2)
    fireEvent(window, new CustomEvent('maslow:entry-deleted', { detail: { id: root.id } }))
    await waitFor(() => expect(document.querySelectorAll('[data-day-row]')).toHaveLength(1))
    const left = document.querySelector('[data-entry="ans"]')
    expect(left.textContent).toContain('a week on')
    expect(document.querySelector('[data-answer]')).toBeNull()
  })
})

describe('by tag', () => {
  const some = () => {
    served.rows = [
      entry(1, { custom: 'kids' }), entry(2, { custom: 'kids', mood_feeling: 'flat', mood_band: 'fine' }), entry(40, { custom: 'work', need_id: 'rest' }),
      bloom(3, { custom: 'kids', need_id: 'rest' }), entry(5, { mood_band: null, mood_feeling: null }), entry(6, { mood_band: null, mood_feeling: null, entry: 'no tag at all' }),
    ]
  }
  it('three chips; a row per tag, most used first, with five bars and its total; a row goes to that tag’s page', async () => {
    some()
    mount()
    await waitFor(() => expect(document.querySelector('[data-looking]')).toBeTruthy())
    fireEvent.click(part('by tag'))
    const chips = within(screen.getByRole('group', { name: 'which tags' })).getAllByRole('button')
    expect(chips.map(c => `${c.textContent}:${c.getAttribute('aria-pressed')}`)).toEqual(['your tags:true', 'feelings:false', 'needs:false'])
    const rows = () => [...document.querySelectorAll('[data-by-tag] [data-tag-row]')]
    expect(rows().map(a => `${a.getAttribute('aria-label')} -> ${a.getAttribute('href')}`)).toEqual(['kids, 3 -> /threads/tag/tag/kids', 'work, 1 -> /threads/tag/tag/work'])
    expect(rows()[0].querySelectorAll('[class*="_bars_"] i')).toHaveLength(5)
    fireEvent.click(screen.getByRole('button', { name: 'feelings' }))
    expect(rows().map(a => a.getAttribute('aria-label'))).toEqual(['calm, 2', 'flat, 1'])
    expect(rows()[0].getAttribute('href')).toBe('/threads/tag/mood/calm')
    fireEvent.click(screen.getByRole('button', { name: 'needs' }))
    expect(rows().map(a => `${a.getAttribute('aria-label')} -> ${a.getAttribute('href')}`)).toEqual(['rest, 2 -> /threads/tag/need/rest'])
  })
  it('the last row counts the entries with no tag and opens them as a list', async () => {
    some()
    mount()
    await waitFor(() => expect(document.querySelector('[data-looking]')).toBeTruthy())
    fireEvent.click(part('by tag'))
    const loose = screen.getByRole('button', { name: /2 entries with no tag/ })
    expect(loose.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(loose)
    const list = document.getElementById('threads-no-tag')
    expect([...list.querySelectorAll('[data-entry]')].map(e => e.dataset.entry)).toEqual(['e5', 'e6'])
    expect(list.textContent).toContain('no tag at all')
    expect(list.textContent).toContain('dec 20')
  })
  it('"anchors" is a row under "your tags" when there are any, and only there', async () => {
    some()
    mount()
    await waitFor(() => expect(document.querySelector('[data-looking]')).toBeTruthy())
    fireEvent.click(part('by tag'))
    expect(document.querySelector('[data-tag-row="anchor:roses"]')).toBeNull()
    cleanup(); forgetThreadsData(); forgetThreadsVisit()
    some(); served.rows[0].anchor = true; served.rows[3].anchor = true
    mount()
    await waitFor(() => expect(document.querySelector('[data-looking]')).toBeTruthy())
    fireEvent.click(part('by tag'))
    const row = document.querySelector('[data-tag-row="anchor:roses"]')
    expect(row.getAttribute('aria-label')).toBe('roses, 2')
    expect(row.getAttribute('href')).toBe('/threads/tag/anchor/roses')
    // the count line has moved to the anchors page
    expect(document.body.textContent).not.toMatch(/show in today’s review/)
    fireEvent.click(screen.getByRole('button', { name: 'needs' }))
    expect(document.querySelector('[data-tag-row="anchor:roses"]')).toBeNull()
  })
  it('a tag of someone’s own called "roses" (or "anchors") stays theirs, beside the roses row (51a)', async () => {
    served.rows = [entry(1, { custom: 'roses' }), entry(2, { custom: 'anchors' }), entry(3, { anchor: true })]
    mount()
    await waitFor(() => expect(document.querySelector('[data-looking]')).toBeTruthy())
    fireEvent.click(part('by tag'))
    expect(document.querySelector('[data-tag-row="anchor:roses"]').getAttribute('href')).toBe('/threads/tag/anchor/roses')
    expect(document.querySelector('[data-tag-row="tag:roses"]').getAttribute('href')).toBe('/threads/tag/tag/roses')
    expect(document.querySelector('[data-tag-row="tag:anchors"]').getAttribute('href')).toBe('/threads/tag/tag/anchors')
  })
  it('a 24-character tag is a row like any other', async () => {
    const long = 'supercalifragilisticexpi'
    served.rows = [entry(1, { custom: long }), entry(2, { custom: long })]
    mount()
    await waitFor(() => expect(document.querySelector('[data-looking]')).toBeTruthy())
    fireEvent.click(part('by tag'))
    expect(document.querySelector('[data-by-tag] [data-tag-row]').getAttribute('href')).toBe(`/threads/tag/tag/${long}`)
    expect(src('screens/threads/LookBack.module.css')).toMatch(/\.tagName \{[^}]*overflow-wrap: anywhere/)
  })
})

describe('most active', () => {
  it('name, bars and total; the newest row’s first line; how lately', async () => {
    served.rows = [entry(1, { custom: 'kids', entry: 'loud and long.\nsecond line' }), entry(3, { custom: 'kids' }), entry(50, { custom: 'kids' }), bloom(2, { need_id: 'rest', kind: 'photo', entry: '', image_url: 'x.jpg' }), entry(9, { need_id: 'rest' })]
    mount()
    await waitFor(() => expect(document.querySelector('[data-looking]')).toBeTruthy())
    fireEvent.click(part('most active'))
    const rows = [...document.querySelectorAll('[data-most-active] [data-tag-row]')]
    expect(rows.map(a => a.getAttribute('href'))).toEqual(['/threads/tag/tag/kids', '/threads/tag/need/rest'])
    expect(rows[0].textContent).toBe('kids3loud and long.2 in the last 30 days, last one yesterday')
    expect(rows[1].textContent).toBe('rest2a photo2 in the last 30 days, last one dec 24')
    expect(src('screens/threads/LookBack.module.css')).toMatch(/\.activeLine \{[^}]*white-space: nowrap[^}]*text-overflow: ellipsis/)
  })
})

describe('coming back', () => {
  it('to a tag’s page and back: the same row open, the same chip, the page where it was', async () => {
    served.rows = [entry(1, { custom: 'kids' }), entry(2, { custom: 'kids', need_id: 'rest' }), entry(3, { need_id: 'rest' })]
    mount('/today')
    fireEvent.click(screen.getByRole('link', { name: 'to threads' }))
    await waitFor(() => expect(document.querySelector('[data-looking]')).toBeTruthy())
    fireEvent.click(part('by tag'))
    fireEvent.click(screen.getByRole('button', { name: 'needs' }))
    scroller().scrollTop = 480
    fireEvent.scroll(scroller())
    fireEvent.click(document.querySelector('[data-by-tag] [data-tag-row]'))
    await screen.findByRole('button', { name: 'back' })
    expect(where.pathname).toBe('/threads/tag/need/rest')
    scroller().scrollTop = 0
    fireEvent.click(screen.getByRole('button', { name: 'back' }))
    await waitFor(() => expect(document.querySelector('[data-by-tag]')).toBeTruthy())
    expect(part('by tag').getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('button', { name: 'needs' }).getAttribute('aria-pressed')).toBe('true')
    expect(scroller().scrollTop).toBe(480)
  })
  it('by day keeps its month and day; a card closing changes nothing', async () => {
    served.rows = [entry(2), entry(5), entry(40), entry(44), bloom(1)]
    mount('/today')
    fireEvent.click(screen.getByRole('link', { name: 'to threads' }))
    await waitFor(() => expect(document.querySelector('[data-looking]')).toBeTruthy())
    fireEvent.click(part('by day'))
    fireEvent.click(screen.getByRole('button', { name: 'the month before' }))
    fireEvent.click(document.querySelector(`button[data-day="${ago(44)}"]`))
    scroller().scrollTop = 300
    fireEvent.scroll(scroller())
    fireEvent.click(document.querySelector('[data-day-row] [data-entry] button'))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'close ✕' }))
    expect(document.querySelector('[data-by-day] [aria-pressed="true"]').dataset.day).toBe(ago(44))
    expect(scroller().scrollTop).toBe(300)
    fireEvent.click(screen.getByRole('link', { name: 'all blooms →' }))
    fireEvent.click(await screen.findByRole('button', { name: 'back' }))
    await waitFor(() => expect(document.querySelector('[data-by-day]')).toBeTruthy())
    expect(document.querySelector('[data-month]').textContent).toBe('november')
    expect(document.querySelector('[data-by-day] [aria-pressed="true"]').dataset.day).toBe(ago(44))
  })
  it('coming to the page another way starts with the rows closed', async () => {
    served.rows = [entry(1, { custom: 'kids' })]
    mount('/today')
    fireEvent.click(screen.getByRole('link', { name: 'to threads' }))
    await waitFor(() => expect(document.querySelector('[data-looking]')).toBeTruthy())
    fireEvent.click(part('by tag'))
    cleanup()
    mount('/today')
    fireEvent.click(screen.getByRole('link', { name: 'to threads' }))
    await waitFor(() => expect(document.querySelector('[data-looking]')).toBeTruthy())
    expect(part('by tag').getAttribute('aria-expanded')).toBe('false')
  })
})

describe('find a word', () => {
  const some = () => {
    served.rows = [
      entry(1, { entry: 'good tired, the kind you earn outside.' }),
      entry(3, { entry: 'Tiredness is not the word. retired, maybe.' }),
      entry(5, { entry: 'a café morning, élan and all.' }),
      entry(7, { entry: 'nothing to do with it', custom: 'tired days' }),
      bloom(2, { entry: 'you can be tired and still be doing well.', tile_bg: 'ink' }),
      bloom(4, { entry: 'tired, in pink.', tile_bg: 'pink' }),
      entry(9, { entry: 'retired from the committee.' }),
    ]
  }
  const start = async () => { some(); mount(); await waitFor(() => expect(document.querySelector('[data-looking]')).toBeTruthy()) }
  const type = text => fireEvent.change(find(), { target: { value: text } })

  it('sits under the three rows; focusing it shows the field alone under the top bar, the same element', async () => {
    await start()
    const field = find()
    expect(document.querySelector('[data-looking]').compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'clear the search' })).toBeNull()
    scroller().scrollTop = 350
    fireEvent.scroll(scroller())
    fireEvent.focus(field)
    expect(find()).toBe(field)
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
    expect(document.querySelector('[data-looking]')).toBeNull()
    expect(document.querySelector('[data-old-entry]')).toBeNull()
    expect(scroller().scrollTop).toBe(0)
    expect(document.querySelector('[class*="_phoneTop_"]').nextElementSibling).toBe(field.parentElement)
    // nothing typed: nothing listed
    expect(document.querySelector('[data-find-results]')).toBeNull()
  })
  it('from the start of a word, any case: entries and blooms, newest first, counted in words', async () => {
    await start()
    type('tired')
    expect(found()).toEqual(['e1', 'b5', 'e2', 'b6', 'e4'])
    expect(document.querySelector('[data-find-results] [role="status"]').textContent).toBe('3 entries, 2 blooms')
    expect(document.querySelector('[data-find-results]').textContent).toContain('newest first')
    // "retired" alone is not a match
    expect(found()).not.toContain('e7')
    type('TIR')
    expect(found()).toEqual(['e1', 'b5', 'e2', 'b6', 'e4'])
  })
  it('accents are ignored both ways', async () => {
    await start()
    type('cafe')
    expect(found()).toEqual(['e3'])
    type('Élan')
    expect(found()).toEqual(['e3'])
    type('elan')
    expect(found()).toEqual(['e3'])
  })
  it('the matched word is marked: ink behind it, the reverse on a dark bloom', async () => {
    await start()
    type('tired')
    const marks = id => [...document.querySelectorAll(`[data-found="${id}"] mark`)]
    expect(marks('e1').map(m => m.textContent)).toEqual(['tired'])
    expect(marks('e1')[0].className).toMatch(/_hit_/)
    expect(marks('e2').map(m => m.textContent)).toEqual(['Tired'])
    expect(marks('b5')[0].className).toMatch(/_hitDark_/)
    expect(marks('b6')[0].className).not.toMatch(/_hitDark_/)
    expect(document.querySelector('[data-found="b5"]').textContent).toBe('a bloomyou can be tired and still be doing well.')
    const css = src('screens/threads/LookBack.module.css')
    expect(css).toMatch(/\.hit \{[^}]*background: var\(--bloom-ink\); color: var\(--bloom-ground\)/)
    expect(css).toMatch(/\.hitDark \{[^}]*background: var\(--bloom-ground\); color: var\(--bloom-ink\)/)
  })
  it('nothing found says so in the person’s own word', async () => {
    await start()
    type('  zebra ')
    expect(document.querySelector('[data-find-none]').textContent).toBe('nothing with “zebra”.')
    expect(found()).toEqual([])
  })
  it('twenty, then "show more"', async () => {
    served.rows = Array.from({ length: 45 }, (_, i) => entry(i + 1, { entry: `tired ${i}` }))
    mount()
    await waitFor(() => expect(document.querySelector('[data-looking]')).toBeTruthy())
    type('tired')
    expect(found()).toHaveLength(20)
    expect(document.querySelector('[data-find-results] [role="status"]').textContent).toBe('45 entries')
    fireEvent.click(screen.getByRole('button', { name: 'show more' }))
    expect(found()).toHaveLength(40)
    fireEvent.click(screen.getByRole('button', { name: 'show more' }))
    expect(found()).toHaveLength(45)
    expect(screen.queryByRole('button', { name: 'show more' })).toBeNull()
  })
  it('✕ and Escape clear it and put the page back where it was', async () => {
    await start()
    fireEvent.click(part('by tag'))
    scroller().scrollTop = 350
    fireEvent.scroll(scroller())
    type('tired')
    expect(scroller().scrollTop).toBe(0)
    fireEvent.click(screen.getByRole('button', { name: 'clear the search' }))
    expect(find().value).toBe('')
    expect(document.querySelector('[data-find-results]')).toBeNull()
    expect(screen.getByRole('heading', { level: 1 })).toBeTruthy()
    expect(part('by tag').getAttribute('aria-expanded')).toBe('true')
    expect(scroller().scrollTop).toBe(350)
    type('tired')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(find().value).toBe('')
    expect(document.querySelector('[data-looking]')).toBeTruthy()
    expect(scroller().scrollTop).toBe(350)
  })
  it('a result opens its card, and the results are still there after', async () => {
    await start()
    type('tired')
    fireEvent.click(within(document.querySelector('[data-found="e1"]')).getByRole('button'))
    expect(screen.getByRole('dialog').dataset.openCard).toBe('e1')
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'close ✕' }))
    expect(found()).toHaveLength(5)
    expect(find().value).toBe('tired')
  })
  it('what is typed is never put in the address, stored or sent', async () => {
    const seen = []
    function Watch() { const l = useLocation(); seen.push(`${l.pathname}${l.search}${l.hash}`); return null }
    some()
    render(<MemoryRouter initialEntries={['/threads']}><Watch /><Routes><Route path="/threads" element={<Threads state={STATE} profileMenu={<div />} />} /></Routes></MemoryRouter>)
    await waitFor(() => expect(document.querySelector('[data-looking]')).toBeTruthy())
    type('tired')
    expect(new Set(seen)).toEqual(new Set(['/threads']))
    expect(JSON.stringify({ ...localStorage })).not.toContain('tired')
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('tired')
    const code = src('screens/threads/FindWord.jsx') + src('screens/Threads.jsx')
    expect(code).not.toMatch(/supabase|fetch\(|console\.|localStorage|sessionStorage|setSearchParams|navigate\(/)
  })
})

describe('the look and the words, in the source: 43c', () => {
  const css = src('screens/threads/LookBack.module.css')
  it('the three rows and a tag’s name are 26px; a day’s entry is 17px; nothing under 12px', () => {
    expect(css).toMatch(/\.partName \{[^}]*font: 800 26px/)
    expect(css).toMatch(/\.tagName \{[^}]*font: 800 26px/)
    expect(css).toMatch(/\.itemText \{[^}]*font: 400 17px/)
    expect(css).toMatch(/\.clamp8 \{[^}]*-webkit-line-clamp: 8/)
    const sizes = [...css.matchAll(/font(?:-size)?:[^;]*?(\d+(?:\.\d+)?)px/g)].map(m => Number(m[1]))
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(12)
    expect(css.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/bloom-signal|field-(pink|blue|gold|sage|green)|#[0-9a-f]{3,6}\b/i)
  })
  it('copy is lowercase and only counts and quotes', () => {
    for (const f of ['screens/threads/Looking.jsx', 'screens/threads/FindWord.jsx', 'screens/threads/Entries.jsx']) {
      const text = src(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
      const said = [...text.matchAll(/>([^<>{}\n]*[a-z][^<>{}\n]*)</g)].map(m => m[1].trim()).filter(Boolean)
      for (const line of said) expect(line, `${f}: ${line}`).toBe(line.toLowerCase())
      expect(text).not.toMatch(/\b(because you|you should|try to|well done|great job|proud|streak|in a row|anxiety|you seem|you tend|most often when)\b/i)
    }
  })
})
