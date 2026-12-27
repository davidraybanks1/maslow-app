// Phase 43a: Threads as a place to look back, the pure parts. Made-up data
// and fixed dates throughout. Today is Saturday, December 26, 2026.
import { describe, it, expect, vi, beforeEach } from 'vitest'

// a fake supabase that serves a journal of any size a page at a time, and
// records what was asked for
const served = { rows: [], asks: [], missing: [] }
vi.mock('../../src/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: cols => {
        const ask = { cols, from: 0, to: Infinity, order: [] }
        const c = {
          eq: () => c,
          order: (col, o) => { ask.order.push([col, o?.ascending !== false]); return c },
          range: (from, to) => { ask.from = from; ask.to = to; return c },
          then: (ok, bad) => {
            served.asks.push(ask)
            const gone = served.missing.find(m => cols.includes(m))
            const res = gone
              ? { data: null, error: { code: '42703', message: `column journal.${gone} does not exist` } }
              : { data: served.rows.slice(ask.from, ask.to + 1), error: null }
            return Promise.resolve(res).then(ok, bad)
          },
        }
        return c
      },
    }),
  },
}))
vi.mock('@sentry/capacitor', () => ({ captureException: () => {}, addBreadcrumb: () => {}, withScope: () => {} }))

const { loadScroll, SCROLL_PAGE } = await import('../../src/lib/store')
const {
  dayOf, daysBetween, ageDays, isEntry, answerGroups, eligibleOld, oldEntryOrder, oldEntry, hashOf, threeBlooms,
  lastMonths, tagUse, rowsOf, mostActive, gapWords, wordsIn, hasWord, wordsUsedAgain, fold, searchRows, foundLine, matchRanges,
  OLD_ENTRY_DAYS,
} = await import('../../src/lib/lookBack')

