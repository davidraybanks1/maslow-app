// Today's scroll: a masonry wall (design canvas board 32, "Today, round two").
// Columns of equal width (4 on a phone, 6 to 8 on a desktop); every tile
// takes one of a few shapes (SHAPES; design canvas board 31, phone 2), the
// same card always the same, so the wall mixes small squares, strips, blocks,
// tall tiles, a 3x2 entry and full-width bands:
//   photo    its own proportions: portrait or square 1 or 2 columns (a plain
//            one 1 then 2 by turns; one with the person's words never 1),
//            landscape 3 or 4. Never stretched.
//   add      S, the add square (no longer on Today's wall; kept for the packer)
//   edit     S, the edit square: the last column of the first row, which it
//            closes (the first card starts that row at the left edge)
//   note     S, W, T or M: a shape its words fit at that shape's least type
//   entry    the same; a long one L (its first lines, a fade, "+ read more")
//   quote    F, the full width (F2 if it needs two rows)
//   link     W; with words kept from the page, a quote's F (or F2)
//   sound    A (2 columns, one row) or, with the person's own line, AL (4
//            columns, 124px on a phone: a row and a quarter). Never grows.
// A text tile is as tall as its shape, not its words: the words take the
// largest type that fits it (TYPE), and if they don't fit even the least, as
// many lines as fit show, fading, and it opens in place. Along the order given
// the shapes mix (planWall): a third or more one column wide where they can
// be, never three alike in a row; and no more than two notes of one colour
// touch (colourNotes).
// Placing (a skyline packer): each tile goes where it sits lowest, leftmost on
// a tie, in the order given, so the same things always make the same wall.
// Where a tile would leave a gap under it, the text tile above the gap grows
// down to close it (by half again at most, never past two rows); a gap above
// a photo can't be closed that way, so another shape the tile may take is
// tried, then a tile a little further on that fits the low columns (the same
// when a column falls a third of a row behind, or the next tile would strand
// one). A column must not be left behind either: leaving one (that nothing
// still to come can fill) costs like a gap. The shapes are planned a few ways
// and each packed a few ways; the wall with the least empty space inside it,
// and the fewest faults in its mix, is kept. If nothing fits, the gap stays.
// Tiles stand 8px apart both ways; the bottom edge may be uneven.
import { isBg } from './wordsStyle'
import { tileKind, tileText, linkFace } from './todayBloom'

export const GAP = 8
// A rose's red foot (phase 51c), px: it sits under the card and covers
// nothing, so a rose's tile is this much taller than the same bloom's would
// be. The packer places it at that height; the card above keeps the shape's,
// and when a tile grows to close a gap it is the card that grows.
export const ROSE_FOOT = 30
export const footOf = item => (item?.anchor ? ROSE_FOOT : 0)
export const LONG_CHARS = 160
const LOOK_AHEAD = 12 // how far ahead a tile may be taken early to close a gap
const SLACK = 24 // px of extra space under a tile that reads as spacing, not a hole
const TEXT_CAP = 1.25 // a text tile is at most this times the height its words need (or its shape's base, if more)
const PHOTO_CAP = 1.12 // a photo may grow this much to close a gap (a little more of it cropped in the tile)
const LINK_CAP = 1.25 // a link's tile, likewise
const LINK_FOOT = 52 // px under a link's words: its title and its site, and the space between
const LINK_LH = 1.1 // the line height a link's words are set at (bloom.module.css .linkWords)
const STRETCH_WAIT = 240 // px of growing (summed over columns) worth taking another tile first

// A note's field off the wall: the background the person chose (tile_bg, any
// of the palette), or the one it came with, or white, pink or blue by its id
// (on the wall, colourNotes keeps three of one from touching).
export const FIELDS = ['white', 'pink', 'blue']
export function noteField(card = {}) {
  if (isBg(card.tile_bg)) return card.tile_bg
  return FIELDS.includes(card.field) ? card.field : FIELDS[idHash(card.id) % FIELDS.length]
}

// A stable small number from an id: the same card always picks the same width.
export function idHash(id) {
  let h = 0
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) | 0
  return Math.abs(h)
}

// ── Today's fresh order (20c) ──────────────────────────────────────────────
// A small seeded generator (mulberry32): the same seed, the same numbers.
export function seededRandom(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// A string to 32 bits (FNV-1a), to mix a card's id into the seed.
function hash32(s) {
  let h = 0x811C9DC5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193)
  return h >>> 0
}

