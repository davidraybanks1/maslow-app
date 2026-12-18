import { describe, it, expect } from 'vitest'
import {
  tallyPicks, modeFromTally, rankedNeeds, ringNeeds, needsToAsk, placedFromPicks,
  groupPicks, picksPayload, answerForNeed, DEFAULT_MODE, UNPICKED_MANDATORY_MODE,
} from '../../src/screens/Onboarding/flow/swipe'
import { FLOW_NEEDS, ZONES, settleRanks, recommendationFrom } from '../../src/screens/Onboarding/flow/data'
import { SWIPE_DECK, deckPlaceholders } from '../../src/screens/Onboarding/flow/swipeDeck'

const yes = (need, mode = null, id = need) => ({ id, need, said: 'yes', mode })
const no = (need, id = need) => ({ id, need, said: 'no', mode: null })
const where = (placed, id) => Object.keys(placed).find(k => placed[k].includes(id))
const MANDATORY = ['movement', 'nutrition', 'rest', 'reflection']

describe('yes-swipes to needs', () => {
  it('counts only yeses, per need, with their mode answers', () => {
    const t = tallyPicks([yes('play', 'appreciation'), no('play'), yes('play', 'appreciation'), yes('money'), no('thrill')])
    expect(Object.keys(t).sort()).toEqual(['money', 'play'])
    expect(t.play.yes).toBe(2)
    expect(t.play.modes).toEqual({ appreciation: 2 })
    expect(t.money.modes).toEqual({})
  })

  it('ignores cards pointing at a need the onboarding does not deal', () => {
    expect(tallyPicks([yes('touch'), yes('nope')])).toEqual({})
  })

  it('ranks needs by yeses, then by which came first', () => {
    const cards = [yes('money'), yes('play'), yes('play'), yes('thrill'), yes('money'), yes('beauty')]
    expect(rankedNeeds(cards)).toEqual(['money', 'play', 'thrill', 'beauty'])
  })

  it('takes the most-answered mode; a tie goes to the stronger one', () => {
    expect(modeFromTally({ modes: { survival: 2, appreciation: 1 } })).toBe('survival')
    expect(modeFromTally({ modes: { nourishment: 1, appreciation: 1 } })).toBe('appreciation')
    expect(modeFromTally({ modes: {} })).toBe(null)
    expect(modeFromTally(undefined)).toBe(null)
  })
})

describe('the cap at eight and the bench', () => {
  it('always seats the four always-kept needs, then the most-picked of the rest, eight in all', () => {
    const cards = ['community', 'beauty', 'intimacy', 'play', 'money', 'dwelling', 'thrill'].map(n => yes(n))
    cards.push(yes('thrill'), yes('dwelling'))
    const ring = ringNeeds(cards)
    expect(ring).toHaveLength(8)
    expect(ring.slice(0, 4)).toEqual(MANDATORY)
    expect(ring.slice(4)).toEqual(['dwelling', 'thrill', 'community', 'beauty'])
  })

  it('never puts more than eight needs in modes, however many are picked', () => {
    const cards = SWIPE_DECK.map(c => yes(c.need, 'appreciation', c.id))
    const placed = placedFromPicks(cards)
    const inModes = ['exploration', 'appreciation', 'nourishment', 'survival'].reduce((n, k) => n + placed[k].length, 0)
    expect(inModes).toBe(8)
    expect(placed.unassigned).toHaveLength(FLOW_NEEDS.length - 8)
  })

  it('sends needs with no yes, and picks past the eighth, to the bench', () => {
    const g = groupPicks([yes('play', 'exploration'), no('money'), no('thrill')])
    expect(g.ring.map(r => r.id).sort()).toEqual(['movement', 'nutrition', 'play', 'reflection', 'rest'])
    expect(g.bench).toEqual(['community', 'beauty', 'intimacy', 'money', 'dwelling', 'thrill'])
  })

  it('places every one of the eleven needs exactly once', () => {
    const placed = placedFromPicks([yes('play'), yes('rest', 'survival'), no('movement')])
    const all = Object.values(placed).flat()
    expect(all.sort()).toEqual(FLOW_NEEDS.map(n => n.id).sort())
  })

  it('draws the ring in the same order the mandala will (canvas order)', () => {
    const g = groupPicks([yes('thrill', 'exploration'), yes('beauty', 'appreciation'), yes('rest', 'nourishment')])
    expect(g.ring[0]).toEqual({ id: 'thrill', mode: 'exploration' })
    expect(g.ring[1]).toEqual({ id: 'beauty', mode: 'appreciation' })
    // modes run passion, joy, function, survive; library order within each
    const modes = g.ring.map(r => r.mode)
    const rank = ['exploration', 'appreciation', 'nourishment', 'survival']
    expect([...modes].sort((a, b) => rank.indexOf(a) - rank.indexOf(b))).toEqual(modes)
  })

  it('reports the counts for the summary line', () => {
    const g = groupPicks([yes('play'), yes('play'), no('money'), yes('beauty')])
    expect(g).toMatchObject({ seen: 4, yes: 3, needs: 2 })
  })
})

