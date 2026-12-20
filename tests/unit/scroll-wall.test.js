import { describe, it, expect } from 'vitest'
import { packWall, widthsFor, shapesFor, planWall, fitsAt, wallKind, isLong, idHash, wallGaps, wallHoles, wallOverlaps, LONG_CHARS, textNatural } from '../../src/lib/scrollWall'

// a photo at its own proportions, or up to an eighth taller (a gap closed)
const photoOk = (t, ratio) => { const own = t.width / ratio; return t.h >= own - 1 && t.h <= own * 1.12 + 1 }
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
    expect(w(0.5).sort()).toEqual([1, 2]) // very tall: 1 or 2
  })

  it('picks the same width for the same card every time', () => {
    expect(idHash('abc')).toBe(idHash('abc'))
    expect(widthsFor(photo('p1'), { ratio: 1 })).toEqual(widthsFor(photo('p1'), { ratio: 1 }))
  })

  it('sets quotes across the whole width and keeps the add square square', () => {
    expect(shapesFor(quote('q'), { cols: 4 })).toEqual(['F'])
    expect(widthsFor(quote('q'), { cols: 4 })).toEqual([4])
    expect(widthsFor(quote('q'), { cols: 7 })).toEqual([7])
    expect(shapesFor(entry('l', 'y '.repeat(100)))).toEqual(['L'])
    // a note takes the shapes its words fit, and fill: one word is never a
    // tall block (a shape taller than a row only if its words need most of it)
    expect(shapesFor(note('n', 'BANKS')).sort()).toEqual(['S', 'W'])
    expect(shapesFor(note('n', 'take up space.'))).toContain('S')
    const long = 'Look discomfort in the eyes long enough for it to melt away. Or lay hands on it and turn it into what you need. Discomfort alchemy.'
    expect(shapesFor(note('n', long))).toEqual(['M'])
    // a word too wide for one column keeps a note out of it
    expect(fitsAt('incomprehensibilities', 98, 98, 14)).toBe(false)
    const wall = packWall([ADD, quote('q')], { cols: 4, width: 416 })
    const add = wall.tiles.find(t => t.kind === 'add')
    expect(add).toMatchObject({ col: 0, top: 0, w: 1 })
    expect(add.h).toBe(98)
  })
})

