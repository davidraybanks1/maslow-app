// Phase 42: a new need does not count against the days before it existed.
// Each placed need has its own start; before it the need is blank and asks
// for nothing. Adding something new never makes the past look worse.
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../src/lib/store', () => ({ todayKey: () => '2026-12-17', loadMandala: vi.fn(() => Promise.resolve({ mandala: {}, ready: true })) }))
vi.mock('../../src/lib/supabase', () => ({ supabase: { auth: { signOut: vi.fn() } } }))
vi.mock('../../src/lib/native', () => ({ isNative: () => false }))
vi.mock('../../src/lib/useIsDesktop', () => ({ useIsDesktop: () => false }))
window.matchMedia = window.matchMedia || (q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))

const { default: DataBloom } = await import('../../src/screens/data/DataBloom')
const {
  buildRange, dataContext, dayCount, moodsByDay, periodTotals, needGrid, movers, compare, needStart, sharedTotal,
  fullerLine, fullerSplit, monthHeadline, daySpoken, dayRow, dayDetail, needDetail, byFeeling, nineCounts,
} = await import('../../src/lib/dataBloom')
const { needsWithPractices, practicePercent } = await import('../../src/lib/todayBloom')
const { placeNeeds } = await import('../../src/lib/mandala')

// Made-up data. Today is Thursday, December 17, 2026.
const NOW = new Date(2026, 11, 17, 10)
const TODAY = '2026-12-17'
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW) })
afterEach(() => { cleanup(); vi.useRealTimers() })

