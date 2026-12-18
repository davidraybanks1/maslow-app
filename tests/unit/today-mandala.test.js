import { describe, it, expect } from 'vitest'
import { needProgress, isNeedComplete, stepNeed, practicePercent } from '../../src/lib/todayBloom'

const need = id => ({ id, name: id })
const group = (id, labels) => ({ need: need(id), mode: 'nourishment', practices: labels.map(label => ({ id: `${id}-${label}`, label })) })
const doneSet = ids => (n, p) => ids.includes(p.id)

describe('a need cell on Today: counts', () => {
  it('counts the practices checked today out of the need’s practices', () => {
    const g = group('movement', ['walk', 'stretch', 'stairs', 'gym'])
    expect(needProgress(g, doneSet(['movement-walk', 'movement-gym']))).toEqual({ done: 2, total: 4, complete: false })
  })

  it('ignores checks that belong to another need', () => {
    const g = group('rest', ['wind-down'])
    expect(needProgress(g, doneSet(['movement-walk'])).done).toBe(0)
  })

  it('a need with no practices is 0/0', () => {
    expect(needProgress(group('play', []), () => true)).toEqual({ done: 0, total: 0, complete: false })
    expect(needProgress({ need: need('x') }, () => true)).toEqual({ done: 0, total: 0, complete: false })
  })
})

describe('a need cell on Today: the done rule', () => {
  it('is done only when every practice is checked', () => {
    const g = group('nutrition', ['water', 'vitamins'])
    expect(needProgress(g, doneSet(['nutrition-water'])).complete).toBe(false)
    expect(needProgress(g, doneSet(['nutrition-water', 'nutrition-vitamins'])).complete).toBe(true)
  })

  it('0/0 is not done', () => {
    expect(isNeedComplete({ done: 0, total: 0 })).toBe(false)
    expect(isNeedComplete({})).toBe(false)
    expect(isNeedComplete()).toBe(false)
  })

  it('1/1 is done; 0/1 is not', () => {
    expect(isNeedComplete({ done: 1, total: 1 })).toBe(true)
    expect(isNeedComplete({ done: 0, total: 1 })).toBe(false)
  })
})

describe('the side panel percent still counts every practice', () => {
  it('adds up all needs, ring and bench alike', () => {
    const groups = [group('a', ['1', '2']), group('b', ['1']), group('c', [])]
    const p = practicePercent(groups, doneSet(['a-1', 'b-1']))
    expect(p).toEqual({ done: 2, total: 3, pct: 67 })
  })
})

describe('moving between needs', () => {
  const ids = ['movement', 'nutrition', 'rest']
  it('steps forward and back, wrapping at the ends', () => {
    expect(stepNeed(ids, 'movement', 1)).toBe('nutrition')
    expect(stepNeed(ids, 'rest', 1)).toBe('movement')
    expect(stepNeed(ids, 'movement', -1)).toBe('rest')
  })
  it('falls back to the first need, or nothing', () => {
    expect(stepNeed(ids, 'gone', 1)).toBe('movement')
    expect(stepNeed([], 'movement', 1)).toBe(null)
  })
})