describe('packWall', () => {
  it('keeps every photo at its own proportions, or a little taller to close a gap', () => {
    const ratios = { a: 0.75, b: 1.78, c: 1, d: 0.5 }
    const wall = packWall([ADD, photo('a'), photo('b'), photo('c'), photo('d'), note('n')], { cols: 4, width: 416, ratios })
    for (const t of wall.tiles.filter(t => t.kind === 'photo')) expect(photoOk(t, ratios[t.item.id])).toBe(true)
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
    expect(n.h).toBeLessThanOrEqual(210)
  })

  it('lets a photo, not a short entry, close a small gap beside it', () => {
    // a photo a little shorter than the entry beside it: the photo grows
    const wall = packWall([photo('a'), entry('b', 'ok.'), quote('q')], { cols: 2, width: 204, ratios: { a: 1.1 } })
    const a = wall.tiles.find(t => t.item.id === 'a')
    const b = wall.tiles.find(t => t.item.id === 'b')
    expect(a.top).toBe(b.top)
    expect(wallGaps(wall, 2)).toBe(0)
    expect(b.h).toBe(b.need) // the entry stays its own size
    expect(a.h).toBeGreaterThan(a.need) // the photo takes the rest
    expect(photoOk(a, 1.1)).toBe(true)
    // a photo a little taller: the short entry doesn't stretch; a small gap stays
    const tall = packWall([photo('a'), entry('b', 'ok.'), quote('q')], { cols: 2, width: 204, ratios: { a: 0.9 } })
    const tb = tall.tiles.find(t => t.item.id === 'b')
    expect(tb.h).toBe(tb.need)
    expect(wallGaps(tall, 2)).toBeLessThan(24)
  })

  it('leaves the gap rather than stretch text past its cap', () => {
    // a tall photo with the person's words on it (two columns, never one) and a
    // short entry beside it: the entry grows to its cap and the gap stays
    const own = J('a', { kind: 'photo', image_url: 'u', overlay: { texts: [{ text: 'hi' }] } })
    const wall = packWall([own, entry('b', 'ok.'), quote('q')], { cols: 4, width: 416, ratios: { a: 0.4 } })
    const b = wall.tiles.find(t => t.item.id === 'b')
    const a = wall.tiles.find(t => t.item.id === 'a')
    expect(b.top).toBe(a.top)
    expect(b.h).toBeLessThanOrEqual(Math.round(b.need * 1.5))
    expect(wallGaps(wall, 4)).toBeGreaterThan(0)
  })

  it('gives a text tile the height of its shape, not of its words', () => {
    const wall = packWall([ADD, note('a', 'BANKS'), note('b', 'Take up space.'), entry('c')], { cols: 4, width: 416 })
    for (const t of wall.tiles) expect([98, 204]).toContain(t.need)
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

// David's Today (the wall that fell into one column): the add square, a photo
// with his own words on it, one without, then notes in bold type whose long
// words (discomfort, ambition, anxiety) keep every one of them two columns wide.
// Nothing on it can be one column but the plain photo.
describe('a wall with almost nothing one column wide', () => {
  const NOTES = ['sit with the discomfort', 'ambition is allowed', 'anxiety is weather', 'make room for discomfort', 'quiet ambition today']
  const shape = n => [
    ADD,
    J('p1', { kind: 'photo', image_url: 'u', overlay: { texts: [{ text: 'did it.', x: 0.1, y: 0.7 }] } }),
    photo('p2'),
    ...Array.from({ length: Math.max(0, n - 2) }, (_, i) => note(`n${i}`, NOTES[i % NOTES.length])),
  ]
  // the photos as the phone first draws them (square, not yet measured), and
  // at a few real proportions
  const RATIOS = [{}, { p1: 1, p2: 0.75 }, { p1: 0.75, p2: 1 }, { p1: 0.8, p2: 0.8 }]

  for (const n of [2, 3, 5, 7, 8, 12]) {
    it(`spreads ${n} things across both halves of the wall, at 416 and 419px`, () => {
      for (const width of [416, 419]) for (const ratios of RATIOS) {
        const wall = packWall(shape(n), { cols: 4, width, ratios })
        const row = wall.colW + wall.gap
        expect(wallOverlaps(wall)).toBe(0)
        expect(wall.tiles.length).toBe(n + 1)
        // two tiles side by side (not the add square) in the first three rows
        const top3 = wall.tiles.filter(t => t.kind !== 'add' && t.top < 3 * row)
        const side = top3.some(a => top3.some(b => a !== b && (a.col + a.w <= b.col || b.col + b.w <= a.col) && Math.abs(a.top - b.top) < row))
        expect(side, `n ${n} ${width} ${JSON.stringify(ratios)}`).toBe(true)
        // every column is used down to within two rows of the wall's bottom
        // edge (tiles are one or two rows tall), with no gap in it taller than a
        // row and a half (with only two photos the wall is one row of three
        // tiles: a tall photo's column may run on below it)
        for (let c = 0; c < 4; c++) {
          const spans = wall.tiles.filter(t => c >= t.col && c < t.col + t.w).map(t => [t.top, t.top + t.h]).sort((a, b) => a[0] - b[0])
          expect(spans.length, `column ${c} empty, n ${n}`).toBeGreaterThan(0)
          let y = 0
          for (const [a, b] of spans) { expect(a - y).toBeLessThanOrEqual(1.5 * row + 0.5); y = b + wall.gap }
          if (n > 2) expect(wall.height + wall.gap - y, `column ${c} stops short, n ${n} ${width} ${JSON.stringify(ratios)}`).toBeLessThanOrEqual(2 * row + 0.5)
        }
        // the old rules still hold
        for (const t of wall.tiles) {
          if (t.kind === 'photo') expect(Math.abs(t.width / t.h - (ratios[t.item.id] || 1))).toBeLessThan(0.01)
          if (TEXT.has(t.kind)) expect(t.h).toBeLessThanOrEqual(Math.round(t.need * 1.5) + 1)
        }
        const own = wall.tiles.find(t => t.item.id === 'p1')
        expect(own.w).toBe(2)
        expect(packWall(shape(n), { cols: 4, width, ratios })).toEqual(wall)
      }
    })
  }

  it('is not one column on a desktop either (6 or 7 columns: 1280px gives 6)', () => {
    for (const cols of [6, 7]) for (const ratios of RATIOS) for (const n of [7, 8, 12]) {
      const wall = packWall(shape(n), { cols, width: cols * 123.5 - 8, ratios })
      const row = wall.colW + wall.gap
      for (let c = 0; c < cols; c++) {
        const spans = wall.tiles.filter(t => c >= t.col && c < t.col + t.w).map(t => [t.top, t.top + t.h]).sort((a, b) => a[0] - b[0])
        expect(spans.length).toBeGreaterThan(0)
        let y = 0
        for (const [a, b] of spans) { expect(a - y).toBeLessThanOrEqual(1.5 * row); y = b + wall.gap }
        expect(wall.height + wall.gap - y, `cols ${cols} n ${n} column ${c}`).toBeLessThanOrEqual(2.5 * row)
      }
    }
  })
})

// David's Today in 10g: two photos with his words on them, long notes in bold
// type, a long entry and a quote. The wall mixes shapes like the mock (board 31,
// phone 2): small squares, strips, blocks, tall tiles, a 3x2 entry, a band.
describe('a wall of mixed shapes', () => {
  const own = (id, t) => J(id, { kind: 'photo', image_url: id, overlay: { texts: [{ text: t }] } })
  const NOTES10G = [
    "You must match time's swiftness with your speed in using it.",
    'Look discomfort in the eyes long enough for it to melt away. Or lay hands on it and turn it into what you need. Discomfort alchemy.',
    "Stop mistaking your ambition for anxiety. It's not feeling small, you're feeling the need to be bigger than you are right now.",
    'BANKS',
    'Take up space.',
  ]
  const ENTRY = 'i keep saying i need more time. what i think i need is one quiet hour with nothing in it. not a plan, not a list. yesterday i got twenty minutes by accident, on the walk home, and it did more than a whole evening.'
  const david = (k = '') => [
    own(`p1${k}`, 'KEEP TRYING TO WIN HER'), own(`p2${k}`, 'STRONG MIND IN A STRONG BODY.'),
    entry(`e1${k}`, ENTRY), J(`q1${k}`, { kind: 'quote', entry: 'you don’t have to be certain to begin.' }),
    ...NOTES10G.map((t, i) => note(`n${i}${k}`, t)),
  ]
  const RATIOS = [{}, { p1: 0.75, p2: 0.8 }, { p1: 1, p2: 0.75 }]
  const same = (a, b) => a.w === b.w && Math.abs(a.need - b.need) < 2
  const touch = (a, b, gap) => {
    const over = (p, q) => Math.min(p[1], q[1]) - Math.max(p[0], q[0]) > 1
    const near = (p, q) => Math.abs(p[1] + gap - q[0]) < 2 || Math.abs(q[1] + gap - p[0]) < 2
    const ax = [a.left, a.left + a.width], bx = [b.left, b.left + b.width], ay = [a.top, a.top + a.h], by = [b.top, b.top + b.h]
    return (over(ax, bx) && near(ay, by)) || (over(ay, by) && near(ax, bx))
  }

  it('has the entry 215 characters long, a long one', () => {
    expect(ENTRY.length).toBeGreaterThan(LONG_CHARS)
  })

  for (const width of [416, 419]) for (const twice of [false, true]) {
    it(`mixes shapes at ${width}px${twice ? ', twice over' : ''}`, () => {
      for (const r of RATIOS) {
        const items = [ADD, ...david(), ...(twice ? david('b') : [])]
        const ratios = { ...r, ...(twice ? Object.fromEntries(Object.entries(r).map(([k, v]) => [`${k}b`, v])) : {}) }
        const wall = packWall(items, { cols: 4, width, ratios })
        const tag = `${width} ${JSON.stringify(r)}`
        expect(wallOverlaps(wall)).toBe(0)
        expect(wall.tiles).toHaveLength(items.length)
        expect(wall.tiles[0]).toMatchObject({ kind: 'add', col: 0, top: 0 })
        const inOrder = items.map(it => wall.tiles.find(t => t.item === it))
        // any 12 in a row (or the whole wall, if shorter): a third at least one
        // column wide, and a band across the full width
        for (let i = 0; i + Math.min(12, inOrder.length) <= inOrder.length; i++) {
          const run = inOrder.slice(i, i + 12)
          // (as many as can be: a photo with his words, the long entry, the
          // quote and the longest notes can't be one column)
          const can = run.filter(t => planWall([t.item], { cols: 4, colW: wall.colW, ratios })[0].keys.some(k => k === 'S' || k === 'T' || k === 'P1')).length
          expect(run.filter(t => t.w === 1).length, tag).toBeGreaterThanOrEqual(Math.min(4, Math.ceil(run.length / 3), can))
          expect(run.some(t => t.w === 4), tag).toBe(true)
        }
        // never three alike in a row
        for (let i = 2; i < inOrder.length; i++) expect(same(inOrder[i], inOrder[i - 1]) && same(inOrder[i], inOrder[i - 2]), `${tag} at ${i}`).toBe(false)
        // a note is never a slab: two rows at most; a long entry 3 wide, as
        // tall as its words and "read more", two rows at most
        for (const t of wall.tiles) {
          if (t.kind === 'note') expect(t.h, `${tag} ${t.item.id}`).toBeLessThanOrEqual(210)
          if (t.kind === 'long') {
            expect(t.w).toBe(3)
            expect(t.h).toBeLessThanOrEqual(Math.round(2 * wall.colW + wall.gap))
            expect(t.h).toBeLessThanOrEqual(textNatural(t.item, 'L', { cols: 4, colW: wall.colW }) + 1)
          }
          if (t.kind === 'quote') expect(t.w).toBe(4)
          if (t.kind === 'photo') {
            expect(photoOk(t, ratios[t.item.id] || 1)).toBe(true)
            expect(t.w).toBeGreaterThanOrEqual(2) // his words on both
          }
        }
        // no more than two notes of one colour touching
        const notes = wall.tiles.filter(t => t.kind === 'note')
        for (const t of notes) {
          const seen = new Set([t]), stack = [t]
          while (stack.length) { const a = stack.pop(); for (const b of notes) if (!seen.has(b) && b.field === t.field && touch(a, b, wall.gap)) { seen.add(b); stack.push(b) } }
          expect(seen.size, `${tag} ${t.item.id}`).toBeLessThanOrEqual(2)
        }
        // the column beside the add square is filled, and no gap is taller than
        // a row and a half (photos at their own proportions don't end on a row)
        expect(wall.tiles.some(t => t.kind !== 'add' && t.col <= 1 && t.col + t.w > 1 && t.top < wall.colW)).toBe(true)
        expect(wallHoles(wall, 4, 1.5 * (wall.colW + wall.gap)), tag).toBe(0)
        expect(packWall(items, { cols: 4, width, ratios })).toEqual(wall)
      }
    })
  }

  it('sets plain portrait photos one column, then two, by turns', () => {
    const items = [ADD, ...['a', 'b', 'c', 'd'].map(photo)]
    const ratios = { a: 0.75, b: 0.75, c: 0.8, d: 0.75 }
    const plan = planWall(items, { cols: 4, colW: 98, ratios })
    const ws = plan.slice(1).map(p => p.size[0])
    for (let i = 1; i < ws.length; i++) expect(ws[i]).not.toBe(ws[i - 1])
  })

  it('works on a desktop with the same shapes', () => {
    for (const cols of [6, 7]) {
      const wall = packWall([ADD, ...david()], { cols, width: cols * 123.5 - 8 })
      expect(wallOverlaps(wall)).toBe(0)
      for (const t of wall.tiles) if (t.kind === 'note') expect(t.h).toBeLessThanOrEqual(Math.round(2 * wall.colW + wall.gap + 6))
      expect(wall.tiles.find(t => t.kind === 'quote').w).toBe(cols)
    }
  })
})

// Phase 13d: the wall in 13c-wall: one-column notes beside two-column ones, a
// short green note beside a photo, one blue long entry. No text tile is a
// slab of colour: at most a quarter taller than its words need (a one-row
// tile, the least there is, aside); a long entry as tall as its words.
describe('text tiles are never slabs (13d)', () => {
  const W = (id, entry, more = {}) => J(id, { entry, ...more })
  const LONG = 'i keep saying i need more time. what i think i need is one quiet hour with nothing in it. not a plan, not a list. yesterday i got twenty minutes by accident, on the walk home.'
  const items = () => [
    ADD,
    W('w1', 'take up space.', { tile_bg: 'pink' }),
    W('w2', 'one quiet hour is enough to start.', { tile_bg: 'gold' }),
    W('w3', 'you don’t have to be certain to begin.', { kind: 'quote', tile_bg: 'sage' }),
    W('w4', LONG, { tile_bg: 'blue' }),
    W('w5', 'rest is part of the work.', { tile_bg: 'green' }),
    W('w6', 'slower is not the same as behind.'),
    photo('w7'),
    W('w8', 'everything you want is on the other side of discomfort.', { kind: 'quote' }),
    { type: 'note', id: 'note-n1', card: { id: 'n1', text: 'Take up space.', tile_bg: 'ink' } },
    { type: 'note', id: 'note-n2', card: { id: 'n2', text: 'Slower is not the same as behind.' } },
  ]
  const check = (wall, cols, tag) => {
    const opts = { cols, colW: wall.colW, gap: wall.gap }
    for (const t of wall.tiles) {
      if (t.kind === 'note' || t.kind === 'entry') {
        const natural = textNatural(t.item, t.shape, opts)
        expect(t.h, `${tag} ${t.item.id} ${t.shape}`).toBeLessThanOrEqual(Math.max(Math.round(wall.colW), Math.floor(1.25 * natural)) + 1)
      }
      if (t.kind === 'long') expect(t.h, `${tag} long`).toBeLessThanOrEqual(textNatural(t.item, 'L', opts) + 1)
      if (t.kind === 'quote') expect(t.h, `${tag} ${t.item.id}`).toBeLessThanOrEqual(Math.round(2 * wall.colW + wall.gap))
    }
    expect(wallOverlaps(wall)).toBe(0)
    // no hole taller than a row and a half
    expect(wallHoles(wall, cols, 1.5 * (wall.colW + wall.gap)), tag).toBe(0)
  }

  for (const ratio of [1, 0.75, 1.33]) {
    it(`on a phone (photo ${ratio})`, () => {
      for (const width of [416, 419]) check(packWall(items(), { cols: 4, width, ratios: { w7: ratio } }), 4, `${width}/${ratio}`)
    })
  }
  it('on a desktop', () => {
    for (const cols of [6, 7, 8]) check(packWall(items(), { cols, width: cols * 118 - 8, ratios: { w7: 1 } }), cols, `desk ${cols}`)
  })
  it('the three short coloured ones are one row tall, the long one no taller than its words', () => {
    const wall = packWall(items(), { cols: 4, width: 416, ratios: { w7: 1 } })
    const by = id => wall.tiles.find(t => t.item.id === id)
    for (const id of ['w1', 'w5', 'note-n1']) expect(by(id).h, id).toBeLessThanOrEqual(Math.round(wall.colW) + 1)
    const long = by('w4')
    expect(long.h).toBeLessThan(Math.round(2 * wall.colW + wall.gap))
    expect(long.h).toBeGreaterThanOrEqual(Math.round(wall.colW))
  })
})