// The wall's cards in a fresh order for this seed: a pure function of
// (items, seed, first). Each card's place comes from the seed and its own id
// (its own draw from the seeded generator), never from its neighbours, so a
// filter, a deletion or a saved edit leaves the others in the same order, and
// the order the items arrive in doesn't matter. A plain Fisher-Yates over the
// current list would reshuffle everything whenever one card went.
//   items  [{ id, ... }] the cards (no add or edit square)
//   first  ids shown first, in this order (cards just added this session)
// -> a new array; items is not changed.
export function shuffleWall(items = [], seed = 0, first = []) {
  const ahead = first.map(id => items.find(it => it.id === id)).filter(Boolean)
  const key = new Map(items.map(it => [it.id, seededRandom((seed ^ hash32(String(it.id))) >>> 0)()]))
  const rest = items
    .filter(it => !ahead.includes(it))
    .sort((a, b) => key.get(a.id) - key.get(b.id) || (String(a.id) < String(b.id) ? -1 : 1))
  return [...ahead, ...rest]
}

// A long entry: more than LONG_CHARS characters, or any line break.
export function isLong(text) {
  const t = String(text || '').trim()
  return t.length > LONG_CHARS || /\n/.test(t)
}

// What an item is on the wall.
export function wallKind(item) {
  if (item.type === 'add') return 'add'
  if (item.type === 'edit') return 'edit'
  if (item.type === 'note') return 'note'
  const kind = tileKind(item.row)
  if (kind === 'entry') return isLong(tileText(item.row)) ? 'long' : 'entry'
  return kind // photo | link | quote | sound
}

// A photo carrying the person's own words (its overlay text)
export function ownWords(item) {
  return !!item.row?.overlay?.texts?.some(t => String(t?.text || '').trim())
}

// The shapes a tile takes, [columns, rows] (a row is one column's width, so
// S is square): every tile is one of these, the same card always the same.
//   S 1x1  W 2x1  T 1x2  M 2x2  L 3x2 (a long entry)  F the full width, one
//   row (F2: two, for a quote that needs them). A photo is 1 to 4 columns wide
//   and as tall as its own proportions make it.
export const SHAPES = { S: [1, 1], W: [2, 1], T: [1, 2], M: [2, 2], L: [3, 2], F: [0, 1], F2: [0, 2], A: [2, 1], AL: [4, 124 / 98] }
// a sound with its line: as tall as 124px is on a phone's 98px column
const SOUND_LINE_ROWS = 124 / 98
// The type a text tile's words may take in each shape, px [least, most]: the
// wall uses the largest size at which they fit without splitting a word.
export const TYPE = {
  note: { S: [14, 18], T: [14, 18], W: [16, 21], M: [18, 26] },
  entry: { S: [14, 16], T: [14, 16], W: [14, 17], M: [15, 20] },
  quote: { F: [16, 24], F2: [16, 24] },
}
const PAD = 10 // a text tile's padding a side (13px more at a phone's edge)
// the face of each kind of text: average and widest letter, in em, and line height
// (measured in Schibsted Grotesk: a capital is about 0.67em in bold)
const FACE = { note: { em: 0.48, word: 0.5, lh: 1.06 }, entry: { em: 0.46, word: 0.47, lh: 1.2 }, quote: { em: 0.48, word: 0.5, lh: 0.98 } }
const wordW = (w, size, face) => [...w].reduce((s, ch) => s + (ch !== ch.toLowerCase() ? 0.68 : face.word), 0) * size

// A guess at the lines some words take at a width.
export function lineCount(text, { width, size, charEm = 0.52 }) {
  const per = Math.max(1, Math.floor(width / (size * charEm)))
  let lines = 0
  for (const para of String(text || '').split('\n')) {
    let line = 0
    lines += 1
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const len = word.length + (line ? 1 : 0)
      if (line + len > per && line) { lines += 1; line = word.length } else line += len
    }
  }
  return Math.max(1, lines)
}

// Do these words fit a box of w by h px at this size, no word split? (A guess
// for choosing a shape; the wall measures the real thing when it draws.)
export function fitsAt(text, w, h, size, face = FACE.note) {
  const inner = w - 2 * PAD - 6, tall = h - 2 * PAD
  const words = String(text || '').trim().split(/\s+/).filter(Boolean)
  if (words.some(x => wordW(x, size, face) > inner)) return false
  return lineCount(text, { width: inner, size, charEm: face.em }) * size * face.lh <= tall
}

// A shape's size in px: [columns, height] (a photo's height from its ratio).
function shapePx(key, { cols, colW, gap, ratio = 1 }) {
  if (key[0] === 'P') { const w = Number(key.slice(1)); return [w, Math.round((w * colW + (w - 1) * gap) / ratio)] }
  const [w, r] = SHAPES[key]
  if (key === 'A' || key === 'AL') return [Math.min(w, cols), Math.round(key === 'AL' ? SOUND_LINE_ROWS * colW : colW)]
  return [w || cols, Math.round(r * colW + (r - 1) * gap)]
}

// A shape's size: [columns, px tall] (for a preview of a tile off the wall).
export function shapeSize(key, { cols = 4, colW = 98, gap = GAP, ratio = 1 } = {}) {
  return shapePx(key, { cols, colW, gap, ratio })
}

