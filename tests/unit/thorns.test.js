import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  thornsOn, HABITS, habitName, knownHabits, QUESTIONS, questionAt, nextQuestion, PARTS, partAt,
  howTrue, facts, thornRow, readThorn, lookedAt, trueChange, lookAgain, thornCount,
  beliefRow, readBelief, thornsUnder, doesntFit,
  patterns, whenWords, afterWords, PATTERNS_END, overlayPuts,
  THOUGHT_MAX, TEXT_MAX, BELIEF_MAX, LIST_MAX,
} from '../../src/lib/thorns'

// Phase 52a: what a thorn is, with no store. Every word and number here is
// made up.

let n = 0
const makeId = () => `id-${++n}`
const thorn = (over = {}) => ({ id: `t-${++n}`, date_key: '2026-03-02', thought: 'a made-up thought', created_at: '2026-03-02T10:00:00.000Z', ...over })

describe('switched on', () => {
  it('only when the account says so, and nothing else counts as yes', () => {
    expect(thornsOn({ thornsOn: true })).toBe(true)
    for (const s of [undefined, null, {}, { thornsOn: false }, { thornsOn: null }, { thornsOn: 'true' }, { thornsOn: 1 }]) expect(thornsOn(s)).toBe(false)
  })
})

describe('the habits', () => {
  it('are the seven, stored by these keys, in this order', () => {
    expect(HABITS.map(h => h.key)).toEqual(['worst', 'all_or_nothing', 'mind_reading', 'only_bad', 'all_on_me', 'should', 'feels_true'])
    expect(HABITS.map(h => h.name)).toEqual(['expecting the worst', 'all or nothing', 'mind reading', 'only the bad part', 'all on me', 'should', 'it feels true, so it is'])
    expect(habitName('should')).toBe('should')
    expect(habitName('nothing known')).toBe('')
  })
  it('their words are lowercase and plain', () => {
    for (const h of HABITS) {
      expect(`${h.name} ${h.line}`).toBe(`${h.name} ${h.line}`.toLowerCase())
      expect(h.line.length).toBeGreaterThan(0)
    }
  })
  it('one the app does not know is left out, and each is kept once, in the app’s order', () => {
    expect(knownHabits(['should', 'made up', 'worst', 'should'])).toEqual(['worst', 'should'])
    expect(knownHabits(null)).toEqual([])
  })
})

