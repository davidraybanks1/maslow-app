// Today's scroll: a masonry wall (design canvas board 32, "Today, round two").
// Columns of equal width (4 on a phone, 6 to 8 on a desktop); every tile is
// some columns wide and as tall as it needs to be:
//   photo    its own proportions: portrait or square 1 or 2 columns, landscape
//            3 or 4 (4 is the full width of a phone). The height is the width
//            over the photo's ratio; a photo is never stretched.
//   add      the add square: 1 column, square
//   note     1 or 2 columns (1 only for a few short words; 3 to fill a row),
//            as tall as its words
//   entry    1 or 2 columns (3 to fill a row), as tall as its words; a long
//            one 3 columns and at most 160px (its first lines, a fade and
//            "+ read more")
//   quote    the full width
//   link     2 or 3 columns
// Placing (a skyline packer): each tile goes where it sits lowest, leftmost on
// a tie, in the order given, so the same things always make the same wall.
// Where a tile would leave a gap under it, the text tile above the gap grows
// down to close it (to at most 1.5 times the height its words need), or a
// text tile beside it widens into it; a gap above a photo can't be closed that
// way, so the other width a tile may take is tried first, then a tile a little
// further on that fits the low columns (the same when a column falls a third
// of a row behind). A column must not be left behind either: with nothing
// one column wide still to come, two-column tiles stacked in the same two
// columns would leave the others empty all the way down (a wall of one narrow
// column), so leaving a column behind costs like a gap, a square or portrait
// photo may drop to one column to sit higher, and a note or short entry may
// widen to three. The wall is packed a few ways and the one with the least
// empty space inside it kept. If nothing fits, the gap stays: a short note is
// never stretched into a tall empty box. Tiles stand 8px apart both ways; the
// bottom edge may be uneven by about a row.
import { tileKind, tileText } from './todayBloom'

export const GAP = 8
export const LONG_CHARS = 160
const LOOK_AHEAD = 12 // how far ahead a tile may be taken early to close a gap
const SLACK = 24 // px of extra space under a tile that reads as spacing, not a hole
const TEXT_CAP = 1.5 // a text tile grows to at most this times the height its words need
const STRETCH_WAIT = 240 // px of growing (summed over columns) worth taking another tile first

// A note's field: the one the person picked, or one of white, pink and blue
// chosen by its id (the same note always has the same colour).
export const FIELDS = ['white', 'pink', 'blue']
export function noteField(card = {}) {
  return FIELDS.includes(card.field) ? card.field : FIELDS[idHash(card.id) % FIELDS.length]
}

// A stable small number from an id: the same card always picks the same width.
export function idHash(id) {
  let h = 0
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) | 0
  return Math.abs(h)
}

// A long entry: more than LONG_CHARS characters, or any line break.
export function isLong(text) {
  const t = String(text || '').trim()
  return t.length > LONG_CHARS || /\n/.test(t)
}

// What an item is on the wall.
export function wallKind(item) {
  if (item.type === 'add') return 'add'
  if (item.type === 'note') return 'note'
  const kind = tileKind(item.row)
  if (kind === 'entry') return isLong(tileText(item.row)) ? 'long' : 'entry'
  return kind // photo | link | quote
}

// Short words that fit one narrow column without breaking a word in two.
const LONG_WORD = 8
function oneColumn(text, most) {
  const t = String(text || '').trim()
  return t.length <= most && t.split(/\s+/).every(w => w.length <= LONG_WORD)
}
// A note is set in 20px bold in one column: only a few words, each narrower
// than the column less its padding (14px a side; 28px at a phone's edge)
const NOTE_CHAR = 12.5
function noteFitsOne(text, colW, pad) {
  const t = String(text || '').trim()
  return t.length <= 24 && t.split(/\s+/).every(w => w.length * NOTE_CHAR <= colW - pad)
}

// A photo carrying the person's own words (its overlay text)
export function ownWords(item) {
  return !!item.row?.overlay?.texts?.some(t => String(t?.text || '').trim())
}

// The widths a tile may take, the one it prefers first.
export function widthsFor(item, { ratio = 1, cols = 4, colW = 98 } = {}) {
  const kind = wallKind(item)
  const pick = (a, b) => (idHash(item.id) % 2 ? [a, b] : [b, a])
  let ws
  if (kind === 'add') ws = [1]
  else if (kind === 'photo') {
    if (ratio > 1.2) ws = ratio >= 1.6 ? [4, 3] : pick(3, 4) // landscape
    else if (ownWords(item)) ws = [2] // the person's words on it: never one column
    else if (ratio < 0.6) ws = [1, 2] // very tall: one column
    else ws = pick(1, 2) // portrait or square
  } else if (kind === 'note') ws = noteFitsOne(item.card?.text, colW, cols <= 4 ? 42 : 28) ? [1, 2] : [2]
  else if (kind === 'entry') ws = oneColumn(tileText(item.row), 40) ? [1, 2] : [2]
  else if (kind === 'long') ws = [3]
  else if (kind === 'quote') ws = [cols]
  else ws = [2, 3] // link
  return [...new Set(ws.map(w => Math.max(1, Math.min(w, cols))))]
}