// The height a text tile's words need, px, in a shape: at the size the tile
// sets them (the largest in its TYPE range that fits), with its padding. A
// long entry: its words at the long tile's size, the "read more" strip under
// them. Words that don't fit the shape at all fill it (they fade).
const naturals = new WeakMap()
export function textNatural(item, shape, { cols = 4, colW = 98, gap = GAP } = {}) {
  const key = `${shape}|${cols}|${Math.round(colW * 10)}|${gap}`
  let memo = naturals.get(item)
  if (!memo) { memo = new Map(); naturals.set(item, memo) }
  if (memo.has(key)) return memo.get(key)
  const kind = wallKind(item)
  const [w, h] = shapePx(shape, { cols, colW, gap })
  const width = w * colW + (w - 1) * gap
  let need = h
  if (kind === 'long') {
    const lines = lineCount(tileText(item.row), { width: width - 2 * LONG_PAD, size: LONG_SIZE, charEm: FACE.entry.em })
    need = Math.ceil(LONG_PAD + lines * LONG_SIZE * LONG_LH + LONG_FOOT)
  } else if (kind === 'note' || kind === 'entry' || kind === 'quote') {
    const [text, type] = textOf(item, kind)
    const range = TYPE[type]?.[shape]
    if (range) {
      for (let size = range[1]; size >= range[0]; size--) {
        if (!fitsAt(text, width, h, size, FACE[type])) continue
        need = Math.ceil(lineCount(text, { width: width - 2 * PAD - 6, size, charEm: FACE[type].em }) * size * FACE[type].lh + 2 * PAD)
        break
      }
    }
  }
  memo.set(key, need)
  return need
}
// a long entry on the wall: 14.5px words, 12px in, a 34px "read more" strip
const LONG_SIZE = 14.5, LONG_LH = 1.28, LONG_PAD = 12, LONG_FOOT = 34

// A tile's height in a shape, px: the shape's, but a long entry is as tall as
// its words and the "read more" strip, at most the shape (then it fades), at
// least one row.
export function tileHeight(item, shape, { cols = 4, colW = 98, gap = GAP, ratio = 1 } = {}) {
  const h = shapePx(shape, { cols, colW, gap, ratio })[1]
  if (wallKind(item) !== 'long') return h
  return Math.min(h, Math.max(Math.round(colW), textNatural(item, shape, { cols, colW, gap })))
}

// The text of a text tile, and which TYPE it is set in.
function textOf(item, kind) {
  if (kind === 'note') return [item.card?.text || '', 'note']
  if (kind === 'quote') return [tileText(item.row), 'quote']
  return [tileText(item.row), 'entry']
}

// The shapes an item may take, the one it would rather take first (by its id).
// A note or short entry takes a shape its words fit at that shape's least
// size; one that fits none is set in M with as many lines as fit.
export function shapesFor(item, { cols = 4, colW = 98, gap = GAP, ratio = 1 } = {}) {
  const kind = wallKind(item)
  const h = idHash(item.id)
  const pick = (a, b) => (h % 2 ? [a, b] : [b, a])
  const full = w => Math.max(1, Math.min(w, cols))
  if (kind === 'add' || kind === 'edit') return ['S']
  if (kind === 'long') return ['L']
  if (kind === 'link') {
    // with words kept from the page it is a quote of that length: the full
    // width, one row if they fit above its title and site, else two (47)
    const words = linkFace(item.row).words
    if (!words) return ['W']
    const width = cols * colW + (cols - 1) * gap
    return [fitsAt(words, width, Math.round(colW) - LINK_FOOT, TYPE.quote.F[0], { ...FACE.quote, lh: LINK_LH }) ? 'F' : 'F2']
  }
  if (kind === 'sound') return [String(item.row?.entry || '').trim() ? 'AL' : 'A']
  if (kind === 'photo') {
    let ws
    if (ratio > 1.2) ws = ratio >= 1.6 ? [4, 3] : pick(3, 4) // landscape
    else if (ownWords(item)) ws = [2] // the person's words on it: never one column
    else ws = pick(1, 2) // portrait or square
    return [...new Set(ws.map(full))].map(w => `P${w}`)
  }
  const [text, type] = textOf(item, kind)
  const fits = key => { const [w, ht] = shapePx(key, { cols, colW, gap }); return fitsAt(text, w * colW + (w - 1) * gap, ht, TYPE[type][key][0], FACE[type]) }
  if (kind === 'quote') return [fits('F') ? 'F' : 'F2']
  const ok = ['S', 'W', 'T', 'M'].filter(fits)
  if (!ok.length) return ['M']
  // never a slab: a shape taller than a row only if its words fill it (it is
  // at most TEXT_CAP times what they need); else the least of those they fit
  const snug = ok.filter(k => { const ht = shapePx(k, { cols, colW, gap })[1]; return ht <= colW + 0.5 || ht <= TEXT_CAP * textNatural(item, k, { cols, colW, gap }) })
  const pool = snug.length ? snug : [ok.reduce((a, b) => (shapePx(b, { cols, colW, gap })[1] < shapePx(a, { cols, colW, gap })[1] ? b : a))]
  const k = h % pool.length
  return [...pool.slice(k), ...pool.slice(0, k)]
}