describe('the words the app may not use', () => {
  it('are nowhere in what it says about thorns', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/lib/thorns.js'), 'utf8')
    expect(src.length).toBeGreaterThan(1000)
    // (what is shown: every string in the file, comments left out)
    const strings = [...src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').matchAll(/'([^'\n]*)'|`([^`]*)`/g)].map(m => m[1] ?? m[2]).join('\n')
    expect(strings).not.toMatch(/\bcbt\b|therap|symptom|disorder|distortion|treat|anxi|well done|streak/i)
  })
})

describe('the questions of the third step', () => {
  it('go in this order and round again', () => {
    expect(QUESTIONS).toEqual(['what do you actually know?', 'what would you tell a friend who said this?', 'what else could explain it?', 'how will this look in a year?'])
    let i = 0
    const seen = []
    for (let k = 0; k < 6; k++) { seen.push(questionAt(i)); i = nextQuestion(i) }
    expect(seen).toEqual([...QUESTIONS, QUESTIONS[0], QUESTIONS[1]])
    expect(questionAt('nothing')).toBe(QUESTIONS[0])
    expect(questionAt(-1)).toBe(QUESTIONS[3])
  })
})

describe('the part of the day', () => {
  it('has four: a thought at two in the morning came at night', () => {
    const at = h => partAt(new Date(2026, 2, 2, h, 30).getTime())
    expect(PARTS).toEqual(['morning', 'afternoon', 'evening', 'night'])
    expect([0, 2, 4].map(at)).toEqual(['night', 'night', 'night'])
    expect([5, 11].map(at)).toEqual(['morning', 'morning'])
    expect([12, 16].map(at)).toEqual(['afternoon', 'afternoon'])
    expect([17, 21].map(at)).toEqual(['evening', 'evening'])
    expect([22, 23].map(at)).toEqual(['night', 'night'])
  })
})

describe('how true', () => {
  it('is a whole number from 1 to 10, or nothing chosen', () => {
    expect([1, 5, 10, '7'].map(howTrue)).toEqual([1, 5, 10, 7])
    expect([null, undefined, '', 0, 11, -1, 2.5, 'eight', NaN].map(howTrue)).toEqual(Array(9).fill(null))
  })
})

describe('what a row becomes', () => {
  it('a thorn is its thought: with only that, every other answer is empty', () => {
    const row = thornRow('u1', { id: 't1', date_key: '2026-03-02', thought: '  made-up words  ' }, { now: new Date('2026-03-02T10:00:00.000Z') })
    expect(row).toEqual({
      id: 't1', user_id: 'u1', date_key: '2026-03-02', slot: null, thought: 'made-up words', situation: null, feelings: [], true_before: null,
      facts_for: [], facts_other: [], habits: [], fairer: null, fairer_true: null, true_after: null, need_id: null, custom: null,
      rose_id: null, belief_id: null, looked_at: null, created_at: '2026-03-02T10:00:00.000Z', updated_at: '2026-03-02T10:00:00.000Z',
    })
  })
  it('without a thought, a person, an id or a day there is no row', () => {
    const ok = { id: 't1', date_key: '2026-03-02', thought: 'words' }
    expect(thornRow('u1', { ...ok, thought: '   ' })).toBeNull()
    expect(thornRow('u1', { ...ok, thought: null })).toBeNull()
    expect(thornRow(null, ok)).toBeNull()
    expect(thornRow('u1', { ...ok, id: null })).toBeNull()
    expect(thornRow('u1', { ...ok, date_key: '' })).toBeNull()
  })
  it('everything it holds, as the database will take it', () => {
    const row = thornRow('u1', {
      id: 't1', date_key: '2026-03-02', slot: 'night', thought: 'words', situation: ' where it was ', feelings: ['small', 'small', ' flat ', ''],
      true_before: 8, facts_for: [{ id: 'a', text: 'one thing' }, { id: 'b', text: '   ' }, 'typed with no id'], facts_other: [{ text: 'another' }],
      habits: ['mind_reading', 'worst', 'not one'], fairer: 'fairer words', fairer_true: 7, true_after: 5, need_id: 'rest', custom: null,
      rose_id: 'r1', belief_id: 'b1', looked_at: '2026-03-02T11:00:00.000Z', created_at: '2026-03-01T09:00:00.000Z',
    }, { now: new Date('2026-03-02T12:00:00.000Z'), makeId })
    expect(row.slot).toBe('night')
    expect(row.situation).toBe('where it was')
    expect(row.feelings).toEqual(['small', 'flat'])
    expect(row.facts_for.map(f => f.text)).toEqual(['one thing', 'typed with no id'])
    expect(row.facts_for[0].id).toBe('a')
    expect(row.facts_for[1].id).toMatch(/^id-/)
    expect(row.facts_other).toEqual([{ id: expect.stringMatching(/^id-/), text: 'another' }])
    expect(row.habits).toEqual(['worst', 'mind_reading'])
    expect([row.true_before, row.fairer_true, row.true_after]).toEqual([8, 7, 5])
    expect([row.rose_id, row.belief_id, row.need_id]).toEqual(['r1', 'b1', 'rest'])
    expect(row.looked_at).toBe('2026-03-02T11:00:00.000Z')
    // it was written when it was written; only the save moves
    expect(row.created_at).toBe('2026-03-01T09:00:00.000Z')
    expect(row.updated_at).toBe('2026-03-02T12:00:00.000Z')
  })
  it('never more than the database allows', () => {
    const long = 'x'.repeat(6000)
    const row = thornRow('u1', { id: 't1', date_key: '2026-03-02', thought: long, situation: long, fairer: long, feelings: Array.from({ length: 30 }, (_, i) => `f${i}`), slot: 'teatime', true_before: 11 })
    expect(row.thought.length).toBe(THOUGHT_MAX)
    expect(row.situation.length).toBe(TEXT_MAX)
    expect(row.fairer.length).toBe(TEXT_MAX)
    expect(row.feelings.length).toBe(LIST_MAX)
    expect(row.slot).toBeNull()
    expect(row.true_before).toBeNull()
  })
  it('an empty line goes', () => {
    expect(facts([{ id: 'a', text: '' }, { id: 'b', text: ' kept ' }, null, 5])).toEqual([{ id: 'b', text: 'kept' }])
    expect(facts('not a list')).toEqual([])
  })
  it('a row read back is whole whatever came', () => {
    expect(readThorn(null)).toBeNull()
    const t = readThorn({ id: 't1', thought: 'words', feelings: null, facts_for: 'no', habits: ['should', 'gone since'], true_before: 0, true_after: 99 })
    expect(t).toMatchObject({ feelings: [], facts_for: [], facts_other: [], habits: ['should'], true_before: null, true_after: null, fairer: null, rose_id: null, belief_id: null, looked_at: null })
  })
})

describe('looked at, and looked at again', () => {
  it('"done" is what makes it looked at', () => {
    expect(lookedAt(thorn())).toBe(false)
    expect(lookedAt(thorn({ looked_at: '2026-03-02T11:00:00.000Z' }))).toBe(true)
  })
  it('the first and last answers show only when both are there', () => {
    expect(trueChange(thorn({ true_before: 8, true_after: 5 }))).toEqual({ before: 8, after: 5 })
    expect(trueChange(thorn({ true_before: 8 }))).toBeNull()
    expect(trueChange(thorn({ true_after: 5 }))).toBeNull()
  })
  it('looking again keeps the first "how true" and replaces the last', () => {
    const again = lookAgain(thorn({ true_before: 8, true_after: 5 }), { true_before: 3, true_after: 2, fairer: 'other words' })
    expect([again.true_before, again.true_after, again.fairer]).toEqual([8, 2, 'other words'])
    // (one with no first answer takes it from the second look)
    expect(lookAgain(thorn(), { true_before: 4 }).true_before).toBe(4)
  })
  it('says "1 thorn"', () => {
    expect([0, 1, 2, 40].map(thornCount)).toEqual(['0 thorns', '1 thorn', '2 thorns', '40 thorns'])
  })
})

describe('a belief', () => {
  it('is its words; without them there is no row', () => {
    expect(beliefRow('u1', { id: 'b1', words: '  ' })).toBeNull()
    const row = beliefRow('u1', { id: 'b1', words: ' made-up words ', noticed: [{ text: 'seen later', date_key: '2026-03-04' }, { text: ' ' }] }, { now: new Date('2026-03-04T10:00:00.000Z'), makeId })
    expect(row).toEqual({ id: 'b1', user_id: 'u1', words: 'made-up words', noticed: [{ id: expect.stringMatching(/^id-/), text: 'seen later', date_key: '2026-03-04' }], created_at: '2026-03-04T10:00:00.000Z', updated_at: '2026-03-04T10:00:00.000Z' })
    expect(beliefRow('u1', { id: 'b1', words: 'y'.repeat(900) }).words.length).toBe(BELIEF_MAX)
    expect(readBelief({ id: 'b1', words: 'w', noticed: null }).noticed).toEqual([])
  })
  it('collects what doesn’t fit it from its thorns and from itself, newest first, and never what makes it feel true', () => {
    const thorns = [
      thorn({ id: 'a', belief_id: 'b1', date_key: '2026-03-02', facts_for: [{ id: 'f1', text: 'feels true one' }], facts_other: [{ id: 'o1', text: 'older one' }, { id: 'o2', text: 'older two' }] }),
      thorn({ id: 'b', belief_id: 'b1', date_key: '2026-03-05', facts_other: [{ id: 'o3', text: 'newer' }] }),
      thorn({ id: 'c', belief_id: 'other', date_key: '2026-03-06', facts_other: [{ id: 'o4', text: 'under another' }] }),
      thorn({ id: 'd', date_key: '2026-03-06', facts_other: [{ id: 'o5', text: 'under none' }] }),
    ]
    const belief = { id: 'b1', words: 'w', noticed: [{ id: 'n1', text: 'noticed later', date_key: '2026-03-04' }] }
    expect(thornsUnder('b1', thorns).map(t => t.id)).toEqual(['a', 'b'])
    expect(thornsUnder(null, thorns)).toEqual([])
    expect(doesntFit(belief, thorns)).toEqual([
      { id: 'o3', text: 'newer', date_key: '2026-03-05', from: 'b' },
      { id: 'n1', text: 'noticed later', date_key: '2026-03-04', from: null },
      { id: 'o1', text: 'older one', date_key: '2026-03-02', from: 'a' },
      { id: 'o2', text: 'older two', date_key: '2026-03-02', from: 'a' },
    ])
  })
})

describe('what keeps coming up', () => {
  const many = (count, over = () => ({})) => Array.from({ length: count }, (_, i) => thorn({ date_key: `2026-03-${String(i % 28 + 1).padStart(2, '0')}`, ...over(i) }))

  it('is offered from the fifth thorn', () => {
    expect(patterns(many(4)).show).toBe(false)
    expect(patterns(many(5)).show).toBe(true)
    expect(patterns(many(40)).show).toBe(true)
    expect(patterns([]).count).toBe(0)
    expect(patterns(null)).toMatchObject({ count: 0, show: false, since: null, habits: [], when: null, feeling: null, after: null })
  })
  it('counts from the day of the oldest', () => {
    expect(patterns([thorn({ date_key: '2026-03-09' }), thorn({ date_key: '2026-02-11' }), thorn({ date_key: '2026-03-01' })]).since).toBe('2026-02-11')
  })
  it('habits: a row for each that was marked, most first, the same number in the app’s order', () => {
    const p = patterns([
      thorn({ habits: ['should', 'worst'] }), thorn({ habits: ['worst'] }), thorn({ habits: ['mind_reading', 'should'] }), thorn({ habits: [] }), thorn({ habits: ['all_on_me', 'worst', 'unknown one'] }),
    ])
    expect(p.habits).toEqual([
      { key: 'worst', name: 'expecting the worst', count: 3 },
      { key: 'should', name: 'should', count: 2 },
      { key: 'mind_reading', name: 'mind reading', count: 1 },
      { key: 'all_on_me', name: 'all on me', count: 1 },
    ])
    expect(patterns(many(5)).habits).toEqual([])
  })
  it('when: only at least half and at least three', () => {
    const at = parts => patterns(parts.map(slot => thorn({ slot })))
    expect(at(['night', 'night', 'night', 'morning', 'evening']).when).toEqual({ n: 3, m: 5, part: 'night' })
    // half exactly
    expect(at(['night', 'night', 'night', 'morning', 'evening', 'afternoon']).when).toEqual({ n: 3, m: 6, part: 'night' })
    // three, but under half
    expect(at(['night', 'night', 'night', 'morning', 'morning', 'evening', 'evening']).when).toBeNull()
    // over half, but only two
    expect(at(['night', 'night', 'morning']).when).toBeNull()
    // two parts with the same number: neither is "the" one
    expect(at(['night', 'night', 'night', 'morning', 'morning', 'morning']).when).toBeNull()
    // a thorn with no part of the day still counts in "of m"
    expect(at(['night', 'night', 'night', null, null, null]).when).toEqual({ n: 3, m: 6, part: 'night' })
  })
  it('the feeling: the most common, in at least three; a tie says nothing', () => {
    const felt = lists => patterns(lists.map(feelings => thorn({ feelings })))
    expect(felt([['small'], ['small', 'flat'], ['small'], ['flat'], []]).feeling).toEqual({ n: 3, feeling: 'small' })
    expect(felt([['small'], ['small'], ['flat']]).feeling).toBeNull()
    expect(felt([['small', 'flat'], ['small', 'flat'], ['small', 'flat']]).feeling).toBeNull()
    // chosen twice in one thorn is once
    expect(felt([['small', 'small'], ['small'], ['flat']]).feeling).toBeNull()
  })
  it('after a second look: only those with both answers, at least three', () => {
    const p = patterns([
      thorn({ true_before: 8, true_after: 5 }), thorn({ true_before: 9, true_after: 6 }), thorn({ true_before: 4, true_after: 4 }),
      thorn({ true_before: 3, true_after: 7 }), thorn({ true_before: 8 }), thorn({ true_after: 2 }), thorn(),
    ])
    expect(p.after).toEqual({ n: 4, less: 2, truer: 1 })
    expect(patterns([thorn({ true_before: 8, true_after: 5 }), thorn({ true_before: 8, true_after: 5 }), thorn({ true_before: 8 })]).after).toBeNull()
  })
  it('40 thorns, only some answered', () => {
    const p = patterns(many(40, i => ({
      slot: i % 2 ? 'night' : PARTS[i % 3],
      habits: i % 4 === 0 ? ['worst', 'should'] : i % 4 === 1 ? ['worst'] : [],
      feelings: i % 5 === 0 ? ['small'] : [],
      ...(i < 9 ? { true_before: 8, true_after: i < 7 ? 5 : 9 } : {}),
    })))
    expect(p.count).toBe(40)
    expect(p.habits).toEqual([{ key: 'worst', name: 'expecting the worst', count: 20 }, { key: 'should', name: 'should', count: 10 }])
    expect(p.when).toMatchObject({ m: 40, part: 'night' })
    expect(p.when.n).toBeGreaterThanOrEqual(20)
    expect(p.feeling).toEqual({ n: 8, feeling: 'small' })
    expect(p.after).toEqual({ n: 9, less: 7, truer: 2 })
  })
  it('the sentences, said plainly either way', () => {
    expect(whenWords({ when: { n: 8, m: 12, part: 'night' }, feeling: { n: 7, feeling: 'small' } })).toBe('8 of 12 came at night. you felt small in 7 of them.')
    expect(whenWords({ when: { n: 3, m: 5, part: 'morning' }, feeling: null })).toBe('3 of 5 came in the morning.')
    // alone, "of them" has nothing to point at: it says of how many
    expect(whenWords({ count: 7, when: null, feeling: { n: 3, feeling: 'flat' } })).toBe('you felt flat in 3 of 7.')
    expect(whenWords(patterns(Array.from({ length: 6 }, (_, i) => ({ id: `w${i}`, thought: 'w', date_key: '2026-12-01', slot: ['morning', 'afternoon', 'evening', 'night'][i % 4], feelings: i < 4 ? ['flat'] : [] }))))).toBe('you felt flat in 4 of 6.')
    // nothing moved either way
    expect(afterWords({ after: { n: 3, less: 0, truer: 0 } })).toBe('you looked at 3. they felt as true as before.')
    expect(whenWords({ when: null, feeling: null })).toBe('')
    expect(afterWords({ after: { n: 9, less: 7, truer: 1 } })).toBe('you looked at 9. 7 felt less true to you after.')
    expect(afterWords({ after: { n: 4, less: 1, truer: 3 } })).toBe('you looked at 4. 3 felt truer.')
    expect(afterWords({ after: { n: 4, less: 2, truer: 2 } })).toBe('you looked at 4. 2 felt less true to you after.')
    expect(afterWords({ after: null })).toBe('')
    expect(PATTERNS_END).toBe('a pattern, not a cause.')
  })
})

describe('what waits, laid over what was loaded', () => {
  const put = (id, over = {}, name = 'thorn') => ({ kind: `${name}.put`, id, row: { id, thought: 'waiting words', ...over } })
  it('a put adds the row or replaces it, a remove takes it out', () => {
    const rows = [{ id: 'a', thought: 'from the server' }, { id: 'b', thought: 'another' }]
    const out = overlayPuts(rows, [put('a', { thought: 'changed here' }), put('c'), { kind: 'thorn.remove', id: 'b' }])
    expect(out).toEqual([{ id: 'a', thought: 'changed here' }, { id: 'c', thought: 'waiting words' }])
    // the copy itself is not touched, and twice changes nothing more
    expect(rows[0].thought).toBe('from the server')
    expect(overlayPuts(out, [put('a', { thought: 'changed here' }), put('c'), { kind: 'thorn.remove', id: 'b' }])).toEqual(out)
  })
  it('each table reads only its own, and nothing else in the outbox', () => {
    const ops = [put('a'), put('b1', { words: 'w' }, 'belief'), { kind: 'journal.add', id: 'j', row: { id: 'j' }, local: { id: 'j' } }, { kind: 'checkin.remove', id: 'a' }]
    expect(overlayPuts([], ops, 'thorn').map(r => r.id)).toEqual(['a'])
    expect(overlayPuts([], ops, 'belief').map(r => r.id)).toEqual(['b1'])
    expect(overlayPuts([{ id: 'x' }], [], 'thorn')).toEqual([{ id: 'x' }])
  })
  it('a belief taken away is no longer named by its thorns', () => {
    const out = overlayPuts([{ id: 'a', belief_id: 'b1' }, { id: 'b', belief_id: 'b2' }], [{ kind: 'belief.remove', id: 'b1' }], 'thorn')
    expect(out).toEqual([{ id: 'a', belief_id: null }, { id: 'b', belief_id: 'b2' }])
  })
})