const dk = (m, d) => `2026-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
const dec = d => dk(12, d)
const at = (m, d, h = 9) => new Date(2026, m - 1, d, h).toISOString()
const LONG_AGO = '2020-01-01T12:00:00'

// eight needs since the beginning: 10 checks a day. beauty (exploration,
// which asks for 3) is the one that gets added.
const eight = {
  play: 'appreciation', community: 'appreciation',
  money: 'nourishment', dwelling: 'nourishment', reflection: 'nourishment',
  nutrition: 'survival', rest: 'survival', movement: 'survival',
}
const nine = { beauty: 'exploration', ...eight }
const made = (need, when = LONG_AGO, ls = ['a', 'b', 'c']) => ls.map(l => ({ id: `${need}-${l}`, need_id: need, label: `${need} ${l}`, archived_at: null, created_at: when }))
const oldPractices = Object.keys(eight).flatMap(n => made(n))
const ck = (need, l = 'a') => ({ need_id: need, practice_id: `${need}-${l}`, practice_text: `${need} ${l}` })
// a full day is 6 of the 10 (60%), a light day 1
const FULL = [ck('community', 'a'), ck('community', 'b'), ck('play', 'a'), ck('play', 'b'), ck('reflection'), ck('money')]
const LIGHT = [ck('community', 'a')]
// every day from November 1 to yesterday; today has checks and no check-in yet.
// December: odd days are full, with good check-ins. November: two in three.
function account() {
  const checkins = {}
  const moods = []
  const add = (key, full) => {
    checkins[key] = full ? [...FULL] : [...LIGHT]
    for (const slot of ['morning', 'evening']) moods.push({ date_key: key, prompt_time: slot, mood: full ? 'good' : 'mid', feeling: full ? 'calm' : null })
  }
  for (let d = 1; d <= 30; d++) add(dk(11, d), d % 3 !== 0)
  for (let d = 1; d <= 16; d++) add(dec(d), d % 2 === 1)
  checkins[TODAY] = [...FULL]
  return { canvas: eight, practicesDB: oldPractices, checkins, moods, profile: { name: 'sam' } }
}
const withBeauty = (state, { practices = [], checks = {} } = {}) => ({
  ...state,
  canvas: nine,
  practicesDB: [...state.practicesDB, ...practices],
  checkins: Object.fromEntries(Object.entries(state.checkins).map(([k, v]) => [k, [...v, ...(checks[k] || [])]]).concat(Object.entries(checks).filter(([k]) => !state.checkins[k]))),
})
const month = buildRange('month', 0, NOW)
const week = buildRange('week', 0, NOW)
const past = keys => keys.filter(k => k < TODAY)

// everything the month shows about the days already past, and its headline
function picture(state) {
  const ctx = dataContext(state, TODAY)
  const by = moodsByDay(state.moods)
  const head = monthHeadline(ctx, by, month)
  const nov = buildRange('month', 1, NOW)
  return {
    days: past([...nov.keys, ...month.keys]).map(k => { const d = dayCount(ctx, k); return [k, d.done, d.total, d.pct] }),
    spoken: past(month.keys).map(k => daySpoken(ctx, by, k)),
    rows: past(month.keys).map(k => dayRow(ctx, by, k).line),
    totals: periodTotals(ctx, by, past(month.elapsed)),
    november: periodTotals(ctx, by, nov.keys),
    nineOld: needGrid(ctx, month.keys).filter(r => r && r.need.id !== 'beauty').map(r => [r.need.id, r.met, r.part, r.cells.filter(c => c.dateKey < TODAY).map(c => c.state).join(',')]),
    headline: [head.text, head.footnote, head.split && [head.split.hi, head.split.lo]],
    moved: movers(ctx, month).filter(m => m.need.id !== 'beauty').map(m => [m.need.id, m.was, m.now]),
    before: compare(ctx, by, month).before,
  }
}

describe('a need added today', () => {
  it('changes no past day, no past percent and no headline, with no practice yet', () => {
    const was = picture(account())
    const now = picture(withBeauty(account()))
    expect(now).toEqual(was)
    // and the headline is a real one, with its two sides
    expect(was.headline[0]).toBe('your fuller days felt good more often.')
  })
  it('the same with a practice made today, and with it checked today', () => {
    const was = picture(account())
    expect(picture(withBeauty(account(), { practices: made('beauty', at(12, 17)) }))).toEqual(was)
    expect(picture(withBeauty(account(), { practices: made('beauty', at(12, 17)), checks: { [TODAY]: [ck('beauty')] } }))).toEqual(was)
  })
  it('is blank on every past day, asks for nothing there, and counts today', () => {
    const state = withBeauty(account())
    const ctx = dataContext(state, TODAY)
    expect(needStart(ctx, 'beauty')).toBe(TODAY)
    const row = needGrid(ctx, month.keys).find(r => r?.need.id === 'beauty')
    expect(row.cells.slice(0, 16).every(c => c.state === 'before')).toBe(true)
    expect(row.cells[16].state).toBe('none')
    expect(row.sofar).toBe(1)
    expect(dayCount(ctx, dec(16)).total).toBe(10)
    expect(dayCount(ctx, TODAY).total).toBe(13)
  })
  it('today\'s percent still equals Today\'s, with a brand-new need that has no practices', () => {
    const state = withBeauty(account())
    const entries = state.checkins[TODAY]
    const t = practicePercent(placeNeeds(needsWithPractices(state)), (need, p) => entries.some(e => e.need_id === need.id && e.practice_id === p.id))
    const d = dayCount(dataContext(state, TODAY), TODAY)
    expect([d.done, d.total, d.pct]).toEqual([t.done, t.total, t.pct])
    expect([d.done, d.total, d.pct]).toEqual([6, 13, 46])
  })
})

describe('how a need\'s start is worked out', () => {
  const start = (state, id = 'beauty') => needStart(dataContext(state, TODAY), id)
  it('a practice made on one day and first checked days later: the earlier day', () => {
    expect(start(withBeauty(account(), { practices: made('beauty', at(12, 5)), checks: { [dec(9)]: [ck('beauty')] } }))).toBe(dec(5))
  })
  it('an archived practice counts', () => {
    const gone = made('beauty', at(12, 3), ['a']).map(p => ({ ...p, archived_at: at(12, 4) }))
    expect(start(withBeauty(account(), { practices: [...gone, ...made('beauty', at(12, 11), ['b'])] }))).toBe(dec(3))
  })
  it('created_at is read as a local date', () => {
    // late in the evening, local time
    expect(start(withBeauty(account(), { practices: made('beauty', at(12, 8, 23)) }))).toBe(dec(8))
  })
  it('an old account whose practices have no created_at: the first check', () => {
    const undated = made('beauty', undefined).map(({ created_at, ...p }) => p)
    expect(start(withBeauty(account(), { practices: undated, checks: { [dec(6)]: [ck('beauty')] } }))).toBe(dec(6))
    // and with no check either, today
    expect(start(withBeauty(account(), { practices: undated }))).toBe(TODAY)
  })
  it('a created_at later than the first check: the first check', () => {
    expect(start(withBeauty(account(), { practices: made('beauty', at(12, 12)), checks: { [dec(4)]: [ck('beauty')] } }))).toBe(dec(4))
  })
  it('label lists with no practice ids: the first check', () => {
    const ctx = dataContext({ canvas: { rest: 'survival', play: 'appreciation' }, practices: { rest: ['nap'], play: ['cards'] }, checkins: { [dec(10)]: [{ need_id: 'rest', practice_text: 'nap' }], [dec(14)]: [{ need_id: 'play', practice_text: 'cards' }] } }, TODAY)
    expect([needStart(ctx, 'rest'), needStart(ctx, 'play')]).toEqual([dec(10), dec(14)])
    expect([dayCount(ctx, dec(12)).total, dayCount(ctx, dec(14)).total]).toEqual([1, 3])
  })
  it('never before the person\'s own start, never after today', () => {
    const ctx = dataContext(account(), TODAY)
    expect(needStart(ctx, 'rest')).toBe(dk(11, 1)) // made long ago, never checked
    expect(needStart(dataContext(withBeauty(account(), { practices: made('beauty', new Date(2027, 0, 5).toISOString()) }), TODAY), 'beauty')).toBe(TODAY)
  })
})

describe('a need added mid month and mid week, in a mode that asks for 3', () => {
  // added on Wednesday the 9th; checked a and b on the full days since
  const beautyDays = Object.fromEntries([9, 11, 13, 15, 17].map(d => [dec(d), [ck('beauty', 'a'), ck('beauty', 'b')]]))
  const state = withBeauty(account(), { practices: made('beauty', at(12, 9)), checks: beautyDays })
  const ctx = dataContext(state, TODAY)
  const by = moodsByDay(state.moods)
  it('each day is out of its own total', () => {
    expect([dayCount(ctx, dec(8)).total, dayCount(ctx, dec(9)).total]).toEqual([10, 13])
    expect(dayCount(ctx, dec(7))).toMatchObject({ done: 6, total: 10, pct: 60 })
    expect(dayCount(ctx, dec(9))).toMatchObject({ done: 8, total: 13, pct: 62 })
    expect(dayRow(ctx, by, dec(7)).line).toBe('6 of 10. calm, calm.')
    expect(dayRow(ctx, by, dec(9)).line).toBe('8 of 13. calm, calm.')
    expect(daySpoken(ctx, by, dec(8))).toBe('tuesday, december 8, 1 of 10 practices, check-ins fine, fine')
    expect(dayDetail(ctx, by, dec(10)).line).toBe('1 of 13 practices')
  })
  it('the practices percent adds up each day\'s own total', () => {
    const t = periodTotals(ctx, by, month.elapsed)
    // 8 days of 10, then 9 days of 13
    expect(t.asked).toBe(8 * 10 + 9 * 13)
    expect(t.done).toBe(4 * 6 + 4 * 1 + 5 * 8 + 4 * 1)
  })
  it('the need is blank before its start on the nine, on its strips and in the day', () => {
    const d = needDetail(ctx, month, 'beauty')
    expect(d.row.cells.slice(0, 8).map(c => c.state)).toEqual(Array(8).fill('before'))
    expect(d.row.cells.slice(8, 11).map(c => c.state)).toEqual(['part', 'none', 'part'])
    expect(d.row.sofar).toBe(9)
    expect(d.practices[0].cells.slice(0, 8).every(c => c.off)).toBe(true)
    expect(d.practices[0].cells[8]).toMatchObject({ on: true, off: false })
    expect(dayCount(ctx, dec(8)).needs.find(n => n.need.id === 'beauty')).toMatchObject({ state: 'before', practices: [] })
  })
  it('the week it began in has two totals; the week before has one', () => {
    const began = buildRange('week', 1, NOW) // dec 7 to 13
    expect(sharedTotal(ctx, began.keys)).toBeNull()
    expect(sharedTotal(ctx, buildRange('week', 2, NOW).keys)).toBe(10)
    expect(sharedTotal(ctx, week.keys)).toBe(13)
  })
  it('the comparison has no row for it: its start falls after the first day of the period before', () => {
    // this week against the week before (dec 7): beauty began on the 9th
    expect(movers(ctx, week).some(m => m.need.id === 'beauty')).toBe(false)
    // a need as old as the person can still move
    const met = Object.fromEntries(Object.keys(beautyDays).map(k => [k, [ck('beauty', 'a'), ck('beauty', 'b'), ck('beauty', 'c')]]))
    const old = dataContext(withBeauty(account(), { practices: made('beauty', LONG_AGO), checks: met }), TODAY)
    expect(needStart(old, 'beauty')).toBe(dk(11, 1))
    expect(movers(old, month, 9).some(m => m.need.id === 'beauty')).toBe(true)
  })
})

describe('the fuller-days line', () => {
  it('one total: a number of practices, and the words as they were', () => {
    const state = account()
    const ctx = dataContext(state, TODAY)
    expect(fullerLine(ctx, month.keys)).toEqual({ mixed: false, total: 10, full: 6 })
    const s = fullerSplit(ctx, moodsByDay(state.moods), month.elapsed)
    expect([s.full, s.mixed, s.hi.days, s.lo.days]).toEqual([6, false, 8, 8])
  })
  it('two totals: a share, each day at 60% of its own total', () => {
    // beauty from the 9th, never checked: a full day is now 6 of 13, under 60%
    const state = withBeauty(account(), { practices: made('beauty', at(12, 9)) })
    const ctx = dataContext(state, TODAY)
    expect(fullerLine(ctx, month.keys)).toEqual({ mixed: true, total: null, full: null })
    const s = fullerSplit(ctx, moodsByDay(state.moods), month.elapsed)
    expect([s.full, s.mixed]).toEqual([null, true])
    // dec 1, 3, 5, 7 were 6 of 10; dec 9 to 15 are 6 of 13
    expect([s.hi.days, s.lo.days]).toEqual([4, 12])
  })
  it('a day that asked for fewer than 4 is left out; no line when no day asked for 4', () => {
    const small = { canvas: { rest: 'survival', play: 'appreciation' }, practicesDB: [...made('rest'), ...made('play')], checkins: { [dec(1)]: [ck('rest')] }, moods: [{ date_key: dec(1), mood: 'good', prompt_time: 'morning' }] }
    expect(fullerLine(dataContext(small, TODAY), month.keys)).toBeNull()
    expect(fullerSplit(dataContext(small, TODAY), moodsByDay(small.moods), month.elapsed)).toBeNull()
    // rest alone (1 a day) to the 9th, then beauty too (4 a day)
    const grew = { canvas: { rest: 'survival', beauty: 'exploration' }, practicesDB: [...made('rest'), ...made('beauty', at(12, 10))], checkins: { [dec(1)]: [ck('rest')], [dec(12)]: [ck('beauty', 'a'), ck('beauty', 'b'), ck('rest')] }, moods: [dec(1), dec(2), dec(12), dec(13)].map(k => ({ date_key: k, mood: 'good', prompt_time: 'morning' })) }
    const s = fullerSplit(dataContext(grew, TODAY), moodsByDay(grew.moods), month.elapsed)
    expect([s.mixed, s.hi.days, s.lo.days]).toEqual([true, 1, 1])
  })
})

describe('a day that asked for nothing', () => {
  // a check-in on the 1st, the first practice made on the 3rd
  const state = { canvas: { rest: 'survival' }, practicesDB: made('rest', at(12, 3)), checkins: { [dec(4)]: [ck('rest')] }, moods: [{ date_key: dec(1), mood: 'good', prompt_time: 'morning', feeling: 'calm' }] }
  const ctx = dataContext(state, TODAY)
  const by = moodsByDay(state.moods)
  it('has a total of 0, is left out of the percents and says no count', () => {
    expect(ctx.start).toBe(dec(1))
    expect(dayCount(ctx, dec(1))).toMatchObject({ done: 0, total: 0, pct: 0, before: false })
    expect(periodTotals(ctx, by, month.elapsed).asked).toBe(15) // the 3rd to the 17th
    expect(dayRow(ctx, by, dec(1)).line).toBe('calm.')
    expect(daySpoken(ctx, by, dec(1))).toBe('tuesday, december 1, check-ins good')
    expect(dayDetail(ctx, by, dec(1)).line).toBe('')
  })
  it('draws nothing up', () => {
    render(<MemoryRouter><DataBloom state={state} profileMenu={<div />} profileMenuRef={{ current: { open: vi.fn() } }} /></MemoryRouter>)
    const col = d => document.querySelector(`[data-day="${dec(d)}"]`)
    expect(col(1).querySelector('[class*="line"]')).toBeNull()
    expect(col(3).querySelector('[class*="line"]')).toBeTruthy()
  })
})

describe('"most met" and "by feeling"', () => {
  const back = i => { const d = new Date(2026, 11, 17 - i, 12); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
  it('a new need cannot win on a handful of days', () => {
    // rest met on 20 of 40 days; beauty, added 5 days ago, met on all 5
    const checkins = {}
    for (let i = 0; i < 40; i++) checkins[back(i)] = i % 2 === 0 ? [ck('rest')] : [ck('play')]
    for (let i = 0; i < 5; i++) checkins[back(i)].push(ck('beauty', 'a'), ck('beauty', 'b'), ck('beauty', 'c'))
    const ctx = dataContext({ canvas: { rest: 'survival', play: 'appreciation', beauty: 'exploration' }, practicesDB: [...made('rest'), ...made('play'), ...made('beauty', new Date(2026, 11, 12, 9).toISOString())], checkins }, TODAY)
    const card = nineCounts(ctx).find(c => c.id === 'obs-most-met')
    expect(card.stat).toBe('rest')
    expect(card.rest).toBe('was met on 16 of the last 31 days, the most of your needs.')
  })
  it('needs are compared by the days each has had', () => {
    // rest: 16 of 31. beauty, 20 days old: 15 of its 20, the larger share
    const checkins = {}
    for (let i = 0; i < 40; i++) checkins[back(i)] = i % 2 === 0 ? [ck('rest')] : [ck('play')]
    for (let i = 0; i < 20; i++) if (i % 4 !== 3) checkins[back(i)].push(ck('beauty', 'a'), ck('beauty', 'b'), ck('beauty', 'c'))
    const ctx = dataContext({ canvas: { rest: 'survival', play: 'appreciation', beauty: 'exploration' }, practicesDB: [...made('rest'), ...made('play'), ...made('beauty', new Date(2026, 10, 28, 9).toISOString())], checkins }, TODAY)
    const card = nineCounts(ctx).find(c => c.id === 'obs-most-met')
    expect(card.stat).toBe('beauty')
    expect(card.rest).toBe('was met on 15 of its 20 days, the most of your needs.')
    expect(card.basis).toBe('days met, as a share of the days each need has had')
  })
  it('by feeling: a practice is compared only over the days since its need began', () => {
    // 30 days with a feeling: the 12 latest curious, the 18 before steady.
    // beauty began 20 days ago: 12 curious days and 8 steady ones are its own.
    const checkins = {}
    const moods = []
    for (let i = 1; i <= 30; i++) {
      checkins[back(i)] = [ck('rest')]
      moods.push({ date_key: back(i), mood: i <= 12 ? 'good' : 'mid', prompt_time: 'morning', feeling: i <= 12 ? 'curious' : 'steady' })
      if (i <= 10) checkins[back(i)].push(ck('beauty'))
      if (i === 14 || i === 15) checkins[back(i)].push(ck('beauty'))
    }
    const state = { canvas: { rest: 'survival', beauty: 'exploration' }, practicesDB: [...made('rest'), ...made('beauty', new Date(2026, 10, 27, 9).toISOString())], checkins, moods }
    const ctx = dataContext(state, TODAY)
    expect(needStart(ctx, 'beauty')).toBe(back(20))
    const r = byFeeling(ctx, moodsByDay(moods), 'curious')
    expect([r.n, r.others]).toEqual([12, 18])
    // 2 of its 8 other days, not 2 of 18
    expect(r.rows.find(x => x.label === 'beauty a')).toMatchObject({ on: 10, n: 12, off: 2, others: 8, pctOn: 83, pctOff: 25 })
    // a need with fewer than 8 days on a side is not compared yet
    const young = { ...state, practicesDB: [...made('rest'), ...made('beauty', new Date(2026, 11, 2, 9).toISOString())], checkins: Object.fromEntries(Object.entries(checkins).map(([k, v]) => [k, k >= back(15) ? v : v.filter(e => e.need_id !== 'beauty')])) }
    const r2 = byFeeling(dataContext(young, TODAY), moodsByDay(moods), 'curious')
    expect(r2.rows.some(x => x.label === 'beauty a')).toBe(false)
    expect(r2.compared).toBe(1)
  })
})

describe('on the screen', () => {
  const show = state => render(<MemoryRouter><DataBloom state={state} profileMenu={<div />} profileMenuRef={{ current: { open: vi.fn() } }} /></MemoryRouter>)
  // beauty added three days ago (monday the 14th), two of its three checked on full days
  const added = () => withBeauty(account(), { practices: made('beauty', at(12, 14)), checks: { [dec(15)]: [ck('beauty', 'a'), ck('beauty', 'b')], [TODAY]: [ck('beauty', 'a'), ck('beauty', 'b')] } })
  it('one total: "6 practices", "on days with 6 or more", "on days with fewer"', () => {
    show(account())
    expect(screen.getByText('6 practices')).toBeTruthy()
    expect(screen.getByText('of check-ins were good on days with 6 or more')).toBeTruthy()
    expect(screen.getByText('of check-ins were good on days with fewer')).toBeTruthy()
    expect(screen.queryByText('60%')).toBeNull()
  })
  it('two totals: the key says "60%" and the two lines say the share', () => {
    show(added())
    expect(screen.getByText('60%')).toBeTruthy()
    expect(screen.queryByText(/\d+ practices$/)).toBeNull()
    expect(screen.getByText('of check-ins were good on days you did 60% or more').previousSibling.previousSibling.textContent).toBe('100%')
    expect(screen.getByText('of check-ins were good on days you did less').previousSibling.previousSibling.textContent).toBe('0%')
    expect(screen.getByRole('heading', { level: 3, name: 'your fuller days felt good more often.' })).toBeTruthy()
  })
  it('the column, the row and the spoken value use the day\'s own total', () => {
    show(added())
    const chart = screen.getByRole('slider', { name: 'the chosen day' })
    expect(chart.getAttribute('aria-valuetext')).toBe('thursday, december 17, 8 of 13 practices, no check-ins')
    const tall = d => parseInt(document.querySelector(`[data-day="${dec(d)}"] [class*="line"]`).style.height, 10)
    // 6 of 10 on the 13th and 8 of 13 on the 15th are each out of their own total
    expect(tall(13) / tall(15)).toBeCloseTo((6 / 10) / (8 / 13), 1)
    fireEvent.keyDown(chart, { key: 'ArrowLeft' })
    fireEvent.keyDown(chart, { key: 'ArrowLeft' })
    fireEvent.keyDown(chart, { key: 'ArrowLeft' })
    fireEvent.keyDown(chart, { key: 'ArrowLeft' })
    expect(chart.getAttribute('aria-valuetext')).toBe('sunday, december 13, 6 of 10 practices, check-ins good, good')
    expect(screen.getByText('6 of 10. calm, calm.')).toBeTruthy()
  })
  it('a week: "of 13" only when every day shares a total', () => {
    show(added())
    fireEvent.click(screen.getByRole('button', { name: 'week' }))
    expect(screen.getByText('of 13')).toBeTruthy() // this week began on the 14th, with beauty
    cleanup()
    // beauty from wednesday the 16th: this week has two totals
    show(withBeauty(account(), { practices: made('beauty', at(12, 16)) }))
    fireEvent.click(screen.getByRole('button', { name: 'week' }))
    expect(screen.queryByText(/^of \d+$/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'the week before' }))
    expect(screen.getByText('of 10')).toBeTruthy()
  })
  it('the new need\'s tile is blank before it began, and its count is of its own days', () => {
    show(added())
    const squares = [...document.querySelectorAll('[data-need="beauty"] [class*="squares"] > i')]
    const kind = i => (/sq_([a-z]+)/.exec(squares[i].className) || [])[1] || 'blank'
    // one lead square, then the 1st to the 13th
    expect(Array.from({ length: 13 }, (_, d) => kind(1 + d))).toEqual(Array(13).fill('before'))
    expect([kind(14), kind(15)]).toEqual(['none', 'part'])
  })
})