// The widths (columns) an item may take, the one it would rather take first.
export function widthsFor(item, opts = {}) {
  return [...new Set(shapesFor(item, opts).map(k => shapePx(k, { cols: 4, colW: 98, gap: GAP, ...opts })[0]))]
}

// Choosing shapes along the wall, in order, so they mix: one tile in every
// three at most is wider than a column if a narrow one can be had, never three
// alike (the same width and height) in a row, and a portrait or square photo
// without words on it one column, then two, by turns. -> each item's shapes,
// the chosen one first.
// prefer: how a note or short entry orders the shapes its words fit before
// that: 'id' (by its id), 'small' (the least first) or 'big'.
const SMALL = ['S', 'W', 'T', 'M']
export function planWall(items, { cols = 4, colW = 98, gap = GAP, ratios = {}, prefer = 'id' } = {}) {
  const plan = []
  let turn = null // the next plain portrait photo: one column or two
  for (const item of items) {
    const kind = wallKind(item)
    const ratio = kind === 'photo' ? (ratios[item.id] || 1) : 1
    let keys = shapesFor(item, { cols, colW, gap, ratio })
    const px = k => shapePx(k, { cols, colW, gap, ratio })
    if (prefer !== 'id' && (kind === 'note' || kind === 'entry')) {
      keys = [...keys].sort((a, b) => SMALL.indexOf(a) - SMALL.indexOf(b))
      if (prefer === 'big') keys.reverse()
    }
    const plain = kind === 'photo' && ratio <= 1.2 && !ownWords(item) && keys.length > 1
    if (plain) {
      if (turn == null) turn = px(keys[0])[0]
      keys = [...keys].sort((a, b) => (px(a)[0] === turn ? 0 : 1) - (px(b)[0] === turn ? 0 : 1))
      turn = turn === 1 ? 2 : 1
    }
    const last2 = plan.slice(-2).map(p => p.size)
    // a narrow one when neither of the last two was, or fewer than 4 of the
    // last 11 were (so any 12 in a row have 4, where narrow ones can be had)
    const narrow = plan.slice(-11).filter(p => p.size[0] === 1).length
    if (!plain && ((last2.length === 2 && last2.every(s => s[0] > 1)) || narrow < 4)) {
      // (then only narrow: S or T, whichever packs better)
      const ones = keys.filter(k => px(k)[0] === 1)
      if (ones.length) keys = ones
    }
    // never three alike in a row
    const same = k => last2.length === 2 && last2.every(s => s[0] === px(k)[0] && Math.abs(s[1] - px(k)[1]) < 2)
    if (same(keys[0])) {
      const other = keys.find(k => !same(k))
      if (other) keys = [other, ...keys.filter(k => k !== other)]
    }
    plan.push({ item, kind, ratio, keys, size: px(keys[0]) })
  }
  return plan
}

// may grow to close a gap (each to its own cap: see put); a photo a little
const GROWS = new Set(['note', 'entry', 'long', 'quote', 'link', 'photo'])
const TEXTISH = new Set(['note', 'entry', 'long', 'quote', 'link'])
// the squares that are controls, not cards: placed first, in the first row (packOnce)
const TOOLS = new Set(['add', 'edit'])

// How a wall is packed (each way is tried and the best wall kept):
//   mode  how a column left behind (one alone, that no one-column tile still
//         to come can fill) weighs against a gap under a tile: 'tie' only
//         between places with no gap, 'row' against a gap of up to one row,
//         'sum' the same as any gap
//   high  a place a row or more higher beats the width a tile would rather take
//   even  any column more than a row behind the deepest counts as left behind
//   alone don't count on a one-column tile still to come filling a lone column
const POLICIES = [
  { mode: 'tie' },
  { mode: 'row' },
  { mode: 'sum' },
  { mode: 'row', high: true },
  { mode: 'sum', high: true },
  { mode: 'row', even: true },
  { mode: 'sum', even: true },
  { mode: 'sum', even: true, high: true },
  { mode: 'row', alone: true },
  { mode: 'sum', alone: true },
  { mode: 'sum', even: true, alone: true },
]
const PREFER = ['id', 'small', 'big'] // the shapes are planned these ways too
const HOLE_WEIGHT = 5
const MIX_WEIGHT = 300 // px of empty space a fault in the mix counts as (a hole a row tall counts more)

