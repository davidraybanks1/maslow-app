import { describe, it, expect } from 'vitest'
import {
  tallyPicks, modeFromTally, rankedNeeds, ringNeeds, needsToAsk, placedFromPicks,
  groupPicks, picksPayload, answerForNeed, DEFAULT_MODE, UNPICKED_MANDATORY_MODE,
} from '../../src/screens/Onboarding/flow/swipe'
import { FLOW_NEEDS, ZONES, settleRanks, recommendationFrom } from '../../src/screens/Onboarding/flow/data'
import { SWIPE_DECK, DECK_VERSION, deckPlaceholders, isTextCard, cardText, interleave } from '../../src/screens/Onboarding/flow/swipeDeck'
import TextCard, { lengthOf } from '../../src/screens/Onboarding/flow/TextCard'
import { createElement } from 'react'
import { gridCells } from '../../src/lib/mandala'
import { renderToStaticMarkup } from 'react-dom/server'

const PHOTOS = SWIPE_DECK.filter(c => !isTextCard(c))
const TEXTS = SWIPE_DECK.filter(isTextCard)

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

describe('the cap at nine', () => {
  it('always seats the four always-kept needs, then the most-picked of the rest, nine in all (the mandala\'s places)', () => {
    const cards = ['community', 'beauty', 'intimacy', 'play', 'money', 'dwelling', 'thrill'].map(n => yes(n))
    cards.push(yes('thrill'), yes('dwelling'))
    const ring = ringNeeds(cards)
    expect(ring).toHaveLength(9)
    expect(ring.slice(0, 4)).toEqual(MANDATORY)
    expect(ring.slice(4)).toEqual(['dwelling', 'thrill', 'community', 'beauty', 'intimacy'])
  })

  it('never puts more than nine needs in modes, however many are picked', () => {
    const cards = SWIPE_DECK.map(c => yes(c.need, 'appreciation', c.id))
    const placed = placedFromPicks(cards)
    const inModes = ['exploration', 'appreciation', 'nourishment', 'survival'].reduce((n, k) => n + placed[k].length, 0)
    expect(inModes).toBe(9)
    expect(placed.unassigned).toHaveLength(FLOW_NEEDS.length - 9)
  })

  it('seats only the nine; needs with no yes get no place, and there is no bench', () => {
    const g = groupPicks([yes('play', 'exploration'), no('money'), no('thrill')])
    expect(g.ring.map(r => r.id).sort()).toEqual(['movement', 'nutrition', 'play', 'reflection', 'rest'])
    expect(g).not.toHaveProperty('bench')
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

  it('an always-kept need nobody said yes to sits in survive, and is always seated', () => {
    expect(UNPICKED_MANDATORY_MODE).toBe('survival')
    expect(ZONES.find(z => z.key === 'survival').cap).toBe(3)
    const p = placedFromPicks([])
    // survive has three places, like the mandala: the fourth spills to the
    // nearest mode with room (function), and all four are on the mandala
    expect(p.survival).toHaveLength(3)
    expect(MANDATORY.filter(id => where(p, id) === 'survival')).toHaveLength(3)
    expect(MANDATORY.filter(id => where(p, id) === 'nourishment')).toEqual(['reflection'])
    expect(p.unassigned).toHaveLength(FLOW_NEEDS.length - 4)
    expect(groupPicks([]).ring.map(r => r.id).sort()).toEqual([...MANDATORY].sort())
  })

  it('the sorter\'s places match the mandala\'s: 1, 2, 3, 3', () => {
    expect(ZONES.filter(z => z.key !== 'unassigned').map(z => z.cap)).toEqual([1, 2, 3, 3])
  })

  it('nine needs fill all nine places, whatever was said', () => {
    const sets = [
      ['community', 'beauty', 'intimacy', 'play', 'money'].map(n => yes(n)),
      ['community', 'beauty', 'intimacy', 'play', 'money'].map(n => yes(n, 'appreciation')),
      [yes('thrill', 'exploration'), yes('beauty', 'appreciation'), yes('play', 'appreciation'), yes('money', 'survival'), yes('dwelling', 'survival'), yes('rest', 'survival')],
      SWIPE_DECK.map(c => yes(c.need, 'exploration', c.id)),
    ]
    for (const cards of sets) {
      const g = groupPicks(cards)
      expect(g.ring).toHaveLength(9)
      expect(gridCells(g.ring).filter(c => c.kind === 'empty')).toEqual([])
      for (const id of MANDATORY) expect(g.ring.map(r => r.id)).toContain(id)
    }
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
  it('has about two dozen photos with unique ids, a real need and a one-line caption', () => {
    expect(PHOTOS.length).toBeGreaterThanOrEqual(20)
    expect(PHOTOS.length).toBeLessThanOrEqual(30)
    expect(new Set(SWIPE_DECK.map(c => c.id)).size).toBe(SWIPE_DECK.length)
    const needs = FLOW_NEEDS.map(n => n.id)
    for (const c of PHOTOS) {
      expect(needs).toContain(c.need)
      expect(c.caption).toMatch(/^[^\n]{3,60}$/)
      expect(c.file || c.placeholder).toBeTruthy()
    }
  })

  it('points at every need the onboarding deals', () => {
    expect(new Set(SWIPE_DECK.map(c => c.need)).size).toBe(FLOW_NEEDS.length)
  })

  it('says nothing about true needs or anxiety', () => {
    for (const c of PHOTOS) expect(c.caption).not.toMatch(/true need|anxi|cure|heal|treat/i)
    // a note may name a feeling, but never claims the app changes it
    for (const c of TEXTS) expect(cardText(c)).not.toMatch(/true need|cure|heal|treat|reduce|relieve/i)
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

describe('text cards', () => {
  it('there are twelve, each naming a valid need, a field and its words', () => {
    expect(TEXTS).toHaveLength(12)
    const needs = FLOW_NEEDS.map(n => n.id)
    for (const c of TEXTS) {
      expect(needs).toContain(c.need)
      expect(['white', 'pink', 'blue']).toContain(c.field)
      expect(c.file).toBeUndefined()
      expect(c.credit).toBeUndefined()
      expect(c.parts.length).toBeGreaterThan(0)
      for (const p of c.parts) {
        if (typeof p === 'string') continue
        expect(p.t).toBeTruthy()
        if (p.chip) expect(['red', 'ink']).toContain(p.chip)
        else expect(['underline', 'marker', 'box']).toContain(p.mark)
      }
    }
  })

  it('keeps the original capitals in the manifest (lowercase is only how they show)', () => {
    expect(cardText(TEXTS.find(c => c.id === 'note-4'))).toBe('Don’t downgrade your aspirations to match your reality. Upgrade your beliefs to match your vision.')
  })

  it('sizes the words by length', () => {
    expect(lengthOf(TEXTS.find(c => c.id === 'note-7'))).toBe('short')
    expect(lengthOf(TEXTS.find(c => c.id === 'note-1'))).toBe('long')
  })

  it('come about every third card', () => {
    expect(SWIPE_DECK.map(c => (isTextCard(c) ? 'T' : 'p')).join('')).toBe('ppT'.repeat(12))
    expect(interleave(['a', 'b', 'c'], ['X', 'Y'])).toEqual(['a', 'b', 'X', 'c', 'Y'])
  })

  it('the deck version moved on', () => {
    expect(DECK_VERSION).toBe('unsplash-2')
  })

  it('group like a photo of their need', () => {
    const g = groupPicks([
      { id: 'note-3', need: 'thrill', said: 'yes', mode: 'exploration' },
      { id: 'summit', need: 'thrill', said: 'yes', mode: 'exploration' },
      { id: 'note-9', need: 'dwelling', said: 'yes', mode: null },
      { id: 'note-2', need: 'reflection', said: 'no', mode: null },
    ])
    expect(g.ring).toContainEqual({ id: 'thrill', mode: 'exploration' })
    expect(g.ring).toContainEqual({ id: 'dwelling', mode: DEFAULT_MODE })
    expect(g).toMatchObject({ seen: 4, yes: 3, needs: 2 })
    expect(needsToAsk([{ id: 'note-9', need: 'dwelling', said: 'yes', mode: null }])).toEqual(['dwelling'])
  })

  it('still respect the cap of nine with the whole deck said yes to', () => {
    const cards = SWIPE_DECK.map(c => ({ id: c.id, need: c.need, said: 'yes', mode: 'appreciation' }))
    const placed = placedFromPicks(cards)
    const inModes = ['exploration', 'appreciation', 'nourishment', 'survival'].reduce((n, k) => n + placed[k].length, 0)
    expect(inModes).toBe(9)
    expect(settleRanks(placed).zone).toBe(null)
    expect(groupPicks(cards).seen).toBe(36)
  })

  it('are stored by id alone, in the same shape', () => {
    const p = picksPayload([{ id: 'note-6', need: 'rest', said: 'yes', mode: 'nourishment' }], { deck: DECK_VERSION, outcome: 'looks_right', at: 'x' })
    expect(p.cards).toEqual([{ id: 'note-6', need: 'rest', said: 'yes', mode: 'nourishment' }])
  })

  it('are never counted as placeholders, so the release check passes with them', () => {
    expect(deckPlaceholders()).toEqual([])
    expect(deckPlaceholders([...TEXTS, { id: 'x', file: null, placeholder: 'linear-gradient(#000,#fff)' }])).toEqual(['x'])
  })
})

describe('text cards keep the spaces beside a marked phrase', () => {
  const plain = html => html.replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()

  it.each(TEXTS.map(c => [c.id, c]))('%s reads as one sentence, word for word', (_id, card) => {
    const headline = { ...card, parts: (card.parts || []).filter(p => !(p && typeof p === 'object' && p.chip)) }
    const chips = (card.parts || []).filter(p => p && typeof p === 'object' && p.chip).map(p => String(p.t).trim())
    const expected = cardText(headline).replace(/ ([.,;:!?…’])/g, '$1')
    const rendered = plain(renderToStaticMarkup(createElement(TextCard, { card })))
    expect(rendered).toContain(expected)
    for (const chip of chips) expect(rendered).toContain(chip)
  })

  it.each(TEXTS.map(c => [c.id, c]))('%s: no span starts or ends with a space, so a mark never swallows one', (_id, card) => {
    const html = renderToStaticMarkup(createElement(TextCard, { card }))
    for (const [, inner] of html.matchAll(/<span[^>]*>([^<]*)<\/span>/g)) expect(inner).toBe(inner.trim())
  })

  it('adds the space when the manifest runs a phrase into its neighbours', () => {
    const card = { id: 't', kind: 'text', field: 'white', parts: ['keep', { t: 'one promise', mark: 'marker' }, 'today', { t: 'now', mark: 'box' }, '.'] }
    expect(plain(renderToStaticMarkup(createElement(TextCard, { card })))).toContain('keep one promise today now.')
  })

  it('keeps one space, not two, when both sides already carry one', () => {
    const card = { id: 't', kind: 'text', field: 'white', parts: ['tired is ', { t: ' not the ', mark: 'underline' }, ' same.'] }
    expect(plain(renderToStaticMarkup(createElement(TextCard, { card }))).replace(/^rose/i, '').trim()).toBe('tired is not the same.')
  })
})

describe('your first mandala (the result screen)', () => {
  it('draws the nine places by mode, no "me" cell, and says where the always-kept needs start', async () => {
    const { SwipeResult } = await import('../../src/screens/Onboarding/flow/screens/SwipeScreens')
    const html = renderToStaticMarkup(createElement(SwipeResult, { group: groupPicks([]), total: 36, onLooksRight: () => {}, onChange: () => {} }))
    expect(html).not.toMatch(/to be written|>me</)
    expect((html.match(/role="listitem"/g) || []).length).toBe(4)
    expect(html).toContain('reflection, movement, nutrition and rest are always on the mandala: reflection in “function”; movement, nutrition and rest in “survival”.')
  })
  it('a full first mandala cascades: exploration, joy, joy / function x3 / survival x3', async () => {
    const { SwipeResult } = await import('../../src/screens/Onboarding/flow/screens/SwipeScreens')
    const cards = ['community', 'beauty', 'intimacy', 'play', 'money', 'dwelling', 'thrill'].map(n => yes(n))
    const group = groupPicks(cards)
    expect(gridCells(group.ring).every(c => c.kind === 'need')).toBe(true)
    const html = renderToStaticMarkup(createElement(SwipeResult, { group, total: 36, onLooksRight: () => {}, onChange: () => {} }))
    const words = [...html.matchAll(/role="listitem"[^>]*aria-label="[^",]+, ([^"]+)"/g)].map(m => m[1])
    expect(words).toEqual(['exploration', 'joy', 'joy', 'function', 'function', 'function', 'survival', 'survival', 'survival'])
  })
  it('has no bench line, and promises nothing about the needs with no place', async () => {
    const { SwipeResult } = await import('../../src/screens/Onboarding/flow/screens/SwipeScreens')
    const cards = ['community', 'beauty', 'intimacy', 'play', 'money', 'dwelling', 'thrill'].map(n => yes(n))
    const html = renderToStaticMarkup(createElement(SwipeResult, { group: groupPicks(cards), total: 36, onLooksRight: () => {}, onChange: () => {} }))
    expect(html).not.toMatch(/bench|not right now|later/)
    // (the first paragraph: "<p" and then a space or the end, so not the mark's <path>)
    const summary = html.match(/<p(?:\s[^>]*)?>(.*?)<\/p>/)[1]
    expect(summary.startsWith('from 7 of 36 cards, you said yes to 7, across 7 needs. ')).toBe(true)
    expect(summary.endsWith(' you can move anything, any time.')).toBe(true)
    // two of the seven picks got no place; the screen does not name them
    const seated = groupPicks(cards).ring.map(r => r.id)
    for (const id of cards.map(c => c.need).filter(id => !seated.includes(id))) expect(html).not.toContain(`>${id}<`)
  })
})
