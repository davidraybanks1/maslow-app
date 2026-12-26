import { describe, it, expect } from 'vitest'
import {
  buildRange, dataContext, dayCount, moodsByDay, dayCheckins, periodTotals, needGrid, movers, compare,
  fullLine, fullerSplit, monthHeadline, weekHeadline, NO_CHECKINS, NOTE, SPLIT_MIN_DAYS,
  checkedDays, firstCheckedDay, latestDayWithAnything, daySpoken, dayRow, needDetail, dayDetail,
  byFeeling, feelingDays, openingFeeling, nineCounts, noticedCards, startDay, ownDays,
} from '../../src/lib/dataBloom'
import { needsWithPractices, practicePercent } from '../../src/lib/todayBloom'
import { placeNeeds } from '../../src/lib/mandala'

// Made-up data throughout. A full canvas: nine places, 13 checks a day.
const canvas = {
  beauty: 'exploration',
  play: 'appreciation', community: 'appreciation',
  money: 'nourishment', dwelling: 'nourishment', reflection: 'nourishment',
  nutrition: 'survival', rest: 'survival', movement: 'survival',
}
// (every practice made long ago, so each need is as old as the person: phase 42)
const LONG_AGO = '2020-01-01T12:00:00'
const practicesDB = Object.keys(canvas).flatMap(need => ['a', 'b', 'c', 'd'].map(l => ({ id: `${need}-${l}`, need_id: need, label: `${need} ${l}`, archived_at: null, created_at: LONG_AGO })))
const ck = (need, l = 'a') => ({ need_id: need, practice_id: `${need}-${l}`, practice_text: `${need} ${l}` })
const thu = new Date(2026, 11, 17, 10) // Thursday, December 17
const TODAY = '2026-12-17'
const ctxOf = (checkins, extra = {}) => dataContext({ canvas, practicesDB, checkins, ...extra }, TODAY)
const dec = d => `2026-12-${String(d).padStart(2, '0')}`
const nov = d => `2026-11-${String(d).padStart(2, '0')}`
// n checks on a day: the needs in place order, each up to its own number
const ORDER = [['beauty', 3], ['community', 2], ['play', 2], ['reflection', 1], ['money', 1], ['dwelling', 1], ['movement', 1], ['nutrition', 1], ['rest', 1]]
function checks(n) {
  const out = []
  for (const [need, cap] of ORDER) for (const l of ['a', 'b', 'c'].slice(0, cap)) if (out.length < n) out.push(ck(need, l))
  return out
}
const mood = (dk, band, slot = 'morning', feeling) => ({ date_key: dk, mood: band, prompt_time: slot, ...(feeling ? { feeling } : {}) })

describe('range and labels', () => {
  it('a week runs Monday to Sunday, the days so far end today', () => {
    const r = buildRange('week', 0, thu)
    expect(r.keys[0]).toBe('2026-12-14')
    expect(r.keys[6]).toBe('2026-12-20')
    expect(r.elapsed).toHaveLength(4)
    expect(r.prevKeys[0]).toBe('2026-12-07')
    expect(r.current).toBe(true)
  })
  it('the current week is "this week"; an earlier one is its dates, with no dash', () => {
    expect(buildRange('week', 0, thu).label).toBe('this week')
    expect(buildRange('week', 1, thu).label).toBe('dec 7 to 13')
    expect(buildRange('week', 2, thu).label).toBe('nov 30 to dec 6')
    for (let o = 0; o < 60; o++) expect(buildRange('week', o, thu).label).not.toMatch(/[–—-]/)
  })
  it('a week across two years', () => {
    expect(buildRange('week', 1, new Date(2027, 0, 6, 10)).label).toBe('dec 28 to jan 3')
  })
  it('a month is its name, with the year when it is not this year', () => {
    expect(buildRange('month', 0, thu).label).toBe('december')
    expect(buildRange('month', 1, thu).label).toBe('november')
    expect(buildRange('month', 12, thu).label).toBe('december 2025')
  })
  it('a month of 28 days, one of 31, and January stepping back to December', () => {
    expect(buildRange('month', 0, new Date(2026, 1, 10)).keys).toHaveLength(28)
    expect(buildRange('month', 0, thu).keys).toHaveLength(31)
    const jan = new Date(2027, 0, 9, 10)
    expect(buildRange('month', 0, jan).label).toBe('january')
    const back = buildRange('month', 1, jan)
    expect(back.label).toBe('december 2026')
    expect(back.keys[0]).toBe('2026-12-01')
    expect(back.keys).toHaveLength(31)
    expect(back.elapsed).toHaveLength(31)
  })
  it('what the comparison is against', () => {
    expect(buildRange('week', 0, thu).against).toBe('to dec 17')
    expect(buildRange('week', 1, thu).against).toBe('against nov 30 to dec 6')
    expect(buildRange('month', 0, thu).against).toBe('to dec 17')
    expect(buildRange('month', 1, thu).against).toBe('against october')
    expect(buildRange('week', 1, thu).before).toBe('the week before')
    expect(buildRange('month', 0, thu).before).toBe('november')
  })
})

