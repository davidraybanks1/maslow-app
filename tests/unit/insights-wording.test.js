import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildInsights, needObservations, checkinDays, MIN_DAYS, NEED_MIN } from '../../src/lib/insights'
import { dataContext, nineCounts, noticedCards } from '../../src/lib/dataBloom'

const day = i => `2026-11-${String(i + 1).padStart(2, '0')}`
// n days, each with three check-ins; moodFor(i) picks the band
function data(n, moodFor = () => 'good', needOn = () => true) {
  const moods = []
  const checkins = {}
  for (let i = 0; i < n; i++) {
    for (const slot of ['morning', 'midday', 'evening']) moods.push({ date_key: day(i), prompt_time: slot, mood: moodFor(i, slot) })
    if (needOn(i)) checkins[day(i)] = [{ need_id: 'movement' }, { need_id: 'rest' }]
  }
  return { moods, checkins, canvas: { movement: 'nourishment', rest: 'nourishment', beauty: 'exploration', play: 'appreciation', money: 'survival', dwelling: 'survival' } }
}
const BANNED = /\b(because|helps?|helped|makes? you|made you|should|try|better for you|good for you|improve|reduc|anxiety|treat|cure|your number|best|worst|ranked?|top \d|puts you)\b/i

describe('minimum sample', () => {
  it('says nothing before MIN_DAYS days with a check-in', () => {
    const d = data(MIN_DAYS - 1, (i, s) => (i % 3 === 0 && s === 'morning' ? 'bad' : 'good'))
    expect(checkinDays(d.moods)).toBe(MIN_DAYS - 1)
    expect(buildInsights({ ladder: [], ...d })).toEqual([])
  })
  it('speaks once there are enough days', () => {
    const d = data(MIN_DAYS, (i, s) => (i % 4 === 0 && s === 'evening' ? 'bad' : 'good'))
    expect(buildInsights({ ladder: [], ...d }).length).toBeGreaterThan(0)
  })
  it('a need needs its own NEED_MIN days', () => {
    const d = data(20, () => 'good', i => i < NEED_MIN - 1)
    expect(needObservations(d).some(o => o.need === 'movement')).toBe(false)
    const e = data(20, () => 'good', i => i < NEED_MIN)
    expect(needObservations(e).find(o => o.need === 'movement').stat).toBe(`${NEED_MIN} of ${NEED_MIN}`)
  })
})

describe('the per-need count', () => {
  it('counts the need\'s days with no bad check-in', () => {
    const d = data(10, (i, s) => (i === 2 && s === 'midday' ? 'bad' : 'mid'))
    const o = needObservations({ ...d, needName: id => id }).find(x => x.need === 'movement')
    expect(o.stat).toBe('9 of 10')
    expect(o.text).toBe('on 9 of the 10 days you did something for movement, you checked in good or fine all day.')
  })
})

describe('wording', () => {
  it('no line states a cause, gives advice, ranks, or mentions anxiety', () => {
    // enough data to reach every observation template
    const moods = []
    const checkins = {}
    for (let i = 0; i < 60; i++) {
      const dk = `2026-${String(9 + Math.floor(i / 30)).padStart(2, '0')}-${String((i % 30) + 1).padStart(2, '0')}`
      moods.push({ date_key: dk, prompt_time: 'morning', mood: i % 9 === 0 ? 'bad' : i % 3 === 0 ? 'mid' : 'mid' })
      moods.push({ date_key: dk, prompt_time: 'midday', mood: i % 2 ? 'good' : 'mid' })
      moods.push({ date_key: dk, prompt_time: 'evening', mood: 'good' })
      checkins[dk] = ['movement', 'rest', 'beauty', 'play', 'money', 'dwelling'].slice(0, (i % 6) + 1).map(n => ({ need_id: n }))
    }
    const canvas = { movement: 'nourishment', rest: 'nourishment', beauty: 'exploration', play: 'appreciation', money: 'survival', dwelling: 'survival', reflection: 'appreciation' }
    const ladder = [{ kind: 'need', name: 'movement', tier: 'significant', hi: 82, lo: 52, days: 30, off: 30, p: 0.01, gap: 30 }]
    const out = buildInsights({ ladder, moods, checkins, canvas })
    expect(out.length).toBeGreaterThan(2)
    for (const i of out) {
      for (const line of [i.text, i.rest, i.basis].filter(Boolean)) expect(line).not.toMatch(BANNED)
    }
  })
})

