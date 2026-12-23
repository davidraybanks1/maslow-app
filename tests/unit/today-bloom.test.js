import { describe, it, expect } from 'vitest'
import { needsWithPractices, practicePercent, keptForToday, withOnToday, tileKind, tileText } from '../../src/lib/todayBloom'

const P = (id, need, extra = {}) => ({ id, need_id: need, label: id, archived_at: null, ...extra })
const state = {
  canvas: { movement: 'nourishment', reflection: 'appreciation', beauty: 'exploration' },
  practicesDB: [P('a', 'movement'), P('b', 'movement'), P('c', 'reflection'), P('d', 'beauty'), P('e', 'beauty', { archived_at: '2026-01-01' }), P('f', 'rest')],
}

describe('needsWithPractices', () => {
  it('lists canvas needs in mode order with their live practices only', () => {
    const g = needsWithPractices(state)
    expect(g.map(x => x.need.id)).toEqual(['beauty', 'reflection', 'movement'])
    expect(g.find(x => x.need.id === 'beauty').practices.map(p => p.id)).toEqual(['d'])
    expect(g.some(x => x.need.id === 'rest')).toBe(false)
  })
  it('falls back to the older label lists', () => {
    const g = needsWithPractices({ canvas: { movement: 'survival' }, practicesDB: [], practices: { movement: ['walk', 'stretch'] } })
    expect(g[0].practices.map(p => p.label)).toEqual(['walk', 'stretch'])
  })
})

describe('practicePercent', () => {
  const groups = needsWithPractices(state)
  it('counts each need up to its mode\'s number (beauty 3, reflection 2, movement 1)', () => {
    expect(practicePercent(groups, () => false)).toEqual({ done: 0, total: 6, pct: 0 })
    const done = new Set(['a', 'b', 'd'])
    // movement: 2 checked, 1 counts; beauty: 1 of 3
    expect(practicePercent(groups, (n, p) => done.has(p.id))).toEqual({ done: 2, total: 6, pct: 33 })
  })
  it('is 0 with nothing to do', () => {
    expect(practicePercent([], () => true)).toEqual({ done: 0, total: 0, pct: 0 })
  })
})

describe('kept for today', () => {
  const rows = [
    { id: 'j1', kind: 'entry', on_today: true, created_at: '2026-12-01T09:00:00Z', entry: 'one' },
    { id: 'j2', kind: 'photo', on_today: false, created_at: '2026-12-03T09:00:00Z', entry: 'two' },
    { id: 'j3', kind: 'quote', on_today: true, created_at: '2026-12-02T09:00:00Z', entry: 'three' },
  ]
  const deck = [{ id: 'n1', text: 'Take up space.' }, { id: 'n2', text: '  ' }]
  it('lists the blooms on today newest first, of any date; the old notes to self are not on it', () => {
    expect(keptForToday(rows, deck).map(x => x.id)).toEqual(['j3', 'j1'])
  })
  it('leaves out the ids it is told to (the day’s anchors)', () => {
    expect(keptForToday(rows, null, { without: new Set(['j3']) }).map(x => x.id)).toEqual(['j1'])
  })
  it('a plain written line on today is not a bloom, and is not on the wall', () => {
    const line = { id: 'p1', kind: null, on_today: true, created_at: '2026-12-04T09:00:00Z', entry: 'a line' }
    expect(keptForToday([...rows, line], []).map(x => x.id)).toEqual(['j3', 'j1'])
    // a need's focus lists everything it is given, lines too
    expect(keptForToday([line], [], { onlyToday: false }).map(x => x.id)).toEqual(['p1'])
  })
  it('a need\'s feed lists everything given, kept for today or not', () => {
    expect(keptForToday(rows, [], { onlyToday: false }).map(x => x.id)).toEqual(['j2', 'j3', 'j1'])
    expect(keptForToday(rows, deck, { onlyToday: false }).map(x => x.id)).toEqual(['j2', 'j3', 'j1'])
  })
  it('tapping the dot takes a row off today, and back on', () => {
    const off = withOnToday(rows, 'j3', false)
    expect(keptForToday(off, []).map(x => x.id)).toEqual(['j1'])
    expect(off.find(r => r.id === 'j3').on_today).toBe(false)
    expect(rows.find(r => r.id === 'j3').on_today).toBe(true) // the original is untouched
    expect(keptForToday(withOnToday(off, 'j2', true), []).map(x => x.id)).toEqual(['j2', 'j1'])
  })
})

describe('tiles', () => {
  it('reads the kind of a row', () => {
    expect(tileKind({ kind: 'screenshot' })).toBe('photo')
    expect(tileKind({ kind: 'link' })).toBe('link')
    expect(tileKind({ kind: 'quote', entry: 'x' })).toBe('quote')
    expect(tileKind({ image_url: 'u', entry: '' })).toBe('photo')
    expect(tileKind({ image_url: 'u', entry: 'words' })).toBe('entry')
    expect(tileKind({ entry: 'words' })).toBe('entry')
  })
  it('shows a link by its line, a quote by its words', () => {
    expect(tileText({ kind: 'link', link_title: 'mine', link_url: 'https://x' })).toBe('mine')
    expect(tileText({ kind: 'link', link_url: 'https://x' })).toBe('https://x')
    expect(tileText({ kind: 'quote', entry: '', quoted_text: 'q' })).toBe('q')
  })
})
