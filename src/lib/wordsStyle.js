// Words, styled by the person (Bloom Scroll, phase 13): the background a words
// tile sits on (journal.tile_bg and note_deck.tile_bg, a palette key). null is
// the tile as it always was: an entry on white, a quote on ink, a note on the
// field its id picks. Text turns white on green and ink by itself; there is no
// free text colour, and no red background (red is only what the person marks).

export const PALETTE = [
  { key: 'white', hex: '#FFFFFF' },
  { key: 'pink', hex: '#F4C4D0' },
  { key: 'blue', hex: '#B4D0EA' },
  { key: 'gold', hex: '#F2AE1A' },
  { key: 'sage', hex: '#A8BFA0' },
  { key: 'green', hex: '#1E3B2E' },
  { key: 'ink', hex: '#0C0C10' },
]
export const BG_KEYS = PALETTE.map(p => p.key)
export const isBg = key => BG_KEYS.includes(key)
// white words on these
export const onDark = key => key === 'green' || key === 'ink'

// The background a words tile has when none is chosen: 'quote' or anything else.
export function defaultBg(kind) {
  return kind === 'quote' || kind === 'sound' ? 'ink' : 'white'
}
// What to store for a chosen background: null when it is the tile's own
// (nothing new is written for words left as they were).
export function storedBg(kind, key) {
  return isBg(key) && key !== defaultBg(kind) ? key : null
}
// The background a row shows.
export function shownBg(kind, tileBg) {
  return isBg(tileBg) ? tileBg : defaultBg(kind)
}

// The last background chosen for words on this device (none: white).
const LAST_BG = 'bloom_words_bg'
export function lastBg() {
  try {
    const k = localStorage.getItem(LAST_BG)
    return isBg(k) ? k : null
  } catch { return null }
}
export function rememberBg(key) {
  try { if (isBg(key)) localStorage.setItem(LAST_BG, key) } catch { /* storage unavailable */ }
}

// ── marks: the person's own marks on their words ──
// journal.marks and note_deck.marks (jsonb): [{ s, e, k, t }], start and end
// character offsets into the saved words, the kind, and the marked words
// themselves. A mark whose words no longer match (the words were edited
// after marking) is skipped when drawn, and dropped when saved. A mark never
// changes the words. Whole words only: a selection runs from the start of
// its first word to the end of its last.
export const MARK_KINDS = ['marker', 'underline', 'box']
export const MAX_WORD_MARKS = 64

// The words of a text: [{ s, e }] (each run of non-space characters).
export function wordSpans(text) {
  const out = []
  const re = /\S+/g
  let m
  while ((m = re.exec(String(text || '')))) out.push({ s: m.index, e: m.index + m[0].length })
  return out
}

// The characters from word a to word b (either way round), or null.
export function wordRange(words, a, b) {
  if (!words.length || a == null || b == null) return null
  const i = Math.max(0, Math.min(a, b))
  const j = Math.min(words.length - 1, Math.max(a, b))
  if (i > j) return null
  return { s: words[i].s, e: words[j].e }
}

// The words [first, last] a character range covers.
export function wordsIn(words, range) {
  if (!range) return null
  const i = words.findIndex(w => w.e > range.s)
  let j = -1
  for (let k = words.length - 1; k >= 0; k--) if (words[k].s < range.e) { j = k; break }
  return i >= 0 && j >= i ? [i, j] : null
}

const overlaps = (m, r) => m.s < r.e && r.s < m.e

// The marks that still fit the words, in order, none overlapping.
export function validMarks(text, marks) {
  const t = String(text || '')
  const ok = (Array.isArray(marks) ? marks : [])
    .filter(m => m && MARK_KINDS.includes(m.k) && Number.isInteger(m.s) && Number.isInteger(m.e) && m.s >= 0 && m.e > m.s && m.e <= t.length && typeof m.t === 'string' && t.slice(m.s, m.e) === m.t)
    .map(m => ({ s: m.s, e: m.e, k: m.k, t: m.t }))
    .sort((a, b) => a.s - b.s)
  const out = []
  for (const m of ok) if (!out.length || out[out.length - 1].e <= m.s) out.push(m)
  return out.slice(0, MAX_WORD_MARKS)
}

// The mark covering a character, or null.
export function markAt(marks, offset) {
  return (marks || []).find(m => m.s <= offset && offset < m.e) || null
}

// Mark a range: any mark it touches goes; this one takes its place.
export function applyMark(text, marks, range, k) {
  if (!range || !MARK_KINDS.includes(k)) return validMarks(text, marks)
  const kept = validMarks(text, marks).filter(m => !overlaps(m, range))
  return validMarks(text, [...kept, { s: range.s, e: range.e, k, t: String(text).slice(range.s, range.e) }])
}

// Clear the marks a range touches.
export function clearMarks(text, marks, range) {
  return validMarks(text, marks).filter(m => !range || !overlaps(m, range))
}

// The words in pieces, plain or marked: [{ t, k }] (k null for plain).
export function markSegments(text, marks) {
  const t = String(text || '')
  const out = []
  let at = 0
  for (const m of validMarks(t, marks)) {
    if (m.s > at) out.push({ t: t.slice(at, m.s), k: null })
    out.push({ t: m.t, k: m.k })
    at = m.e
  }
  if (at < t.length) out.push({ t: t.slice(at), k: null })
  return out
}

// Marks made on words as typed, for the words as saved (trimmed): moved by
// the space cut from the front, and only those that still fit.
export function marksForTrimmed(raw, marks) {
  const r = String(raw || '')
  const lead = r.length - r.trimStart().length
  const trimmed = r.trim()
  return validMarks(trimmed, (marks || []).map(m => (m ? { ...m, s: m.s - lead, e: m.e - lead } : m)))
}

// What to store: the marks that fit, or null when there are none.
export function storedMarks(text, marks) {
  const v = validMarks(text, marks)
  return v.length ? v : null
}

// Where the mark bar goes, px in the viewport: over the chosen words' first
// line when it fits on the screen there, else under their last line; always
// wholly inside the screen. (The screen opens a bar's height of room on that
// side of the words, so the bar never sits on any words.)
//   first, last  the first and last chosen words' boxes ({ top, bottom, left })
//   bar          { w, h }   view  { w, h }
// -> { side: 'above' | 'below', top, left }
export function markBarPlace({ first, last, bar, view, gap = 10, margin = 8 }) {
  let side = first.top - gap - bar.h >= margin ? 'above' : 'below'
  if (side === 'below' && last.bottom + gap + bar.h > view.h - margin && first.top - margin > view.h - last.bottom) side = 'above'
  const want = side === 'above' ? first.top - gap - bar.h : last.bottom + gap
  const top = Math.max(margin, Math.min(want, view.h - margin - bar.h))
  const left = Math.max(margin, Math.min(first.left, view.w - margin - bar.w))
  return { side, top, left }
}
// the room opened for the bar: its height and a gap each side
export const barRoom = bar => bar.h + 20
