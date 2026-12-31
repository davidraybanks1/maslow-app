import { describe, it, expect } from 'vitest'
import { filterRows, NO_PICKS, MOODS, tagOf } from '../../src/lib/threads'
import { BLOOM_TABS, bloomTabFor, isBloomPath, hasBloomGround } from '../../src/lib/bloom'

describe('threads: the tab', () => {
  it('is called threads, lives at /threads, and keeps /scroll, /log and /drafts', () => {
    const tab = BLOOM_TABS.find(t => t.key === 'threads')
    expect(tab.label).toBe('threads')
    expect(tab.to).toBe('/threads')
    for (const p of ['/threads', '/scroll', '/log', '/drafts']) expect(bloomTabFor(p)).toBe('threads')
    expect(BLOOM_TABS.some(t => t.label === 'scroll' || t.key === 'mandala')).toBe(false)
    expect(isBloomPath('/threads')).toBe(true)
  })

  it('a tag’s page and all blooms are under it (43d)', () => {
    for (const p of ['/threads/blooms', '/threads/tag/tag/kids', '/threads/tag/anchor/anchors', '/threads/tag/anchor/roses']) {
      expect(bloomTabFor(p)).toBe('threads')
      expect(isBloomPath(p)).toBe(true)
    }
  })

  it('needs and practices take the bloom ground on a phone only, and stay out of the bloom paths (30d)', () => {
    for (const p of ['/canvas', '/practices']) {
      expect(isBloomPath(p)).toBe(false) // on a desktop they still live in the desk shell
      expect(hasBloomGround(p, false)).toBe(true)
      expect(hasBloomGround(p, true)).toBe(false)
    }
    expect(hasBloomGround('/today', true)).toBe(true)
    expect(hasBloomGround('/today', false)).toBe(true)
    expect(hasBloomGround('/log', false)).toBe(false)
    // (53c) sign in and update your password: the ground at every width, and still not bloom paths
    for (const p of ['/signin', '/password']) {
      expect(isBloomPath(p)).toBe(false)
      expect(hasBloomGround(p, false)).toBe(true)
      expect(hasBloomGround(p, true)).toBe(true)
    }
    expect(hasBloomGround('/onboarding', false)).toBe(false)
  })
})

const R = (id, mood, need, custom, day = 1) => ({ id, mood_feeling: mood, need_id: need, custom, date_key: `2026-12-${String(day).padStart(2, '0')}`, created_at: `2026-12-${String(day).padStart(2, '0')}T10:00:00Z` })
const rows = [
  R('a', 'restless', 'rest', null, 1),
  R('b', 'restless', 'movement', 'ocean', 2),
  R('c', 'calm', 'rest', 'ocean', 3),
  R('d', 'calm', null, null, 4),
  R('e', 'not-a-feeling', 'c_mine', 'mornings', 5),
]

describe('threads: a row’s tags', () => {
  it('the twelve moods are the check-in feelings', () => {
    expect(MOODS.length).toBe(12)
    expect(MOODS).toContain('restless')
  })
  it('a mood, a need and an own tag; an unknown feeling is no mood tag', () => {
    expect(tagOf(rows[1], 'mood')).toBe('restless')
    expect(tagOf(rows[1], 'need')).toBe('movement')
    expect(tagOf(rows[1], 'tag')).toBe('ocean')
    expect(tagOf(rows[4], 'mood')).toBe(null)
    expect(tagOf(rows[3], 'tag')).toBe(null)
  })
})

describe('threads: picking', () => {
  it('AND across types, OR within one, newest first', () => {
    expect(filterRows(rows, { ...NO_PICKS, mood: ['restless'] }).map(r => r.id)).toEqual(['b', 'a'])
    expect(filterRows(rows, { ...NO_PICKS, mood: ['restless', 'calm'] }).map(r => r.id)).toEqual(['d', 'c', 'b', 'a'])
    expect(filterRows(rows, { ...NO_PICKS, mood: ['restless', 'calm'], need: ['rest'] }).map(r => r.id)).toEqual(['c', 'a'])
    expect(filterRows(rows, { mood: ['restless', 'calm'], need: ['rest'], tag: ['ocean'] }).map(r => r.id)).toEqual(['c'])
  })
  it('nothing picked: everything', () => {
    expect(filterRows(rows, NO_PICKS).length).toBe(5)
  })
})