describe('a day\'s practices', () => {
  it('13 when all nine places are filled, each need up to its mode\'s number', () => {
    const ctx = ctxOf({ [dec(15)]: [ck('beauty', 'a'), ck('beauty', 'b'), ck('rest', 'a'), ck('rest', 'b'), ck('rest', 'c')] })
    expect(ctx.total).toBe(13)
    const d = dayCount(ctx, dec(15))
    // beauty 2 of 3; rest 1 of 1, the two checks past its number are extra
    expect([d.done, d.total, d.pct]).toEqual([3, 13, 23])
    expect(d.needs.find(n => n.need.id === 'rest')).toMatchObject({ done: 1, total: 1, extra: 2, state: 'met' })
  })
  it('the same practice checked twice is one practice', () => {
    const ctx = ctxOf({ [dec(15)]: [ck('beauty', 'a'), ck('beauty', 'a'), { ...ck('beauty', 'a'), count: 3 }] })
    expect(dayCount(ctx, dec(15)).done).toBe(1)
  })
  it('a need with no place on Today is not counted', () => {
    const ctx = dataContext({ canvas: { ...canvas, information: 'survival' }, practicesDB: [...practicesDB, { id: 'information-a', need_id: 'information', label: 'information a' }], checkins: { [dec(15)]: [ck('information')] } }, TODAY)
    expect(ctx.total).toBe(13)
    expect(dayCount(ctx, dec(15)).done).toBe(0)
  })
  it('a canvas with empty places asks for less', () => {
    const ctx = dataContext({ canvas: { beauty: 'exploration', rest: 'survival' }, practicesDB, checkins: { [dec(15)]: [ck('rest')] } }, TODAY)
    expect(ctx.total).toBe(4)
    expect(dayCount(ctx, dec(15))).toMatchObject({ done: 1, total: 4, pct: 25 })
  })
  it('a practice archived since then still counts on the day it was checked', () => {
    const db = practicesDB.map(p => (p.id === 'beauty-b' ? { ...p, archived_at: new Date(2026, 11, 16, 9).toISOString() } : p))
    const ctx = dataContext({ canvas, practicesDB: db, checkins: { [dec(10)]: [ck('beauty', 'a'), ck('beauty', 'b')], [dec(16)]: [ck('beauty', 'b')] } }, TODAY)
    expect(dayCount(ctx, dec(10)).done).toBe(2)
    // archived that same day: Today no longer showed it
    expect(dayCount(ctx, dec(16)).done).toBe(0)
  })
  it('a day still to come is empty', () => {
    expect(dayCount(ctxOf({}), dec(20))).toMatchObject({ future: true, done: 0, total: 13 })
  })
  it('older accounts with label lists and no practice ids', () => {
    const ctx = dataContext({ canvas: { rest: 'survival', play: 'appreciation' }, practices: { rest: ['nap'], play: ['cards', 'dance'] }, checkins: { [dec(15)]: [{ need_id: 'play', practice_text: 'cards' }, { need_id: 'play', practice_text: 'dance' }, { need_id: 'rest', practice_text: 'nap' }] } }, TODAY)
    expect(dayCount(ctx, dec(15))).toMatchObject({ done: 3, total: 3, pct: 100 })
  })
})

describe('Data and Today agree', () => {
  // Today's own sum, exactly as Today.jsx does it: the placed needs, the live
  // practices, and a practice is done when a check matches it.
  const todayPercent = state => {
    const entries = state.checkins[TODAY] || []
    const matches = (e, need, p) => e.need_id === need.id && (p.id && e.practice_id ? e.practice_id === p.id : e.practice_text === p.label)
    return practicePercent(placeNeeds(needsWithPractices(state)), (need, p) => entries.some(e => matches(e, need, p)))
  }
  const same = state => {
    const t = todayPercent(state)
    const d = dayCount(dataContext(state, TODAY), TODAY)
    expect([d.done, d.total, d.pct]).toEqual([t.done, t.total, t.pct])
    return d
  }
  it('the same percent for the same day, partway', () => {
    expect(same({ canvas, practicesDB, checkins: { [TODAY]: checks(5) } }).pct).toBe(38)
  })
  it('with checks past a need\'s number, an extra need, and several checks of one practice', () => {
    const state = {
      canvas: { ...canvas, information: 'survival' },
      practicesDB: [...practicesDB, { id: 'information-a', need_id: 'information', label: 'information a' }],
      checkins: { [TODAY]: [ck('rest', 'a'), ck('rest', 'b'), ck('rest', 'c'), ck('rest', 'd'), ck('information'), ck('beauty', 'a'), ck('beauty', 'a'), ck('play', 'a')] },
    }
    // counting "needs that had something" would say 4 of 10: 40%
    expect(same(state)).toMatchObject({ done: 3, total: 13, pct: 23 })
  })
  it('with a practice archived today after it was checked, and a check with no practice left', () => {
    const db = practicesDB.map(p => (p.id === 'beauty-b' ? { ...p, archived_at: new Date(2026, 11, 17, 9).toISOString() } : p))
    const state = { canvas, practicesDB: db, checkins: { [TODAY]: [ck('beauty', 'a'), ck('beauty', 'b'), { need_id: 'beauty', practice_id: 'gone', practice_text: 'gone' }] } }
    expect(same(state).done).toBe(1)
  })
  it('with nothing, with everything, and with empty places', () => {
    expect(same({ canvas, practicesDB, checkins: {} }).pct).toBe(0)
    expect(same({ canvas, practicesDB, checkins: { [TODAY]: checks(13) } }).pct).toBe(100)
    expect(same({ canvas: { beauty: 'exploration', rest: 'survival' }, practicesDB, checkins: { [TODAY]: [ck('beauty'), ck('rest')] } })).toMatchObject({ done: 2, total: 4 })
  })
})

describe('a need\'s day', () => {
  const ctx = ctxOf({
    [dec(14)]: [ck('beauty', 'a'), ck('beauty', 'b'), ck('beauty', 'c'), ck('rest')],
    [dec(15)]: [ck('beauty', 'a')],
    [dec(16)]: [ck('play', 'a')],
  })
  const r = buildRange('week', 0, thu)
  const grid = needGrid(ctx, r.keys)
  const row = id => grid.find(g => g?.need.id === id)
  it('met, part, none and future', () => {
    expect(row('beauty').cells.map(c => c.state)).toEqual(['met', 'part', 'none', 'none', 'future', 'future', 'future'])
    expect(row('beauty')).toMatchObject({ met: 1, part: 1, sofar: 4, target: 3 })
    expect(row('play').cells[2].state).toBe('part')
  })
  it('a need that asks for one check has no part', () => {
    expect(row('rest').cells.map(c => c.state).slice(0, 4)).toEqual(['met', 'none', 'none', 'none'])
    expect(row('rest').part).toBe(0)
  })
  it('the nine places in Today\'s order, an empty place null, an extra need left out', () => {
    expect(grid.map(g => g.need.id)).toEqual(['beauty', 'community', 'play', 'reflection', 'money', 'dwelling', 'movement', 'nutrition', 'rest'])
    const some = dataContext({ canvas: { play: 'appreciation', rest: 'survival', movement: 'survival', nutrition: 'survival', information: 'survival' }, practicesDB, checkins: {} }, TODAY)
    expect(needGrid(some, r.keys).map(g => g?.need.id || null)).toEqual([null, 'play', null, null, null, null, 'movement', 'nutrition', 'rest'])
  })
})