// What's off in a wall's mix, along the order given: in any 12 in a row (or
// all, if fewer), fewer than a third (4) one column wide where they could be,
// and three alike (the same width and height) in a row.
export function mixFaults(wall, items, narrow) {
  const byItem = new Map(wall.tiles.map(t => [t.item, t]))
  const ts = items.map(it => byItem.get(it)).filter(Boolean)
  let faults = 0
  const n = Math.min(12, ts.length)
  for (let i = 0; i + n <= ts.length; i++) {
    const run = ts.slice(i, i + n)
    const want = Math.min(4, Math.ceil(run.length / 3), run.filter(t => narrow.has(t.item)).length)
    faults += Math.max(0, want - run.filter(t => t.w === 1).length)
  }
  const same = (a, b) => a.w === b.w && Math.abs(a.need - b.need) < 2
  for (let i = 2; i < ts.length; i++) if (same(ts[i], ts[i - 1]) && same(ts[i], ts[i - 2])) faults++
  return faults
} // a gap taller than a tile counts this many times over

// items: [{ type, id, row | card }] in order. ratios: id -> width / height of
// a photo (1 until known). minH: id -> the least height a tile needs (from the
// wall's own measuring). -> { tiles: [{ item, kind, col, w, top, h, left, width,
// edgeL, edgeR, foot }], height, colW, gap, empty }. An item with `anchor` is a
// rose: its h is its card and its foot (ROSE_FOOT) together, foot says how
// much of that is the foot (0 for any other tile). The wall packed every way in
// POLICIES with the least empty space inside it (wallEmpty); the first on a
// tie, so the same things always make the same wall.
export function packWall(items = [], opts = {}) {
  const { cols = 4, width = 416, gap = GAP, ratios = {} } = opts
  const colW = (width - gap * (cols - 1)) / cols
  let best = null
  for (const prefer of PREFER) {
    const plan = new Map(planWall(items, { cols, colW, gap, ratios, prefer }).map(p => [p.item, p]))
    const narrow = new Set(items.filter(it => plan.get(it).keys.some(k => k === 'S' || k === 'T' || k === 'P1')))
    for (const policy of POLICIES) {
      const wall = packOnce(items, { cols, width, gap, plan }, policy)
      wall.empty = wallEmpty(wall, cols) + MIX_WEIGHT * mixFaults(wall, items, narrow)
      if (!best || wall.empty < best.empty - 0.5) best = wall
    }
  }
  colourNotes(best)
  return best
}

// Each note's field: the one the person picked, or white, pink or blue by its
// id, unless that would make three of one colour touching (side by side or one
// above the other); then the next colour that doesn't.
function colourNotes(wall) {
  const gap = wall.gap ?? GAP
  const notes = wall.tiles.filter(t => t.kind === 'note')
  const touch = (a, b) => {
    const ax = [a.left, a.left + a.width], bx = [b.left, b.left + b.width]
    const ay = [a.top, a.top + a.h], by = [b.top, b.top + b.h]
    const over = (p, q) => Math.min(p[1], q[1]) - Math.max(p[0], q[0]) > 1
    const near = (p, q) => Math.abs(p[1] + gap - q[0]) < 2 || Math.abs(q[1] + gap - p[0]) < 2
    return (over(ax, bx) && near(ay, by)) || (over(ay, by) && near(ax, bx))
  }
  // how many of this colour would be joined, touching one another, with t
  const group = (t, field) => {
    const seen = new Set([t]), stack = [t]
    while (stack.length) {
      const a = stack.pop()
      for (const b of notes) if (!seen.has(b) && b.field === field && touch(a, b)) { seen.add(b); stack.push(b) }
    }
    return seen.size
  }
  for (const t of notes) {
    const card = t.item.card || {}
    if (isBg(card.tile_bg)) { t.field = card.tile_bg; continue } // chosen: never moved
    if (FIELDS.includes(card.field)) { t.field = card.field; continue }
    const start = idHash(card.id) % FIELDS.length
    const order = FIELDS.map((_, k) => FIELDS[(start + k) % FIELDS.length])
    t.field = order.find(f => group(t, f) <= 2) || order[0]
  }
}

// The empty space inside a wall, px tall (its columns are all one width): the
// gaps under tiles (one taller than a tile counts HOLE_WEIGHT times), and how
// far each column stops short of the wall's bottom edge beyond one row. Steps
// of SLACK or less are spacing. The bottom edge may be uneven by up to a row;
// a column left empty further down than that reads as a hole too.
export function wallEmpty(wall, cols) {
  const gap = wall.gap ?? GAP
  const foot = Array(cols).fill(0)
  let empty = 0
  for (let c = 0; c < cols; c++) {
    const spans = wall.tiles.filter(t => c >= t.col && c < t.col + t.w).map(t => [t.top, t.top + t.h]).sort((a, b) => a[0] - b[0])
    let y = 0
    for (const [a, b] of spans) { if (a - y > SLACK) empty += (a - y) * (a - y > (wall.colW ?? 0) ? HOLE_WEIGHT : 1); y = Math.max(y, b + gap) }
    foot[c] = y
  }
  const bottom = Math.max(0, ...foot)
  const row = (wall.colW ?? 0) + gap
  for (let c = 0; c < cols; c++) empty += Math.max(0, bottom - foot[c] - row)
  return Math.round(empty)
}