const TODAY = '2026-12-26'
const back = n => { const d = new Date(2026, 11, 26 - n, 12); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
let seq = 0
// an entry n days back
const entry = (n, over = {}) => {
  const dk = back(n)
  seq += 1
  return { id: `e${seq}`, kind: null, date_key: dk, created_at: `${dk}T09:00:${String(seq % 60).padStart(2, '0')}.000Z`, entry: `a line from ${n} days back`, slot: 'morning', mood_band: 'good', mood_feeling: 'calm', need_id: null, custom: null, continues_id: null, ...over }
}
const bloom = (n, over = {}) => entry(n, { kind: 'photo', entry: '', mood_band: null, mood_feeling: null, image_url: 'x.png', ...over })
beforeEach(() => { seq = 0; served.rows = []; served.asks = []; served.missing = [] })

describe('loading', () => {
  it('brings every row, a page at a time, past 1000', async () => {
    served.rows = Array.from({ length: 2345 }, (_, i) => ({ id: `r${i}` }))
    const { rows, bloom: has } = await loadScroll('u')
    expect(rows).toHaveLength(2345)
    expect(new Set(rows.map(r => r.id)).size).toBe(2345)
    expect(has).toBe(true)
    expect(served.asks.map(a => [a.from, a.to])).toEqual([[0, 999], [1000, 1999], [2000, 2999]])
    expect(SCROLL_PAGE).toBe(1000)
  })
  it('a journal of exactly 1000 asks once more and stops', async () => {
    served.rows = Array.from({ length: 1000 }, (_, i) => ({ id: `r${i}` }))
    expect((await loadScroll('u')).rows).toHaveLength(1000)
    expect(served.asks).toHaveLength(2)
  })
  it('asks for continues_id, in an order that holds from page to page', async () => {
    await loadScroll('u')
    expect(served.asks[0].cols).toMatch(/\bcontinues_id\b/)
    expect(served.asks[0].order).toEqual([['created_at', false], ['id', true]])
  })
  it('before the continues_id migration the rows still come, without it', async () => {
    served.rows = [{ id: 'a' }]
    served.missing = ['continues_id']
    const { rows, bloom: has } = await loadScroll('u')
    expect(rows).toEqual([{ id: 'a' }])
    expect(has).toBe(true)
    expect(served.asks.at(-1).cols).not.toMatch(/continues_id/)
    expect(served.asks.at(-1).cols).toMatch(/\bkind\b/)
  })
  it('nobody signed in: nothing asked', async () => {
    expect(await loadScroll(null)).toEqual({ rows: [], bloom: false })
    expect(served.asks).toHaveLength(0)
  })
})

describe('days', () => {
  it('a row\'s day is its date_key, else the local date it was made', () => {
    expect(dayOf({ date_key: '2026-08-29', created_at: '2026-09-02T10:00:00' })).toBe('2026-08-29')
    expect(dayOf({ created_at: new Date(2026, 7, 29, 23, 30).toISOString() })).toBe('2026-08-29')
    expect(dayOf({})).toBeNull()
  })
  it('counts whole days, across a clock change', () => {
    expect(daysBetween('2026-08-29', TODAY)).toBe(119)
    expect(daysBetween('2026-10-24', '2026-10-26')).toBe(2)
    expect(daysBetween('2026-03-07', '2026-03-09')).toBe(2)
    expect(ageDays({ date_key: back(30) }, TODAY)).toBe(30)
  })
  it('an entry has no kind; a bloom is not an entry', () => {
    expect(isEntry({ kind: null })).toBe(true)
    expect(isEntry({})).toBe(true)
    expect(isEntry({ kind: 'photo' })).toBe(false)
    expect(isEntry({ kind: 'entry' })).toBe(false) // words captured as a bloom
    expect(isEntry(null)).toBe(false)
  })
})

describe('answers', () => {
  it('are grouped under the row they answer, oldest first', () => {
    const a = entry(100)
    const late = entry(2, { continues_id: a.id })
    const early = entry(40, { continues_id: a.id })
    const { under, rootOf } = answerGroups([late, a, early, entry(5)])
    expect(under.get(a.id).map(r => r.id)).toEqual([early.id, late.id])
    expect(rootOf.get(late.id)).toBe(a.id)
    expect(under.size).toBe(1)
  })
  it('an answer to an answer sits in the same group', () => {
    const a = entry(100)
    const b = entry(50, { continues_id: a.id })
    const c = entry(10, { continues_id: b.id })
    const { under, rootOf } = answerGroups([a, b, c])
    expect(under.get(a.id).map(r => r.id)).toEqual([b.id, c.id])
    expect(under.has(b.id)).toBe(false)
    expect(rootOf.get(c.id)).toBe(a.id)
  })
  it('when the original was deleted the answer is an ordinary entry', () => {
    const orphan = entry(10, { continues_id: null }) // the column went null
    const lost = entry(9, { continues_id: 'not-loaded' })
    const { under, rootOf } = answerGroups([orphan, lost])
    expect(under.size).toBe(0)
    expect(rootOf.size).toBe(0)
  })
  it('a ring of answers has no start and breaks nothing', () => {
    const a = entry(10, { id: 'a', continues_id: 'b' })
    const b = entry(9, { id: 'b', continues_id: 'a' })
    expect(answerGroups([a, b]).under.size).toBe(0)
  })
})

describe('the old entry', () => {
  it('is an entry with words, at least 30 days old, marked good or fine', () => {
    const good = entry(30)
    const fine = entry(200, { mood_band: 'mid' })
    const rows = [
      good, fine,
      entry(29), // too new
      entry(90, { mood_band: 'bad' }),
      entry(90, { mood_band: null }), // no mood: the app cannot know
      entry(90, { entry: '   ' }),
      bloom(90, { mood_band: 'good' }),
      entry(90, { kind: 'entry' }), // words captured as a bloom
    ]
    expect(eligibleOld(rows, TODAY).map(r => r.id).sort()).toEqual([good.id, fine.id].sort())
    expect(OLD_ENTRY_DAYS).toBe(30)
  })
  it('a row from before the bands were renamed, stored as "fine", is fine', () => {
    const old = entry(40, { mood_band: 'fine' })
    expect(eligibleOld([old, entry(41, { mood_band: 'something else' })], TODAY).map(r => r.id)).toEqual([old.id])
  })
  it('is never an answer, and not one answered in the last 30 days', () => {
    const a = entry(100)
    const b = entry(120)
    const c = entry(150)
    const rows = [
      a, entry(5, { continues_id: a.id }), // answered 5 days ago
      b, entry(31, { continues_id: b.id }), // answered 31 days ago: back in
      c, entry(60, { id: 'mid', continues_id: c.id }), entry(3, { continues_id: 'mid' }), // an answer to its answer, 3 days ago
    ]
    const ids = eligibleOld(rows, TODAY).map(r => r.id)
    expect(ids).toEqual([b.id])
    // an answer old enough and marked good is still never offered
    expect(ids).not.toContain('mid')
  })
  it('is the same all day, and changes the next day', () => {
    const rows = Array.from({ length: 40 }, (_, i) => entry(40 + i))
    const first = oldEntry(rows, TODAY).row.id
    for (let i = 0; i < 5; i++) expect(oldEntry([...rows].reverse(), TODAY).row.id).toBe(first)
    const days = Array.from({ length: 12 }, (_, i) => oldEntry(rows, `2026-12-${String(15 + i).padStart(2, '0')}`).row.id)
    expect(new Set(days).size).toBeGreaterThan(6)
    expect(oldEntry(rows, '2026-12-27').row.id).not.toBe(first)
  })
  it('does not jump when something is added', () => {
    const rows = Array.from({ length: 20 }, (_, i) => entry(40 + i))
    const order = oldEntryOrder(rows, TODAY).map(r => r.id)
    const more = [...rows, entry(0), entry(3, { mood_band: 'bad' }), bloom(1)]
    expect(oldEntryOrder(more, TODAY).map(r => r.id)).toEqual(order)
    // a new eligible one takes a place of its own and moves no other
    const added = entry(35, { id: 'added' })
    expect(oldEntryOrder([...rows, added], TODAY).map(r => r.id).filter(id => id !== 'added')).toEqual(order)
  })
  it('"another" takes the next lowest, and wraps', () => {
    const rows = [entry(40), entry(50), entry(60)]
    const order = oldEntryOrder(rows, TODAY).map(r => r.id)
    expect([0, 1, 2, 3, 4].map(n => oldEntry(rows, TODAY, n).row.id)).toEqual([order[0], order[1], order[2], order[0], order[1]])
    expect(oldEntry(rows, TODAY).count).toBe(3)
  })
  it('nothing eligible: no row', () => {
    expect(oldEntry([entry(3), entry(90, { mood_band: 'bad' })], TODAY)).toEqual({ row: null, count: 0, answered: false })
    expect(oldEntry([], TODAY)).toEqual({ row: null, count: 0, answered: false })
  })
  it('the hash is steady and spreads', () => {
    expect(hashOf('2026-12-26e1')).toBe(hashOf('2026-12-26e1'))
    expect(hashOf('2026-12-26e1')).not.toBe(hashOf('2026-12-27e1'))
    expect(Number.isInteger(hashOf('x')) && hashOf('x') >= 0).toBe(true)
  })
})

describe('three blooms', () => {
  const seeded = seed => () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280 }
  it('three at random, blooms only', () => {
    const rows = [...Array.from({ length: 10 }, (_, i) => bloom(i)), entry(1), entry(2)]
    const got = threeBlooms(rows, [], seeded(1))
    expect(got).toHaveLength(3)
    expect(new Set(got.map(r => r.id)).size).toBe(3)
    expect(got.every(r => r.kind === 'photo')).toBe(true)
  })
  it('never the same three as the last visit when there are more than three', () => {
    const rows = Array.from({ length: 4 }, (_, i) => bloom(i))
    for (let s = 1; s < 200; s++) {
      const last = threeBlooms(rows, [], seeded(s)).map(r => r.id)
      const next = threeBlooms(rows, last, seeded(s)).map(r => r.id) // the same draw again
      expect(next).toHaveLength(3)
      expect(new Set(next).size).toBe(3)
      expect(next.every(id => last.includes(id))).toBe(false)
    }
  })
  it('with three or fewer, what there is', () => {
    const three = Array.from({ length: 3 }, (_, i) => bloom(i))
    expect(threeBlooms(three, three.map(r => r.id)).map(r => r.id).sort()).toEqual(three.map(r => r.id).sort())
    expect(threeBlooms([bloom(1)], [])).toHaveLength(1)
    expect(threeBlooms([entry(1)], [])).toEqual([])
  })
})

