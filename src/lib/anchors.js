// Anchors (phase 26, design board 52): any line or bloom can carry one more
// tag, anchor. On Today up to five of them are woven through the wall; one
// is read by opening it and closing it again. The first read of a day is
// kept (anchor_read_at, a timestamp): it holds the day's set and marks the
// practice, and starts over by itself at midnight: nothing is cleared,
// nothing counts up, nothing pings. How a tile looks is another matter
// (phase 34): every anchor shows its words again each time the app is
// opened, read earlier today or not; that is "read this visit", held in
// memory beside the wall's seed (wallSeed.js), never stored.
// Pure: no store, no supabase.

// The word for the tag everywhere it is shown (phase 51: a rose). Only the
// word: what is stored stays `anchor` and `anchor_read_at`, which older app
// versions read, and the names in the code stay with it.
export const ANCHOR_WORD = 'roses'
export const ANCHOR_ONE = 'rose'

// What a rose does, in a few words.
export const ANCHOR_NOTE = 'shows on today each time you open the app'
export const ANCHOR_SHEET_NOTE = ANCHOR_NOTE
// Where a line is written there is no way to make it a rose (phase 51e: a
// line becomes one from the line itself). A draft that already has it on
// keeps it, and this says so under the field.
export const ANCHOR_LINE_NOTE = `this line is a rose: it ${ANCHOR_NOTE}`
// The chip on a line (in "your day" and on its opened card): off, and on.
export const ROSE_CHIP_OFF = 'make it a rose'
export const ROSE_CHIP_ON = 'a rose'

// At most this many anchors on a day's wall.
export const ANCHOR_DAILY_MAX = 5

// The practice that is marked when every anchor of the day has been read.
// "notes to self" is matched too, so a practice made before anchors keeps
// working; the starter is what a new reflection practice is called. An
// optional "read" before either: the starter practice seeded at onboarding
// (starterContent.js) is "Read anchors"; accounts seeded before were given
// "Read notes to self". Phase 51: "roses", "rose", "read roses" and "read
// your roses" too; a practice someone already has keeps the name it has.
export const ANCHOR_PRACTICE_RE = /^(read )?(anchors?|notes? to self|(your )?roses?)$/i
export const ANCHOR_PRACTICE_STARTER = 'roses'

// "2026-12-22" for a moment, on the person's own clock: the same key
// todayKey() makes (and every row's date_key). '' for nothing or nonsense.
export function localDateKey(value = new Date()) {
  if (value == null || value === '') return ''
  const d = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const isAnchor = row => !!row?.anchor

// Read on this day: anchor_read_at falls on todayKey, on the local clock.
export function isReadToday(row, todayKey) {
  if (!row?.anchor_read_at || !todayKey) return false
  return localDateKey(row.anchor_read_at) === todayKey
}

const time = v => {
  const t = v ? new Date(v).getTime() : NaN
  return Number.isNaN(t) ? null : t
}
// never read first, then the longest since it was read, then the oldest made
function unseenFirst(a, b) {
  const ra = time(a.anchor_read_at)
  const rb = time(b.anchor_read_at)
  if (ra == null && rb != null) return -1
  if (rb == null && ra != null) return 1
  if (ra != null && rb != null && ra !== rb) return ra - rb
  return (time(a.created_at) ?? 0) - (time(b.created_at) ?? 0)
}

// The day's set: every anchor already read today first (so the same anchors
// stay on the wall all day, and come back on each fresh open), then ones not
// read today, unseen longest first, until max. Stable through the day:
// reading one moves it into the first group and leaves the rest where they
// were.
export function pickAnchors(rows, todayKey, { max = ANCHOR_DAILY_MAX } = {}) {
  const all = (rows || []).filter(isAnchor)
  const read = all.filter(r => isReadToday(r, todayKey)).sort(unseenFirst)
  const unread = all.filter(r => !isReadToday(r, todayKey)).sort(unseenFirst)
  return [...read, ...unread].slice(0, Math.max(0, max))
}

// How the day's set stands: all read means there is a set and each one in it
// was read today.
export function anchorProgress(picked, todayKey) {
  const total = (picked || []).length
  const read = (picked || []).filter(r => isReadToday(r, todayKey)).length
  return { total, read, allRead: total > 0 && read === total }
}

// The practice an all-read day marks, by its label.
export const isAnchorPractice = label => ANCHOR_PRACTICE_RE.test(String(label || '').trim())

// That practice in the person's own list: not archived, on a need that is in
// a mode on the canvas. -> { needId, label, id } (id null for the older
// label-only list), or null when there is none.
export function findAnchorPractice({ canvas = {}, practicesDB, practices } = {}) {
  if (practicesDB && practicesDB.length > 0) {
    const p = practicesDB.find(x => !x.archived_at && canvas?.[x.need_id] && isAnchorPractice(x.label))
    return p ? { needId: p.need_id, label: p.label, id: p.id } : null
  }
  for (const needId of Object.keys(practices || {})) {
    const label = (practices[needId] || []).find(isAnchorPractice)
    if (label && canvas?.[needId]) return { needId, label, id: null }
  }
  return null
}

// Whether it is checked in today's checkins.
export function practiceChecked(checked = [], practice) {
  if (!practice) return false
  return (checked || []).some(e => e.need_id === practice.needId && (practice.id && e.practice_id ? e.practice_id === practice.id : e.practice_text === practice.label))
}

// The wall with the day's anchors spread through it, not grouped: with n
// anchors and m others, anchor k goes at about round((k + 1)(n + m) / (n + 1))
// - 1, moved on so no two anchors touch while others remain to go between.
// The others keep their order.
export function weaveAnchors(others = [], anchors = []) {
  const n = anchors.length
  const m = others.length
  if (!n) return [...others]
  const total = n + m
  const at = new Set()
  let prev = -1
  for (let k = 0; k < n; k++) {
    let p = Math.max(Math.round(((k + 1) * total) / (n + 1)) - 1, prev + 1, 0)
    // one of the others between, when there are any left to go there
    if (k > 0 && p === prev + 1 && prev + 2 - k <= m) p = prev + 2
    p = Math.min(p, m + k) // never past the others there are to go before it
    at.add(p)
    prev = p
  }
  const out = []
  let a = 0
  let o = 0
  for (let i = 0; i < total; i++) out.push(at.has(i) && a < n ? anchors[a++] : o < m ? others[o++] : anchors[a++])
  return out
}
