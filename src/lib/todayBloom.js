// Today (Bloom Scroll): the pure parts, kept apart from the screen so they can
// be tested. Nothing here reads or writes the database.
import { allNeeds, MODE_ORDER } from './constants'

// The needs on the person's canvas in canvas order (mode by mode), each with
// its live practices. Practices come from practicesDB, or from the older
// label lists for accounts that never moved to it (as NeedsSection does).
export function needsWithPractices(state) {
  const canvas = state?.canvas || {}
  const db = state?.practicesDB || []
  const useDB = db.length > 0
  const out = []
  for (const mode of MODE_ORDER) {
    for (const need of allNeeds().filter(n => canvas[n.id] === mode)) {
      const practices = useDB
        ? db.filter(p => p.need_id === need.id && !p.archived_at)
        : (state?.practices?.[need.id] || []).map(label => ({ id: null, label }))
      out.push({ need, mode, practices })
    }
  }
  return out
}

// How many of today's practices are checked, across every need, and the
// percent: each practice counts once, however many times it was done.
//   groups  needsWithPractices(...)
//   isDone  (need, practice) => boolean
export function practicePercent(groups, isDone) {
  let done = 0
  let total = 0
  for (const g of groups) {
    for (const p of g.practices) {
      total += 1
      if (isDone(g.need, p)) done += 1
    }
  }
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 }
}

// What a journal row is, as a tile.
export function tileKind(row) {
  if (row.kind === 'photo' || row.kind === 'screenshot') return 'photo'
  if (row.kind === 'link') return 'link'
  if (row.kind === 'quote' || (row.quoted_text && !row.entry)) return 'quote'
  if (row.image_url && !(row.entry || '').trim()) return 'photo'
  return 'entry'
}

// The text a tile shows for a journal row.
export function tileText(row) {
  const kind = tileKind(row)
  if (kind === 'link') return row.link_title || row.link_url || ''
  if (kind === 'quote') return (row.entry || '').trim() || row.quoted_text || ''
  return (row.entry || '').trim()
}

// "Kept for today": the journal rows the person tagged today (newest first),
// then their notes to self as plain text tiles, so nothing that used to be on
// Today disappears. lens filters the journal rows ('all' or a lens key);
// notes have no lens, so they show only under 'all'.
// onlyToday false: every row given (a need's focus lists everything tagged
// with that need, kept for today or not).
export function keptForToday(rows = [], deck = [], lens = 'all', { onlyToday = true } = {}) {
  const kept = rows
    .filter(r => !onlyToday || r.on_today)
    .filter(r => lens === 'all' || r.lens === lens)
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
    .map(r => ({ type: 'journal', id: r.id, row: r }))
  const notes = lens === 'all' ? deck.filter(c => (c.text || '').trim()).map(c => ({ type: 'note', id: `note-${c.id}`, card: c })) : []
  return [...kept, ...notes]
}

// ── the scroll grid (kept for today on Today) ───────────────────────────────
// Tiles of different sizes on a grid of `cols` columns, by kind:
//   photo   2x2, 1x1, 1x3 (tall), 1x1, in turn, by its place among the photos
//   note    2x1        link   2x1        quote  4x1
//   entry   1x1, or 3x2 when it is longer than LONG_ENTRY characters
// Placed in order, each at the first place it fits (as grid-auto-flow: dense
// would), then any hole is closed by growing a neighbour into it, so the grid
// has no gaps. The same items always give the same grid.
// The top-right cell of the first row is kept for a photo (the hanging + tag
// hangs over that corner); when no photo can go there, padTop says so and the
// grid gets room above it instead.
export const LONG_ENTRY = 60
const PHOTO_TURN = [[2, 2, 'photo'], [1, 1, 'photoSmall'], [1, 3, 'photoTall'], [1, 1, 'photoSmall']]
const SHAPES = { note: [2, 1], link: [2, 1], quote: [4, 1], entry: [1, 1], long: [3, 2] }

// The shape of one kept item: { shape, w, h, text } (text: words on the tile,
// not a picture).
export function gridShape(item, photoIndex = 0) {
  if (item.type === 'add') return { shape: 'add', w: 1, h: 1, text: false }
  if (item.type === 'note') return { shape: 'note', w: 2, h: 1, text: true }
  const kind = tileKind(item.row)
  if (kind === 'photo') {
    const [w, h, shape] = PHOTO_TURN[photoIndex % PHOTO_TURN.length]
    return { shape, w, h, text: false }
  }
  const shape = kind === 'entry' && tileText(item.row).length > LONG_ENTRY ? 'long' : kind
  const [w, h] = SHAPES[shape]
  return { shape, w, h, text: true }
}

