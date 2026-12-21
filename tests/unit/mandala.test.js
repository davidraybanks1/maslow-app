import { describe, it, expect } from 'vitest'
import { readMandala, ringAndBench, gridCells, GRID_MODES, needWeek, togglePin, rewritePayload, rewriteTopic, withBench, MAX_PINS } from '../../src/lib/mandala'

const g = (id, mode = 'nourishment') => ({ need: { id, name: id }, mode, practices: [] })
// a full canvas, in canvas order (mode by mode)
const nine = [
  g('beauty', 'exploration'),
  g('play', 'appreciation'), g('community', 'appreciation'),
  g('money', 'nourishment'), g('dwelling', 'nourishment'), g('reflection', 'nourishment'),
  g('nutrition', 'survival'), g('rest', 'survival'), g('movement', 'survival'),
]
const ids = list => list.map(x => x.need.id)
const layout = cells => cells.map(c => (c.kind === 'need' ? c.group.need.id : `(${c.mode})`))

describe('ring and bench: nine places by mode', () => {
  it('places all nine: joy, joy, function / function, passion, function / survive x3', () => {
    const { ring, bench } = ringAndBench(nine)
    expect(bench).toEqual([])
    expect(layout(gridCells(ring))).toEqual([
      'play', 'community', 'money',
      'dwelling', 'beauty', 'reflection',
      'nutrition', 'rest', 'movement',
    ])
  })
  it('passion is the centre cell', () => {
    expect(GRID_MODES[4]).toBe('exploration')
    expect(gridCells(ringAndBench(nine).ring)[4].group.need.id).toBe('beauty')
  })
  it('there is no middle cell', () => {
    expect(gridCells(ringAndBench(nine).ring).some(c => c.kind === 'middle')).toBe(false)
  })

  const survive = n => ['nutrition', 'rest', 'movement', 'money'].slice(0, n).map(id => g(id, 'survival'))
  it('one survive need takes the first survive place; two empty survive cells', () => {
    const cells = gridCells(ringAndBench(survive(1)).ring)
    expect(layout(cells).slice(6)).toEqual(['nutrition', '(survival)', '(survival)'])
  })
  it('two survive needs: one empty survive cell', () => {
    expect(layout(gridCells(ringAndBench(survive(2)).ring)).slice(6)).toEqual(['nutrition', 'rest', '(survival)'])
  })
  it('three survive needs fill the bottom row', () => {
    const { ring, bench } = ringAndBench(survive(3))
    expect(layout(gridCells(ring)).slice(6)).toEqual(['nutrition', 'rest', 'movement'])
    expect(bench).toEqual([])
  })
  it('a fourth survive need goes to the bench, not the grid', () => {
    const { ring, bench } = ringAndBench(survive(4))
    expect(ids(ring)).toEqual(['nutrition', 'rest', 'movement'])
    expect(ids(bench)).toEqual(['money'])
    expect(gridCells(ring).filter(c => c.kind === 'need')).toHaveLength(3)
  })
  it('a mode with fewer needs than places leaves those cells empty, kept for that mode', () => {
    const cells = gridCells(ringAndBench([g('beauty', 'exploration'), g('play', 'appreciation')]).ring)
    expect(layout(cells)).toEqual([
      'play', '(appreciation)', '(nourishment)',
      '(nourishment)', 'beauty', '(nourishment)',
      '(survival)', '(survival)', '(survival)',
    ])
    expect(cells.filter(c => c.kind === 'empty')).toHaveLength(7)
  })
  it('a need the person set on the bench stays there, and the next of its mode takes the place', () => {
    const withSpare = [...nine.slice(0, 6), g('information', 'nourishment'), ...nine.slice(6)]
    const { ring, bench } = ringAndBench(withSpare, ['dwelling'])
    expect(ids(bench)).toEqual(['dwelling'])
    expect(layout(gridCells(ring)).slice(0, 6)).toEqual(['play', 'community', 'money', 'reflection', 'beauty', 'information'])
  })
  it('a benched need stays on the bench even when its mode has room', () => {
    const { ring, bench } = ringAndBench(nine, ['beauty'])
    expect(ids(bench)).toEqual(['beauty'])
    expect(gridCells(ring)[4]).toEqual({ kind: 'empty', mode: 'exploration' })
  })
  it('a second passion need waits on the bench', () => {
    const { ring, bench } = ringAndBench([g('beauty', 'exploration'), g('thrill', 'exploration')])
    expect(ids(ring)).toEqual(['beauty'])
    expect(ids(bench)).toEqual(['thrill'])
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
  it('the old "middle" topic is gone: no topic chosen', () => {
    expect(rewriteTopic('middle')).toBe(null)
    expect(rewriteTopic('')).toBe(null)
    expect(rewriteTopic(null)).toBe(null)
    expect(rewriteTopic('rest')).toBe('rest')
    expect(rewritePayload({ topic: 'middle', oneLine: 'steady, and still me.' }).error).toBe('pick what to rewrite')
  })
  it('refuses with no line, no topic, or more than five pins', () => {
    expect(rewritePayload({ topic: 'middle', oneLine: '  ' }).error).toBeTruthy()
    expect(rewritePayload({ oneLine: 'x' }).error).toBeTruthy()
    expect(rewritePayload({ topic: 'rest', pins: ['1', '2', '3', '4', '5', '6'], oneLine: 'x' }).error).toBeTruthy()
  })
})

describe('users.mandala: the old fields are kept, never read', () => {
  const stored = { middle: 'steady, and still me.', middle_at: '2026-10-02T09:00:00Z', history: [{ text: 'a', at: 'b' }], bench: ['rest', 2] }
  it('reads the bench, cleaned, and keeps every other field as stored', () => {
    expect(readMandala(null)).toEqual({ bench: [] })
    expect(readMandala(stored)).toEqual({ ...stored, bench: ['rest'] })
  })
  it('a bench change merges into the stored object', () => {
    expect(withBench(stored, ['play', 'play', 'touch'])).toEqual({
      middle: 'steady, and still me.', middle_at: '2026-10-02T09:00:00Z', history: [{ text: 'a', at: 'b' }], bench: ['play', 'touch'],
    })
    expect(withBench(null, ['play'])).toEqual({ bench: ['play'] })
  })
})