describe('the tag index', () => {
  const needs = [{ id: 'rest', name: 'rest' }, { id: 'c_1', name: 'creativity' }]
  it('the last five calendar months, oldest first, across a year', () => {
    expect(lastMonths(TODAY)).toEqual(['2026-08', '2026-09', '2026-10', '2026-11', '2026-12'])
    expect(lastMonths('2027-02-10')).toEqual(['2026-10', '2026-11', '2026-12', '2027-01', '2027-02'])
  })
  it('every tag in use, in three groups, with its total and five months, most used first', () => {
    const rows = [
      entry(1, { custom: 'kids', need_id: 'rest' }), entry(40, { custom: 'kids', mood_feeling: 'restless' }), bloom(70, { custom: 'kids' }),
      entry(2, { custom: 'work' }), entry(300, { custom: 'work', mood_feeling: null }),
      bloom(3, { need_id: 'c_1' }), entry(4, { need_id: 'gone', mood_feeling: null }),
    ]
    const use = tagUse(rows, { needs, todayKey: TODAY })
    expect(use.tag.map(t => [t.name, t.total, t.months])).toEqual([['kids', 3, [0, 0, 1, 1, 1]], ['work', 2, [0, 0, 0, 0, 1]]])
    expect(use.mood.map(t => [t.name, t.total])).toEqual([['calm', 2], ['restless', 1]])
    expect(use.need.map(t => [t.key, t.name, t.total])).toEqual([['c_1', 'creativity', 1], ['gone', 'removed need', 1], ['rest', 'rest', 1]])
    expect(use.tag[0]).toMatchObject({ type: 'tag', key: 'kids' })
  })
  it('a tag nobody uses is not listed; counts cover entries and blooms', () => {
    const use = tagUse([bloom(1, { custom: 'light' }), entry(2, { custom: 'light', mood_feeling: null })], { needs, todayKey: TODAY })
    expect(use.tag).toEqual([{ type: 'tag', key: 'light', name: 'light', total: 2, months: [0, 0, 0, 0, 2] }])
    expect(use.need).toEqual([])
    expect(rowsOf([bloom(1, { custom: 'light' }), entry(2)], 'tag', 'light')).toHaveLength(1)
  })
  it('counts the entries with no tag of any kind', () => {
    const rows = [
      entry(1, { mood_feeling: null }), entry(2, { mood_feeling: null }),
      entry(3), // a feeling is a tag
      entry(4, { mood_feeling: null, need_id: 'rest' }),
      bloom(5), // a bloom is not an entry
    ]
    expect(tagUse(rows, { needs, todayKey: TODAY }).untagged).toBe(2)
  })
})

