import { describe, it, expect } from 'vitest'
import { readMandala, placeNeeds, gridCells, GRID_MODES, needWeek, togglePin, rewritePayload, rewriteTopic, MAX_PINS } from '../../src/lib/mandala'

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

describe('the nine places by mode, and no bench', () => {
  it('the places cascade: exploration, joy, joy / function x3 / survival x3', () => {
    expect(GRID_MODES).toEqual([
      'exploration', 'appreciation', 'appreciation',
      'nourishment', 'nourishment', 'nourishment',
      'survival', 'survival', 'survival',
    ])
  })
  it('places all nine in canvas order, reading like a page', () => {
    const ring = placeNeeds(nine)
    expect(ring).toHaveLength(9)
    expect(layout(gridCells(ring))).toEqual([
      'beauty', 'play', 'community',
      'money', 'dwelling', 'reflection',
      'nutrition', 'rest', 'movement',
    ])
  })
  it('within a mode, needs keep the order they were given', () => {
    const swapped = [nine[0], nine[2], nine[1], nine[5], nine[3], nine[4], nine[8], nine[6], nine[7]]
    expect(layout(gridCells(placeNeeds(swapped)))).toEqual([
      'beauty', 'community', 'play',
      'reflection', 'money', 'dwelling',
      'movement', 'nutrition', 'rest',
    ])
  })
  it('exploration is the first place, and the centre is an ordinary function place', () => {
    expect(GRID_MODES[0]).toBe('exploration')
    expect(GRID_MODES[4]).toBe('nourishment')
    expect(gridCells(placeNeeds(nine))[0].group.need.id).toBe('beauty')
  })
  it('there is no middle cell', () => {
    expect(gridCells(placeNeeds(nine)).some(c => c.kind === 'middle')).toBe(false)
  })

  const survive = n => ['nutrition', 'rest', 'movement', 'money'].slice(0, n).map(id => g(id, 'survival'))
  it('one survive need takes the first survive place; two empty survive cells', () => {
    const cells = gridCells(placeNeeds(survive(1)))
    expect(layout(cells).slice(6)).toEqual(['nutrition', '(survival)', '(survival)'])
  })
  it('two survive needs: one empty survive cell', () => {
    expect(layout(gridCells(placeNeeds(survive(2)))).slice(6)).toEqual(['nutrition', 'rest', '(survival)'])
  })
  it('three survive needs fill the bottom row', () => {
    expect(layout(gridCells(placeNeeds(survive(3)))).slice(6)).toEqual(['nutrition', 'rest', 'movement'])
  })
  it('a fourth survive need is not placed anywhere', () => {
    const ring = placeNeeds(survive(4))
    expect(ids(ring)).toEqual(['nutrition', 'rest', 'movement'])
    expect(gridCells(ring).filter(c => c.kind === 'need')).toHaveLength(3)
    expect(gridCells(ring).some(c => c.kind === 'need' && c.group.need.id === 'money')).toBe(false)
  })
  it('an extra need in a full mode moves nothing: the other nine keep their places', () => {
    const withExtra = [...nine.slice(0, 6), g('information', 'nourishment'), ...nine.slice(6)]
    expect(layout(gridCells(placeNeeds(withExtra)))).toEqual(layout(gridCells(placeNeeds(nine))))
  })
  it('a mode with fewer needs than places leaves those cells empty, kept for that mode', () => {
    const cells = gridCells(placeNeeds([g('beauty', 'exploration'), g('play', 'appreciation')]))
    expect(layout(cells)).toEqual([
      'beauty', 'play', '(appreciation)',
      '(nourishment)', '(nourishment)', '(nourishment)',
      '(survival)', '(survival)', '(survival)',
    ])
    expect(cells.filter(c => c.kind === 'empty')).toHaveLength(7)
  })
  it('a partly filled canvas keeps each mode’s empty places in the cascade', () => {
    const some = [g('play', 'appreciation'), g('money', 'nourishment'), g('dwelling', 'nourishment'), g('rest', 'survival')]
    expect(layout(gridCells(placeNeeds(some)))).toEqual([
      '(exploration)', 'play', '(appreciation)',
      'money', 'dwelling', '(nourishment)',
      'rest', '(survival)', '(survival)',
    ])
  })
  it('a second passion need is not placed', () => {
    expect(ids(placeNeeds([g('beauty', 'exploration'), g('thrill', 'exploration')]))).toEqual(['beauty'])
  })
  it('returns only the placed needs: no bench', () => {
    const ring = placeNeeds([...nine, g('information', 'survival')])
    expect(Array.isArray(ring)).toBe(true)
    expect(ring).toHaveLength(9)
    expect(ids(ring)).not.toContain('information')
  })
  it('an old stored bench is ignored: a need once set there takes its place', () => {
    // placeNeeds takes no bench; a second argument changes nothing
    expect(ids(placeNeeds(nine, ['beauty', 'dwelling']))).toEqual(ids(nine))
    expect(gridCells(placeNeeds(nine))[0].group.need.id).toBe('beauty')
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
  it('keeps every field exactly as stored, the bench included', () => {
    expect(readMandala(null)).toEqual({})
    expect(readMandala([])).toEqual({})
    expect(readMandala(stored)).toEqual(stored)
    expect(readMandala(stored)).not.toBe(stored)
  })
})