function packOnce(items, { cols = 4, width = 416, gap = GAP, plan } = {}, policy = POLICIES[0]) {
  const colW = (width - gap * (cols - 1)) / cols
  const pxW = w => w * colW + (w - 1) * gap
  const tops = Array(cols).fill(0)
  const beside = items.some(footOf) // a wall with a rose on it
  const last = Array(cols).fill(-1) // the tile at the bottom of each column
  const tiles = []

  // can tile i grow down to y? only if it is text, nothing sits under it, and
  // it stays within its cap (half again the height its words need)
  const canGrow = (i, y) => i >= 0 && GROWS.has(tiles[i].kind) && columnsOf(tiles[i]).every(c => last[c] === i) &&
    y - gap - tiles[i].top <= tiles[i].cap + 0.5 && y - gap - tiles[i].top >= tiles[i].h - 0.5 // never shorter
  const columnsOf = t => Array.from({ length: t.w }, (_, k) => t.col + k)
  const grow = (i, y) => {
    const t = tiles[i]
    t.h = Math.max(t.h, y - gap - t.top)
    for (const c of columnsOf(t)) tops[c] = y
  }
  // how far down the text at the bottom of column c can reach (its cap): the
  // column's new top, or the old one if it can't grow
  const reach = c => {
    const i = last[c]
    if (i < 0 || !GROWS.has(tiles[i].kind) || !columnsOf(tiles[i]).every(k => last[k] === i)) return tops[c]
    return Math.max(tops[c], tiles[i].top + tiles[i].cap + gap)
  }
  // can the gap over column c, up to y, be closed (the text above growing down)?
  const closable = (c, y) => tops[c] >= y || canGrow(last[c], y)

  // the columns left behind if a tile goes at col..col+w-1 with its foot at
  // foot, px: each column alone that sits lower than both columns beside it
  // (only a one-column tile can fill it; the ones still to come fill the
  // deepest), and (policy.even) any column more than a row above the deepest.
  // After the last tile (more 0) a lone column is just the uneven bottom edge.
  const stranded = (col, w, foot, ones, more) => {
    const at = c => (c >= col && c < col + w ? foot : tops[c])
    const lags = []
    let low = 0, deepest = 0
    for (let c = 0; c < cols; c++) deepest = Math.max(deepest, at(c))
    for (let c = 0; c < cols; c++) {
      const l = c > 0 ? at(c - 1) : Infinity
      const r = c < cols - 1 ? at(c + 1) : Infinity
      const lag = Math.min(l, r) - at(c)
      if (lag > SLACK && lag !== Infinity) lags.push(lag)
      low += Math.max(0, deepest - at(c) - (colW + gap))
    }
    lags.sort((a, b) => b - a)
    return (more ? lags.slice(policy.alone ? 0 : ones).reduce((s, l) => s + l, 0) : 0) + (policy.even ? low : 0)
  }

  // the best place for an item now: { cost, col, w, h, y, waste }
  // below: only places without a gap, higher up than this (for filling low
  // columns early), lowest first. ones: how many tiles still to come may be
  // one column wide.
  const bestFor = (item, below = null, ones = 0, more = 0) => {
    const { kind, ratio, keys } = plan.get(item)
    let best = null
    // its chosen shape first; the others only where they leave less of a gap
    keys.forEach((shape, rank) => {
      const w = shapePx(shape, { cols, colW, gap, ratio })[0]
      // (a rose: its card and, under it, its foot)
      const h = tileHeight(item, shape, { cols, colW, gap, ratio }) + footOf(item)
      for (let col = 0; col + w <= cols; col++) {
        let y = 0
        for (let c = col; c < col + w; c++) y = Math.max(y, tops[c])
        // the gap this leaves that no text tile above can close
        let waste = 0, stretch = 0
        for (let c = col; c < col + w; c++) {
          if (!closable(c, y)) {
            const left = y - Math.max(tops[c], Math.min(y, reach(c)))
            if (left > SLACK) waste += left // a step this small is spacing, not a gap
          }
          else stretch += y - tops[c]
        }
        // a photo beside it that would end above its foot, with nothing able to
        // grow there later: a likely gap (a column left stranded), so a level
        // choice is better
        const foot = y + h
        let trap = 0
        if (!TOOLS.has(kind)) {
          for (let c = 0; c < cols; c++) {
            if (c >= col && c < col + w) continue
            if (tops[c] < foot && tops[c] > y - 1 && last[c] >= 0 && !TEXTISH.has(tiles[last[c]].kind)) trap = 1
          }
        }
        if (below != null && (waste || y >= below)) continue
        // a text tile stretched far past its words reads as empty: prefer a
        // place that needs little growing
        const far = stretch > 60 ? 1 : 0
        // on a phone the edge columns run off the screen: a narrow photo with
        // the person's words on it sits inside, where its words show
        const edge = kind === 'photo' && cols <= 4 && w <= 2 && ownWords(item) && (col === 0 || col + w === cols) ? 1 : 0
        // the gap under it, and the columns it leaves that nothing to come can fill
        const st = stranded(col, w, y + h + gap, ones, more)
        // high: a place a row or more higher beats the width a tile would rather take
        const lift = policy.high ? Math.floor(y / (colW + gap)) : 0
        const order = (a, b, c) => (policy.high ? [c, a, b] : [a, b, c])
        let cost, bad
        if (policy.mode === 'tie') { bad = Math.round(waste) + Math.round(st) / 1e6; cost = [waste > 0 ? 1 : 0, Math.round(waste), Math.round(st), edge, ...order(trap, far, lift), rank, y, col] }
        else if (policy.mode === 'row') {
          const big = waste > colW + gap + 0.5 ? 1 : 0
          bad = big * 1e6 + Math.round((big ? 0 : waste) + st)
          cost = [big, big ? Math.round(waste) : 0, Math.round((big ? 0 : waste) + st), edge, ...order(trap, far, lift), rank, y, col]
        } else { bad = Math.round(waste + st); cost = [bad > 0 ? 1 : 0, bad, edge, ...order(trap, far, lift), rank, y, col] }
        if (below != null) cost = policy.mode === 'tie' ? [edge, y, rank, col] : [Math.round(st), edge, y, rank, col]
        if (!best || less(cost, best.cost)) best = { cost, bad, col, w, h, y, waste, stretch, kind, shape }
      }
    })
    return best
  }
  const put = (item, best) => {
    // close the gaps under it by growing the text above
    for (let c = best.col; c < best.col + best.w; c++) if (tops[c] < best.y && canGrow(last[c], best.y)) grow(last[c], best.y)
    // where text can't reach all the way, it still grows to its cap, so what
    // gap is left is small
    for (let c = best.col; c < best.col + best.w; c++) {
      if (tops[c] >= best.y) continue
      const to = Math.min(best.y, reach(c))
      if (to > tops[c] + 0.5) grow(last[c], to)
    }
    // what may grow to close a gap, and how far: a note or short entry to a
    // quarter more than its words need (never a slab of colour), a link a
    // quarter, a photo a little; a long entry, a band and the add square not
    // (a rose's foot never grows: the caps are the card's, the foot added after)
    const foot = footOf(item)
    const card = best.h - foot
    let cap = card
    if (best.kind === 'note' || best.kind === 'entry') {
      // (words that don't fit at all may show more of themselves, to two rows)
      cap = Math.max(card, Math.min(Math.floor(TEXT_CAP * textNatural(item, best.shape, { cols, colW, gap })), Math.floor(2 * colW + gap)))
    }
    else if (best.kind === 'link') cap = Math.round(card * LINK_CAP)
    else if (best.kind === 'photo') cap = Math.round(card * PHOTO_CAP)
    cap += foot
    // beside a rose a tile is a foot short: text that is not a rose may grow
    // that much more, so the row under them still starts level
    if (!foot && beside && (best.kind === 'note' || best.kind === 'entry' || best.kind === 'link' || best.kind === 'quote')) cap += ROSE_FOOT
    const t = { item, kind: best.kind, shape: best.shape, col: best.col, w: best.w, top: best.y, h: best.h, need: best.h, cap, foot }
    tiles.push(t)
    for (const c of columnsOf(t)) { tops[c] = t.top + t.h + gap; last[c] = tiles.length - 1 }
  }

  // in order; but when the next tile would leave a gap, or stretch the text
  // above it far, one of the few after it that fits without a gap goes first
  // (filling the low columns), and the wide one is tried again
  const queue = [...items]
  // the tool squares are placed before anything else, one column each in the
  // first row: add leads it from the left; edit closes it, in the last column
  // (32a), so the first card starts the wall at the left edge
  const square = (item, col) => put(item, { col, w: 1, h: tileHeight(item, 'S', { cols, colW, gap }), y: tops[col], waste: 0, stretch: 0, bad: 0, kind: plan.get(item).kind, shape: 'S' })
  let lead = 0
  while (queue.length && plan.get(queue[0]).kind === 'add' && lead < cols) square(queue.shift(), lead++)
  const closes = queue.length && plan.get(queue[0]).kind === 'edit' && lead < cols
  if (closes) square(queue.shift(), cols - 1)
  const ones = new Map(items.map(it => { const p = plan.get(it); return [it, p.keys.some(k => shapePx(k, { cols, colW, gap, ratio: p.ratio })[0] === 1)] }))
  // with the edit square closing the first row, the first card opens it: at
  // the top, in the room the squares leave. One whose shapes are all too wide
  // for that room (a quote's band, a sound with its line, a wide photo) takes
  // exactly the room there is: a photo at its own proportions, a quote in one
  // row or two as its words need at that width.
  if (closes && queue.length) {
    const item = queue[0]
    const { kind, ratio, keys } = plan.get(item)
    const room = cols - lead - 1
    let first = room > 0 ? bestFor(item, null, 0, queue.length - 1) : null
    if (first && first.y > 0.5) {
      const width = pxW(room)
      let shape = keys[0], h = tileHeight(item, shape, { cols, colW, gap, ratio })
      if (kind === 'photo') { shape = `P${room}`; h = Math.round(width / ratio) }
      else if (kind === 'quote') {
        shape = fitsAt(tileText(item.row), width, Math.round(colW), TYPE.quote.F[0], FACE.quote) ? 'F' : 'F2'
        h = Math.round(SHAPES[shape][1] * colW + (SHAPES[shape][1] - 1) * gap)
      }
      first = { col: lead, w: room, h: h + footOf(item), y: 0, waste: 0, stretch: 0, bad: 0, kind, shape }
    }
    if (first) put(queue.shift(), first)
  }
  while (queue.length) {
    const left = queue.reduce((n, it) => n + (ones.get(it) ? 1 : 0), 0)
    const others = it => left - (ones.get(it) ? 1 : 0)
    const first = bestFor(queue[0], null, others(queue[0]), queue.length - 1)
    // a column left more than a third of a row behind: fill it first if a tile fits there
    const behind = first.y - Math.min(...tops) > colW / 3
    // or one that would strand a column: a tile after it that strands less,
    // as high up, goes first
    if (policy.mode !== 'tie' && first.bad > SLACK && first.bad < 1e6) {
      let k = -1, alt = null
      for (let n = 1; n < Math.min(queue.length, LOOK_AHEAD + 1); n++) {
        const b = bestFor(queue[n], null, others(queue[n]), queue.length - 1)
        if (b && b.y <= first.y + 0.5 && b.bad < first.bad - SLACK && (!alt || b.bad < alt.bad)) { k = n; alt = b }
      }
      if (k > 0) { const [item] = queue.splice(k, 1); put(item, alt); continue }
    }
    if (!first.waste && first.stretch <= STRETCH_WAIT && !behind) { put(queue.shift(), first); continue }
    let k = -1, early = null
    for (let n = 1; n < Math.min(queue.length, LOOK_AHEAD + 1); n++) {
      early = bestFor(queue[n], first.y, others(queue[n]), queue.length - 1)
      if (early) { k = n; break }
    }
    if (k < 0) { put(queue.shift(), first); continue }
    const [item] = queue.splice(k, 1)
    put(item, early)
  }

  // the bottom edge may be uneven (masonry); that is not a hole
  for (const t of tiles) {
    t.left = Math.round(t.col * (colW + gap) * 100) / 100
    t.width = Math.round(pxW(t.w) * 100) / 100
    t.edgeL = t.col === 0
    t.edgeR = t.col + t.w === cols
  }
  // the edit square is listed where it is seen: after the cards of the first
  // row, which it closes (so it is drawn, and reached, in that order)
  const edit = tiles.findIndex(t => t.kind === 'edit')
  if (edit >= 0) {
    const [sq] = tiles.splice(edit, 1)
    let after = -1
    tiles.forEach((t, i) => { if (t.top < 0.5) after = i })
    tiles.splice(after + 1, 0, sq)
  }
  return { tiles, height: Math.max(0, Math.max(0, ...tops) - gap), colW, gap }
}

