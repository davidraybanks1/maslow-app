import { describe, it, expect } from 'vitest'
import { gridShape, packScroll, LONG_ENTRY } from '../../src/lib/todayBloom'

const J = (id, row) => ({ type: 'journal', id, row: { id, entry: '', ...row } })
const photo = id => J(id, { kind: 'photo', image_url: 'u' })
const entry = (id, n = 20) => J(id, { entry: 'x'.repeat(n) })
const note = id => ({ type: 'note', id, card: { text: 'take up space.' } })
const link = id => J(id, { kind: 'link', link_url: 'https://example.test', link_title: 'a line' })
const quote = id => J(id, { kind: 'quote', entry: 'begin.' })

const cells = g => {
  const m = new Map()
  for (const t of g.tiles) for (let r = t.row; r < t.row + t.h; r++) for (let c = t.col; c < t.col + t.w; c++) {
    const k = `${r},${c}`
    if (m.has(k)) throw new Error(`overlap at ${k}`)
    m.set(k, t)
  }
  return m
}

describe('gridShape', () => {
  it('sizes tiles by kind', () => {
    expect(gridShape(note('n'))).toMatchObject({ w: 2, h: 1, text: true })
    expect(gridShape(link('l'))).toMatchObject({ w: 2, h: 1 })
    expect(gridShape(quote('q'))).toMatchObject({ w: 4, h: 1 })
    expect(gridShape(entry('e'))).toMatchObject({ shape: 'entry', w: 1, h: 1 })
    expect(gridShape(entry('e', LONG_ENTRY + 1))).toMatchObject({ shape: 'long', w: 3, h: 2 })
  })
  it('takes photos in turn: 2x2, 1x1, 1x3 (tall), 1x1', () => {
    expect([0, 1, 2, 3, 4].map(i => { const s = gridShape(photo('p'), i); return `${s.w}x${s.h}` }))
      .toEqual(['2x2', '1x1', '1x3', '1x1', '2x2'])
    expect(gridShape(photo('p')).text).toBe(false)
  })
})

describe('packScroll', () => {
  it('fills every cell, with no overlap', () => {
    const g = packScroll([entry('a', 80), photo('b'), photo('c'), photo('d'), entry('e'), quote('f'), link('g'), note('h')], 4)
    const m = cells(g)
    expect(g.holes).toBe(0)
    expect(m.size).toBe(g.rows * 4)
  })

  it('is the same every time for the same things', () => {
    const items = [photo('a'), entry('b', 90), note('c'), link('d'), photo('e')]
    expect(packScroll(items, 4)).toEqual(packScroll(items, 4))
  })

  it('keeps the top-right corner for a photo when there is one', () => {
    const g = packScroll([entry('a', 80), entry('b'), note('c'), photo('d')], 4)
    expect(cells(g).get('0,3').text).toBe(false)
    expect(g.padTop).toBe(false)
  })

  it('asks for room above when only words could go in the corner', () => {
    const g = packScroll([entry('a', 80), note('b'), quote('c')], 4)
    expect(g.holes).toBe(0)
    expect(g.padTop).toBe(true)
  })

  it('marks the tiles that run off either edge', () => {
    const g = packScroll([quote('q')], 4)
    expect(g.tiles[0]).toMatchObject({ edgeL: true, edgeR: true, w: 4 })
  })

  it('never leaves a hole, on 4, 6 or 8 columns', () => {
    let seed = 7
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const makers = [photo, photo, entry, id => entry(id, 90), note, link, quote]
    for (const cols of [4, 6, 8]) {
      for (let k = 0; k < 600; k++) {
        const n = 1 + Math.floor(rnd() * 14)
        const items = Array.from({ length: n }, (_, i) => makers[Math.floor(rnd() * makers.length)](`i${i}`))
        const g = packScroll(items, cols)
        expect(g.holes).toBe(0)
        expect(cells(g).size).toBe(g.rows * cols)
        expect(g.tiles.length).toBe(n)
      }
    }
  })
})
