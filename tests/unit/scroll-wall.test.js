import { describe, it, expect } from 'vitest'
import { packWall, widthsFor, wallKind, isLong, idHash, wallGaps, wallOverlaps, LONG_CHARS } from '../../src/lib/scrollWall'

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

  it('grows a text tile to close the gap beside a photo', () => {
    const wall = packWall([ADD, photo('a'), entry('b'), entry('c'), quote('q')], { cols: 4, width: 416, ratios: { a: 0.5 } })
    expect(wallGaps(wall, 4)).toBe(0)
  })

  it('grows a tile that measured taller than the guess', () => {
    const a = packWall([ADD, note('n')], { cols: 4, width: 416 })
    const b = packWall([ADD, note('n')], { cols: 4, width: 416, minH: { n: 300 } })
    expect(b.tiles[1].h).toBe(300)
    expect(a.tiles[1].h).toBeLessThan(300)
  })

  it('never overlaps, and leaves no gap in an everyday mix, on 4, 6 or 8 columns', () => {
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
        runs++
        if (wallGaps(wall, cols) > 1) gapped++
      }
    }
    // a gap is left only where closing it would mean cropping or stretching a
    // photo; keep that rare
    expect(gapped / runs).toBeLessThan(0.03)
  })
})
