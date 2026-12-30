// Phase 51c: a rose has a red foot, 30px, under its card. The packer places
// it at the card's height and the foot's together, for every shape, so
// nothing overlaps and the holes are no worse than without the feet.
import { describe, it, expect } from 'vitest'
import { packWall, wallOverlaps, wallHoles, wallGaps, ROSE_FOOT, footOf, tileHeight } from '../../src/lib/scrollWall'
import { weaveAnchors } from '../../src/lib/anchors'

const J = (id, row, anchor = false) => ({ type: 'journal', id, row: { id, entry: '', ...row }, ...(anchor ? { anchor: true, source: { id, ...row } } : {}) })
const MAKE = {
  photo: (id, a) => J(id, { kind: 'photo', image_url: 'u' }, a),
  words: (id, a) => J(id, { kind: 'entry', entry: 'tired, but the walk helped.' }, a),
  short: (id, a) => J(id, { kind: 'entry', entry: 'begin.' }, a),
  long: (id, a) => J(id, { kind: 'entry', entry: 'y '.repeat(100) }, a),
  quote: (id, a) => J(id, { kind: 'quote', entry: 'a made-up line to read again.' }, a),
  quote2: (id, a) => J(id, { kind: 'quote', entry: 'a made-up line to read again, long enough that it wants two rows of the full width to itself.' }, a),
  link: (id, a) => J(id, { kind: 'link', link_url: 'https://example.test', link_title: 'a title' }, a),
  linkWords: (id, a) => J(id, { kind: 'link', link_url: 'https://example.test', link_title: 'a title', quoted_text: 'words kept from the page.' }, a),
  sound: (id, a) => J(id, { kind: 'sound', audio_path: 'p', audio_ms: 9000 }, a),
  soundLine: (id, a) => J(id, { kind: 'sound', audio_path: 'p', audio_ms: 9000, entry: 'a line of its own' }, a),
}
const KINDS = Object.keys(MAKE)
const EDIT = { type: 'edit', id: 'edit' }
const SIZES = [[4, 346], [4, 419], [6, 700], [8, 936]] // a phone at 320 and 393, two desktops
const RATIOS = [0.5, 0.75, 1, 1.33, 1.78]

const rndOf = start => { let seed = start; return () => (seed = (seed * 16807) % 2147483647) / 2147483647 }
// a wall of n blooms with r roses woven through it; plain: the same wall
// with the same things in the same places, none of them a rose
function walls(rnd, n, r, tag) {
  const ratios = {}
  const make = (i, rose) => {
    const kind = KINDS[Math.floor(rnd() * KINDS.length)]
    const id = `${tag}-${rose ? 'r' : 'b'}${i}`
    if (kind === 'photo') ratios[id] = RATIOS[Math.floor(rnd() * RATIOS.length)]
    return [kind, id]
  }
  const others = Array.from({ length: n }, (_, i) => make(i, false))
  const roses = Array.from({ length: r }, (_, i) => make(i, true))
  const build = feet => [EDIT, ...weaveAnchors(others.map(([k, id]) => MAKE[k](id)), roses.map(([k, id]) => MAKE[k](id, feet)))]
  return { roses: build(true), plain: build(false), ratios }
}