describe('a day\'s check-ins', () => {
  const by = moodsByDay([
    mood(dec(14), 'bad', 'morning', 'small'),
    mood(dec(14), 'good', 'evening', 'calm'),
    mood(dec(14), 'fine', 'midday'), // an older row: 'fine' is read as mid
    mood(dec(14), 'good', 'midday'),
    mood(dec(15), 'mid', 'morning', 'steady'),
    { date_key: dec(15), mood: 'unknown' },
  ])
  it('sorted good, then fine, then bad', () => {
    expect(dayCheckins(by, dec(14)).map(c => c.band)).toEqual(['good', 'good', 'mid', 'bad'])
    expect(dayCheckins(by, dec(14)).map(c => c.word)).toEqual(['good', 'calm', 'fine', 'small'])
  })
  it('a row with no known mood is left out; a day with none is empty', () => {
    expect(dayCheckins(by, dec(15))).toHaveLength(1)
    expect(dayCheckins(by, dec(16))).toEqual([])
  })
})

describe('a period\'s totals', () => {
  it('practices as a percent of what the elapsed days asked for; good check-ins as a count, a total and a percent', () => {
    const r = buildRange('week', 0, thu)
    const ctx = ctxOf({ [dec(14)]: checks(13), [dec(15)]: checks(4), [dec(19)]: checks(13) })
    const by = moodsByDay([mood(dec(14), 'good'), mood(dec(14), 'good', 'evening'), mood(dec(15), 'mid'), mood(dec(16), 'bad'), mood(dec(19), 'good')])
    // four days so far ask for 52; saturday is still to come
    expect(periodTotals(ctx, by, r.keys)).toEqual({ done: 17, asked: 52, pct: 33, good: 2, all: 4, goodPct: 50 })
    expect(periodTotals(ctx, by, r.elapsed)).toEqual(periodTotals(ctx, by, r.keys))
  })
})

describe('the comparison', () => {
  const r = buildRange('week', 0, thu) // mon to thu so far: four days
  it('counts days met, like days against like days', () => {
    const checkins = {}
    const add = (dk, ...cs) => { (checkins[dk] ||= []).push(...cs) }
    // this week: rest met 4, beauty met 1 (and partway twice)
    for (const dk of r.elapsed) add(dk, ck('rest'))
    add(r.elapsed[0], ck('beauty', 'a'), ck('beauty', 'b'), ck('beauty', 'c'))
    add(r.elapsed[1], ck('beauty', 'a'))
    add(r.elapsed[2], ck('beauty', 'a'), ck('beauty', 'b'))
    // last week, the same four days: rest 1, beauty met 3; friday is not compared
    add(r.prevKeys[0], ck('rest'))
    for (const dk of r.prevKeys.slice(0, 3)) add(dk, ck('beauty', 'a'), ck('beauty', 'b'), ck('beauty', 'c'))
    add(r.prevKeys[4], ck('money'))
    const m = movers(ctxOf(checkins), r)
    expect(m.map(x => `${x.need.id} ${x.was}→${x.now}`)).toEqual(['rest 1→4', 'beauty 3→1'])
    expect(m[0].days).toBe(4)
  })
  it('five at most, the biggest gain first and the biggest drop last; no row for no move', () => {
    const checkins = {}
    const add = (dk, c) => { (checkins[dk] ||= []).push(c) }
    const now = { rest: 4, money: 3, movement: 2, nutrition: 0, dwelling: 0, reflection: 1 }
    const was = { rest: 0, money: 1, movement: 1, nutrition: 3, dwelling: 4, reflection: 1 }
    for (const [need, n] of Object.entries(now)) for (const dk of r.elapsed.slice(0, n)) add(dk, ck(need))
    for (const [need, n] of Object.entries(was)) for (const dk of r.prevKeys.slice(0, n)) add(dk, ck(need))
    const m = movers(ctxOf(checkins), r)
    expect(m.map(x => [x.need.id, x.delta])).toEqual([['rest', 4], ['money', 2], ['movement', 1], ['nutrition', -3], ['dwelling', -4]])
    expect(movers(ctxOf({}), r)).toEqual([])
  })
  it('the two numbers, and nothing to compare with when the period before is empty', () => {
    const ctx = ctxOf({ [dec(14)]: checks(13), [dec(7)]: checks(4), [dec(12)]: checks(13) })
    const by = moodsByDay([mood(dec(14), 'good'), mood(dec(15), 'mid'), mood(dec(8), 'good')])
    const c = compare(ctx, by, r)
    expect(c.days).toBe(4)
    expect([c.now.pct, c.now.goodPct]).toEqual([25, 50])
    // only the first four days of last week count: saturday's 13 do not
    expect([c.before.pct, c.before.goodPct]).toEqual([8, 100])
    expect(compare(ctxOf({ [dec(14)]: checks(3) }), moodsByDay([]), r).before).toBeNull()
  })
})

