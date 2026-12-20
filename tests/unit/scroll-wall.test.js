import { describe, it, expect } from 'vitest'
import { packWall, widthsFor, wallKind, isLong, idHash, wallGaps, wallHoles, wallOverlaps, LONG_CHARS } from '../../src/lib/scrollWall'
const TEXT = new Set(['note', 'entry', 'long', 'quote', 'link'])

const J = (id, row) => ({ type: 'journal', id, row: { id, entry: '', ...row } })
const photo = id => J(id, { kind: 'photo', image_url: 'u' })
const entry = (id, text = 'tired, but the walk helped.') => J(id, { entry: text })
const note = (id, text = 'take up space.') => ({ type: 'note', id, card: { id, text } })
const link = id => J(id, { kind: 'link', link_url: 'https://example.test', link_title: 'a line' })
const quote = id => J(id, { kind: 'quote', entry: 'begin.' })
const ADD = { type: 'add', id: 'add' }

describe('what goes on the wall', () => {
  it('tells a long entry by length or a line break', () => {
    expect(isLong('x'.repeat(LONG_CHARS))).toBe(false)
    expect(isLong('x'.repeat(LONG_CHARS + 1))).toBe(true)
    expect(isLong('two\nlines')).toBe(true)
    expect(wallKind(entry('a', 'y '.repeat(100)))).toBe('long')
    expect(wallKind(entry('a'))).toBe('entry')
    expect(wallKind(ADD)).toBe('add')
  })

  it('gives photos widths by their shape', () => {
    const w = (ratio, id = 'p') => widthsFor(photo(id), { ratio, cols: 4 })
    expect(w(1.78)).toEqual([4, 3]) // wide: the full width first
    expect(w(1.4).sort()).toEqual([3, 4]) // landscape: 3 or 4
    expect(w(0.75).sort()).toEqual([1, 2]) // portrait: 1 or 2
    expect(w(1).sort()).toEqual([1, 2]) // square: 1 or 2
    expect(w(0.5)[0]).toBe(1) // very tall: one column
  })

  it('picks the same width for the same card every time', () => {
    expect(idHash('abc')).toBe(idHash('abc'))
    expect(widthsFor(photo('p1'), { ratio: 1 })).toEqual(widthsFor(photo('p1'), { ratio: 1 }))
  })

  it('sets quotes across the whole width and keeps the add square square', () => {
    expect(widthsFor(quote('q'), { cols: 4 })).toEqual([4])
    expect(widthsFor(quote('q'), { cols: 7 })).toEqual([7])
    // a note goes one column only when its words fit it at 20px bold
    expect(widthsFor(note('n', 'take up space.'), { cols: 4, colW: 98 })).toEqual([2])
    expect(widthsFor(note('n', 'yes.'), { cols: 4, colW: 98 })).toEqual([1, 2])
    expect(widthsFor(note('n', 'rest.'), { cols: 4, colW: 98 })).toEqual([2])
    expect(widthsFor(note('n', 'rest.'), { cols: 6, colW: 116 })).toEqual([1, 2])
    const wall = packWall([ADD, quote('q')], { cols: 4, width: 416 })
    const add = wall.tiles.find(t => t.kind === 'add')
    expect(add).toMatchObject({ col: 0, top: 0, w: 1 })
    expect(add.h).toBe(98)
  })
})