describe('the foot and the packer (51c)', () => {
  it('a rose is 30px taller than the same bloom, in every shape; nothing else is', () => {
    expect(ROSE_FOOT).toBe(30)
    for (const [cols, width] of SIZES) {
      for (const kind of KINDS) {
        for (const ratio of kind === 'photo' ? RATIOS : [1]) {
          const ratios = { a: ratio }
          const rose = packWall([MAKE[kind]('a', true)], { cols, width, ratios }).tiles[0]
          const plain = packWall([MAKE[kind]('a')], { cols, width, ratios }).tiles[0]
          const tag = `${kind} ${cols}/${width}/${ratio}`
          expect(rose.foot, tag).toBe(30)
          expect(plain.foot, tag).toBe(0)
          // (alone on a wall a photo may take another of its widths)
          if (rose.shape === plain.shape) expect(rose.h, tag).toBe(plain.h + 30)
          // the card above is the height that bloom's tile would be in that shape
          expect(rose.h - rose.foot, tag).toBe(tileHeight(rose.item, rose.shape, { cols, colW: (width - 8 * (cols - 1)) / cols, ratio }))
        }
      }
    }
    expect(footOf({ id: 'x' })).toBe(0)
  })

  it('a rose that grows to close a gap grows its card, never its foot; its card stays within its cap', () => {
    const rnd = rndOf(11)
    let grown = 0
    for (const [cols, width] of SIZES) {
      for (let k = 0; k < 120; k++) {
        const { roses, ratios } = walls(rnd, 3 + Math.floor(rnd() * 12), 1 + Math.floor(rnd() * 5), `g${cols}-${k}`)
        const wall = packWall(roses, { cols, width, ratios })
        for (const t of wall.tiles) {
          expect(t.foot).toBe(t.item.anchor ? 30 : 0)
          if (!t.item.anchor) continue
          const card = t.h - t.foot
          expect(card).toBeGreaterThanOrEqual(t.need - 30 - 0.5) // never shorter than its shape
          expect(card).toBeLessThanOrEqual(t.cap - 30 + 0.5)
          if (card > t.need - 30 + 0.5) grown++
        }
      }
    }
    expect(grown).toBeGreaterThan(0)
  })

  for (const [name, pick] of [['no roses', () => 0], ['one rose', () => 1], ['five roses', () => 5]]) {
    it(`a wall with ${name}: no overlaps, every tile placed, and the holes are no worse than without the feet`, () => {
      const rnd = rndOf(51)
      let runs = 0, holed = 0, holedPlain = 0, gaps = 0, gapsPlain = 0
      for (const [cols, width] of SIZES) {
        for (let k = 0; k < 150; k++) {
          const { roses, plain, ratios } = walls(rnd, 1 + Math.floor(rnd() * 16), pick(), `${cols}-${k}`)
          const a = packWall(roses, { cols, width, ratios })
          const b = packWall(plain, { cols, width, ratios })
          expect(wallOverlaps(a)).toBe(0)
          expect(a.tiles.length).toBe(roses.length)
          runs++
          if (wallHoles(a, cols, a.colW) > 0) holed++
          if (wallHoles(b, cols, b.colW) > 0) holedPlain++
          gaps += wallGaps(a, cols)
          gapsPlain += wallGaps(b, cols)
        }
      }
      // walls with a hole taller than a row: no more of them than without the feet
      expect(holed).toBeLessThanOrEqual(holedPlain)
      // and the empty space inside the walls, summed, is at most a tenth over
      expect(gaps).toBeLessThanOrEqual(gapsPlain * 1.1)
    })
  }

  it('a wall of only roses, of every shape: no overlaps, and no more holes than the same wall without the feet', () => {
    const rnd = rndOf(5)
    let holes = 0, holesPlain = 0
    for (const [cols, width] of SIZES) {
      for (let k = 0; k < 80; k++) {
        const ratios = {}
        const n = 1 + Math.floor(rnd() * 5)
        const items = Array.from({ length: n }, (_, i) => {
          const kind = KINDS[(k + i) % KINDS.length]
          const id = `only-${cols}-${k}-${i}`
          if (kind === 'photo') ratios[id] = RATIOS[Math.floor(rnd() * RATIOS.length)]
          return MAKE[kind](id, true)
        })
        const wall = packWall([EDIT, ...items], { cols, width, ratios })
        expect(wallOverlaps(wall)).toBe(0)
        expect(wall.tiles.filter(t => t.foot === 30).length).toBe(n)
        const plain = packWall([EDIT, ...items.map(it => ({ type: it.type, id: it.id, row: it.row }))], { cols, width, ratios })
        holes += wallHoles(wall, cols, wall.colW)
        holesPlain += wallHoles(plain, cols, plain.colW)
      }
    }
    expect(holes).toBeLessThanOrEqual(holesPlain)
  })

  it('is the same wall every time', () => {
    const rnd = rndOf(3)
    const { roses, ratios } = walls(rnd, 9, 5, 's')
    const at = w => w.tiles.map(t => [t.item.id, t.col, t.w, Math.round(t.top), Math.round(t.h), t.foot])
    expect(at(packWall(roses, { cols: 4, width: 419, ratios }))).toEqual(at(packWall(roses, { cols: 4, width: 419, ratios })))
  })
})