/* Phase 39e: the days before the person started are not days they missed. */
describe('the days before the person started', () => {
  const every = (from, to, n = 13) => Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [dec(from + i), checks(n)]))
  const states = (ctx, keys, need = 'rest') => needGrid(ctx, keys).find(x => x?.need.id === need).cells.map(c => ({ before: 'b', future: 'f', met: 'x', part: 'o', none: '.' })[c.state]).join('')

  it('the start is the first day with a practice checked or a mood check-in, whichever is earlier', () => {
    expect(startDay({ [dec(9)]: [ck('rest')], [dec(11)]: [ck('rest')] }, [mood(dec(10), 'good')])).toBe(dec(9))
    expect(startDay({ [dec(9)]: [ck('rest')] }, [mood(dec(5), 'mid'), mood(dec(12), 'good')])).toBe(dec(5))
    expect(startDay({ [dec(2)]: [] }, [])).toBeNull()
    expect(ctxOf({ [dec(9)]: [ck('rest')] }, { moods: [mood(dec(5), 'mid')] }).start).toBe(dec(5))
    // someone with nothing yet starts today, and nobody starts later than today
    expect(ctxOf({}).start).toBe(TODAY)
    expect(ctxOf({ [dec(25)]: [ck('rest')] }).start).toBe(TODAY)
  })

  it('a start mid month: the earlier days are "before", and no count takes them in', () => {
    const month = buildRange('month', 0, thu)
    const ctx = ctxOf(every(9, 17))
    expect(dayCount(ctx, dec(8))).toMatchObject({ before: true, future: false, done: 0 })
    expect(dayCount(ctx, dec(8)).needs.every(n => n.state === 'before')).toBe(true)
    expect(dayCount(ctx, dec(9))).toMatchObject({ before: false, done: 13 })
    expect(ownDays(ctx, month.keys)).toEqual(Array.from({ length: 9 }, (_, i) => dec(9 + i)))
    // nine days, all of them full: 100%, not 9 days out of 17
    expect(periodTotals(ctx, moodsByDay([]), month.keys)).toMatchObject({ done: 117, asked: 117, pct: 100 })
    expect(states(ctx, month.keys)).toBe(`${'b'.repeat(8)}${'x'.repeat(9)}${'f'.repeat(14)}`)
    expect(needGrid(ctx, month.keys).find(x => x.need.id === 'rest')).toMatchObject({ met: 9, part: 0, sofar: 9 })
    // a day of theirs with nothing is still "not that day"
    const gap = ctxOf({ [dec(9)]: checks(13), [dec(12)]: checks(13) })
    expect(states(gap, month.keys).slice(0, 17)).toBe('bbbbbbbbx..x.....')
  })

  it('a start mid week', () => {
    const week = buildRange('week', 1, thu) // dec 7 to 13
    const ctx = ctxOf(every(9, 17, 4))
    expect(ownDays(ctx, week.keys)).toEqual([dec(9), dec(10), dec(11), dec(12), dec(13)])
    expect(states(ctx, week.keys)).toBe('bb.....')
    expect(states(ctx, week.keys, 'beauty')).toBe('bbxxxxx')
    expect(periodTotals(ctx, moodsByDay([]), week.keys)).toMatchObject({ done: 20, asked: 65 })
    expect(latestDayWithAnything(ctx, moodsByDay([]), week)).toBe(dec(13))
  })

  it('a start on the first day of a period: nothing is "before", and there is nothing fair to compare with', () => {
    const week = buildRange('week', 0, thu) // dec 14 to 17 so far
    const ctx = ctxOf(every(14, 17))
    expect(states(ctx, week.keys)).toBe('xxxxfff')
    expect(compare(ctx, moodsByDay([]), week)).toMatchObject({ before: null, now: { pct: 100 } })
    expect(movers(ctx, week)).toEqual([])
    const month = buildRange('month', 0, thu)
    const first = ctxOf(every(1, 17))
    expect(states(first, month.keys).slice(0, 17)).toBe('x'.repeat(17))
    expect(compare(first, moodsByDay([]), month).before).toBeNull()
  })

  it('a start today', () => {
    const month = buildRange('month', 0, thu)
    const ctx = ctxOf({ [TODAY]: checks(4) }, { moods: [mood(TODAY, 'good')] })
    const by = moodsByDay([mood(TODAY, 'good')])
    expect(ownDays(ctx, month.keys)).toEqual([TODAY])
    expect(periodTotals(ctx, by, month.keys)).toEqual({ done: 4, asked: 13, pct: 31, good: 1, all: 1, goodPct: 100 })
    expect(states(ctx, month.keys)).toBe(`${'b'.repeat(16)}.${'f'.repeat(14)}`)
    expect(latestDayWithAnything(ctx, by, month)).toBe(TODAY)
    expect(compare(ctx, by, month).before).toBeNull()
  })

  it('a period before that is only partly theirs is not compared; one that is wholly theirs is', () => {
    const week = buildRange('week', 0, thu)
    const month = buildRange('month', 0, thu)
    // started Wednesday the 9th: last week began on Monday the 7th
    const part = { ...every(9, 13, 13), [dec(14)]: [ck('rest')] }
    expect(compare(ctxOf(part), moodsByDay([]), week).before).toBeNull()
    expect(movers(ctxOf(part), week)).toEqual([])
    // started on that Monday: the same days are compared
    const whole = { ...part, [dec(7)]: [ck('money')] }
    expect(compare(ctxOf(whole), moodsByDay([]), week).before).not.toBeNull()
    expect(movers(ctxOf(whole), week).length).toBeGreaterThan(0)
    // a month: started November 20 against started November 1
    const late = { [nov(20)]: checks(13), [dec(2)]: checks(13) }
    expect(compare(ctxOf(late), moodsByDay([]), month).before).toBeNull()
    expect(movers(ctxOf(late), month)).toEqual([])
    const early = { ...late, [nov(1)]: checks(13) }
    expect(compare(ctxOf(early), moodsByDay([]), month).before).not.toBeNull()
    // a mood alone is a start too
    expect(compare(ctxOf(late, { moods: [mood(nov(1), 'good')] }), moodsByDay([mood(nov(1), 'good')]), month).before).not.toBeNull()
  })

  it('an opened need: the earlier days are blank on its strip and on each practice\'s', () => {
    const d = needDetail(ctxOf(every(9, 17)), buildRange('month', 0, thu), 'rest')
    expect(d.row.cells.slice(0, 9).map(c => c.state)).toEqual([...Array(8).fill('before'), 'met'])
    expect(d.practices[0].cells.map(c => (c.off ? '_' : c.on ? 'x' : '.')).join('')).toBe(`${'_'.repeat(8)}${'x'.repeat(9)}${'_'.repeat(14)}`)
    expect(d.line).toBe('met on 9 days. one practice meets it.')
  })

  it('"most met" says the days the person has had when that is fewer than 31', () => {
    const checkins = {}
    for (let d = 2; d <= 17; d++) checkins[dec(d)] = [...(d <= 13 ? [ck('movement')] : []), ...(d <= 6 ? [ck('rest')] : [])]
    checkins[dec(17)] = [ck('beauty')]
    const c = nineCounts(ctxOf(checkins)).find(x => x.id === 'obs-most-met')
    expect(c.rest).toBe('was met on 12 of your 16 days, the most of your nine.')
    expect(c.basis).toBe('days met, counted over your 16 days')
  })
})