describe('mode defaults and the sorter rules', () => {
  it('uses the follow-up answer as the mode', () => {
    const p = placedFromPicks([yes('beauty', 'appreciation'), yes('money', 'survival')])
    expect(where(p, 'beauty')).toBe('appreciation')
    expect(where(p, 'money')).toBe('survival')
  })

  it('a yes with no answer defaults to function', () => {
    expect(DEFAULT_MODE).toBe('nourishment')
    expect(where(placedFromPicks([yes('play')]), 'play')).toBe('nourishment')
  })

  it('an always-kept need nobody said yes to sits in survive, never on the bench', () => {
    expect(UNPICKED_MANDATORY_MODE).toBe('survival')
    const p = placedFromPicks([])
    for (const id of MANDATORY) expect(where(p, id)).toBe('survival')
    expect(p.unassigned).toHaveLength(FLOW_NEEDS.length - 4)
  })

  it('rest never goes above function', () => {
    expect(where(placedFromPicks([yes('rest', 'exploration')]), 'rest')).toBe('nourishment')
    expect(where(placedFromPicks([yes('rest', 'appreciation')]), 'rest')).toBe('nourishment')
    expect(where(placedFromPicks([yes('rest', 'survival')]), 'rest')).toBe('survival')
  })

  it('only one passion: the most-picked keeps it, the next moves down', () => {
    const p = placedFromPicks([yes('play', 'exploration'), yes('thrill', 'exploration'), yes('thrill', 'exploration')])
    expect(p.exploration).toEqual(['thrill'])
    expect(where(p, 'play')).toBe('appreciation')
  })

  it('a full mode sends the next need down, or up when nothing below has room', () => {
    const cards = ['community', 'beauty', 'play', 'money'].map(n => yes(n, 'survival'))
    const p = placedFromPicks(cards)
    // four always-kept needs want survive too, so it fills and the rest move up
    expect(p.survival.length).toBeLessThanOrEqual(4)
    expect(p.nourishment.length).toBeLessThanOrEqual(3)
  })

  it('keeps every mode inside its target, so the sorter has nothing to trim', () => {
    const decks = [
      SWIPE_DECK.map(c => yes(c.need, 'exploration', c.id)),
      SWIPE_DECK.map(c => yes(c.need, 'survival', c.id)),
      SWIPE_DECK.map(c => yes(c.need, 'nourishment', c.id)),
      SWIPE_DECK.map((c, i) => (i % 2 ? yes(c.need, ['exploration', 'appreciation', 'nourishment', 'survival'][i % 4], c.id) : no(c.need, c.id))),
      [],
    ]
    for (const cards of decks) {
      const placed = placedFromPicks(cards)
      for (const z of ZONES) if (z.cap !== Infinity) expect(placed[z.key].length).toBeLessThanOrEqual(z.cap)
      expect(settleRanks(placed).zone).toBe(null)
      for (const id of MANDATORY) expect(placed.unassigned).not.toContain(id)
    }
  })

  it('gives the canvas the same thing the sorter would', () => {
    const placed = placedFromPicks([yes('beauty', 'appreciation'), yes('rest', 'survival')])
    const rec = recommendationFrom(placed)
    expect(rec.universal.rest).toBe('survival')
    expect(rec.personal.beauty).toBe('appreciation')
    expect(rec.personal.money).toBeUndefined()
  })
})