describe('most active', () => {
  const needs = [{ id: 'rest', name: 'rest' }]
  it('scores a thread by its rows, each worth half as much every 30 days', () => {
    const rows = [entry(0, { custom: 'kids' }), entry(30, { custom: 'kids' }), entry(60, { custom: 'kids' })]
    const [t] = mostActive(rows, { needs, todayKey: TODAY })
    expect(t.score).toBeCloseTo(1 + 0.5 + 0.25, 6)
    expect(t).toMatchObject({ type: 'tag', key: 'kids', name: 'kids', total: 3, recent: 1, last: TODAY })
    expect(t.newest.id).toBe(rows[0].id)
    expect(t.months).toEqual([0, 0, 1, 1, 1])
  })
  it('your tags and needs only, never feelings', () => {
    const rows = [entry(1), entry(2), entry(3), entry(4, { need_id: 'rest' }), entry(5, { need_id: 'rest' })]
    expect(mostActive(rows, { needs, todayKey: TODAY }).map(t => [t.type, t.name])).toEqual([['need', 'rest']])
  })
  it('needs at least 2 rows and something in the last 90 days', () => {
    const rows = [
      entry(1, { custom: 'once' }),
      entry(91, { custom: 'quiet' }), entry(200, { custom: 'quiet' }), entry(201, { custom: 'quiet' }),
      entry(90, { custom: 'edge' }), entry(400, { custom: 'edge' }),
    ]
    expect(mostActive(rows, { needs, todayKey: TODAY }).map(t => t.name)).toEqual(['edge'])
  })
  it('the top six, the most active first; recent counts the last 30 days', () => {
    const rows = []
    for (let t = 0; t < 8; t++) for (let i = 0; i <= t + 1; i++) rows.push(entry(i * 3, { custom: `tag ${t}` }))
    rows.push(entry(29, { custom: 'tag 7' }), entry(30, { custom: 'tag 7' }))
    const got = mostActive(rows, { needs, todayKey: TODAY })
    expect(got.map(t => t.name)).toEqual(['tag 7', 'tag 6', 'tag 5', 'tag 4', 'tag 3', 'tag 2'])
    expect(got[0].total).toBe(11)
    expect(got[0].recent).toBe(10) // the one from 30 days back is not in the last 30
  })
  it('nothing qualifies: nothing', () => {
    expect(mostActive([entry(1, { custom: 'a' }), entry(2)], { needs, todayKey: TODAY })).toEqual([])
  })
})