describe('packWall', () => {
  it('keeps every photo at its own proportions', () => {
    const ratios = { a: 0.75, b: 1.78, c: 1, d: 0.5 }
    const wall = packWall([ADD, photo('a'), photo('b'), photo('c'), photo('d'), note('n')], { cols: 4, width: 416, ratios })
    for (const t of wall.tiles.filter(t => t.kind === 'photo')) {
      expect(Math.abs(t.width / t.h - ratios[t.item.id])).toBeLessThan(0.01)
    }
  })

  it('puts the add square first, top left', () => {
    const wall = packWall([ADD, photo('a'), entry('b')], { cols: 4, width: 416, ratios: { a: 1 } })
    expect(wall.tiles[0]).toMatchObject({ kind: 'add', col: 0, top: 0 })
  })

  it('is the same every time for the same things', () => {
    const items = [ADD, photo('a'), entry('b'), note('c'), link('d'), photo('e'), quote('f')]
    const opts = { cols: 4, width: 416, ratios: { a: 0.75, e: 1.5 } }
    expect(packWall(items, opts)).toEqual(packWall(items, opts))
  })

  it('never stretches a one-line note into a tall box', () => {
    const wall = packWall([ADD, photo('a'), note('n'), photo('b'), quote('q')], { cols: 4, width: 416, ratios: { a: 0.5, b: 0.5 } })
    const n = wall.tiles.find(t => t.item.id === 'n')
    expect(n.h).toBeLessThanOrEqual(Math.round(n.need * 1.5) + 1)
    expect(n.h).toBeLessThan(200)
  })

  it('grows a text tile, within its cap, to close a small gap beside a photo', () => {
    const wall = packWall([photo('a'), entry('b', 'ok.'), quote('q')], { cols: 2, width: 204, ratios: { a: 0.75 } })
    const b = wall.tiles.find(t => t.item.id === 'b')
    expect(wallGaps(wall, 2)).toBe(0)
    expect(b.h).toBeGreaterThan(b.need)
    expect(b.h).toBeLessThanOrEqual(Math.round(b.need * 1.5))
  })

  it('leaves the gap rather than stretch text past its cap', () => {
    const wall = packWall([photo('a'), entry('b', 'ok.'), quote('q')], { cols: 2, width: 204, ratios: { a: 0.4 } })
    const b = wall.tiles.find(t => t.item.id === 'b')
    expect(b.h).toBeLessThanOrEqual(Math.round(b.need * 1.5))
    expect(wallGaps(wall, 2)).toBeGreaterThan(0)
  })

  it('grows a tile that measured taller than the guess', () => {
    const a = packWall([ADD, note('n')], { cols: 4, width: 416 })
    const b = packWall([ADD, note('n')], { cols: 4, width: 416, minH: { n: 300 } })
    expect(b.tiles[1].h).toBe(300)
    expect(a.tiles[1].h).toBeLessThan(300)
  })

  it('never overlaps, never stretches text past 1.5x, and rarely leaves a hole bigger than a row, on 4, 6 or 8 columns', () => {
    let seed = 7
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const kinds = ['photo', 'photo', 'photo', 'photo', 'entry', 'entry', 'note', 'note', 'long', 'link']
    let gapped = 0, runs = 0
    for (const cols of [4, 6, 8]) {
      for (let k = 0; k < 300; k++) {
        const ratios = {}
        const n = 1 + Math.floor(rnd() * 12)
        const items = [ADD, ...Array.from({ length: n }, (_, i) => {
          const kind = kinds[Math.floor(rnd() * kinds.length)]
          const id = `${cols}-${k}-${i}`
          if (kind === 'photo') { ratios[id] = [0.5, 0.75, 1, 1.33, 1.78][Math.floor(rnd() * 5)]; return photo(id) }
          if (kind === 'long') return entry(id, 'y '.repeat(100))
          return { entry, note, link }[kind](id)
        })]
        const wall = packWall(items, { cols, width: cols === 4 ? 416 : cols * 110, ratios })
        expect(wallOverlaps(wall)).toBe(0)
        expect(wall.tiles.length).toBe(items.length)
        for (const t of wall.tiles) if (TEXT.has(t.kind)) expect(t.h).toBeLessThanOrEqual(Math.round(t.need * 1.5) + 1)
        for (const t of wall.tiles) expect(t.h).toBeGreaterThanOrEqual(t.need - 0.5)
        for (const t of wall.tiles) if (t.kind === 'long') expect(t.w).toBe(3)
        runs++
        if (wallHoles(wall, cols, wall.colW) > 0) gapped++
      }
    }
    // a gap is left where closing it would mean cropping a photo or stretching
    // text; small ones are fine, a hole taller than a row of tiles stays rare

    expect(gapped / runs).toBeLessThan(0.03)
  })
})

describe('a note\'s field', () => {
  it('is the one picked, or white, pink or blue by its id', async () => {
    const { noteField, FIELDS } = await import('../../src/lib/scrollWall')
    expect(noteField({ id: 'a', field: 'blue' })).toBe('blue')
    expect(noteField({ id: 'a', field: 'green' })).toBe(noteField({ id: 'a' }))
    const seen = new Set(Array.from({ length: 30 }, (_, i) => noteField({ id: `n${i}` })))
    expect([...seen].every(f => FIELDS.includes(f))).toBe(true)
    expect(seen.size).toBe(3)
  })
})

describe('a photo with the person\'s own words', () => {
  it('is never one column, and on a phone sits off the edge columns when it can', () => {
    const own = { type: 'journal', id: 'w', row: { id: 'w', kind: 'photo', image_url: 'u', entry: '', overlay: { texts: [{ text: 'did it.', x: 0.08, y: 0.7 }] } } }
    expect(widthsFor(own, { ratio: 0.8, cols: 4 })).toEqual([2])
    const wall = packWall([{ type: 'add', id: 'add' }, own], { cols: 4, width: 416, ratios: { w: 0.8 } })
    const t = wall.tiles.find(x => x.item.id === 'w')
    expect(t.col).toBe(1)
    expect(t.col + t.w).toBeLessThan(4)
  })
})
