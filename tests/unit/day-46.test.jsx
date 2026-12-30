import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { useState } from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { render, screen, cleanup, within, fireEvent, act } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom'

// Phase 46b: a day, opened from Data and filled in. Every practice, word and
// number here is made up. Today is Thursday, December 17, 2026, at ten.
const written = { rows: {}, failed: false }
vi.mock('../../src/lib/store', () => ({
  todayKey: () => '2026-12-17',
  loadMandala: vi.fn(() => Promise.resolve({ mandala: {}, ready: true })),
  loadDayRows: vi.fn((userId, dk) => Promise.resolve({ rows: written.rows[dk] || [], failed: written.failed })),
  loadRewriteFor: vi.fn(() => Promise.resolve(null)),
}))
vi.mock('../../src/lib/supabase', () => ({ supabase: { auth: { signOut: vi.fn() } } }))
vi.mock('../../src/lib/native', () => ({ isNative: () => false }))
let desk = false
vi.mock('../../src/lib/useIsDesktop', () => ({ useIsDesktop: () => desk }))
window.matchMedia = window.matchMedia || (q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))

const { default: DataBloom } = await import('../../src/screens/data/DataBloom')
const { dataContext, dayCount, needStart } = await import('../../src/lib/dataBloom')
const { gridCells } = await import('../../src/lib/mandala')
const { dayNeeds, daySlots, dayAnswers, dayNeighbours, detailWords, takeOffAsk, dayTitle, forDayLine } = await import('../../src/lib/dayPage')

const NOW = new Date(2026, 11, 17, 10)
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW); desk = false
  written.rows = {}; written.failed = false
  localStorage.clear()
})
afterEach(() => { cleanup(); vi.useRealTimers() })

