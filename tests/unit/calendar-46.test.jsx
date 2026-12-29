import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { render, screen, cleanup, within, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

// Phase 46a: "practices and moods" as a calendar. Made-up data. Today is
// Thursday, December 17, 2026.
vi.mock('../../src/lib/store', () => ({ todayKey: () => '2026-12-17', loadMandala: vi.fn(() => Promise.resolve({ mandala: {}, ready: true })), loadDayRows: vi.fn(() => Promise.resolve({ rows: [], failed: false })) }))
vi.mock('../../src/lib/supabase', () => ({ supabase: { auth: { signOut: vi.fn() } } }))
vi.mock('../../src/lib/native', () => ({ isNative: () => false }))
let desk = false
vi.mock('../../src/lib/useIsDesktop', () => ({ useIsDesktop: () => desk }))
window.matchMedia = window.matchMedia || (q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))

const { default: DataBloom } = await import('../../src/screens/data/DataBloom')
const { dataContext, moodsByDay, buildRange, monthCalendar, monthsBack, weeksBack, stepDay, daySpoken, dayHasAnything } = await import('../../src/lib/dataBloom')

const NOW = new Date(2026, 11, 17, 10)
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW); desk = false; localStorage.clear() })
afterEach(() => { cleanup(); vi.useRealTimers() })