const SHRINK = ['photoTall', 'photo', 'note', 'link', 'long', 'quote']
// a smaller shape for a tile that leaves a hole: a photo 1x1, a long entry
// 2x1 (still "long": it opens in full), anything else 1x1
function SMALLER(s) {
  if (s.shape === 'photo' || s.shape === 'photoTall') return { shape: 'photoSmall', w: 1, h: 1 }
  if (s.shape === 'long') return { w: 2, h: 1 }
  return { w: 1, h: 1 }
}

function place(items, cols, reserve, small = new Set()) {
  const occ = [] // occ[r][c] = index of the tile there, or undefined
  const at = (r, c) => (occ[r] || [])[c]
  const fill = (t, i) => {
    for (let r = t.row; r < t.row + t.h; r++) {
      occ[r] = occ[r] || []
      for (let c = t.col; c < t.col + t.w; c++) occ[r][c] = i
    }
  }
  const free = (r, c, w, h) => {
    for (let y = r; y < r + h; y++) for (let x = c; x < c + w; x++) if (at(y, x) !== undefined) return false
    return true
  }
  const kept = (t, r, c) => reserve && t.text && r === 0 && c === cols - 1 // the reserved corner
  const blocks = (t, r, c, w, h) => {
    if (!reserve || !t.text) return false
    for (let x = c; x < c + w; x++) if (kept(t, r, x)) return true
    return false
  }

  let photos = 0
  const tiles = items.map((item, i) => {
    let s = gridShape(item, item.type === 'journal' && tileKind(item.row) === 'photo' ? photos++ : 0)
    if (small.has(i)) s = { ...s, ...SMALLER(s) }
    const t = { item, ...s, w: Math.min(s.w, cols), col: 0, row: 0 }
    for (let r = 0; ; r++) {
      let done = false
      for (let c = 0; c + t.w <= cols; c++) {
        if (free(r, c, t.w, t.h) && !blocks(t, r, c, t.w, t.h)) { t.row = r; t.col = c; done = true; break }
      }
      if (done) break
    }
    fill(t, i)
    return t
  })

  // close the holes: grow a neighbour (left, right, above, below) into each
  const rows = () => tiles.reduce((m, t) => Math.max(m, t.row + t.h), 0)
  const colFree = (t, c) => { for (let r = t.row; r < t.row + t.h; r++) if (at(r, c) !== undefined) return false; return true }
  const rowFree = (t, r) => { for (let c = t.col; c < t.col + t.w; c++) if (at(r, c) !== undefined) return false; return true }
  for (let grew = true; grew;) {
    grew = false
    const n = rows()
    for (let r = 0; r < n && !grew; r++) {
      for (let c = 0; c < cols && !grew; c++) {
        if (at(r, c) !== undefined) continue
        const try1 = (i, change) => {
          if (i === undefined) return false
          const t = tiles[i]
          if (t.shape === 'add') return false // the add square stays one square
          const next = { ...t, ...change(t) }
          if (blocks(t, next.row, next.col, next.w, 1) && next.row === 0) return false
          Object.assign(t, next); fill(t, i); return true
        }
        const L = at(r, c - 1), R = at(r, c + 1), U = r > 0 ? at(r - 1, c) : undefined, D = at(r + 1, c)
        grew =
          (L !== undefined && tiles[L].col + tiles[L].w === c && colFree(tiles[L], c) && try1(L, t => ({ w: t.w + 1 }))) ||
          (R !== undefined && tiles[R].col === c + 1 && colFree(tiles[R], c) && try1(R, t => ({ col: t.col - 1, w: t.w + 1 }))) ||
          (U !== undefined && tiles[U].row + tiles[U].h === r && rowFree(tiles[U], r) && try1(U, t => ({ h: t.h + 1 }))) ||
          (D !== undefined && tiles[D].row === r + 1 && rowFree(tiles[D], r) && try1(D, t => ({ row: t.row - 1, h: t.h + 1 })))
      }
    }
  }
  const n = rows()
  let holes = 0
  for (let r = 0; r < n; r++) for (let c = 0; c < cols; c++) if (at(r, c) === undefined) holes++
  const corner = tiles[at(0, cols - 1)]
  // the first hole's neighbours, the likeliest to shrink first
  let near = []
  outer: for (let r = 0; r < n; r++) for (let c = 0; c < cols; c++) {
    if (at(r, c) !== undefined) continue
    near = [at(r, c - 1), at(r, c + 1), r > 0 ? at(r - 1, c) : undefined, at(r + 1, c)].filter(i => i !== undefined)
    break outer
  }
  return { tiles, rows: n, holes, near, cornerText: !!corner?.text }
}