describe('asking again, and what is stored', () => {
  it('asks again only for ring needs said yes to without a mode', () => {
    const cards = [yes('play'), yes('beauty', 'appreciation'), yes('movement')]
    expect(needsToAsk(cards).sort()).toEqual(['movement', 'play'])
    const answered = answerForNeed(cards, 'play', 'exploration')
    expect(needsToAsk(answered)).toEqual(['movement'])
    expect(where(placedFromPicks(answered), 'play')).toBe('exploration')
  })

  it('stores the swipes, not the result', () => {
    const p = picksPayload([yes('play', 'exploration', 'boardgame'), no('money', 'savings'), { id: 'x', need: 'rest', said: 'no', mode: 'survival' }],
      { deck: 'placeholder-1', outcome: 'changed', at: '2026-12-18T10:00:00.000Z' })
    expect(p).toEqual({
      v: 1, deck: 'placeholder-1', outcome: 'changed', at: '2026-12-18T10:00:00.000Z',
      cards: [
        { id: 'boardgame', need: 'play', said: 'yes', mode: 'exploration' },
        { id: 'savings', need: 'money', said: 'no', mode: null },
        { id: 'x', need: 'rest', said: 'no', mode: null },
      ],
    })
    expect(picksPayload([], {}).outcome).toBe('looks_right')
  })
})

describe('the picture deck', () => {
  it('has about two dozen pictures with unique ids, a real need and a one-line caption', () => {
    expect(SWIPE_DECK.length).toBeGreaterThanOrEqual(20)
    expect(SWIPE_DECK.length).toBeLessThanOrEqual(30)
    expect(new Set(SWIPE_DECK.map(c => c.id)).size).toBe(SWIPE_DECK.length)
    const needs = FLOW_NEEDS.map(n => n.id)
    for (const c of SWIPE_DECK) {
      expect(needs).toContain(c.need)
      expect(c.caption).toMatch(/^[^\n]{3,60}$/)
      expect(c.file || c.placeholder).toBeTruthy()
    }
  })

  it('points at every need the onboarding deals', () => {
    expect(new Set(SWIPE_DECK.map(c => c.need)).size).toBe(FLOW_NEEDS.length)
  })

  it('says nothing about true needs or anxiety', () => {
    for (const c of SWIPE_DECK) expect(c.caption).not.toMatch(/true need|anxi|cure|heal|treat/i)
  })

  // A person must never see a placeholder in a release build. RELEASE=1 makes
  // this fail while any picture is still a placeholder (the release build runs
  // the same check: scripts/check-swipe-deck.mjs).
  it.runIf(process.env.RELEASE)('has no placeholder pictures left in a release', () => {
    expect(deckPlaceholders()).toEqual([])
  })
})

describe('the deck’s pictures and credits', () => {
  it('every picture is a file under public/onboarding with a photographer credit', async () => {
    const { existsSync } = await import('fs')
    for (const c of SWIPE_DECK) {
      if (!c.file) continue
      expect(c.file).toBe(`/onboarding/${c.id}.jpg`)
      expect(existsSync(`public${c.file}`)).toBe(true)
      expect(c.credit?.name).toBeTruthy()
      expect(c.credit?.url).toMatch(/^https:\/\/unsplash\.com\/photos\//)
    }
  })

  it('the release check still catches a placeholder or a missing file', () => {
    expect(deckPlaceholders([{ id: 'a', file: '/onboarding/a.jpg' }, { id: 'b', file: null, placeholder: 'linear-gradient(#000, #fff)' }, { id: 'c', file: null }])).toEqual(['b', 'c'])
    expect(deckPlaceholders([{ id: 'a', file: '/onboarding/a.jpg' }])).toEqual([])
  })
})
