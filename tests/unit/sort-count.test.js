import { describe, it, expect } from 'vitest'
import { ZONE_BY_KEY, emptyPlaced, zoneCountLabel, zoneWillTrim } from '../../src/screens/Onboarding/flow/data'

const fn = ZONE_BY_KEY.nourishment // "I need it to function", target 3
const with_ = ids => ({ ...emptyPlaced(), nourishment: ids })

describe('sort screen count for a capped line', () => {
  it('over only because of always-kept needs: no suffix (nothing is trimmed)', () => {
    const placed = with_(['movement', 'nutrition', 'rest', 'reflection'])
    expect(zoneWillTrim(fn, placed)).toBe(false)
    expect(zoneCountLabel(fn, placed)).toBe('4 of 3')
  })
  it('the same plus a need that is not always kept: we’ll trim', () => {
    const placed = with_(['movement', 'nutrition', 'rest', 'reflection', 'community'])
    expect(zoneWillTrim(fn, placed)).toBe(true)
    expect(zoneCountLabel(fn, placed)).toBe('5 of 3 · we’ll trim')
  })
  it('at its target: full; under it: just the count', () => {
    expect(zoneCountLabel(fn, with_(['movement', 'community', 'play']))).toBe('3 of 3 · full')
    expect(zoneCountLabel(fn, with_(['play']))).toBe('1 of 3')
  })
  it('passion at its one: full', () => {
    expect(zoneCountLabel(ZONE_BY_KEY.exploration, { ...emptyPlaced(), exploration: ['play'] })).toBe('1 of 1 · full')
  })
})
