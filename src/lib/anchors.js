// Anchors (phase 26, design board 52): any line or bloom can carry one more
// tag, anchor. On Today up to five of them are woven through the wall; one
// is read by opening it and closing it again. A read counts for the day it
// happened on (anchor_read_at, a timestamp), so the set starts over by itself
// at midnight: nothing is cleared, nothing counts up, nothing pings.
// Pure: no store, no supabase.

// The word for the tag everywhere it is shown. A working name: change it here.
export const ANCHOR_WORD = 'anchors'

// The small line under the tag: in a capture sheet, and under the write
// screen's tag row.
export const ANCHOR_SHEET_NOTE = 'read it again in today’s review'
export const ANCHOR_LINE_NOTE = 'shows on today’s wall until you’ve read it'

// At most this many anchors on a day's wall.
export const ANCHOR_DAILY_MAX = 5

// The practice that is marked when every anchor of the day has been read.
// "notes to self" is matched too, so a practice made before anchors keeps
// working; the starter is what a new reflection practice is called.
export const ANCHOR_PRACTICE_RE = /^(anchors?|notes? to self)$/i
export const ANCHOR_PRACTICE_STARTER = 'anchors'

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

// The day's set: every anchor already read today first (so a tile never
// leaves the wall once it is read), then unread ones, unseen longest first,
// until max. Stable through the day: reading one moves it into the first
// group and leaves the rest where they were.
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