const canvas = {
  beauty: 'exploration',
  play: 'appreciation', community: 'appreciation',
  money: 'nourishment', dwelling: 'nourishment', reflection: 'nourishment',
  nutrition: 'survival', rest: 'survival', movement: 'survival',
}
const practicesDB = Object.keys(canvas).flatMap(need => ['a', 'b', 'c'].map(l => ({ id: `${need}-${l}`, need_id: need, label: `${need} ${l}`, archived_at: null, created_at: '2020-01-01T12:00:00' })))
const ck = (need, l = 'a') => ({ need_id: need, practice_id: `${need}-${l}`, practice_text: `${need} ${l}` })
const dk = (m, d) => `2026-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
const ORDER = [['beauty', 3], ['community', 2], ['play', 2], ['reflection', 1], ['money', 1], ['dwelling', 1], ['movement', 1], ['nutrition', 1], ['rest', 1]]
const checks = n => { const out = []; for (const [need, cap] of ORDER) for (const l of ['a', 'b', 'c'].slice(0, cap)) if (out.length < n) out.push(ck(need, l)); return out }
// Every day from November 20 to today, but December 10, which has nothing.
// Odd days: 9 checks, a bad and a good check-in. Even days: 4, a fine one.
function days() {
  const checkins = {}
  const moods = []
  const add = (key, full) => {
    checkins[key] = checks(full ? 9 : 4)
    if (full) moods.push({ date_key: key, prompt_time: 'morning', mood: 'bad', feeling: null }, { date_key: key, prompt_time: 'evening', mood: 'good', feeling: 'calm' })
    else moods.push({ date_key: key, prompt_time: 'midday', mood: 'mid', feeling: null })
  }
  for (let d = 20; d <= 30; d++) add(dk(11, d), d % 2 === 1)
  for (let d = 1; d <= 17; d++) if (d !== 10) add(dk(12, d), d % 2 === 1)
  return { userId: 'u1', canvas, practicesDB, checkins, moods, profile: { name: 'sam' } }
}
const show = (state = days()) => render(<MemoryRouter><DataBloom state={state} profileMenu={<div />} profileMenuRef={{ current: { open: vi.fn() } }} /></MemoryRouter>)
const label = () => document.querySelector('[data-range-label]').textContent
const view = name => screen.getByRole('button', { name })
const cal = () => document.querySelector('[data-calendar]')
const day = key => cal().querySelector(`[data-day="${key}"]`)
const toCalendar = () => fireEvent.click(view('calendar'))

describe('the month, worked out', () => {
  const state = days()
  const ctx = dataContext(state, dk(12, 17))
  const by = moodsByDay(state.moods)
  const weeks = monthCalendar(ctx, by, buildRange('month', 0, NOW).keys)
  it('is weeks of seven, Monday first, with nothing outside the month', () => {
    expect(weeks.every(w => w.length === 7)).toBe(true)
    // December 1, 2026 is a Tuesday
    expect(weeks[0].map(c => c?.day ?? null)).toEqual([null, 1, 2, 3, 4, 5, 6])
    expect(weeks.at(-1).map(c => c?.day ?? null)).toEqual([28, 29, 30, 31, null, null, null])
    expect(weeks.flat().filter(Boolean)).toHaveLength(31)
  })
  it('a day: its share of that day’s own total, and its check-ins good first', () => {
    const one = weeks.flat().find(c => c?.dk === dk(12, 1))
    expect(one).toMatchObject({ own: true, done: 9, total: 13, marks: ['good', 'bad'], today: false })
    expect(one.share).toBeCloseTo(9 / 13)
    expect(weeks.flat().find(c => c?.dk === dk(12, 2))).toMatchObject({ done: 4, total: 13, marks: ['mid'] })
  })
  it('today is marked; a day to come and a day before the start are not the person’s', () => {
    const at = key => weeks.flat().find(c => c?.dk === key)
    expect(at(dk(12, 17))).toMatchObject({ today: true, own: true })
    expect(at(dk(12, 18))).toMatchObject({ future: true, own: false, marks: [], done: 0, share: 0 })
    const nov = monthCalendar(ctx, by, buildRange('month', 1, NOW).keys).flat()
    expect(nov.find(c => c?.dk === dk(11, 19))).toMatchObject({ before: true, own: false, marks: [] })
    expect(nov.find(c => c?.dk === dk(11, 20))).toMatchObject({ before: false, own: true })
  })
  it('a day with nothing has nothing: no share, no marks, and no state of its own', () => {
    const ten = weeks.flat().find(c => c?.dk === dk(12, 10))
    expect(ten).toEqual({ dk: dk(12, 10), day: 10, own: true, future: false, before: false, today: false, done: 0, total: 13, share: 0, marks: [] })
    expect(dayHasAnything(ctx, by, dk(12, 10))).toBe(false)
    expect(dayHasAnything(ctx, by, dk(12, 9))).toBe(true)
  })
  it('how far back a day’s month and week are, and the day next to a day', () => {
    expect(monthsBack(dk(12, 17), dk(12, 1))).toBe(0)
    expect(monthsBack(dk(12, 17), dk(11, 30))).toBe(1)
    expect(monthsBack('2027-01-05', dk(11, 30))).toBe(2)
    expect(weeksBack(dk(12, 17), dk(12, 14))).toBe(0)
    expect(weeksBack(dk(12, 17), dk(12, 13))).toBe(1)
    expect(weeksBack(dk(12, 17), dk(11, 30))).toBe(2)
    expect(stepDay(dk(12, 1), -1)).toBe(dk(11, 30))
    expect(stepDay('2026-12-31', 1)).toBe('2027-01-01')
  })
})

describe('chart and calendar', () => {
  it('two small words at the right of the header; it opens on the chart', () => {
    show()
    const head = document.querySelector('#data-chart-head').closest('[data-section-head]')
    const words = within(head).getAllByRole('button')
    expect(words.map(b => b.textContent)).toEqual(['chart', 'calendar'])
    expect(words.map(b => b.getAttribute('aria-pressed'))).toEqual(['true', 'false'])
    expect(screen.getByRole('slider', { name: 'the chosen day' })).toBeTruthy()
    expect(cal()).toBeNull()
  })
  it('the calendar takes the chart’s place, under the same headline', () => {
    show()
    const said = document.querySelector('#data-chart-head').closest('section').querySelector('h3').textContent
    toCalendar()
    expect(view('calendar').getAttribute('aria-pressed')).toBe('true')
    expect(view('chart').getAttribute('aria-pressed')).toBe('false')
    expect(screen.queryByRole('slider')).toBeNull()
    expect(cal()).toBeTruthy()
    expect(document.querySelector('#data-chart-head').closest('section').querySelector('h3').textContent).toBe(said)
    fireEvent.click(view('chart'))
    expect(cal()).toBeNull()
    expect(screen.getByRole('slider', { name: 'the chosen day' })).toBeTruthy()
  })
  it('is always a month: chosen in the week view it moves to that week’s month', () => {
    show()
    fireEvent.click(view('week'))
    fireEvent.click(view('the week before'))
    fireEvent.click(view('the week before'))
    fireEvent.click(view('the week before'))
    expect(label()).toBe('nov 23 to 29')
    toCalendar()
    expect(label()).toBe('november')
    expect(view('month').getAttribute('aria-pressed')).toBe('true')
    expect(cal().querySelectorAll('[data-day]')).toHaveLength(11)
    // the day that was chosen in the week is still the chosen day
    expect(day(dk(11, 29)).hasAttribute('data-on')).toBe(true)
  })
  it('choosing "week" goes back to the chart', () => {
    show()
    toCalendar()
    fireEvent.click(view('week'))
    expect(cal()).toBeNull()
    expect(screen.getByRole('slider', { name: 'the chosen day' })).toBeTruthy()
    expect(view('chart').getAttribute('aria-pressed')).toBe('true')
    expect(label()).toBe('this week')
  })
  it('the arrows step months, and stop at the person’s first', () => {
    show()
    toCalendar()
    expect(label()).toBe('december')
    fireEvent.click(view('the month before'))
    expect(label()).toBe('november')
    expect(cal()).toBeTruthy()
    expect(view('the month before').disabled).toBe(true)
    fireEvent.click(view('the month after'))
    expect(label()).toBe('december')
  })
})

describe('the calendar’s days', () => {
  it('Monday to Sunday, each day’s number in its place', () => {
    show()
    toCalendar()
    const kids = [...cal().children]
    expect(kids.slice(0, 7).map(k => k.querySelector('[aria-hidden]').textContent)).toEqual(['m', 't', 'w', 't', 'f', 's', 's'])
    // December 1 is a Tuesday: one empty place, then the 1st
    expect(kids[7].textContent).toBe('')
    expect(kids[8].getAttribute('data-day')).toBe(dk(12, 1))
    expect(kids[8].textContent).toBe('1')
  })
  it('each of the person’s days is a button that says what the chart says for it', () => {
    show()
    const state = days()
    const ctx = dataContext(state, dk(12, 17))
    const by = moodsByDay(state.moods)
    toCalendar()
    const buttons = [...cal().querySelectorAll('button[data-day]')]
    expect(buttons).toHaveLength(17)
    for (const b of buttons) expect(b.getAttribute('aria-label')).toBe(daySpoken(ctx, by, b.getAttribute('data-day')))
    expect(day(dk(12, 1)).getAttribute('aria-label')).toBe('tuesday, december 1, 9 of 13 practices, check-ins good, bad')
    expect(day(dk(12, 10)).getAttribute('aria-label')).toBe('thursday, december 10, 0 of 13 practices, no check-ins')
  })
  it('a bar for the share of its practices, and a mark per check-in, good first', () => {
    show()
    toCalendar()
    expect(day(dk(12, 1)).querySelector('[data-share]').getAttribute('data-share')).toBe('69')
    expect(day(dk(12, 1)).querySelector('[data-share] > i').style.width).toMatch(/^69\.2/)
    expect([...day(dk(12, 1)).querySelectorAll('[data-mood]')].map(m => m.getAttribute('data-mood'))).toEqual(['good', 'bad'])
    expect(day(dk(12, 2)).querySelector('[data-share]').getAttribute('data-share')).toBe('31')
    expect([...day(dk(12, 2)).querySelectorAll('[data-mood]')].map(m => m.getAttribute('data-mood'))).toEqual(['mid'])
  })
  it('today is marked as today, and the chosen day is the inverted one', () => {
    show()
    toCalendar()
    expect(cal().querySelectorAll('[aria-current="date"]')).toHaveLength(1)
    expect(day(dk(12, 17)).getAttribute('aria-current')).toBe('date')
    expect([...cal().querySelectorAll('[data-on]')].map(d => d.getAttribute('data-day'))).toEqual([dk(12, 17)])
  })
  it('days to come are faint and days before the start are blank: neither can be opened', () => {
    show()
    toCalendar()
    const later = [...cal().querySelectorAll('[data-to-come]')]
    expect(later.map(d => d.textContent)).toEqual(['18', '19', '20', '21', '22', '23', '24', '25', '26', '27', '28', '29', '30', '31'])
    expect(later.every(d => d.tagName !== 'BUTTON' && d.getAttribute('aria-hidden') === 'true')).toBe(true)
    fireEvent.click(view('the month before'))
    // November 1 to 19 are before the person started: no number, no button
    const blank = [...cal().children].slice(7).filter(k => !k.hasAttribute('data-day'))
    expect(blank.every(k => k.textContent === '' && k.tagName !== 'BUTTON')).toBe(true)
    expect(cal().querySelectorAll('button[data-day]')).toHaveLength(11)
    expect(cal().textContent).not.toMatch(/\b19\b/)
  })
  it('a day with nothing is drawn like any other day: its number, an empty bar, no mark, no word', () => {
    show()
    toCalendar()
    const ten = day(dk(12, 10))
    expect(ten.tagName).toBe('BUTTON')
    expect(ten.textContent).toBe('10')
    expect(ten.querySelectorAll('[data-mood]')).toHaveLength(0)
    expect(ten.querySelector('[data-share]').getAttribute('data-share')).toBe('0')
    // the same classes as a day with something (but the chosen and today)
    expect(ten.className).toBe(day(dk(12, 9)).className)
  })
  it('the key: practices, good, fine, bad', () => {
    show()
    toCalendar()
    const key = cal().nextElementSibling
    expect([...key.children].map(k => k.textContent)).toEqual(['practices', 'good', 'fine', 'bad'])
  })
})

describe('choosing and opening', () => {
  it('a tap opens the day, and it is the chosen day', () => {
    show()
    toCalendar()
    fireEvent.click(day(dk(12, 9)))
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(screen.getByRole('dialog').textContent).toContain('wednesday, december 9')
    expect([...cal().querySelectorAll('[data-on]')].map(d => d.getAttribute('data-day'))).toEqual([dk(12, 9)])
  })
  it('the day row stays under it for the chosen day, and opens it too', () => {
    show()
    toCalendar()
    const row = () => document.querySelector('[data-day-row]')
    expect(row().textContent).toContain('thursday, dec 17, so far')
    fireEvent.keyDown(cal(), { key: 'ArrowLeft' })
    expect(row().textContent).toContain('wednesday, dec 16')
    expect(row().textContent).toContain('4 of 13. fine.')
    fireEvent.click(row())
    expect(screen.getByRole('dialog').textContent).toContain('wednesday, december 16')
  })
  it('for a day with nothing the row reads "nothing here yet."', () => {
    show()
    toCalendar()
    fireEvent.keyDown(cal(), { key: 'ArrowUp' })
    expect(document.querySelector('[data-day-row]').textContent).toBe('thursday, dec 10nothing here yet.→')
  })
  it('the arrow keys move by day and by week; Home and End go to the ends', () => {
    show()
    toCalendar()
    const on = () => cal().querySelector('[data-on]').getAttribute('data-day')
    const key = k => fireEvent.keyDown(cal(), { key: k })
    key('ArrowLeft'); expect(on()).toBe(dk(12, 16))
    key('ArrowUp'); expect(on()).toBe(dk(12, 9))
    key('ArrowDown'); expect(on()).toBe(dk(12, 16))
    key('ArrowRight'); expect(on()).toBe(dk(12, 17))
    // no day to come, and no week past the month's end
    key('ArrowRight'); expect(on()).toBe(dk(12, 17))
    key('ArrowDown'); expect(on()).toBe(dk(12, 17))
    key('Home'); expect(on()).toBe(dk(12, 1))
    key('ArrowLeft'); expect(on()).toBe(dk(12, 1))
    key('ArrowUp'); expect(on()).toBe(dk(12, 1))
    key('End'); expect(on()).toBe(dk(12, 17))
    // the key moves the focus with it
    expect(document.activeElement).toBe(day(dk(12, 17)))
  })
  it('one day is in the tab order: the chosen one', () => {
    show()
    toCalendar()
    const inOrder = () => [...cal().querySelectorAll('button[data-day]')].filter(b => b.tabIndex === 0).map(b => b.getAttribute('data-day'))
    expect(inOrder()).toEqual([dk(12, 17)])
    fireEvent.keyDown(cal(), { key: 'ArrowLeft' })
    expect(inOrder()).toEqual([dk(12, 16)])
  })
  it('the chosen day is the same in the chart and in the calendar', () => {
    show()
    fireEvent.keyDown(screen.getByRole('slider', { name: 'the chosen day' }), { key: 'ArrowLeft' })
    toCalendar()
    expect(cal().querySelector('[data-on]').getAttribute('data-day')).toBe(dk(12, 16))
    fireEvent.keyDown(cal(), { key: 'ArrowUp' })
    fireEvent.click(view('chart'))
    expect(document.querySelector('[data-chart] [data-on]').getAttribute('data-day')).toBe(dk(12, 9))
  })
  it('on the desktop too', () => {
    desk = true
    show()
    toCalendar()
    expect(cal().querySelectorAll('button[data-day]')).toHaveLength(17)
  })
})

describe('the tone, in the source', () => {
  // A day with nothing is a day with nothing. None of these words, and no
  // count of days with nothing, anywhere in what the calendar says.
  const FILES = ['src/screens/data/DataCalendar.jsx', 'src/screens/data/DataBloom.jsx', 'src/screens/data/DataChart.jsx']
  const FORBIDDEN = /\bmiss(ed|ing)?\b|\bincomplete\b|\bcatch(ing)? up\b|\bcaught up\b|\bbehind\b|\bempty days?\b|\bfill (it|one|them) in\b|\bstreak/i
  // what a person can read: the words in the markup and in strings, not the notes to whoever reads the code
  const shown = src => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
  it.each(FILES)('%s says none of the words for a day with nothing', file => {
    expect(shown(readFileSync(join(process.cwd(), file), 'utf8'))).not.toMatch(FORBIDDEN)
  })
  it('and nothing on the screen does either, with a day that has nothing in the month', () => {
    show()
    toCalendar()
    expect(document.body.textContent).not.toMatch(FORBIDDEN)
    expect(document.body.textContent).not.toMatch(/\d+ days? (with nothing|without)/)
  })
  it('the calendar’s styles: no colour for a day with nothing, no type under 12px, red only through the mood’s own mark', () => {
    const css = readFileSync(join(process.cwd(), 'src/screens/data/DataBloom.module.css'), 'utf8')
    const part = css.slice(css.indexOf('/* ── "chart" and "calendar"'), css.indexOf('/* ── numbers ──'))
    expect(part).not.toMatch(/bloom-signal|#[0-9a-f]{3,6}\b/i)
    for (const m of part.matchAll(/(\d+(?:\.\d+)?)px\/|font-size:\s*(\d+(?:\.\d+)?)px/g)) expect(Number(m[1] || m[2])).toBeGreaterThanOrEqual(12)
    expect(part).not.toMatch(/calEmpty|calNone|calMissed/)
  })
})