// Phase 39: the Data screen's cards and lines.
describe('the Data screen\'s copy', () => {
  const CAUSE = /\b(impact|helps?|helped|because|boosts?|caused|causes|leads? to|thanks to|should|try|improve|better for you|good for you|reduc\w*|anxiety|treat|cure)\b/i
  const canvas = { beauty: 'exploration', play: 'appreciation', community: 'appreciation', money: 'nourishment', dwelling: 'nourishment', reflection: 'nourishment', nutrition: 'survival', rest: 'survival', movement: 'survival' }
  const practicesDB = Object.keys(canvas).map(need => ({ id: `${need}-a`, need_id: need, label: `${need} a`, archived_at: null }))
  const TODAY = '2026-12-17'
  const back = i => { const d = new Date(2026, 11, 17 - i, 12); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
  // 80 days: movement nearly every day, rest on two in three, play only lately
  function world() {
    const moods = []
    const checkins = {}
    for (let i = 0; i < 80; i++) {
      const dk = back(i)
      const ck = need => ({ need_id: need, practice_id: `${need}-a`, practice_text: `${need} a` })
      checkins[dk] = [...(i % 9 ? [ck('movement')] : []), ...(i % 3 ? [ck('rest')] : []), ...(i < 30 && i % 7 === 0 ? [ck('play')] : [])]
      moods.push({ date_key: dk, prompt_time: 'morning', mood: i % 40 === 0 ? 'bad' : 'mid', feeling: i % 2 ? 'steady' : null })
      moods.push({ date_key: dk, prompt_time: 'midday', mood: i % 2 ? 'good' : 'mid', feeling: i % 2 ? 'calm' : 'flat' })
      // (a few days have no good check-in at all)
      moods.push({ date_key: dk, prompt_time: 'evening', mood: i % 20 === 4 ? 'mid' : 'good', feeling: 'curious' })
    }
    return { moods, checkins }
  }
  it('every card has a short large part and a sentence; "noticed" leaves out the longest run', () => {
    const { moods, checkins } = world()
    const ctx = dataContext({ canvas, practicesDB, checkins }, TODAY)
    const counts = nineCounts(ctx)
    expect(counts.map(c => c.id)).toEqual(['obs-most-met', 'obs-came-back'])
    const ladder = [{ kind: 'need', name: 'movement', tier: 'significant', hi: 82, lo: 52, days: 30, off: 30, p: 0.01, gap: 30 }]
    const all = buildInsights({ ladder, moods, checkins, canvas, counts })
    const ids = all.map(c => c.id)
    for (const id of ['obs-bad-rare', 'obs-daypart', 'obs-floor', 'obs-most-met', 'obs-came-back']) expect(ids, id).toContain(id)
    for (const c of all) {
      expect(c.stat, c.id).toBeTruthy()
      expect(c.rest, c.id).toBeTruthy()
      expect(c.stat.length, c.id).toBeLessThanOrEqual(12)
      for (const line of [c.stat, c.rest, c.text, c.basis].filter(Boolean)) {
        expect(line, c.id).not.toMatch(BANNED)
        expect(line, c.id).not.toMatch(CAUSE)
        expect(line, c.id).toBe(line.toLowerCase())
      }
    }
    const cards = noticedCards(all)
    expect(cards).toHaveLength(5)
    expect(cards.map(c => c.id)).not.toContain('obs-floor')
    expect(cards.find(c => c.kind === 'finding').basis).toMatch(/30 days against 30/)
  })
  it('says the good and fine check-ins first, not the bad ones', () => {
    const { moods, checkins } = world()
    const card = buildInsights({ ladder: [], moods, checkins, canvas }).find(c => c.id === 'obs-bad-rare')
    expect(card.stat).toBe('238 of 240')
    expect(card.rest).toBe('check-ins were good or fine. 2 were bad.')
    expect(card.text).toBe('238 of 240 check-ins were good or fine. 2 were bad.')
  })
  it('the two counts wait for 14 days with a check-in like everything else', () => {
    const { moods, checkins } = world()
    const counts = nineCounts(dataContext({ canvas, practicesDB, checkins }, TODAY))
    const few = moods.filter(m => m.date_key >= back(MIN_DAYS - 2))
    expect(checkinDays(few)).toBe(MIN_DAYS - 1)
    expect(buildInsights({ ladder: [], moods: few, checkins, canvas, counts })).toEqual([])
  })
  it('the fixed lines: headlines, footnotes and the feeling block', () => {
    const src = ['lib/dataBloom.js', 'screens/data/DataBloom.jsx', 'screens/data/DataChart.jsx', 'screens/data/DataParts.jsx', 'screens/data/DataSheets.jsx', 'screens/data/DataMore.jsx']
      .map(f => readFileSync(join(process.cwd(), 'src', f), 'utf8')).join('\n')
    for (const line of [
      'your fuller days felt good more often.', 'your lighter days felt good more often.', 'fuller or lighter, your days felt about the same.',
      'no clear pattern in ${month}.', 'up is what you did. down is how it felt.', 'a pattern, not a cause.', 'nothing to compare with yet.',
      'these were there more than usual on your {res.n} {feeling} days.', 'nothing stood out on your {feeling} days.', 'clear so far', 'could be chance',
      'a missed day takes nothing away.', 'self-care, not medical care',
    ]) {
      expect(src, line).toContain(line)
      expect(line).not.toMatch(CAUSE)
    }
    // the code's own copy: nothing in a string or in JSX text states a cause or gives advice
    const strings = [...src.matchAll(/'([^'\n]{12,})'|`([^`\n]{12,})`|>([^<>{}\n]{12,})</g)].map(m => m[1] || m[2] || m[3]).filter(s => / /.test(s) && !/^\.\.?\/|^\s*\/\/|=>|className|aria-/.test(s))
    expect(strings.length).toBeGreaterThan(20)
    for (const s of strings) expect(s, s).not.toMatch(/\b(impact|helps?|helped|because|boosts?|should|improve|streak)\b/i)
  })
})