describe('gaps, in words', () => {
  const gap = (n, slot = 'evening') => gapWords({ date_key: back(100) }, { date_key: back(100 - n), slot })
  it('the same day, the next morning, the next day', () => {
    expect(gap(0)).toBe('the same day')
    expect(gap(1, 'morning')).toBe('the next morning')
    expect(gap(1, 'evening')).toBe('the next day')
    expect(gap(1, null)).toBe('the next day')
  })
  it('days, then weeks from 21, then months from 60', () => {
    expect(gap(2)).toBe('2 days later')
    expect(gap(9)).toBe('9 days later')
    expect(gap(20)).toBe('20 days later')
    expect(gap(21)).toBe('3 weeks later')
    expect(gap(27)).toBe('3 weeks later')
    expect(gap(59)).toBe('8 weeks later')
    expect(gap(60)).toBe('2 months later')
    expect(gap(95)).toBe('3 months later')
  })
  it('no date: no words', () => {
    expect(gapWords({}, { date_key: TODAY })).toBe('')
  })
})

describe('words used again', () => {
  const tagged = texts => texts.map((t, i) => entry(i, { custom: 'kids', entry: t }))
  it('needs a tag with 8 entries', () => {
    expect(wordsUsedAgain(tagged(Array(7).fill('bedtime again')))).toEqual([])
    expect(wordsUsedAgain(tagged(Array(8).fill('bedtime again')))).toEqual([{ word: 'bedtime', count: 8 }])
  })
  it('whole lowercase words of 4 letters or more, not common ones, in at least 3 entries', () => {
    const got = wordsUsedAgain(tagged([
      'Bedtime took an hour. Bedtime, bedtime.', // once per entry, however often
      'bedtime was fine, the kids were tired',
      'BEDTIME and patience',
      'patience ran out because they would not sleep',
      'more patience than i thought i had',
      'sleep', 'sleeping badly', // "sleeping" is another word
      'they were there with their things, about that', // common words only
      'the cat sat', // under 4 letters
    ]))
    expect(got).toEqual([{ word: 'bedtime', count: 3 }, { word: 'patience', count: 3 }])
  })
  it('the top four, by how many entries have the word', () => {
    const texts = Array.from({ length: 10 }, (_, i) => ['alpha', i < 9 ? 'bravo' : '', i < 8 ? 'charlie' : '', i < 7 ? 'delta' : '', i < 6 ? 'echoes' : ''].join(' '))
    expect(wordsUsedAgain(tagged(texts))).toEqual([{ word: 'alpha', count: 10 }, { word: 'bravo', count: 9 }, { word: 'charlie', count: 8 }, { word: 'delta', count: 7 }])
  })
  it('counts entries, not blooms', () => {
    const rows = [...tagged(Array(7).fill('bedtime')), bloom(1, { custom: 'kids', kind: 'entry', entry: 'bedtime' })]
    expect(wordsUsedAgain(rows)).toEqual([])
  })
  it('an apostrophe stays inside its word, and accents are letters', () => {
    expect(wordsIn('Don’t. I can\'t — café, naïve; über-tired')).toEqual(['dont', 'i', 'cant', 'café', 'naïve', 'über', 'tired'])
    expect(hasWord('So tired. Tired!', 'tired')).toBe(true)
    expect(hasWord('retired early', 'tired')).toBe(false)
  })
})