const dk = (m, d) => `2026-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
const TODAY = dk(12, 17)
// nine placed needs, and a fourth in a row of three: "information" has no
// place on Today
const canvas = {
  beauty: 'exploration',
  play: 'appreciation', community: 'appreciation',
  money: 'nourishment', dwelling: 'nourishment', reflection: 'nourishment',
  nutrition: 'survival', rest: 'survival', movement: 'survival',
  information: 'nourishment',
}
const LONG_AGO = '2020-01-01T12:00:00'
function practices() {
  const out = Object.keys(canvas).flatMap(need => ['a', 'b', 'c'].map(l => ({
    id: `${need}-${l}`, need_id: need, label: `${need} ${l}`, kind: 'check', archived_at: null,
    // dwelling began on December 14: its practices were made then
    created_at: need === 'dwelling' ? '2026-12-14T12:00:00' : LONG_AGO,
  })))
  out.push(
    // each kind of practice that keeps a detail on Today
    { id: 'rest-timed', need_id: 'rest', label: 'quiet', kind: 'timed', config: { minutes: 10 }, archived_at: null, created_at: LONG_AGO },
    { id: 'rest-list', need_id: 'rest', label: 'wind down', kind: 'checklist', config: { items: ['one', 'two'] }, archived_at: null, created_at: LONG_AGO },
    { id: 'rest-tally', need_id: 'rest', label: 'water', kind: 'tally', config: { target: 8 }, archived_at: null, created_at: LONG_AGO },
    // one archived on December 12, and one added on December 15
    { id: 'play-old', need_id: 'play', label: 'old game', kind: 'check', archived_at: '2026-12-12T12:00:00', created_at: LONG_AGO },
    { id: 'play-new', need_id: 'play', label: 'new game', kind: 'check', archived_at: null, created_at: '2026-12-15T12:00:00' },
  )
  return out
}
const ck = (need, l = 'a', more = {}) => ({ id: `${need}-${l}-${Math.random()}`, need_id: need, practice_id: `${need}-${l}`, practice_text: `${need} ${l}`, mode: canvas[need], completed_at: LONG_AGO, count: 1, detail: null, ...more })
// December 1 to 17, every day but the 10th: beauty a, b, c and community a.
// December 9 also has twelve minutes of quiet, and a morning with a note.
function days() {
  const checkins = {}
  for (let d = 1; d <= 17; d++) if (d !== 10) checkins[dk(12, d)] = [ck('beauty', 'a'), ck('beauty', 'b'), ck('beauty', 'c'), ck('community', 'a')]
  checkins[dk(12, 9)].push({ id: 'timed-9', need_id: 'rest', practice_id: 'rest-timed', practice_text: 'quiet', mode: 'survival', completed_at: LONG_AGO, count: 1, detail: { minutes: 12 } })
  const moods = [{ date_key: dk(12, 9), prompt_time: 'morning', mood: 'good', feeling: 'calm', note: 'a made-up note' }]
  return { userId: 'u1', canvas, practicesDB: practices(), checkins, moods, profile: { name: 'sam' } }
}

// The app's own state, kept the way the store keeps it (one row for a check,
// one answer for a part of a day), and everything the page asked of it.
let calls = []
let latest = null
let made = 0
function Line() {
  const location = useLocation()
  const navigate = useNavigate()
  return <div data-line="">{location.state?.forDay}<button type="button" onClick={() => navigate(-1)}>back</button></div>
}
function App({ initial }) {
  const [state, setState] = useState(initial)
  latest = state
  const day = (date, fn) => setState(s => ({ ...s, checkins: { ...s.checkins, [date]: fn(s.checkins[date] || []) } }))
  const actions = {
    checkIn: (...a) => {
      calls.push(['checkIn', ...a])
      const [need_id, practice_text, mode, date, practice_id = null, detail = null] = a
      day(date, rows => [...rows, { id: `new-${++made}`, need_id, practice_text, practice_id, mode, completed_at: new Date().toISOString(), count: 1, detail }])
    },
    clearPracticeCheckins: (...a) => {
      calls.push(['clearPracticeCheckins', ...a])
      const [need_id, text, date] = a
      day(date, rows => rows.filter(e => !(e.need_id === need_id && e.practice_text === text)))
    },
    logMood: async (...a) => {
      calls.push(['logMood', ...a])
      const [, prompt_time, mood, note, date_key, feeling] = a
      setState(s => ({ ...s, moods: [...s.moods.filter(m => !(m.date_key === date_key && m.prompt_time === prompt_time)), { date_key, prompt_time, mood, note: note || null, feeling: feeling || null }] }))
      return { error: null }
    },
    clearMood: async (...a) => {
      calls.push(['clearMood', ...a])
      const [, prompt_time, date_key] = a
      setState(s => ({ ...s, moods: s.moods.filter(m => !(m.date_key === date_key && m.prompt_time === prompt_time)) }))
      return { error: null }
    },
  }
  return (
    <Routes>
      <Route path="/data" element={<DataBloom state={state} {...actions} profileMenu={<div />} profileMenuRef={{ current: { open: vi.fn() } }} />} />
      <Route path="/line" element={<Line />} />
    </Routes>
  )
}
const show = (state = days()) => { calls = []; made = 0; return render(<MemoryRouter initialEntries={['/data']}><App initial={state} /></MemoryRouter>) }
const cal = () => document.querySelector('[data-calendar]')
const calDay = key => cal().querySelector(`[data-day="${key}"]`)
const page = () => screen.getByRole('dialog')
const chip = (need, key) => page().querySelector(`[data-need="${need}"] [data-chip="${key}"]`)
const band = (slot, b) => page().querySelector(`[data-slot="${slot}"] [data-band="${b}"]`)
const count = () => page().querySelector('[data-day-count]').textContent
const tap = async el => { await act(async () => { fireEvent.click(el) }) }
async function open(key) {
  if (!cal()) fireEvent.click(screen.getByRole('button', { name: 'calendar' }))
  await tap(calDay(key))
}
const ctxOf = (state, floor = null) => dataContext(state, TODAY, floor)

describe('what a day offers, worked out', () => {
  const state = days()
  const ctx = ctxOf(state)
  const ids = key => dayNeeds(ctx, key).map(n => n.need.id)
  const labels = (key, need) => dayNeeds(ctx, key).find(n => n.need.id === need).chips.map(c => c.label)

  it('the needs are Today’s, in Today’s order; one with no place on Today is never offered', () => {
    const today = gridCells(ctx.groups).filter(c => c.kind === 'need').map(c => c.group.need.id)
    expect(today).toHaveLength(9)
    expect(ids(TODAY)).toEqual(today)
    expect(ids(TODAY)).not.toContain('information')
    expect(ids(dk(12, 3))).not.toContain('information')
  })
  it('a need that had not begun that day is not offered, and is from the day it began', () => {
    expect(needStart(ctx, 'dwelling')).toBe(dk(12, 14))
    expect(ids(dk(12, 13))).not.toContain('dwelling')
    expect(ids(dk(12, 14))).toContain('dwelling')
    expect(ids(dk(12, 13))).toHaveLength(8)
  })
  it('every live practice is a chip, one added later too; an archived one only while it was still there', () => {
    expect(labels(dk(12, 10), 'play')).toEqual(['play a', 'play b', 'play c', 'new game', 'old game'])
    // archived on the 12th: not that day, and not after
    expect(labels(dk(12, 12), 'play')).toEqual(['play a', 'play b', 'play c', 'new game'])
    expect(labels(dk(12, 16), 'play')).toEqual(['play a', 'play b', 'play c', 'new game'])
  })
  it('an archived practice that was checked that day is offered, and on', () => {
    const s = days()
    s.checkins[dk(12, 16)].push({ id: 'old-16', need_id: 'play', practice_id: 'play-old', practice_text: 'old game', count: 1 })
    const chips = dayNeeds(ctxOf(s), dk(12, 16)).find(n => n.need.id === 'play').chips
    expect(chips.map(c => [c.label, c.on, c.archived])).toContainEqual(['old game', true, true])
  })
  it('a check whose practice is gone shows, so it can be taken off', () => {
    const s = days()
    s.checkins[dk(12, 8)].push({ id: 'gone-8', need_id: 'play', practice_id: 'no-such', practice_text: 'vanished', count: 1 })
    const chips = dayNeeds(ctxOf(s), dk(12, 8)).find(n => n.need.id === 'play').chips
    expect(chips.at(-1)).toMatchObject({ label: 'vanished', on: true, gone: true })
  })
  it('a check made by its words, before practices had ids, is its practice’s', () => {
    const s = days()
    s.checkins[dk(12, 8)].push({ id: 'old-kind', need_id: 'play', practice_id: null, practice_text: 'play b', count: 1 })
    const chips = dayNeeds(ctxOf(s), dk(12, 8)).find(n => n.need.id === 'play').chips
    expect(chips.filter(c => c.on).map(c => c.label)).toEqual(['play b'])
    expect(chips.some(c => c.gone)).toBe(false)
  })
  it('a need’s done and total are the day’s own, as Data counts them', () => {
    for (const key of [dk(12, 9), dk(12, 10), TODAY]) {
      const c = dayCount(ctx, key)
      const needs = dayNeeds(ctx, key)
      expect(needs.reduce((s, n) => s + n.done, 0)).toBe(c.done)
      expect(needs.reduce((s, n) => s + n.total, 0)).toBe(c.total)
    }
  })
  it('the small words on a chip, and what is asked before a detail is taken off', () => {
    expect(detailWords([{ detail: { minutes: 12 } }])).toBe('12 min')
    expect(detailWords([{ detail: { ticks: [true, false, true] } }])).toBe('2 of 3')
    expect(detailWords([{ detail: { tally: 8 } }])).toBe('×8')
    expect(detailWords([{ count: 2 }])).toBe('×2')
    expect(detailWords([{ count: 1 }])).toBe('')
    expect(takeOffAsk('Quiet', [{ detail: { minutes: 12 } }])).toBe('take off 12 minutes of quiet?')
    expect(takeOffAsk('quiet', [{ detail: { minutes: 1 } }])).toBe('take off 1 minute of quiet?')
    expect(takeOffAsk('wind down', [{ detail: { ticks: [true, false] } }])).toBe('take off wind down, with 1 of 2 ticked?')
    expect(takeOffAsk('water', [{ detail: { tally: 8 } }])).toBe('take off water, counted to 8?')
    // a plain check, and a count of 2: nothing to ask
    expect(takeOffAsk('a walk', [{ count: 1 }])).toBeNull()
    expect(takeOffAsk('a walk', [{ count: 2 }])).toBeNull()
  })
  it('the parts of a day: all three once it has passed, only those begun for today, none for a day to come', () => {
    expect(daySlots(dk(12, 10), TODAY)).toEqual(['morning', 'midday', 'evening'])
    expect(daySlots(TODAY, TODAY, new Date(2026, 11, 17, 10))).toEqual(['morning'])
    expect(daySlots(TODAY, TODAY, new Date(2026, 11, 17, 12))).toEqual(['morning', 'midday'])
    expect(daySlots(TODAY, TODAY, new Date(2026, 11, 17, 17))).toEqual(['morning', 'midday', 'evening'])
    expect(daySlots(dk(12, 18), TODAY)).toEqual([])
    expect(dayAnswers(state.moods, dk(12, 9))).toEqual({ morning: { band: 'good', feeling: 'calm', note: 'a made-up note' }, midday: null, evening: null })
  })
  it('the arrows stop at the person’s first day and at today', () => {
    expect(dayNeighbours(ctx, dk(12, 9))).toEqual({ before: { dk: dk(12, 8), label: 'dec 8' }, after: { dk: dk(12, 10), label: 'dec 10' } })
    expect(dayNeighbours(ctx, dk(12, 1)).before).toBeNull()
    expect(dayNeighbours(ctx, TODAY).after).toBeNull()
    expect(dayTitle(dk(12, 10))).toBe('thursday, december 10')
    expect(forDayLine(dk(12, 10))).toBe('for thursday, december 10')
  })
})

describe('what you did', () => {
  it('a past day: on, off, on again is one row, on that day, by the functions Today uses', async () => {
    show()
    await open(dk(12, 10))
    expect(page().getAttribute('aria-labelledby')).toBe('day-page-title')
    expect(within(page()).getByRole('heading', { level: 2, name: 'thursday, december 10' })).toBeTruthy()
    expect(count()).toBe('0 of 12 practices')
    expect(page().querySelectorAll('[aria-pressed="true"]')).toHaveLength(0)

    await tap(chip('beauty', 'beauty-a'))
    expect(calls).toEqual([['checkIn', 'beauty', 'beauty a', 'exploration', dk(12, 10), 'beauty-a']])
    expect(chip('beauty', 'beauty-a').getAttribute('aria-pressed')).toBe('true')
    expect(count()).toBe('1 of 12 practices')
    expect(latest.checkins[dk(12, 10)]).toHaveLength(1)

    await tap(chip('beauty', 'beauty-a'))
    expect(calls.at(-1)).toEqual(['clearPracticeCheckins', 'beauty', 'beauty a', dk(12, 10)])
    expect(chip('beauty', 'beauty-a').getAttribute('aria-pressed')).toBe('false')
    expect(count()).toBe('0 of 12 practices')
    expect(latest.checkins[dk(12, 10)]).toEqual([])

    await tap(chip('beauty', 'beauty-a'))
    expect(latest.checkins[dk(12, 10)]).toHaveLength(1)
    expect(latest.checkins[dk(12, 10)][0]).toMatchObject({ need_id: 'beauty', practice_id: 'beauty-a', count: 1, detail: null })
    // nothing was written on any other day
    expect(Object.keys(latest.checkins).filter(k => latest.checkins[k].some(e => String(e.id).startsWith('new-')))).toEqual([dk(12, 10)])
  })
  it('a timed, a ticked and a counted practice are each marked done with one plain check, and count as done', async () => {
    show()
    await open(dk(12, 10))
    const rest = () => page().querySelector('[data-need="rest"]')
    expect(rest().querySelector('[data-segs]').getAttribute('data-segs')).toBe('0/1')
    for (const id of ['rest-timed', 'rest-list', 'rest-tally']) {
      await tap(chip('rest', id))
      expect(calls.at(-1)).toHaveLength(6) // no detail is made up for it
      expect(chip('rest', id).getAttribute('aria-pressed')).toBe('true')
      expect(chip('rest', id).textContent).toBe({ 'rest-timed': 'quiet', 'rest-list': 'wind down', 'rest-tally': 'water' }[id])
    }
    expect(latest.checkins[dk(12, 10)].map(e => [e.practice_id, e.count, e.detail])).toEqual([['rest-timed', 1, null], ['rest-list', 1, null], ['rest-tally', 1, null]])
    // rest asks for one a day: it is met, as Today counts a done one
    expect(rest().querySelector('[data-segs]').getAttribute('data-segs')).toBe('1/1')
    expect(count()).toBe('1 of 12 practices')
  })
  it('a check that has a detail shows it, and is asked about once before it is taken off', async () => {
    show()
    await open(dk(12, 9))
    const quiet = () => chip('rest', 'rest-timed')
    expect(quiet().textContent).toBe('quiet12 min')
    await tap(quiet())
    expect(calls).toEqual([])
    const ask = () => page().querySelector('[data-ask]')
    expect(ask().textContent).toContain('take off 12 minutes of quiet?')
    await tap(ask().querySelector('[data-ask-no]'))
    expect(ask()).toBeNull()
    expect(quiet().getAttribute('aria-pressed')).toBe('true')
    await tap(quiet())
    await tap(ask().querySelector('[data-ask-yes]'))
    expect(calls).toEqual([['clearPracticeCheckins', 'rest', 'quiet', dk(12, 9)]])
    expect(quiet().getAttribute('aria-pressed')).toBe('false')
    expect(ask()).toBeNull()
  })
  it('a count of 2 is left as it is: shown, and never changed to something else', async () => {
    const s = days()
    s.checkins[dk(12, 8)].push(ck('play', 'a', { id: 'twice', count: 2 }))
    show(s)
    await open(dk(12, 8))
    expect(chip('play', 'play-a').textContent).toBe('play a×2')
    expect(latest.checkins[dk(12, 8)].find(e => e.id === 'twice').count).toBe(2)
    expect(calls).toEqual([])
  })
  it('an archived practice can be put on a day it was still there for, and a later one on a day before it was listed', async () => {
    show()
    await open(dk(12, 10))
    await tap(chip('play', 'play-old'))
    await tap(chip('play', 'play-new'))
    expect(calls).toEqual([
      ['checkIn', 'play', 'old game', 'appreciation', dk(12, 10), 'play-old'],
      ['checkIn', 'play', 'new game', 'appreciation', dk(12, 10), 'play-new'],
    ])
    expect(count()).toBe('2 of 12 practices')
  })
  it('a need that had not begun, and a need with no place on Today, have nothing to tap', async () => {
    show()
    await open(dk(12, 10))
    expect(page().querySelector('[data-need="dwelling"]')).toBeNull()
    expect(page().querySelector('[data-need="information"]')).toBeNull()
    expect(page().querySelectorAll('[data-need]')).toHaveLength(8)
  })
  it('every chip of every need is there at once: none is behind a tap', async () => {
    show()
    await open(dk(12, 16))
    expect(page().querySelectorAll('[data-chip]')).toHaveLength(9 * 3 + 3 + 1)
    expect(page().querySelectorAll('details, [aria-expanded]')).toHaveLength(0)
  })
  it('today opens the same way, and counts as Today does', async () => {
    show()
    await open(TODAY)
    expect(count()).toBe('4 of 13 practices')
    await tap(chip('dwelling', 'dwelling-a'))
    expect(calls).toEqual([['checkIn', 'dwelling', 'dwelling a', 'nourishment', TODAY, 'dwelling-a']])
    expect(count()).toBe('5 of 13 practices')
  })
})

describe('how it felt', () => {
  it('set, a feeling, changed, cleared: each a save for that part of that day', async () => {
    show()
    await open(dk(12, 10))
    expect([...page().querySelectorAll('[data-slot]')].map(s => s.getAttribute('data-slot'))).toEqual(['morning', 'midday', 'evening'])
    expect(page().querySelectorAll('[data-feeling]')).toHaveLength(0)
    expect(within(page()).getByText('optional')).toBeTruthy()

    await tap(band('midday', 'good'))
    expect(calls.at(-1)).toEqual(['logMood', 'u1', 'midday', 'good', null, dk(12, 10), null])
    expect(band('midday', 'good').getAttribute('aria-pressed')).toBe('true')
    const feelings = () => [...page().querySelectorAll('[data-slot="midday"] [data-feeling]')]
    expect(feelings()).toHaveLength(4)
    expect(feelings().every(f => f.getAttribute('aria-pressed') === 'false')).toBe(true)

    const word = feelings()[0].getAttribute('data-feeling')
    await tap(feelings()[0])
    expect(calls.at(-1)).toEqual(['logMood', 'u1', 'midday', 'good', null, dk(12, 10), word])
    expect(feelings()[0].getAttribute('aria-pressed')).toBe('true')
    // the feeling again: only the feeling goes
    await tap(feelings()[0])
    expect(calls.at(-1)).toEqual(['logMood', 'u1', 'midday', 'good', null, dk(12, 10), null])

    await tap(band('midday', 'bad'))
    expect(calls.at(-1)).toEqual(['logMood', 'u1', 'midday', 'bad', null, dk(12, 10), null])
    expect(band('midday', 'good').getAttribute('aria-pressed')).toBe('false')
    expect(feelings()).toHaveLength(4)

    await tap(band('midday', 'bad'))
    expect(calls.at(-1)).toEqual(['clearMood', 'u1', 'midday', dk(12, 10)])
    expect(page().querySelectorAll('[data-slot="midday"] [aria-pressed="true"]')).toHaveLength(0)
    expect(feelings()).toHaveLength(0)
    expect(latest.moods.filter(m => m.date_key === dk(12, 10))).toEqual([])
    // the other parts of the day, and the other days, were never touched
    expect(calls.every(c => c[2] === 'midday')).toBe(true)
  })
  it('a note already on that part of the day survives a change, and is asked about before a clear', async () => {
    show()
    await open(dk(12, 9))
    expect(band('morning', 'good').getAttribute('aria-pressed')).toBe('true')
    await tap(band('morning', 'mid'))
    expect(calls.at(-1)).toEqual(['logMood', 'u1', 'morning', 'mid', 'a made-up note', dk(12, 9), null])
    const feeling = page().querySelector('[data-slot="morning"] [data-feeling]')
    await tap(feeling)
    expect(calls.at(-1)).toEqual(['logMood', 'u1', 'morning', 'mid', 'a made-up note', dk(12, 9), feeling.getAttribute('data-feeling')])
    expect(latest.moods.find(m => m.date_key === dk(12, 9)).note).toBe('a made-up note')
    // the note's words are never shown here
    expect(page().textContent).not.toContain('a made-up note')

    await tap(band('morning', 'mid'))
    expect(calls.at(-1)[0]).toBe('logMood')
    const ask = page().querySelector('[data-ask]')
    expect(ask.textContent).toContain('clear morning, and its note?')
    await tap(ask.querySelector('[data-ask-yes]'))
    expect(calls.at(-1)).toEqual(['clearMood', 'u1', 'morning', dk(12, 9)])
  })
  it('today has only the parts of the day that have begun', async () => {
    show()
    await open(TODAY)
    expect([...page().querySelectorAll('[data-slot]')].map(s => s.getAttribute('data-slot'))).toEqual(['morning'])
    cleanup()
    vi.setSystemTime(new Date(2026, 11, 17, 18))
    show()
    await open(TODAY)
    expect([...page().querySelectorAll('[data-slot]')].map(s => s.getAttribute('data-slot'))).toEqual(['morning', 'midday', 'evening'])
  })
})

describe('what you wrote', () => {
  const entry = (id, text, more = {}) => ({ id, date_key: dk(12, 9), entry: text, kind: null, slot: 'morning', mood_band: 'good', mood_feeling: 'calm', need_id: 'rest', created_at: '2026-12-09T09:00:00', ...more })
  it('that day’s entries whole, with what answers one under it, and its blooms as small tiles', async () => {
    const long = `made-up words for a day. ${'and more of them. '.repeat(40)}the end of them.`
    written.rows[dk(12, 9)] = [
      entry('e1', long),
      entry('e2', 'a made-up answer to it', { continues_id: 'e1', created_at: '2026-12-09T11:00:00' }),
      { id: 'b1', date_key: dk(12, 9), kind: 'quote', entry: 'a made-up quote', created_at: '2026-12-09T12:00:00' },
    ]
    show()
    await open(dk(12, 9))
    expect(page().textContent).toContain('the end of them.')
    expect(page().textContent).toContain('a made-up answer to it')
    expect(page().querySelectorAll('[data-small-bloom]')).toHaveLength(1)
    expect(within(page()).queryByText('nothing written that day.')).toBeNull()
    expect(within(page()).getByRole('button', { name: /add an entry/ })).toBeTruthy()
  })
  it('a day with none says so, in those words only', async () => {
    show()
    await open(dk(12, 10))
    expect(within(page()).getByText('nothing written that day.')).toBeTruthy()
  })
  it('with no connection it says it needs one, and does not say nothing was written', async () => {
    written.failed = true
    show()
    await open(dk(12, 10))
    expect(page().querySelector('[data-needs-signal]').textContent).toContain('this needs a signal to load.')
    expect(within(page()).queryByText('nothing written that day.')).toBeNull()
    // (47a) "try again" asks once more, and shows what comes back
    written.failed = false
    written.rows[dk(12, 10)] = [{ id: 'e9', date_key: dk(12, 10), entry: 'made-up words that loaded', kind: null, slot: 'morning', created_at: '2026-12-10T09:00:00' }]
    await tap(within(page()).getByRole('button', { name: 'try again' }))
    expect(page().querySelector('[data-needs-signal]')).toBeNull()
    expect(page().textContent).toContain('made-up words that loaded')
  })
  it('"+ add an entry" opens the write screen for that day; back is the same day, on the same view', async () => {
    show()
    await open(dk(12, 9))
    await tap(within(page()).getByRole('button', { name: /add an entry/ }))
    expect(document.querySelector('[data-line]').textContent).toContain(dk(12, 9))
    expect(screen.queryByRole('dialog')).toBeNull()
    await tap(screen.getByRole('button', { name: 'back' }))
    expect(within(page()).getByRole('heading', { level: 2, name: 'wednesday, december 9' })).toBeTruthy()
    // under it the calendar, not the chart it opens on
    expect(cal()).toBeTruthy()
    await tap(within(page()).getByRole('button', { name: /close/ }))
    expect([...cal().querySelectorAll('[data-on]')].map(d => d.getAttribute('data-day'))).toEqual([dk(12, 9)])
  })
})

describe('the arrows, and closing', () => {
  it('three days in a row, each from its top; the first day and today are the ends', async () => {
    show()
    await open(dk(12, 9))
    const step = which => page().querySelector(`[data-step="${which}"]`)
    const title = () => page().querySelector('#day-page-title').textContent
    expect(step('before').textContent).toBe('← dec 8')
    expect(step('after').textContent).toBe('dec 10 →')
    page().querySelector('[data-day-body]').scrollTop = 300
    await tap(step('after'))
    expect(title()).toBe('thursday, december 10')
    expect(page().querySelector('[data-day-body]').scrollTop).toBe(0)
    expect(count()).toBe('0 of 12 practices')
    await tap(chip('beauty', 'beauty-b'))
    await tap(step('after'))
    expect(title()).toBe('friday, december 11')
    expect(count()).toBe('4 of 12 practices')
    await tap(step('before'))
    expect(count()).toBe('1 of 12 practices')
    // to today, where it stops
    for (let i = 0; i < 7; i++) await tap(step('after'))
    expect(title()).toBe('thursday, december 17')
    expect(step('after').disabled).toBe(true)
    // and back to the first day, where it stops
    for (let i = 0; i < 16; i++) await tap(step('before'))
    expect(title()).toBe('tuesday, december 1')
    expect(step('before').disabled).toBe(true)
  })
  it('closing is the view it was opened from, with the day last shown chosen; focus goes back', async () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'calendar' }))
    calDay(dk(12, 9)).focus()
    await tap(calDay(dk(12, 9)))
    expect(document.activeElement).toBe(page().querySelector('#day-page-title'))
    await tap(page().querySelector('[data-step="after"]'))
    await tap(page().querySelector('[data-step="after"]'))
    await act(async () => { fireEvent.keyDown(document, { key: 'Escape' }) })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect([...cal().querySelectorAll('[data-on]')].map(d => d.getAttribute('data-day'))).toEqual([dk(12, 11)])
  })
  it('opened from the chart it is the same page, and closing is the chart', async () => {
    show()
    await tap(document.querySelector('[data-day-row]'))
    expect(within(page()).getByRole('heading', { level: 2, name: 'thursday, december 17' })).toBeTruthy()
    await tap(within(page()).getByRole('button', { name: /close/ }))
    expect(screen.getByRole('slider', { name: 'the chosen day' })).toBeTruthy()
    expect(cal()).toBeNull()
  })
  // (phase 49: a desktop draws the phone's page in its sidebar; there is no
  // panel with a dim behind it any more)
  it('on a desktop it is the same page, with no dim behind it', async () => {
    desk = true
    show()
    await open(dk(12, 10))
    await tap(chip('beauty', 'beauty-a'))
    expect(count()).toBe('1 of 12 practices')
    expect(document.querySelector('[data-day-page] > [aria-hidden="true"]')).toBeNull()
  })
})

describe('Data, before and after a day is filled in', () => {
  const labels = () => Object.fromEntries([...cal().querySelectorAll('[data-day]')].map(d => [d.getAttribute('data-day'), d.getAttribute('aria-label')]))
  it('that day changes everywhere at once, and no other day moves', async () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'calendar' }))
    const before = labels()
    expect(before[dk(12, 10)]).toBe('thursday, december 10, 0 of 12 practices, no check-ins')
    expect(screen.getByText('16 days kept since december 1')).toBeTruthy()
    const nine = () => document.querySelector('[aria-labelledby="data-nine-head"]').textContent
    const nineBefore = nine()

    await open(dk(12, 10))
    for (const id of ['beauty-a', 'beauty-b', 'beauty-c']) await tap(chip('beauty', id))
    await tap(chip('rest', 'rest-a'))
    await tap(band('evening', 'good'))
    // under the page the screen has already moved
    expect(calDay(dk(12, 10)).getAttribute('aria-label')).toBe('thursday, december 10, 4 of 12 practices, check-ins good')
    await tap(within(page()).getByRole('button', { name: /close/ }))

    const after = labels()
    expect(after[dk(12, 10)]).toBe('thursday, december 10, 4 of 12 practices, check-ins good')
    for (const key of Object.keys(before)) if (key !== dk(12, 10)) expect(after[key]).toBe(before[key])
    expect(screen.getByText('17 days kept since december 1')).toBeTruthy()
    expect(nine()).not.toBe(nineBefore)
    expect(calDay(dk(12, 10)).querySelector('[data-share]')).toBeTruthy()

    // and taking it all off again is the screen as it was
    await open(dk(12, 10))
    for (const id of ['beauty-a', 'beauty-b', 'beauty-c']) await tap(chip('beauty', id))
    await tap(chip('rest', 'rest-a'))
    await tap(band('evening', 'good'))
    await tap(within(page()).getByRole('button', { name: /close/ }))
    expect(labels()).toEqual(before)
    expect(nine()).toBe(nineBefore)
    expect(screen.getByText('16 days kept since december 1')).toBeTruthy()
  })
  it('filling in a day never changes when the person or a need started', async () => {
    show()
    const starts = () => { const c = ctxOf(latest, JSON.parse(localStorage.getItem('bloom.began.u1'))); return { start: c.start, ...c.starts } }
    const before = starts()
    expect(before.start).toBe(dk(12, 1))
    expect(before.dwelling).toBe(dk(12, 14))
    await open(dk(12, 10))
    for (const n of page().querySelectorAll('[data-need]')) await tap(n.querySelector('[data-chip]'))
    await tap(band('morning', 'good'))
    expect(starts()).toEqual(before)
    // everything taken off the person's first day: it is still their first day
    for (let i = 0; i < 9; i++) await tap(page().querySelector('[data-step="before"]'))
    expect(page().querySelector('#day-page-title').textContent).toBe('tuesday, december 1')
    for (const c of page().querySelectorAll('[data-chip][aria-pressed="true"]')) await tap(c)
    expect(latest.checkins[dk(12, 1)]).toEqual([])
    expect(starts()).toEqual(before)
    expect(page().querySelector('[data-step="before"]').disabled).toBe(true)
    expect(count()).toBe('0 of 12 practices')
  })
})

describe('the tone', () => {
  const FILES = ['src/screens/data/DayPage.jsx', 'src/lib/dayPage.js', 'src/screens/write/LineWrite.jsx']
  const FORBIDDEN = /\bmiss(ed|ing)?\b|\bincomplete\b|\bcatch(ing)? up\b|\bcaught up\b|\bbehind\b|\bempty days?\b|\bfill (it|one|them) in\b|\bstreak/i
  const shown = src => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\/\/ .*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
  it.each(FILES)('%s says none of the words for a day with nothing', file => {
    expect(shown(readFileSync(join(process.cwd(), file), 'utf8'))).not.toMatch(FORBIDDEN)
  })
  it('a day with nothing, opened: none of those words, no count of such days, and nothing asks for it', async () => {
    show()
    await open(dk(12, 10))
    expect(page().textContent).not.toMatch(FORBIDDEN)
    expect(document.body.textContent).not.toMatch(/\d+ days? (with nothing|without)/)
    expect(page().textContent).not.toMatch(/you (could|should|can)|try |don’t forget|remember to/)
    // nothing is chosen for the person
    expect(page().querySelectorAll('[aria-pressed="true"]')).toHaveLength(0)
  })
  it('its type is never under 12px, and nothing in it is red', () => {
    const css = readFileSync(join(process.cwd(), 'src/screens/data/DayPage.module.css'), 'utf8')
    const sizes = [...css.matchAll(/(\d+)px\/[\d.]+ var\(--bloom-(font|mono)\)|font-size: (\d+)px/g)].map(m => Number(m[1] || m[3]))
    expect(sizes.length).toBeGreaterThan(5)
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(12)
    expect(css).not.toMatch(/bloom-signal|#[0-9a-f]{3,6}\b/i)
  })
})