function less(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i]
  return false
}

// The holes in a wall taller than min px (one row of tiles, say): how many.
export function wallHoles(wall, cols, min) {
  const gap = wall.gap ?? GAP
  let holes = 0
  for (let c = 0; c < cols; c++) {
    const spans = wall.tiles.filter(t => c >= t.col && c < t.col + t.w).map(t => [t.top, t.top + t.h]).sort((a, b) => a[0] - b[0])
    let y = 0
    for (const [a, b] of spans) { if (a - y > min) holes++; y = Math.max(y, b + gap) }
  }
  return holes
}

// The holes in a wall: the area inside its outline (each column down to its
// own bottom) that no tile covers beyond the gutter between tiles, in px. For
// tests and checks.
export function wallGaps(wall, cols) {
  const gap = wall.gap ?? GAP
  const byCol = Array.from({ length: cols }, () => [])
  for (const t of wall.tiles) for (let c = t.col; c < t.col + t.w; c++) byCol[c].push([t.top, t.top + t.h])
  let gaps = 0
  for (const spans of byCol) {
    spans.sort((a, b) => a[0] - b[0])
    let y = 0
    for (const [a, b] of spans) { if (a > y + 0.5) gaps += a - y; y = Math.max(y, b + gap) }
  }
  return gaps
}

// Overlap between tiles (should be none). For tests.
export function wallOverlaps(wall) {
  let n = 0
  const ts = wall.tiles
  for (let i = 0; i < ts.length; i++) for (let j = i + 1; j < ts.length; j++) {
    const a = ts[i], b = ts[j]
    const cols = a.col < b.col + b.w && b.col < a.col + a.w
    const rows = a.top < b.top + b.h - 0.5 && b.top < a.top + a.h - 0.5
    if (cols && rows) n++
  }
  return n
}