describe('search', () => {
  const needName = id => ({ rest: 'rest', c_1: 'creativity' }[id] || '')
  const find = (rows, q) => searchRows(rows, q, { needName }).map(r => r.id)
  it('looks in the entry, quoted text, a link\'s title, the text on a picture and tag names', () => {
    const rows = [
      entry(1, { id: 'entry', entry: 'so tired tonight' }),
      bloom(2, { id: 'quote', kind: 'quote', quoted_text: 'Tired is not the same as done.' }),
      bloom(3, { id: 'link', kind: 'link', link_title: 'Why we are all tired' }),
      bloom(4, { id: 'picture', overlay: { texts: [{ text: 'tired eyes' }] } }),
      entry(5, { id: 'tag', entry: 'nothing', custom: 'tired days' }),
      entry(6, { id: 'feeling', entry: 'nothing', mood_feeling: 'restless' }),
      entry(7, { id: 'need', entry: 'nothing', need_id: 'c_1' }),
      entry(8, { id: 'no', entry: 'nothing here' }),
    ]
    expect(find(rows, 'tired')).toEqual(['entry', 'quote', 'link', 'picture', 'tag'])
    expect(find(rows, 'restless')).toEqual(['feeling'])
    expect(find(rows, 'creativity')).toEqual(['need'])
  })
  it('ignores case and accents, both ways', () => {
    const rows = [entry(1, { id: 'a', entry: 'Café with Zoë' }), entry(2, { id: 'b', entry: 'cafe alone' })]
    expect(find(rows, 'CAFE')).toEqual(['a', 'b'])
    expect(find(rows, 'café')).toEqual(['a', 'b'])
    expect(find(rows, 'zoe')).toEqual(['a'])
    expect(fold('Crème BRÛLÉE')).toBe('creme brulee')
  })
  it('matches from the start of a word', () => {
    const rows = [entry(1, { id: 'a', entry: 'tired' }), entry(2, { id: 'b', entry: 'retired' }), entry(3, { id: 'c', entry: 'over-tired, again' })]
    expect(find(rows, 'tir')).toEqual(['a', 'c'])
    expect(find(rows, 'ired')).toEqual([])
  })
  it('every term asked for must be found; newest first', () => {
    const rows = [entry(9, { id: 'old', entry: 'tired after work' }), entry(1, { id: 'new', entry: 'work made me tired' }), entry(2, { id: 'half', entry: 'tired' })]
    expect(find(rows, 'tired work')).toEqual(['new', 'old'])
  })
  it('nothing asked, nothing found', () => {
    const rows = [entry(1)]
    expect(find(rows, '')).toEqual([])
    expect(find(rows, '   ')).toEqual([])
    expect(find(rows, '…!')).toEqual([])
    expect(find(rows, 'zebra')).toEqual([])
  })
  it('says what was found', () => {
    expect(foundLine([entry(1), entry(2), bloom(3)])).toBe('2 entries, 1 bloom')
    expect(foundLine([entry(1)])).toBe('1 entry')
    expect(foundLine([bloom(1), bloom(2)])).toBe('2 blooms')
    expect(foundLine([])).toBe('')
  })
  it('where to mark: what was typed, at the start of a word, in the text\'s own places', () => {
    const text = 'Tired, retired, over-tired. Café.'
    const marked = q => matchRanges(text, q).map(r => text.slice(r.start, r.end))
    expect(marked('tir')).toEqual(['Tir', 'tir'])
    expect(marked('cafe')).toEqual(['Café'])
    expect(marked('tired cafe')).toEqual(['Tired', 'tired', 'Café'])
    expect(matchRanges(text, '')).toEqual([])
    // a character outside the basic plane before the word does not shift the mark
    const odd = '🌿 tired 𝒶 tired'
    expect(matchRanges(odd, 'tired').map(r => odd.slice(r.start, r.end))).toEqual(['tired', 'tired'])
  })
  it('a long entry is searched whole', () => {
    const long = `${'word '.repeat(1000)}needle`
    expect(find([entry(1, { id: 'long', entry: long })], 'needle')).toEqual(['long'])
    expect(long.length).toBeGreaterThan(5000)
  })
})

describe('nothing leaves the device', () => {
  it('the look-back parts import no network, storage or logging', async () => {
    const { readFileSync } = await import('node:fs')
    const src = readFileSync('src/lib/lookBack.js', 'utf8')
    expect(src).not.toMatch(/supabase|fetch\(|console\.|localStorage|sessionStorage|Sentry|location\./)
    expect(src.match(/^import .*$/gm)).toEqual(["import { normalizeBand } from './frequency'", "import { isBloom, tagOf } from './threads'"])
  })
})