// A guess at the lines some words take at a width (the wall measures the real
// thing after it draws and grows a tile that needs more).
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

// How tall a tile is at a width (px), before any growing.
function heightFor(item, kind, pxW, colW, ratio, minH) {
  let h
  if (kind === 'photo') return Math.round(pxW / ratio)
  if (kind === 'add') return Math.round(colW)
  const inner = pxW - 36
  if (kind === 'note') {
    const text = item.card?.text || ''
    const size = pxW > colW * 1.5 ? (text.trim().length <= 24 ? 26 : 24) : 20
    h = lineCount(text, { width: inner + 8, size, charEm: 0.55 }) * size * 1.06 + 28
  } else if (kind === 'entry') h = lineCount(tileText(item.row), { width: inner, size: 15.5 }) * 18.5 + 34
  else if (kind === 'long') h = Math.min(160, lineCount(tileText(item.row), { width: inner + 12, size: 14.5, charEm: 0.5 }) * 18.6 + 52)
  else if (kind === 'quote') h = Math.max(104, lineCount(tileText(item.row), { width: inner, size: 24, charEm: 0.5 }) * 23 + 40)
  else h = 104 // link
  return Math.max(Math.round(h), Math.round(Math.min(colW, 104)), minH || 0)
}

const GROWS = new Set(['note', 'entry', 'long', 'quote', 'link']) // text: may grow to close a gap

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
const HOLE_WEIGHT = 5 // a gap taller than a tile counts this many times over