describe('the fuller-days line', () => {
  it('60% of the total, rounded up: 8 of 13; none under 4', () => {
    expect(fullLine(13)).toBe(8)
    expect(fullLine(10)).toBe(6)
    expect(fullLine(4)).toBe(3)
    expect(fullLine(3)).toBeNull()
    expect(fullLine(0)).toBeNull()
  })
  it('splits the check-ins by the day they fell on; a day with no check-in is on neither side', () => {
    const ctx = ctxOf({ [nov(1)]: checks(8), [nov(2)]: checks(7), [nov(3)]: checks(13) })
    const by = moodsByDay([mood(nov(1), 'good'), mood(nov(1), 'mid', 'evening'), mood(nov(2), 'bad')])
    const s = fullerSplit(ctx, by, buildRange('month', 1, thu).keys)
    expect(s.full).toBe(8)
    expect(s.hi).toEqual({ days: 1, good: 1, all: 2, pct: 50 })
    expect(s.lo).toEqual({ days: 1, good: 0, all: 1, pct: 0 })
  })
})

describe('the month\'s headline', () => {
  const r = buildRange('month', 1, thu) // november, finished
  // hi fuller days and lo lighter days, each with three check-ins, a share of them good
  function month(hiDays, loDays, hiGood, loGood) {
    const checkins = {}
    const moods = []
    let d = 1
    const day = (n, good) => {
      const dk = nov(d++)
      checkins[dk] = checks(n)
      ;['morning', 'midday', 'evening'].forEach((slot, i) => moods.push(mood(dk, i < good ? 'good' : 'mid', slot)))
    }
    for (let i = 0; i < hiDays; i++) day(9, hiGood(i))
    for (let i = 0; i < loDays; i++) day(3, loGood(i))
    return [ctxOf(checkins), moodsByDay(moods)]
  }
  it('no check-ins at all', () => {
    expect(monthHeadline(ctxOf({ [nov(3)]: checks(9) }), moodsByDay([]), r)).toEqual({ text: NO_CHECKINS, footnote: null, split: null })
  })
  it('fewer than 8 days with a check-in on either side: the count, and no two percents', () => {
    const h = monthHeadline(...month(SPLIT_MIN_DAYS - 1, 12, () => 3, () => 0), r)
    expect(h).toEqual({ text: '21 of 57 check-ins were good.', footnote: null, split: null })
  })
  it('fewer than 10 check-ins on either side: the count', () => {
    // nine fuller days with one check-in each
    const checkins = {}
    const moods = []
    for (let d = 1; d <= 9; d++) { checkins[nov(d)] = checks(9); moods.push(mood(nov(d), 'good')) }
    for (let d = 10; d <= 20; d++) { checkins[nov(d)] = checks(2); moods.push(mood(nov(d), 'mid'), mood(nov(d), 'mid', 'evening')) }
    expect(monthHeadline(ctxOf(checkins), moodsByDay(moods), r)).toEqual({ text: '9 of 31 check-ins were good.', footnote: null, split: null })
  })
  it('a clear split: fuller days', () => {
    const h = monthHeadline(...month(12, 12, () => 3, () => 0), r)
    expect(h.text).toBe('your fuller days felt good more often.')
    expect(h.footnote).toBe(NOTE)
    expect([h.split.full, h.split.hi.pct, h.split.lo.pct]).toEqual([8, 100, 0])
    expect(h.p).toBeLessThan(0.05)
  })
  it('a clear split the other way: lighter days', () => {
    const h = monthHeadline(...month(12, 12, () => 0, () => 3), r)
    expect(h.text).toBe('your lighter days felt good more often.')
    expect(h.footnote).toBe(NOTE)
  })
  it('not clear, and less than 10 points apart: about the same', () => {
    const h = monthHeadline(...month(12, 12, i => (i % 2 ? 2 : 1), i => (i % 2 ? 1 : 2)), r)
    expect(h.text).toBe('fuller or lighter, your days felt about the same.')
    expect(h.footnote).toBe('no clear pattern in november.')
    expect(h.split.hi.pct).toBe(50)
  })
  it('not clear, and 10 points or more apart: no clear pattern, no footnote', () => {
    // 20 of 36 against 15 of 36: 56% and 42%
    const h = monthHeadline(...month(12, 12, i => (i < 8 ? 2 : 1), i => (i < 3 ? 2 : 1)), r)
    expect([h.split.hi.pct, h.split.lo.pct]).toEqual([56, 42])
    expect(h.p).toBeGreaterThan(0.05)
    expect(h).toMatchObject({ text: 'no clear pattern in november.', footnote: null })
  })
  it('with fewer than 4 checks a day asked for, there is no line and no two percents', () => {
    const moods = []
    for (let d = 1; d <= 25; d++) moods.push(mood(nov(d), 'good'), mood(nov(d), 'mid', 'evening'))
    const ctx = dataContext({ canvas: { rest: 'survival', movement: 'survival' }, practicesDB, checkins: {}, moods }, TODAY)
    expect(monthHeadline(ctx, moodsByDay(moods), r)).toEqual({ text: '25 of 50 check-ins were good.', footnote: null, split: null })
  })
  it('never says a practice did anything to a mood', () => {
    const lines = [
      monthHeadline(...month(12, 12, () => 3, () => 0), r),
      monthHeadline(...month(12, 12, () => 0, () => 3), r),
      monthHeadline(...month(12, 12, i => (i % 2 ? 2 : 1), i => (i % 2 ? 1 : 2)), r),
      monthHeadline(...month(12, 12, i => (i < 8 ? 2 : 1), i => (i < 3 ? 2 : 1)), r),
    ].flatMap(h => [h.text, h.footnote]).filter(Boolean)
    expect(lines.length).toBeGreaterThan(5)
    for (const l of lines) {
      expect(l).toBe(l.toLowerCase())
      expect(l).not.toMatch(/\b(impact|helps?|because|boosts?|should|try|improve|makes?)\b/)
    }
  })
})

