import { describe, it, expect } from 'vitest'
import { openingMode, rememberedMode, rememberMode, MODE_KEY } from '../../src/lib/threads'
import { tagIndex, filterRows, togglePick, wouldEmpty, tileSpan, topSpan, picksLabel, distinctDays, pickCount, NO_PICKS, MOODS } from '../../src/lib/threads'
import { BLOOM_TABS, bloomTabFor, isBloomPath, hasBloomGround } from '../../src/lib/bloom'

const memory = () => {
  const m = new Map()
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }
}

describe('threads: the tab', () => {
  it('is called threads, lives at /threads, and keeps /scroll, /log and /drafts', () => {
    const tab = BLOOM_TABS.find(t => t.key === 'threads')
    expect(tab.label).toBe('threads')
    expect(tab.to).toBe('/threads')
    for (const p of ['/threads', '/scroll', '/log', '/drafts']) expect(bloomTabFor(p)).toBe('threads')
    expect(BLOOM_TABS.some(t => t.label === 'scroll' || t.key === 'mandala')).toBe(false)
    expect(isBloomPath('/threads')).toBe(true)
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
  })
})

describe('threads: the mode', () => {
  it('opens on full', () => {
    expect(openingMode('', null)).toBe('full')
    expect(openingMode('?x=1', 'nonsense')).toBe('full')
  })
  it('remembers the last mode', () => {
    const s = memory()
    rememberMode('inspo', s)
    expect(s.getItem(MODE_KEY)).toBe('inspo')
    expect(openingMode('', rememberedMode(s))).toBe('inspo')
  })
  it('?mode=inspo forces inspo, whatever was remembered', () => {
    expect(openingMode('?mode=inspo', 'full')).toBe('inspo')
    expect(openingMode('?mode=full', 'inspo')).toBe('full')
  })
  it('works without storage', () => {
    const broken = { getItem: () => { throw new Error('no') }, setItem: () => { throw new Error('no') } }
    expect(rememberedMode(broken)).toBe(null)
    expect(() => rememberMode('inspo', broken)).not.toThrow()
    expect(rememberedMode(null)).toBe(null)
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
const needs = [{ id: 'rest', name: 'rest' }, { id: 'movement', name: 'movement' }, { id: 'play', name: 'play' }, { id: 'c_mine', name: 'my own' }]

describe('threads: the tag index', () => {
  it('counts each type all-time, most used first, unused after', () => {
    const ix = tagIndex(rows, { needs, customTags: ['ocean', 'mornings', 'letters'] })
    expect(ix.mood.length).toBe(12)
    expect(ix.mood.slice(0, 2).map(x => [x.key, x.count])).toEqual([['calm', 2], ['restless', 2]])
    expect(ix.mood.filter(x => x.count > 0).length).toBe(2) // an unknown feeling is not a mood tag
    expect(ix.need.map(x => [x.key, x.count])).toEqual([['rest', 2], ['movement', 1], ['c_mine', 1], ['play', 0]])
    expect(ix.tag.map(x => [x.key, x.count])).toEqual([['ocean', 2], ['mornings', 1], ['letters', 0]])
  })
  it('keeps a tag found on a row but no longer in the list', () => {
    const ix = tagIndex([R('x', null, 'c_gone', 'old word')], { needs, customTags: [] })
    expect(ix.need.find(x => x.key === 'c_gone').count).toBe(1)
    expect(ix.tag.map(x => x.key)).toEqual(['old word'])
  })
  it('the twelve moods are the check-in feelings', () => {
    expect(MOODS.length).toBe(12)
    expect(MOODS).toContain('restless')
  })
})

describe('threads: picking', () => {
  it('AND across types, OR within one, newest first', () => {
    let p = togglePick(NO_PICKS, 'mood', 'restless')
    expect(filterRows(rows, p).map(r => r.id)).toEqual(['b', 'a'])
    p = togglePick(p, 'mood', 'calm')
    expect(filterRows(rows, p).map(r => r.id)).toEqual(['d', 'c', 'b', 'a'])
    p = togglePick(p, 'need', 'rest')
    expect(filterRows(rows, p).map(r => r.id)).toEqual(['c', 'a'])
    p = togglePick(p, 'tag', 'ocean')
    expect(filterRows(rows, p).map(r => r.id)).toEqual(['c'])
    expect(pickCount(p)).toBe(4)
    expect(filterRows(rows, togglePick(p, 'tag', 'ocean')).map(r => r.id)).toEqual(['c', 'a'])
  })
  it('nothing picked: everything', () => {
    expect(filterRows(rows, NO_PICKS).length).toBe(5)
  })
  it('a tile that would leave nothing fades; a picked one never does', () => {
    const p = togglePick(NO_PICKS, 'need', 'movement')
    expect(wouldEmpty(rows, p, 'mood', 'calm')).toBe(true)
    expect(wouldEmpty(rows, p, 'mood', 'restless')).toBe(false)
    expect(wouldEmpty(rows, p, 'need', 'movement')).toBe(false)
    // another need widens it (OR), so it never fades for having one picked
    expect(wouldEmpty(rows, p, 'need', 'rest')).toBe(false)
    expect(wouldEmpty(rows, p, 'need', 'play')).toBe(false)
    expect(wouldEmpty(rows, NO_PICKS, 'need', 'play')).toBe(true)
  })
  it('says the picks in words', () => {
    let p = togglePick(togglePick(NO_PICKS, 'mood', 'restless'), 'need', 'rest')
    expect(picksLabel(p)).toBe('restless and rest')
    p = togglePick(p, 'mood', 'calm')
    expect(picksLabel(p, (t, k) => (t === 'need' ? k.toUpperCase() : k))).toBe('restless or calm and REST')
  })
})

describe('threads: a tile as wide as its word', () => {
  it('spans clamp(ceil((22 + 10.2 × letters + 8) / 88.5), 1, 4) columns', () => {
    expect(tileSpan('calm')).toBe(1)
    expect(tileSpan('rest')).toBe(1)
    expect(tileSpan('restless')).toBe(2)
    expect(tileSpan('overwhelmed')).toBe(2)
    expect(tileSpan('a word that is far too long for a tile')).toBe(4)
    expect(tileSpan('')).toBe(1)
  })
  it('a small line wider than the word widens it', () => {
    expect(topSpan('7')).toBe(1)
    expect(topSpan('need · 5')).toBe(2)
  })
})

describe('threads: the early state', () => {
  it('counts the different days with something on them', () => {
    expect(distinctDays(rows)).toBe(5)
    expect(distinctDays([R('x', null, null, null, 1), R('y', null, null, null, 1)])).toBe(1)
    expect(distinctDays([])).toBe(0)
  })
})
