import { describe, it, expect } from 'vitest'
import { readMandala, ringAndBench, gridCells, needWeek, togglePin, rewritePayload, withNewMiddle, MAX_PINS } from '../../src/lib/mandala'

const g = id => ({ need: { id, name: id }, mode: 'nourishment', practices: [] })
const ten = ['reflection', 'beauty', 'play', 'movement', 'nutrition', 'rest', 'dwelling', 'money', 'community', 'thrill'].map(g)

describe('ring and bench', () => {
  it('the first eight in canvas order make the ring; the rest wait on the bench', () => {
    const { ring, bench } = ringAndBench(ten)
    expect(ring.map(x => x.need.id)).toEqual(['reflection', 'beauty', 'play', 'movement', 'nutrition', 'rest', 'dwelling', 'money'])
    expect(bench.map(x => x.need.id)).toEqual(['community', 'thrill'])
  })
  it('a need set on the bench leaves the ring, and the next one moves up', () => {
    const { ring, bench } = ringAndBench(ten, ['play'])
    expect(ring.map(x => x.need.id)).toContain('community')
    expect(bench.map(x => x.need.id)).toEqual(['play', 'thrill'])
  })
  it('lays the ring clockwise from the top middle, the middle in the centre', () => {
    const cells = gridCells(ringAndBench(ten).ring)
    expect(cells.map(c => (c.kind === 'need' ? `${c.position}${c.group.need.id[0]}` : c.kind))).toEqual([
      '8m', '1r', '2b',
      '7d', 'middle', '3p',
      '6r', '5n', '4m',
    ])
  })
  it('fewer than eight needs leaves empty cells', () => {
    expect(gridCells(ringAndBench(ten.slice(0, 3)).ring).filter(c => c.kind === 'empty')).toHaveLength(5)
  })
})

describe('the week', () => {
  it('marks this week\'s days with anything done, future days apart', () => {
    const checkins = { '2026-12-14': [{ need_id: 'movement' }], '2026-12-16': [{ need_id: 'rest' }], '2026-12-17': [{ need_id: 'movement' }] }
    const w = needWeek(checkins, 'movement', '2026-12-17') // a Thursday
    expect(w.days.map(d => (d.future ? '-' : d.done ? 'x' : 'o')).join('')).toBe('xoox---')
    expect([w.done, w.sofar]).toEqual([2, 4])
    expect(w.days[3].today).toBe(true)
  })
})

describe('pinning', () => {
  it('pins and unpins, never more than five', () => {
    let pins = []
    for (const id of ['a', 'b', 'c', 'd', 'e']) pins = togglePin(pins, id).pins
    expect(pins).toHaveLength(MAX_PINS)
    const sixth = togglePin(pins, 'f')
    expect(sixth).toEqual({ pins, full: true })
    expect(togglePin(pins, 'c').pins).toEqual(['a', 'b', 'd', 'e'])
  })
})

describe('saving a rewrite', () => {
  it('a need: its id, the pins, their words, one line', () => {
    expect(rewritePayload({ topic: 'movement', pins: ['a', 'b', 'a'], body: '  words  ', oneLine: ' a kindness,   not a discipline. ' })).toEqual({
      row: { need_id: 'movement', pinned_item_ids: ['a', 'b'], body: 'words', one_line: 'a kindness, not a discipline.' },
    })
  })
  it('the middle: need_id null', () => {
    expect(rewritePayload({ topic: 'middle', pins: [], oneLine: 'steady, and still me.' }).row).toMatchObject({ need_id: null, pinned_item_ids: [], body: null })
  })
  it('refuses with no line, no topic, or more than five pins', () => {
    expect(rewritePayload({ topic: 'middle', oneLine: '  ' }).error).toBeTruthy()
    expect(rewritePayload({ oneLine: 'x' }).error).toBeTruthy()
    expect(rewritePayload({ topic: 'rest', pins: ['1', '2', '3', '4', '5', '6'], oneLine: 'x' }).error).toBeTruthy()
  })
})

describe('the middle and its history', () => {
  it('a first middle starts the history empty', () => {
    expect(withNewMiddle({}, 'steady, and still me.', '2026-10-02T09:00:00Z')).toEqual({ middle: 'steady, and still me.', middle_at: '2026-10-02T09:00:00Z', history: [], bench: [] })
  })
  it('a new middle pushes the old one onto the history, newest first', () => {
    const m1 = withNewMiddle({}, 'steady, and still me.', '2026-10-02T09:00:00Z')
    const m2 = withNewMiddle(m1, 'a kindness, not a discipline.', '2026-11-03T09:00:00Z')
    expect(m2.middle).toBe('a kindness, not a discipline.')
    expect(m2.history).toEqual([{ text: 'steady, and still me.', at: '2026-10-02T09:00:00Z' }])
    const m3 = withNewMiddle(m2, 'one thing at a time.', '2026-12-01T09:00:00Z')
    expect(m3.history.map(h => h.text)).toEqual(['a kindness, not a discipline.', 'steady, and still me.'])
  })
  it('the same line again changes nothing', () => {
    const m1 = withNewMiddle({}, 'x', 'a')
    expect(withNewMiddle(m1, 'x', 'b')).toEqual(m1)
  })
  it('reads whatever is stored safely', () => {
    expect(readMandala(null)).toEqual({ middle: '', middle_at: null, history: [], bench: [] })
    expect(readMandala({ history: [{ text: 'a', at: 'b' }, 5], bench: ['rest', 2] })).toMatchObject({ history: [{ text: 'a', at: 'b' }], bench: ['rest'] })
  })
})
