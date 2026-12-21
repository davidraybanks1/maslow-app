import { describe, it, expect } from 'vitest'
import { needProgress, needTarget, isNeedComplete, stepNeed, practicePercent } from '../../src/lib/todayBloom'

const need = id => ({ id, name: id })
const group = (id, labels, mode = 'nourishment') => ({ need: need(id), mode, practices: labels.map(label => ({ id: `${id}-${label}`, label })) })
const doneSet = ids => (n, p) => ids.includes(p.id)

describe('a need on Today counts to its mode\'s number', () => {
  it('0 checked: 0 of the target', () => {
    expect(needProgress(group('rest', ['lights-out', 'nap'], 'survival'), doneSet([]))).toEqual({ done: 0, total: 1, extra: 0, complete: false })
  })
  it('1 under the target', () => {
    const g = group('play', ['game', 'dance', 'cards'], 'appreciation')
    expect(needProgress(g, doneSet(['play-game']))).toEqual({ done: 1, total: 2, extra: 0, complete: false })
  })
  it('exactly the target is met', () => {
    const g = group('play', ['game', 'dance', 'cards'], 'appreciation')
    expect(needProgress(g, doneSet(['play-game', 'play-cards']))).toEqual({ done: 2, total: 2, extra: 0, complete: true })
  })
  it('over the target: done stops at the target, the rest are extra', () => {
    const g = group('rest', ['lights-out', 'eyes-closed', 'no-screens', 'nap'], 'survival')
    expect(needProgress(g, doneSet(['rest-lights-out', 'rest-eyes-closed', 'rest-no-screens']))).toEqual({ done: 1, total: 1, extra: 2, complete: true })
  })
  it('a long practice list does not make a long day: beauty asks for 3 of 7', () => {
    const g = group('beauty', ['a', 'b', 'c', 'd', 'e', 'f', 'g'], 'exploration')
    expect(needProgress(g, doneSet(['beauty-a', 'beauty-c']))).toEqual({ done: 2, total: 3, extra: 0, complete: false })
    expect(needProgress(g, doneSet(['beauty-a', 'beauty-c', 'beauty-g'])).complete).toBe(true)
  })
  it('takes the target from MODE_MAX_BUBBLES by mode, or the one given', () => {
    expect(['exploration', 'appreciation', 'nourishment', 'survival'].map(m => needTarget({ mode: m }))).toEqual([3, 2, 1, 1])
    expect(needProgress(group('x', ['1', '2'], 'survival'), () => true, 2)).toEqual({ done: 2, total: 2, extra: 0, complete: true })
  })
  it('ignores checks that belong to another need', () => {
    expect(needProgress(group('rest', ['wind-down'], 'survival'), doneSet(['movement-walk'])).done).toBe(0)
  })
  it('a need with no practices is never complete', () => {
    expect(needProgress(group('play', [], 'appreciation'), () => true)).toEqual({ done: 0, total: 2, extra: 0, complete: false })
    expect(needProgress({ need: need('x'), mode: 'survival' }, () => true).complete).toBe(false)
  })
})

describe('the done rule', () => {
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

describe('today\'s percent: required checks across the placed needs', () => {
  const nine = [
    group('beauty', ['a', 'b', 'c', 'd'], 'exploration'),
    group('play', ['a', 'b'], 'appreciation'), group('community', ['a', 'b'], 'appreciation'),
    group('money', ['a'], 'nourishment'), group('dwelling', ['a'], 'nourishment'), group('reflection', ['a'], 'nourishment'),
    group('nutrition', ['a'], 'survival'), group('rest', ['a', 'b', 'c'], 'survival'), group('movement', ['a'], 'survival'),
  ]
  it('the nine ask for 13 checks', () => {
    expect(practicePercent(nine, () => false)).toEqual({ done: 0, total: 13, pct: 0 })
  })
  it('partway', () => {
    const p = practicePercent(nine, doneSet(['beauty-a', 'play-a', 'play-b', 'reflection-a', 'movement-a']))
    expect(p).toEqual({ done: 5, total: 13, pct: 38 })
  })
  it('extras never push it past 100%', () => {
    expect(practicePercent(nine, () => true)).toEqual({ done: 13, total: 13, pct: 100 })
  })
  it('extras on one need do not stand in for another', () => {
    const p = practicePercent(nine, doneSet(['rest-a', 'rest-b', 'rest-c', 'beauty-a', 'beauty-b', 'beauty-c', 'beauty-d']))
    expect(p).toEqual({ done: 4, total: 13, pct: 31 })
  })
  it('counts only the needs given (the bench is left out by the caller)', () => {
    expect(practicePercent(nine.slice(0, 1), doneSet(['beauty-a'])).total).toBe(3)
    expect(practicePercent([], () => true)).toEqual({ done: 0, total: 0, pct: 0 })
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
