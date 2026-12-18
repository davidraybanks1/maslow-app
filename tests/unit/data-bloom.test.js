import { describe, it, expect } from 'vitest'
import { buildRange, needGrid, dayFeelings, movers, leanNote, LEAN_MIN } from '../../src/lib/dataBloom'

const canvas = { movement: 'nourishment', rest: 'nourishment', money: 'survival', reflection: 'exploration' }
const thu = new Date(2026, 11, 17, 10) // Thursday, December 17

describe('range', () => {
  it('a week runs Monday to Sunday, the days so far end today', () => {
    const r = buildRange('week', 0, thu)
    expect(r.keys[0]).toBe('2026-12-14')
    expect(r.keys[6]).toBe('2026-12-20')
    expect(r.elapsed).toHaveLength(4)
    expect(r.prevKeys[0]).toBe('2026-12-07')
    expect(r.label).toBe('dec 14 – dec 20')
  })
  it('a month, and stepping back', () => {
    expect(buildRange('month', 0, thu).keys).toHaveLength(31)
    const nov = buildRange('month', 1, thu)
    expect(nov.label).toBe('november')
    expect(nov.keys).toHaveLength(30)
    expect(nov.elapsed).toHaveLength(30)
    expect(buildRange('month', 12, thu).label).toBe('december 2025')
  })
})

describe('the week grid', () => {
  const checkins = {
    '2026-12-14': [{ need_id: 'movement' }, { need_id: 'rest' }],
    '2026-12-15': [{ need_id: 'movement' }],
    '2026-12-17': [{ need_id: 'rest' }],
  }
  const r = buildRange('week', 0, thu)
  const grid = needGrid({ canvas, checkins, keys: r.keys, todayKey: r.todayKey })
  it('every need on the canvas, in canvas order', () => {
    expect(grid.map(g => g.need.id)).toEqual(['reflection', 'movement', 'rest', 'money'])
  })
  it('filled, hollow and still to come', () => {
    const mv = grid.find(g => g.need.id === 'movement')
    expect(mv.cells.map(c => c.state[0]).join('')).toBe('ddnnfff')
    expect([mv.done, mv.sofar]).toEqual([2, 4])
  })
  it('how each day felt: the last check-in\'s word', () => {
    const moods = [
      { date_key: '2026-12-14', prompt_time: 'evening', mood: 'mid', feeling: 'steady' },
      { date_key: '2026-12-14', prompt_time: 'morning', mood: 'bad', feeling: 'small' },
      { date_key: '2026-12-15', prompt_time: 'midday', mood: 'good' },
    ]
    expect(dayFeelings(moods, r.keys.slice(0, 3)).map(d => d.word)).toEqual(['steady', 'good', null])
  })
})

describe('what changed', () => {
  const r = buildRange('week', 0, thu)
  const on = (dks, need) => Object.fromEntries(dks.map(dk => [dk, [{ need_id: need }]]))
  it('compares like days with like days, biggest moves first', () => {
    const checkins = {}
    const add = (dk, need) => { (checkins[dk] ||= []).push({ need_id: need }) }
    // this week so far (mon-thu): rest 4, movement 3, money 1
    for (const dk of r.elapsed) add(dk, 'rest')
    for (const dk of r.elapsed.slice(0, 3)) add(dk, 'movement')
    add(r.elapsed[0], 'money')
    // last week, same four days: rest 1, movement 3, money 3; and friday (not compared): money
    add(r.prevKeys[0], 'rest')
    for (const dk of r.prevKeys.slice(0, 3)) { add(dk, 'movement'); add(dk, 'money') }
    add(r.prevKeys[4], 'money')
    const m = movers({ canvas, checkins, elapsed: r.elapsed, prevKeys: r.prevKeys })
    expect(m.map(x => `${x.need.id} ${x.was}→${x.now}`)).toEqual(['rest 1→4', 'money 3→1'])
    expect(on).toBeTypeOf('function')
  })
  it('three at most, nothing when nothing moved', () => {
    const checkins = {}
    for (const n of ['movement', 'rest', 'money', 'reflection']) checkins[r.elapsed[0]] = [...(checkins[r.elapsed[0]] || []), { need_id: n }]
    expect(movers({ canvas, checkins, elapsed: r.elapsed, prevKeys: r.prevKeys })).toHaveLength(3)
    expect(movers({ canvas, checkins: {}, elapsed: r.elapsed, prevKeys: r.prevKeys })).toEqual([])
  })
})

describe('leaning on one or two practices', () => {
  const practicesDB = ['a', 'b', 'c', 'd'].map(id => ({ id, need_id: 'movement', archived_at: null }))
  const checkins = (n, ids) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`2026-12-${String(17 - i).padStart(2, '0')}`, [{ need_id: 'movement', practice_id: ids[i % ids.length] }]]))
  it('notes a need whose check-ins all came from two of its four practices', () => {
    expect(leanNote({ canvas, practicesDB, checkins: checkins(LEAN_MIN, ['a', 'b']), todayKey: '2026-12-17' })).toMatchObject({ used: 2, of: 4, total: LEAN_MIN })
  })
  it('not from a small sample, not when three are used, not with fewer than three practices', () => {
    expect(leanNote({ canvas, practicesDB, checkins: checkins(LEAN_MIN - 1, ['a']), todayKey: '2026-12-17' })).toBeNull()
    expect(leanNote({ canvas, practicesDB, checkins: checkins(9, ['a', 'b', 'c']), todayKey: '2026-12-17' })).toBeNull()
    expect(leanNote({ canvas, practicesDB: practicesDB.slice(0, 2), checkins: checkins(9, ['a']), todayKey: '2026-12-17' })).toBeNull()
  })
})
