import { describe, it, expect } from 'vitest'
import { monthsOf, monthName, scrollDays, needsIn, dayLabel, scrollChanges, applyChanges } from '../../src/lib/scroll'

const rows = [
  { id: 'a', date_key: '2026-12-17', created_at: '2026-12-17T09:00:00Z', entry: 'a', lens: 'calm', need_id: 'movement' },
  { id: 'b', date_key: '2026-12-17', created_at: '2026-12-17T18:00:00Z', entry: 'b', lens: 'curious', need_id: null },
  { id: 'c', date_key: '2026-12-02', created_at: '2026-12-02T08:00:00Z', entry: 'c', lens: 'calm', need_id: 'rest' },
  { id: 'd', date_key: '2026-11-28', created_at: '2026-11-28T08:00:00Z', entry: 'd', lens: null, need_id: 'movement' },
  { id: 'e', date_key: '2025-12-31', created_at: '2025-12-31T08:00:00Z', entry: 'e' },
]

describe('the scroll', () => {
  it('knows its months, newest first, and names them', () => {
    expect(monthsOf(rows)).toEqual(['2026-12', '2026-11', '2025-12'])
    const now = new Date(2026, 11, 18)
    expect(monthName('2026-12', now)).toBe('december')
    expect(monthName('2025-12', now)).toBe('december 2025')
  })
  it('groups one month by day, newest day and newest row first', () => {
    const days = scrollDays(rows, { month: '2026-12' })
    expect(days.map(d => d.dateKey)).toEqual(['2026-12-17', '2026-12-02'])
    expect(days[0].rows.map(r => r.id)).toEqual(['b', 'a'])
  })
  it('filters by lens and by need', () => {
    expect(scrollDays(rows, { month: '2026-12', lens: 'calm' }).flatMap(d => d.rows.map(r => r.id))).toEqual(['a', 'c'])
    expect(scrollDays(rows, { month: '2026-12', need: 'rest' }).flatMap(d => d.rows.map(r => r.id))).toEqual(['c'])
    expect(scrollDays(rows, { month: '2026-12', lens: 'confident' })).toEqual([])
  })
  it('lists the needs that appear, and labels a day', () => {
    expect(needsIn(rows).sort()).toEqual(['movement', 'rest'])
    expect(dayLabel('2026-12-17')).toBe('thu · dec 17')
  })
})

describe('saving an item', () => {
  const row = { id: 'x', entry: 'words', lens: null, need_id: 'rest', on_today: false, link_title: null }
  it('sends only what changed', () => {
    expect(scrollChanges(row, { text: 'words', lens: '', needId: 'rest', onToday: false })).toEqual({})
    expect(scrollChanges(row, { text: 'new', lens: 'calm', needId: '', onToday: true })).toEqual({ text: 'new', lens: 'calm', needId: null, onToday: true })
  })
  it('applies the changes to the row', () => {
    const next = applyChanges(row, { text: 'new', lens: 'calm', needId: null, onToday: true })
    expect(next).toMatchObject({ entry: 'new', lens: 'calm', need_id: null, on_today: true })
    expect(row.on_today).toBe(false)
  })
})