describe('the week\'s headline', () => {
  const moods = [mood(dec(7), 'good'), mood(dec(8), 'good'), mood(dec(9), 'mid'), mood(dec(14), 'good'), mood(dec(15), 'bad')]
  const by = moodsByDay(moods)
  it('a finished week counts its check-ins, and never claims a pattern', () => {
    const h = weekHeadline(ctxOf({}, { moods }), by, buildRange('week', 1, thu))
    expect(h).toEqual({ text: '2 of 3 check-ins were good.', footnote: null, split: null })
  })
  it('the current week says how far in it is', () => {
    const at = d => weekHeadline(dataContext({ canvas, practicesDB, checkins: {}, moods }, dec(d)), by, buildRange('week', 0, new Date(2026, 11, d, 10))).text
    expect([14, 15, 16, 17, 18, 19].map(at)).toEqual(['one day in.', 'two days in.', 'three days in.', 'four days in.', 'five days in.', 'six days in.'])
    // and on Sunday, the check-ins line
    expect(at(20)).toBe('1 of 2 check-ins were good.')
  })
  it('a finished week with no check-ins', () => {
    expect(weekHeadline(ctxOf({}), by, buildRange('week', 4, thu)).text).toBe(NO_CHECKINS)
  })
})

describe('the days', () => {
  const checkins = { [dec(3)]: [ck('rest')], [dec(15)]: checks(9), [dec(16)]: [] }
  const ctx = ctxOf(checkins)
  const by = moodsByDay([mood(dec(15), 'good', 'evening', 'confident'), mood(dec(15), 'good', 'morning', 'calm'), mood(dec(15), 'mid', 'midday'), mood(dec(16), 'bad')])
  it('days kept, and the first of them', () => {
    expect(checkedDays(checkins)).toBe(2)
    expect(firstCheckedDay(checkins)).toBe(dec(3))
    expect(firstCheckedDay({})).toBeNull()
  })
  it('the chart starts on the latest day that has anything', () => {
    expect(latestDayWithAnything(ctx, by, buildRange('week', 0, thu))).toBe(dec(16))
    expect(latestDayWithAnything(ctx, moodsByDay([]), buildRange('week', 0, thu))).toBe(dec(15))
    // nothing in the period: the latest day so far
    expect(latestDayWithAnything(ctx, by, buildRange('week', 1, thu))).toBe(dec(13))
  })
  it('what the chart says for a day', () => {
    expect(daySpoken(ctx, by, dec(15))).toBe('tuesday, december 15, 9 of 13 practices, check-ins good, good, fine')
    expect(daySpoken(ctx, by, dec(14))).toBe('monday, december 14, 0 of 13 practices, no check-ins')
  })
  it('the chosen day\'s row: the feeling word, or the mood where none was picked, in the day\'s order', () => {
    expect(dayRow(ctx, by, dec(15))).toEqual({ title: 'tuesday, dec 15', line: '9 of 13. calm, fine, confident.' })
    expect(dayRow(ctx, by, dec(14)).line).toBe('0 of 13. no check-ins.')
    expect(dayRow(ctx, by, TODAY).title).toBe('thursday, dec 17, so far')
  })
})

describe('an opened need', () => {
  const archived = practicesDB.map(p => (p.id === 'community-c' ? { ...p, archived_at: new Date(2026, 11, 16, 9).toISOString() } : p))
  const ctx = dataContext({
    canvas, practicesDB: archived,
    checkins: {
      [dec(14)]: [ck('community', 'a'), ck('community', 'b'), ck('rest')],
      [dec(15)]: [ck('community', 'a'), ck('community', 'c')],
      [dec(16)]: [ck('community', 'a')],
      [dec(8)]: [ck('community', 'b')],
    },
  }, TODAY)
  const r = buildRange('week', 0, thu)
  it('how many days it was met and partway, with its own number', () => {
    expect(needDetail(ctx, r, 'community').line).toBe('met on 2 days, partway on 1. two practices meet it.')
    expect(needDetail(ctx, r, 'beauty').line).toBe('met on 0 days, partway on 0. three practices meet it.')
  })
  it('a need that asks for one leaves out the partway part', () => {
    expect(needDetail(ctx, r, 'rest').line).toBe('met on 1 day. one practice meets it.')
  })
  it('one row per practice checked in the period, most days first, on the same days as the need', () => {
    const d = needDetail(ctx, r, 'community')
    // "community c" was archived on the 16th and still shows for the 15th; last week's check is not here
    expect(d.practices.map(p => [p.label, p.days])).toEqual([['community a', 3], ['community b', 1], ['community c', 1]])
    expect(d.practices[0].cells.map(c => (c.off ? 'f' : c.on ? 'x' : '.')).join('')).toBe('xxx.fff')
    expect(d.practices[2].cells.map(c => (c.off ? 'f' : c.on ? 'x' : '.')).join('')).toBe('.x..fff')
    expect(d.practices[0].cells).toHaveLength(d.row.cells.length)
    expect([d.from, d.to]).toEqual(['dec 14', 'dec 20'])
  })
  it('nothing checked: no rows; a need with no place: nothing', () => {
    expect(needDetail(ctx, r, 'money').practices).toEqual([])
    expect(needDetail(ctx, r, 'information')).toBeNull()
  })
})

