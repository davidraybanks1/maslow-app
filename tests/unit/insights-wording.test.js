import { describe, it, expect } from 'vitest'
import { buildInsights, needObservations, checkinDays, MIN_DAYS, NEED_MIN } from '../../src/lib/insights'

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