// items: [{ type, id, row | card }] in order. ratios: id -> width / height of
// a photo (1 until known). minH: id -> the least height a tile needs (from the
// wall's own measuring). -> { tiles: [{ item, kind, col, w, top, h, left, width,
// edgeL, edgeR }], height, colW, gap, empty }. The wall packed every way in
// POLICIES with the least empty space inside it (wallEmpty); the first on a
// tie, so the same things always make the same wall.
export function packWall(items = [], opts = {}) {
  let best = null
  for (const policy of POLICIES) {
    const wall = packOnce(items, opts, policy)
    wall.empty = wallEmpty(wall, opts.cols || 4)
    if (!best || wall.empty < best.empty - 0.5) best = wall
  }
  return best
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

function packOnce(items, { cols = 4, width = 416, gap = GAP, ratios = {}, minH = {} } = {}, policy = POLICIES[0]) {
  const colW = (width - gap * (cols - 1)) / cols
  const pxW = w => w * colW + (w - 1) * gap
  const tops = Array(cols).fill(0)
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
  // a text tile next to column c (at the bottom of its own columns, starting
  // level with c's top) can widen into c and grow to y: its index, or -1
  const neighbour = (c, y) => {
    for (const n of [c - 1, c + 1]) {
      if (n < 0 || n >= cols) continue
      const i = last[n]
      if (!canGrow(i, y) || tiles[i].kind === 'long') continue // a long entry stays 3 columns
      const t = tiles[i]
      if ((t.col + t.w === c || t.col === c + 1) && Math.abs(t.top - tops[c]) < 0.5) return i
    }
    return -1
  }
  const widen = (i, c, y) => {
    const t = tiles[i]
    if (c < t.col) t.col = c
    t.w += 1
    last[c] = i
    grow(i, y)
  }
  // a stack of text tiles beside column c, the first level with c's top and
  // each next one starting where the last ended, can each widen sideways into
  // c (their tops and feet stay); the bottom one then grows down to y if
  // nothing sits under it. Is column c closed that way up to y? apply: do it.
  const sideChain = (c, y, apply) => {
    let tc = tops[c]
    const steps = []
    while (tc < y - 0.5) {
      const i = tiles.findIndex(t => GROWS.has(t.kind) && t.kind !== 'long' && (t.col + t.w === c || t.col === c + 1) &&
        Math.abs(t.top - tc) < 0.5 && t.top + t.h + gap <= y + 0.5)
      if (i < 0) break
      steps.push(i)
      tc = tiles[i].top + tiles[i].h + gap
    }
    if (!steps.length) return false
    const end = steps[steps.length - 1]
    const ok = tc >= y - 0.5 || (columnsOf(tiles[end]).every(k => last[k] === end) && y - gap - tiles[end].top <= tiles[end].cap + 0.5)
    if (!ok || !apply) return ok
    for (const i of steps) { const t = tiles[i]; if (c < t.col) t.col = c; t.w += 1 }
    last[c] = end
    tops[c] = tc
    if (tc < y - 0.5) grow(end, y)
    return true
  }
  // how far down the text at the bottom of column c can reach (its cap): the
  // column's new top, or the old one if it can't grow
  const reach = c => {
    const i = last[c]
    if (i < 0 || !GROWS.has(tiles[i].kind) || !columnsOf(tiles[i]).every(k => last[k] === i)) return tops[c]
    return Math.max(tops[c], tiles[i].top + tiles[i].cap + gap)
  }
  // can the gap over column c, up to y, be closed (growing down, or widening)?
  const closable = (c, y) => tops[c] >= y || canGrow(last[c], y) || neighbour(c, y) >= 0 || sideChain(c, y, false)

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
    const kind = wallKind(item)
    const ratio = kind === 'photo' ? (ratios[item.id] || 1) : 1
    let best = null
    const widths = widthsFor(item, { ratio, cols, colW })
    // a note or short entry may widen to 3 columns, only where that leaves
    // less of a gap than its own widths would (a column it can't strand)
    const wider = (kind === 'note' || kind === 'entry') && cols >= 4 && !widths.includes(3) ? 3 : null
    ;[...widths, ...(wider ? [wider] : [])].forEach((w, rank) => {
      const extra = w === wider
      const h = heightFor(item, kind, pxW(w), colW, ratio, minH[item.id])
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
        if (kind !== 'add') {
          for (let c = 0; c < cols; c++) {
            if (c >= col && c < col + w) continue
            if (tops[c] < foot && tops[c] > y - 1 && last[c] >= 0 && !GROWS.has(tiles[last[c]].kind)) trap = 1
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
        if (below != null) cost = [edge, y, rank, col]
        // the wider width only where it leaves less of a gap than the tile's own
        if (extra && (below != null || !best || bad >= best.bad)) continue
        if (!best || less(cost, best.cost)) best = { cost, bad, col, w, h, y, waste, stretch, kind }
      }
    })
    return best
  }
  const put = (item, best) => {
    // close the gaps under it by growing the text above
    for (let c = best.col; c < best.col + best.w; c++) if (tops[c] < best.y && canGrow(last[c], best.y)) grow(last[c], best.y)
    // or by widening the text stacked beside it
    for (let c = best.col; c < best.col + best.w; c++) if (tops[c] < best.y && neighbour(c, best.y) < 0) sideChain(c, best.y, true)
    // then widen a neighbour into what is left (both ways, so a run of
    // columns fills from either side)
    for (const order of [1, -1]) {
      for (let k = 0; k < best.w; k++) {
        const c = order > 0 ? best.col + k : best.col + best.w - 1 - k
        if (tops[c] >= best.y) continue
        const i = neighbour(c, best.y)
        if (i >= 0) widen(i, c, best.y)
      }
    }
    // where text can't reach all the way, it still grows to its cap, so what
    // gap is left is small
    for (let c = best.col; c < best.col + best.w; c++) {
      if (tops[c] >= best.y) continue
      const to = Math.min(best.y, reach(c))
      if (to > tops[c] + 0.5) grow(last[c], to)
    }
    const cap = GROWS.has(best.kind) ? Math.round(best.h * TEXT_CAP) : best.h
    const t = { item, kind: best.kind, col: best.col, w: best.w, top: best.y, h: best.h, need: best.h, cap }
    tiles.push(t)
    for (const c of columnsOf(t)) { tops[c] = t.top + t.h + gap; last[c] = tiles.length - 1 }
  }

  // in order; but when the next tile would leave a gap, or stretch the text
  // above it far, one of the few after it that fits without a gap goes first
  // (filling the low columns), and the wide one is tried again
  const queue = [...items]
  const one = item => widthsFor(item, { ratio: wallKind(item) === 'photo' ? (ratios[item.id] || 1) : 1, cols, colW }).includes(1)
  const ones = new Map(items.map(it => [it, one(it)]))
  while (queue.length) {
    const left = queue.reduce((n, it) => n + (ones.get(it) ? 1 : 0), 0)
    const others = it => left - (ones.get(it) ? 1 : 0)
    const first = bestFor(queue[0], null, others(queue[0]), queue.length - 1)
    // a column left more than a third of a row behind: fill it first if a tile fits there
    const behind = first.y - Math.min(...tops) > colW / 3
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