describe('an opened day', () => {
  const ctx = ctxOf({ [dec(15)]: [ck('beauty', 'a'), ck('rest', 'a'), ck('rest', 'b'), ck('beauty', 'a')] })
  const by = moodsByDay([mood(dec(15), 'bad', 'evening', 'small'), mood(dec(15), 'good', 'morning', 'calm'), mood(dec(15), 'mid', 'midday')])
  it('the date, the count, each need that had something, and the check-ins in the day\'s order', () => {
    const d = dayDetail(ctx, by, dec(15))
    expect(d.title).toBe('tuesday, december 15')
    expect(d.line).toBe('2 of 13 practices')
    expect(d.needs.map(n => [n.need.id, n.practices])).toEqual([['beauty', ['beauty a']], ['rest', ['rest a', 'rest b']]])
    expect(d.checkins.map(c => `${c.slot} ${c.word} ${c.band}`)).toEqual(['morning calm good', 'midday fine mid', 'evening small bad'])
  })
  it('a day with nothing', () => {
    expect(dayDetail(ctx, by, dec(16))).toMatchObject({ line: '0 of 13 practices', needs: [], checkins: [] })
    // a day before the person began asked for nothing, and says no count
    expect(dayDetail(ctx, by, dec(14))).toMatchObject({ line: '', needs: [], checkins: [] })
  })
})