// [{ item, shape, w, h, text, col, row, edgeL, edgeR }] in grid order (top to
// bottom, left to right), with rows and padTop. col and row count from 0.
// corner false: no corner to keep (the grid below a tile opened in place).
export function packScroll(items = [], cols = 4, { corner = true } = {}) {
  // where growing cannot close a hole, the tile beside it takes a smaller
  // shape and the grid is placed again (a tall photo first, then a big one,
  // then anything else); one change at a time, so the result is the same each
  // time
  const fit = reserve => {
    const small = new Set()
    let g = place(items, cols, reserve, small)
    while (g.holes) {
      const order = [...g.near, ...g.tiles.map((_, i) => i).reverse()]
      const pick = SHRINK.map(sh => order.find(i => !small.has(i) && g.tiles[i].shape === sh)).find(i => i !== undefined)
        ?? order.find(i => !small.has(i) && g.tiles[i].w * g.tiles[i].h > 1)
      if (pick === undefined) break
      small.add(pick)
      g = place(items, cols, reserve, small)
    }
    return g
  }
  let g = fit(corner)
  if (corner && (g.holes || (items.length && !tilesAt(g, 0, cols - 1)))) g = fit(false)
  const tiles = g.tiles
    .map(t => ({ ...t, edgeL: t.col === 0, edgeR: t.col + t.w === cols }))
    .sort((a, b) => a.row - b.row || a.col - b.col)
  return { tiles, rows: g.rows, holes: g.holes, padTop: corner && g.cornerText }
}
function tilesAt(g, r, c) { return g.tiles.find(t => r >= t.row && r < t.row + t.h && c >= t.col && c < t.col + t.w) }

// "add to your scroll" (the hanging + on Today): the five ways in, in the
// sheet's order, each the capture kind it opens (capture.js CAPTURE_KINDS).
export const ADD_TYPES = [
  { type: 'photo', label: 'photo', glyph: '▣' },
  { type: 'entry', label: 'write', glyph: '✎' },
  { type: 'link', label: 'link', glyph: '↗' },
  { type: 'screenshot', label: 'screenshot', glyph: '▭' },
  { type: 'quote', label: 'quote', glyph: '“' },
]

// What the add sheet hands the capture sheet: the kind, and the tags chosen
// (none required). null until a type is picked.
export function addPreset({ type, onToday = true, needId = null } = {}) {
  if (!ADD_TYPES.some(t => t.type === type)) return null
  return { kind: type, onToday: !!onToday, needId: needId || null }
}

// The rows after the person's "today" dot is tapped on one of them.
export function withOnToday(rows = [], id, on) {
  return rows.map(r => (r.id === id ? { ...r, on_today: !!on } : r))
}

// One need's practices checked today, for its cell on Today's mandala: how
// many are done, out of how many, and whether that is all of them. A need with
// no practices is never "complete" (0/0 is not done).
//   group   one of needsWithPractices(...)
//   isDone  (need, practice) => boolean
export function needProgress(group, isDone) {
  const total = group?.practices?.length || 0
  const done = total ? group.practices.filter(p => isDone(group.need, p)).length : 0
  return { done, total, complete: isNeedComplete({ done, total }) }
}

export function isNeedComplete({ done, total } = {}) {
  return total > 0 && done >= total
}

// The need before or after this one, in the order given (the ring, then the
// bench), wrapping round at the ends. dir: 1 next, -1 previous.
export function stepNeed(ids = [], id, dir = 1) {
  if (!ids.length) return null
  const i = ids.indexOf(id)
  if (i === -1) return ids[0]
  return ids[(i + dir + ids.length) % ids.length]
}
