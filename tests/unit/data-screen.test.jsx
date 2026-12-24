import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { render, screen, cleanup, within, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../src/lib/store', () => ({ todayKey: () => '2026-12-17', loadMandala: vi.fn(() => Promise.resolve({ mandala: {}, ready: true })) }))
vi.mock('../../src/lib/supabase', () => ({ supabase: { auth: { signOut: vi.fn() } } }))
vi.mock('../../src/lib/native', () => ({ isNative: () => false }))
let desk = false
vi.mock('../../src/lib/useIsDesktop', () => ({ useIsDesktop: () => desk }))
window.matchMedia = window.matchMedia || (q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))

const { default: DataBloom } = await import('../../src/screens/data/DataBloom')

// Made-up data. Today is Thursday, December 17, 2026.
const NOW = new Date(2026, 11, 17, 10)
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW); desk = false })
afterEach(() => { cleanup(); vi.useRealTimers() })

const canvas = {
  beauty: 'exploration',
  play: 'appreciation', community: 'appreciation',
  money: 'nourishment', dwelling: 'nourishment', reflection: 'nourishment',
  nutrition: 'survival', rest: 'survival', movement: 'survival',
}
const practicesDB = Object.keys(canvas).flatMap(need => ['a', 'b', 'c'].map(l => ({ id: `${need}-${l}`, need_id: need, label: `${need} ${l}`, archived_at: null })))
const ck = (need, l = 'a') => ({ need_id: need, practice_id: `${need}-${l}`, practice_text: `${need} ${l}` })
const dk = (m, d) => `2026-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
const ORDER = [['beauty', 3], ['community', 2], ['play', 2], ['reflection', 1], ['money', 1], ['dwelling', 1], ['movement', 1], ['nutrition', 1], ['rest', 1]]
const checks = n => { const out = []; for (const [need, cap] of ORDER) for (const l of ['a', 'b', 'c'].slice(0, cap)) if (out.length < n) out.push(ck(need, l)); return out }
// every day from November 1 to today. A full day is 9 checks (beauty 3,
// community 2, play 2, reflection, money) with good check-ins; a light day is
// 4 (beauty 3, community 1) with fine ones. December: odd days are full.
// November: two days in three are.
function forty() {
  const checkins = {}
  const moods = []
  const add = (key, full) => {
    checkins[key] = checks(full ? 9 : 4)
    for (const slot of ['morning', 'evening']) moods.push({ date_key: key, prompt_time: slot, mood: full ? 'good' : 'mid', feeling: full ? 'calm' : null })
  }
  for (let d = 1; d <= 30; d++) add(dk(11, d), d % 3 !== 0)
  for (let d = 1; d <= 17; d++) add(dk(12, d), d % 2 === 1)
  return { canvas, practicesDB, checkins, moods, profile: { name: 'sam' } }
}
const show = (state = forty()) => render(<MemoryRouter><DataBloom state={state} profileMenu={<div />} profileMenuRef={{ current: { open: vi.fn() } }} /></MemoryRouter>)
const label = () => document.querySelector('[data-range-label]').textContent
const chart = () => screen.getByRole('slider', { name: 'the chosen day' })

describe('the top', () => {
  it('is "what\'s doing", with today\'s date as Today writes it and the days kept', () => {
    show()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/^what’sdoing/)
    expect(screen.getByText('thu · dec 17')).toBeTruthy()
    expect(screen.getByText('47 days kept since november 1')).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/what.s working/)
  })
  it('opens on month; forward is off on the current period', () => {
    show()
    expect(screen.getByRole('button', { name: 'month' }).getAttribute('aria-pressed')).toBe('true')
    expect(label()).toBe('december')
    expect(screen.getByRole('button', { name: 'the month after' }).disabled).toBe(true)
    expect(screen.getByRole('button', { name: 'the month before' }).disabled).toBe(false)
  })
  it('steps back and forward, and back stops before the first day with anything', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'the month before' }))
    expect(label()).toBe('november')
    expect(screen.getByRole('button', { name: 'the month before' }).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'the month after' }))
    expect(label()).toBe('december')
  })
  it('week, and switching returns to the current period', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'the month before' }))
    fireEvent.click(screen.getByRole('button', { name: 'week' }))
    expect(label()).toBe('this week')
    fireEvent.click(screen.getByRole('button', { name: 'the week before' }))
    expect(label()).toBe('dec 7 to 13')
    fireEvent.click(screen.getByRole('button', { name: 'the week before' }))
    expect(label()).toBe('nov 30 to dec 6')
    fireEvent.click(screen.getByRole('button', { name: 'month' }))
    expect(label()).toBe('december')
  })
})

describe('practices and moods', () => {
  it('the month\'s headline, the line\'s key and the two percents', () => {
    show()
    expect(screen.getByRole('heading', { level: 3, name: 'your fuller days felt good more often.' })).toBeTruthy()
    expect(screen.getByText('8 practices')).toBeTruthy()
    expect(screen.getByText('of check-ins were good on days with 8 or more').previousSibling.previousSibling.textContent).toBe('100%')
    expect(screen.getByText('of check-ins were good on days with fewer').previousSibling.previousSibling.textContent).toBe('0%')
    expect(document.querySelector('#data-chart-head').closest('section').textContent).toMatch(/a pattern, not a cause\.$/)
  })
  it('one column a day; it starts on the latest day with anything and says it aloud', () => {
    show()
    expect(chart().querySelectorAll('[data-day]')).toHaveLength(31)
    expect(chart().getAttribute('aria-valuetext')).toBe('thursday, december 17, 9 of 13 practices, check-ins good, good')
    expect(chart().querySelector('[data-on]').getAttribute('data-day')).toBe('2026-12-17')
    expect(screen.getByText('thursday, dec 17, so far')).toBeTruthy()
    expect(screen.getByText('9 of 13. calm, calm.')).toBeTruthy()
  })
  it('the arrow keys move a day; a day still to come cannot be chosen', () => {
    show()
    fireEvent.keyDown(chart(), { key: 'ArrowRight' })
    expect(chart().querySelector('[data-on]').getAttribute('data-day')).toBe('2026-12-17')
    fireEvent.keyDown(chart(), { key: 'ArrowLeft' })
    expect(chart().getAttribute('aria-valuetext')).toBe('wednesday, december 16, 4 of 13 practices, check-ins fine, fine')
    expect(screen.getByText('4 of 13. fine, fine.')).toBeTruthy()
    fireEvent.keyDown(chart(), { key: 'Home' })
    expect(chart().querySelector('[data-on]').getAttribute('data-day')).toBe('2026-12-01')
    expect(chart().getAttribute('aria-valuemax')).toBe('16')
  })
  it('a week: the count over each line, "of 13", a letter and a date under it, no line and no two percents', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'week' }))
    expect(screen.getByRole('heading', { level: 3, name: 'four days in.' })).toBeTruthy()
    expect(screen.getByText('of 13')).toBeTruthy()
    expect(screen.queryByText('8 practices')).toBeNull()
    expect(screen.queryByText(/on days with fewer/)).toBeNull()
    expect(chart().querySelectorAll('[data-day]')).toHaveLength(7)
    expect(screen.getByText('t 17').className).toMatch(/axisOn/)
    expect(screen.getByText('s 20').className).not.toMatch(/axisOn/)
    fireEvent.click(screen.getByRole('button', { name: 'the week before' }))
    expect(screen.getByRole('heading', { level: 3, name: '8 of 14 check-ins were good.' })).toBeTruthy()
  })
})

describe('your nine', () => {
  it('nine tiles in Today\'s order, each with its days and "met n"; no mode word, no count out of a total', () => {
    show()
    const list = screen.getByRole('list', { name: 'your nine, december' })
    const tiles = within(list).getAllByRole('listitem')
    expect(tiles.map(t => t.querySelector('[data-need]').getAttribute('data-need'))).toEqual(['beauty', 'community', 'play', 'reflection', 'money', 'dwelling', 'movement', 'nutrition', 'rest'])
    expect(tiles[0].textContent).toBe('beautymet 17')
    expect(tiles[1].textContent).toBe('communitymet 9')
    expect(list.textContent).not.toMatch(/exploration|joy|function|survival|\d\s*\/\s*\d|of \d/)
    // december 2026 starts on a tuesday: one blank, then 31 days
    expect(tiles[0].querySelectorAll('[class*="squares"] > i')).toHaveLength(32)
  })
  it('its spoken name says the counts; a need that asks for one has no partway', () => {
    show()
    expect(screen.getByLabelText('community, met 9 days, partway 8, december')).toBeTruthy()
    expect(screen.getByLabelText('money, met 9 days, december')).toBeTruthy()
    expect(screen.getByLabelText('rest, met 0 days, december')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'week' }))
    expect(screen.getByLabelText('community, met 2 days, partway 2, this week').querySelectorAll('[class*="squares"] > i')).toHaveLength(7)
  })
  it('an empty place stays empty, and an extra need with no place on Today is not shown', () => {
    const s = forty()
    s.canvas = { play: 'appreciation', rest: 'survival', movement: 'survival', nutrition: 'survival', information: 'survival' }
    show(s)
    const list = screen.getByRole('list', { name: 'your nine, december' })
    expect(list.children).toHaveLength(9)
    expect(within(list).getAllByRole('listitem')).toHaveLength(4)
    expect(list.textContent).not.toMatch(/information/)
  })
})

describe('the comparison', () => {
  it('month over month: what it is against, two numbers with "was", and the needs that moved', () => {
    show()
    expect(screen.getByRole('heading', { level: 2, name: 'month over month' })).toBeTruthy()
    expect(screen.getByText('to dec 17')).toBeTruthy()
    expect(screen.getByText('of practices done')).toBeTruthy()
    expect(screen.getByText('of check-ins were good')).toBeTruthy()
    expect(screen.getAllByText(/^was \d+%$/)).toHaveLength(2)
    expect(screen.getByText('days met, 0 to 17. open dot is november.')).toBeTruthy()
  })
  it('a finished week names the week before it', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'week' }))
    fireEvent.click(screen.getByRole('button', { name: 'the week before' }))
    expect(screen.getByRole('heading', { level: 2, name: 'week over week' })).toBeTruthy()
    expect(screen.getByText('against nov 30 to dec 6')).toBeTruthy()
  })
  it('nothing before it: no "was", no rows', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'the month before' }))
    expect(screen.getByText('nothing to compare with yet.')).toBeTruthy()
    expect(screen.queryByText(/^was \d+%$/)).toBeNull()
    expect(screen.queryByText(/open dot/)).toBeNull()
  })
})

describe('opening a need', () => {
  const tile = () => screen.getByRole('button', { name: 'community, met 9 days, partway 8, december' })
  it('a tile opens the need: its mode\'s word, its name, its days, and what it was made of', () => {
    show()
    tile().focus()
    fireEvent.click(tile())
    const sheet = screen.getByRole('dialog', { name: 'community' })
    expect(sheet.getAttribute('aria-modal')).toBe('true')
    expect(within(sheet).getByText('joy')).toBeTruthy()
    expect(within(sheet).getByRole('button', { name: 'close ×' })).toBeTruthy()
    expect(within(sheet).getByText('met on 9 days, partway on 8. two practices meet it.')).toBeTruthy()
    expect(within(sheet).getByRole('heading', { level: 2, name: 'what it was made of' })).toBeTruthy()
    const rows = within(within(sheet).getByRole('list')).getAllByRole('listitem')
    expect(rows.map(r => r.firstChild.textContent)).toEqual(['community a17 days', 'community b9 days'])
    // every strip has the period's 31 columns, so they line up
    for (const strip of sheet.querySelectorAll('[class*="_strip_"]')) expect(strip.children).toHaveLength(31)
    expect(within(sheet).getByRole('link', { name: 'open community' }).getAttribute('href')).toBe('/mandala/community')
    expect(document.activeElement).toBe(within(sheet).getByRole('heading', { level: 2, name: 'community' }))
  })
  it('closes by "close ×", Escape and the dim, and focus returns to the tile', () => {
    show()
    for (const close of [
      () => fireEvent.click(screen.getByRole('button', { name: 'close ×' })),
      () => fireEvent.keyDown(document, { key: 'Escape' }),
      () => fireEvent.click(document.querySelector('[data-dim]')),
    ]) {
      tile().focus()
      fireEvent.click(tile())
      expect(screen.getByRole('dialog')).toBeTruthy()
      close()
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(document.activeElement).toBe(tile())
    }
  })
  it('a need with nothing in the period says so, and names the period', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'week' }))
    fireEvent.click(screen.getByRole('button', { name: 'rest, met 0 days, this week' }))
    const sheet = screen.getByRole('dialog', { name: 'rest' })
    expect(within(sheet).getByText('met on 0 days. one practice meets it.')).toBeTruthy()
    expect(within(sheet).getByText('nothing checked for rest in this week.')).toBeTruthy()
  })
})

describe('opening a day', () => {
  it('the chosen day\'s row opens the day, read only: practices by need, then check-ins in order', () => {
    show()
    const row = document.querySelector('[data-day-row]')
    row.focus()
    fireEvent.click(row)
    const sheet = screen.getByRole('dialog', { name: 'thursday, december 17' })
    expect(within(sheet).getByText('9 of 13 practices')).toBeTruthy()
    const needs = sheet.querySelector('[aria-labelledby="data-day-practices"]')
    const checkins = sheet.querySelector('[aria-labelledby="data-day-checkins"]')
    expect([...needs.children].map(li => li.firstChild.textContent)).toEqual(['beauty', 'community', 'play', 'reflection', 'money'])
    expect(needs.children[0].textContent).toBe('beautybeauty abeauty bbeauty c')
    expect(within(checkins).getAllByRole('listitem').map(li => li.textContent)).toEqual(['morningcalm, good', 'eveningcalm, good'])
    expect(sheet.querySelectorAll('input, textarea, [contenteditable]')).toHaveLength(0)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(row)
  })
  it('a day with nothing says so', () => {
    const s = forty()
    delete s.checkins[dk(12, 17)]
    s.moods = s.moods.filter(m => m.date_key !== dk(12, 17))
    show(s)
    fireEvent.keyDown(chart(), { key: 'End' })
    fireEvent.click(document.querySelector('[data-day-row]'))
    const sheet = screen.getByRole('dialog', { name: 'thursday, december 17' })
    expect(within(sheet).getByText('nothing checked that day.')).toBeTruthy()
    expect(within(sheet).getByText('no check-ins that day.')).toBeTruthy()
  })
})

describe('by feeling', () => {
  // forty(): every full day (two in three in November, the odd days of
  // December) is calm, with community b, play and money on those days only
  const block = () => document.querySelector('[data-feeling]')
  it('uses all the days and says so; opens on the good feeling with something to show', () => {
    show()
    expect(screen.getByRole('heading', { level: 2, name: 'by feeling' })).toBeTruthy()
    expect(screen.getByText('all days since nov 1')).toBeTruthy()
    expect(screen.getByRole('heading', { level: 3, name: 'when you felt' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'good' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'calm' }).getAttribute('aria-pressed')).toBe('true')
    expect(block().dataset.feeling).toBe('calm')
  })
  it('not enough days on the other side: says so, with the count', () => {
    // every day with a feeling is a calm day, so there are no other days
    show()
    expect(block().textContent).toBe('not enough other days yet. you have 0.a pattern, not a cause.')
  })
  it('a feeling with too few days says how many there are', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'curious' }))
    expect(block().textContent).toBe('not enough curious days yet. you have 0.a pattern, not a cause.')
  })
  it('the list: each practice with both counts, both percents and how sure it is', () => {
    const s = forty()
    // the light days were "steady" days
    s.moods = s.moods.map(m => (m.feeling ? m : { ...m, feeling: 'steady' }))
    show(s)
    expect(block().querySelector('p').textContent).toBe('these were there more than usual on your 29 calm days.')
    const rows = within(block()).getAllByRole('listitem')
    expect(rows).toHaveLength(3)
    expect(rows[0].textContent).toMatch(/^community bclear so farcalm days, 29 of 29100%other days, 0 of 180%$/)
    for (const r of rows) expect(r.textContent).toMatch(/clear so far|could be chance/)
    expect(block().textContent).toMatch(/a pattern, not a cause\.$/)
    // the switch changes nothing here
    fireEvent.click(screen.getByRole('button', { name: 'week' }))
    expect(block().querySelector('p').textContent).toBe('these were there more than usual on your 29 calm days.')
    // a mood's chip moves to that mood's feelings
    fireEvent.click(screen.getByRole('button', { name: 'fine' }))
    expect(screen.getByRole('button', { name: 'steady' }).getAttribute('aria-pressed')).toBe('true')
    expect(block().textContent).toMatch(/^nothing stood out on your steady days\./)
  })
})

describe('noticed', () => {
  it('up to five cards, each a short large part and a sentence, counted "1 of n"; ink and outlined in turn', () => {
    const s = forty()
    // some bad check-ins, few enough to be said from the other side
    s.moods[3] = { ...s.moods[3], mood: 'bad' }
    show(s)
    expect(screen.getByRole('heading', { level: 2, name: 'noticed' })).toBeTruthy()
    expect(screen.getByText('all your days')).toBeTruthy()
    const row = document.querySelector('[data-cards]')
    const cards = within(row).getAllByRole('listitem')
    expect(cards.length).toBeGreaterThan(1)
    expect(cards.length).toBeLessThanOrEqual(5)
    cards.forEach((c, i) => {
      expect(c.children.length).toBeGreaterThanOrEqual(3)
      expect(c.lastChild.textContent).toBe(`${i + 1} of ${cards.length}`)
      expect(/cardInk/.test(c.className)).toBe(i % 2 === 0)
    })
    expect(row.textContent).toMatch(/93 of 94check-ins were good or fine\. 1 was bad\./)
    expect(row.textContent).toMatch(/beautywas met on 31 of the last 31 days, the most of your nine\./)
    expect(row.textContent).not.toMatch(/no good check-in/)
    expect(row.getAttribute('tabindex')).toBe('0')
  })
  it('has buttons on the desktop', () => {
    desk = true
    show()
    expect(screen.getByRole('button', { name: 'the next card' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'the card before' })).toBeTruthy()
  })
})

describe('the first two weeks', () => {
  function five() {
    const s = forty()
    const keep = [13, 14, 15, 16, 17].map(d => dk(12, d))
    s.checkins = Object.fromEntries(keep.map(k => [k, s.checkins[k]]))
    s.moods = s.moods.filter(m => keep.includes(m.date_key))
    return s
  }
  it('only the top, the chart and the nine, then the block', () => {
    show(five())
    expect(screen.getByText('5 days kept since december 13')).toBeTruthy()
    expect(screen.getByRole('heading', { level: 3, name: 'up is what you did. down is how it felt.' })).toBeTruthy()
    expect(screen.queryByText('8 practices')).toBeNull()
    expect(screen.getByRole('list', { name: 'your nine, december' })).toBeTruthy()
    expect(screen.getByRole('heading', { level: 2, name: /^patterns open\s*at 14 days\.$/ })).toBeTruthy()
    expect(screen.getByText('5 of 14, in any order. a missed day takes nothing away.')).toBeTruthy()
    expect(document.querySelectorAll('[class*="firstBar"] > i')).toHaveLength(14)
    expect(document.querySelectorAll('[class*="firstOn"]')).toHaveLength(5)
    for (const gone of ['month over month', 'by feeling', 'noticed']) expect(screen.queryByRole('heading', { name: gone })).toBeNull()
    expect(document.body.textContent).not.toMatch(/streak|in a row|keep it up/)
  })
  it('the week\'s headline is the same line, and a need and a day still open', () => {
    show(five())
    fireEvent.click(screen.getByRole('button', { name: 'week' }))
    expect(screen.getByRole('heading', { level: 3, name: 'up is what you did. down is how it felt.' })).toBeTruthy()
    fireEvent.click(document.querySelector('[data-day-row]'))
    expect(screen.getByRole('dialog', { name: 'thursday, december 17' })).toBeTruthy()
  })
  it('a new account with nothing: no days kept, the chart and the nine empty, 0 of 14', () => {
    show({ canvas, practicesDB, checkins: {}, moods: [], profile: { name: 'sam' } })
    expect(screen.getByText('no days kept yet')).toBeTruthy()
    expect(screen.getByText('0 of 14, in any order. a missed day takes nothing away.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'the month before' }).disabled).toBe(true)
    expect(screen.getByLabelText('rest, met 0 days, december')).toBeTruthy()
    expect(chart().getAttribute('aria-valuetext')).toBe('thursday, december 17, 0 of 13 practices, no check-ins')
  })
  it('no needs set up yet', () => {
    show({ canvas: {}, practicesDB: [], checkins: {}, moods: [] })
    expect(screen.getByText('set up your needs to see your days here.')).toBeTruthy()
    expect(screen.getByRole('heading', { level: 2, name: /^patterns open\s*at 14 days\.$/ })).toBeTruthy()
  })
  it('at 14 days with a check-in the rest opens', () => {
    const s = forty()
    const keep = Array.from({ length: 14 }, (_, i) => dk(12, 4 + i))
    s.checkins = Object.fromEntries(keep.map(k => [k, s.checkins[k]]))
    s.moods = s.moods.filter(m => keep.includes(m.date_key))
    show(s)
    expect(screen.queryByText(/patterns open/)).toBeNull()
    expect(screen.getByRole('heading', { level: 2, name: 'by feeling' })).toBeTruthy()
    expect(screen.getByRole('heading', { level: 2, name: 'month over month' })).toBeTruthy()
  })
})

describe('what left the screen, and what stayed', () => {
  it('no "one observation", need by day table, "what changed", "all the numbers" or leaning note', () => {
    show()
    expect(document.body.textContent).not.toMatch(/one observation|what changed|all the numbers|leans on|how it felt:/)
    expect(screen.queryByRole('table')).toBeNull()
  })
  it('"self-care, not medical care" is one small line at the very bottom', () => {
    show()
    const phone = document.querySelector('[class*="_phone_"]')
    expect(phone.lastElementChild.textContent).toBe('self-care, not medical care')
    expect(document.body.textContent.match(/self-care, not medical care/g)).toHaveLength(1)
  })
  it('every line on the screen describes days: nothing says a practice did something to a mood', () => {
    const s = forty()
    s.moods = s.moods.map(m => (m.feeling ? m : { ...m, feeling: 'steady' }))
    s.moods[3] = { ...s.moods[3], mood: 'bad' }
    show(s)
    const text = document.body.textContent
    expect(text).not.toMatch(/\b(impact|helps?|helped|because|boosts?|should|improve|caused|causes|leads? to|thanks to|makes? you)\b/i)
    expect(text).toMatch(/a pattern, not a cause/)
  })
})

describe('the look, in the source', () => {
  const css = readFileSync(join(process.cwd(), 'src/screens/data/DataBloom.module.css'), 'utf8')
  it('no type under 12px, and no field colours', () => {
    const sizes = [...css.matchAll(/font(?:-size)?:[^;]*?(\d+(?:\.\d+)?)px/g)].map(m => Number(m[1]))
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(12)
    expect(css).not.toMatch(/field-(pink|blue|gold|sage|green)|#[0-9a-f]{3,6}/i)
  })
  it('red is only a good check-in\'s mark and the line under a percent that counts them', () => {
    const red = css.split('\n').filter(l => /bloom-signal\)/.test(l) && !/^\s*(\/\*|\*|Ground)/.test(l) && /\{/.test(l)).map(l => l.trim().split(' ')[0])
    expect(red).toEqual(['.mark_good', '.statBar'])
  })
  it('the chart lets the page scroll up and down', () => {
    expect(css).toMatch(/\.chart \{[^}]*touch-action: pan-y/)
  })
})