describe('by feeling', () => {
  // n days back from today; each day: which practices, and the feeling logged
  const back = i => { const d = new Date(2026, 11, 17 - i, 12); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
  function world(days) {
    const checkins = {}
    const moods = []
    days.forEach((d, i) => {
      const dk = back(i + 1)
      checkins[dk] = d.did.map(([need, l]) => ck(need, l))
      if (d.feeling) moods.push(mood(dk, d.band || 'good', 'morning', d.feeling))
      if (d.also) moods.push(mood(dk, 'good', 'evening', d.also))
    })
    return [ctxOf(checkins, { moods }), moodsByDay(moods)]
  }
  const A = ['beauty', 'a'], B = ['rest', 'a'], C = ['money', 'a']
  // 10 curious days: A on 9, B on 5. 20 steady days: A on 4, B on 9, C on 3.
  const base = [
    ...Array.from({ length: 10 }, (_, i) => ({ feeling: 'curious', did: [...(i < 9 ? [A] : []), ...(i < 5 ? [B] : [])] })),
    ...Array.from({ length: 20 }, (_, i) => ({ feeling: 'steady', band: 'mid', did: [...(i < 4 ? [A] : []), ...(i < 9 ? [B] : []), ...(i < 3 ? [C] : [])] })),
  ]
  it('a feeling day has at least one check-in of that feeling; the others are the other days with any feeling', () => {
    const [ctx, by] = world([...base, { did: [A] }, { feeling: null, did: [A] }])
    const r = byFeeling(ctx, by, 'curious')
    expect([r.n, r.others]).toEqual([10, 20])
    const days = feelingDays(by)
    expect(days.any.size).toBe(30)
    expect(days.since).toBe(back(30))
  })
  it('shows a practice only when its share is 15 points higher, with both counts and percents', () => {
    const [ctx, by] = world(base)
    const r = byFeeling(ctx, by, 'curious')
    expect(r.state).toBe('ok')
    // A: 90% against 20%. B: 50% against 45%, not shown. C: never on a curious day.
    expect(r.rows.map(x => x.label)).toEqual(['beauty a'])
    expect(r.rows[0]).toMatchObject({ on: 9, n: 10, off: 4, others: 20, pctOn: 90, pctOff: 20 })
    expect(r.compared).toBe(3)
  })
  it('"clear so far" under 0.05 divided by the practices compared; otherwise "could be chance"', () => {
    const [ctx, by] = world(base)
    const row = byFeeling(ctx, by, 'curious').rows[0]
    expect(row.p).toBeLessThan(0.05 / 3)
    expect(row.clear).toBe(true)
    // 5 of 8 against 4 of 10: 23 points apart, and far from clear
    const [ctx2, by2] = world([
      ...Array.from({ length: 8 }, (_, i) => ({ feeling: 'calm', did: i < 5 ? [A] : [] })),
      ...Array.from({ length: 10 }, (_, i) => ({ feeling: 'flat', band: 'mid', did: i < 4 ? [A] : [B] })),
    ])
    const loose = byFeeling(ctx2, by2, 'calm').rows[0]
    expect([loose.pctOn, loose.pctOff, loose.clear]).toEqual([63, 40, false])
  })
  it('orders by how unlikely, the least likely first, three at most', () => {
    const D = ['play', 'a'], E = ['dwelling', 'a']
    const [ctx, by] = world([
      ...Array.from({ length: 12 }, (_, i) => ({ feeling: 'curious', did: [A, ...(i < 9 ? [B] : []), ...(i < 7 ? [C] : []), ...(i < 6 ? [D] : []), E] })),
      ...Array.from({ length: 12 }, (_, i) => ({ feeling: 'steady', band: 'mid', did: [...(i < 2 ? [B] : []), ...(i < 3 ? [C] : []), ...(i < 4 ? [D] : []), E] })),
    ])
    const r = byFeeling(ctx, by, 'curious')
    expect(r.rows.map(x => x.label)).toEqual(['beauty a', 'rest a', 'money a'])
    expect(r.rows[0].p).toBeLessThan(r.rows[1].p)
    expect(r.compared).toBe(5)
  })
  it('needs 8 days on each side, and says which side is short', () => {
    const [ctx, by] = world(base.slice(3))
    expect(byFeeling(ctx, by, 'curious')).toMatchObject({ state: 'short', short: 'feeling', n: 7, rows: [] })
    const [ctx2, by2] = world([...base.slice(0, 10), ...base.slice(10, 17)])
    expect(byFeeling(ctx2, by2, 'curious')).toMatchObject({ state: 'short', short: 'other', others: 7 })
    expect(byFeeling(ctx, by, 'creative')).toMatchObject({ state: 'short', n: 0 })
  })
  it('enough days and nothing qualifies', () => {
    const [ctx, by] = world(base)
    // steady: B 45% against 50%, C 15% against 0%: exactly 15 points, shown; so ask about one where nothing is
    const flat = world([
      ...Array.from({ length: 9 }, () => ({ feeling: 'calm', did: [A] })),
      ...Array.from({ length: 9 }, () => ({ feeling: 'flat', band: 'mid', did: [A] })),
    ])
    expect(byFeeling(...flat, 'calm')).toMatchObject({ state: 'none', rows: [], n: 9 })
    expect(byFeeling(ctx, by, 'steady').rows.map(x => [x.label, x.pctOn, x.pctOff])).toEqual([['money a', 15, 0]])
  })
  it('opens on the good feeling with the most days that has something to show', () => {
    // calm has the most days and nothing to show; curious has something
    const [ctx, by] = world([
      ...Array.from({ length: 14 }, () => ({ feeling: 'calm', did: [B] })),
      ...Array.from({ length: 10 }, () => ({ feeling: 'curious', did: [A, B] })),
      ...Array.from({ length: 6 }, () => ({ feeling: 'steady', band: 'mid', did: [B] })),
    ])
    const good = ['calm', 'curious', 'creative', 'confident']
    expect(openingFeeling(ctx, by, good)).toBe('curious')
    // nothing to show anywhere: the one with the most days
    expect(openingFeeling(ctx, by, ['steady', 'flat', 'restless', 'braced'])).toBe('steady')
    expect(openingFeeling(ctxOf({}), moodsByDay([]), good)).toBe('calm')
  })
  it('a day with two feelings counts for both', () => {
    const [ctx, by] = world([
      ...Array.from({ length: 9 }, () => ({ feeling: 'calm', also: 'curious', did: [A] })),
      ...Array.from({ length: 9 }, () => ({ feeling: 'steady', band: 'mid', did: [] })),
    ])
    expect(byFeeling(ctx, by, 'calm').n).toBe(9)
    expect(byFeeling(ctx, by, 'curious')).toMatchObject({ n: 9, others: 9 })
  })
})

describe('noticed', () => {
  const back = i => { const d = new Date(2026, 11, 17 - i, 12); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
  it('the need met on the most of the last 31 days', () => {
    const checkins = {}
    for (let i = 0; i < 31; i++) checkins[back(i)] = [...(i < 28 ? [ck('movement')] : []), ...(i < 20 ? [ck('rest')] : []), ck('beauty')]
    const c = nineCounts(ctxOf(checkins)).find(x => x.id === 'obs-most-met')
    expect(c.stat).toBe('movement')
    expect(c.rest).toBe('was met on 28 of the last 31 days, the most of your nine.')
    expect(c.kind).toBe('obs')
  })
  it('not from a tie, and not from a handful of days', () => {
    const tie = {}
    for (let i = 0; i < 10; i++) tie[back(i)] = [ck('movement'), ck('rest')]
    expect(nineCounts(ctxOf(tie)).some(x => x.id === 'obs-most-met')).toBe(false)
    expect(nineCounts(ctxOf({ [back(1)]: [ck('rest')], [back(2)]: [ck('rest')] })).some(x => x.id === 'obs-most-met')).toBe(false)
  })
  it('says "your needs" when fewer than nine places are filled', () => {
    const checkins = {}
    for (let i = 0; i < 16; i++) checkins[back(i)] = [ck('rest')]
    const ctx = dataContext({ canvas: { rest: 'survival', movement: 'survival', beauty: 'exploration' }, practicesDB, checkins }, TODAY)
    // and here for 16 days, so it says 16, not 31
    expect(nineCounts(ctx)[0].rest).toBe('was met on 16 of your 16 days, the most of your needs.')
    // under 14 days nothing is said yet (phase 42)
    const short = Object.fromEntries(Object.entries(checkins).filter(([k]) => k >= back(11)))
    expect(nineCounts(dataContext({ canvas: { rest: 'survival', movement: 'survival', beauty: 'exploration' }, practicesDB, checkins: short }, TODAY))).toEqual([])
  })
  it('a need that came back: days in five weeks, after none in the five before', () => {
    const checkins = { [back(69)]: [ck('rest')] }
    for (const i of [3, 12, 30]) checkins[back(i)] = [ck('play')]
    for (let i = 0; i < 70; i += 2) (checkins[back(i)] ||= []).push(ck('movement'))
    const c = nineCounts(ctxOf(checkins)).find(x => x.id === 'obs-came-back')
    expect(c.stat).toBe('play')
    expect(c.rest).toBe('came back. 3 days in five weeks, after none in the five before.')
  })
  it('not when it was there before, not from two days, and not when the person was not here ten weeks ago', () => {
    const three = { [back(3)]: [ck('play')], [back(12)]: [ck('play')], [back(30)]: [ck('play')] }
    const has = checkins => nineCounts(ctxOf(checkins)).some(x => x.id === 'obs-came-back')
    expect(has({ ...three, [back(69)]: [ck('rest')], [back(40)]: [ck('play')] })).toBe(false)
    expect(has({ [back(69)]: [ck('rest')], [back(3)]: [ck('play')], [back(12)]: [ck('play')] })).toBe(false)
    expect(has(three)).toBe(false)
  })
  it('the cards: five at most, two findings at most, and never the longest run with no good check-in', () => {
    const f = n => ({ id: `finding-${n}`, kind: 'finding', stat: '80%', rest: 'r', basis: 'b' })
    const o = id => ({ id, kind: 'obs', stat: 's', rest: 'r' })
    const cards = noticedCards([f(1), f(2), f(3), o('obs-bad-rare'), o('obs-floor'), o('obs-most-met'), { id: 'obs-old', kind: 'obs', text: 'only text' }, o('obs-came-back'), o('obs-daypart')])
    expect(cards.map(c => c.id)).toEqual(['finding-1', 'finding-2', 'obs-bad-rare', 'obs-most-met', 'obs-came-back'])
    expect(noticedCards([])).toEqual([])
  })
})
