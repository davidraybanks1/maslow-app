// Your day: the lines written today (journal rows with kind null), and
// nothing from any other day (phase 33: a line tagged "on today" is a tile on
// Today's wall instead, until the tag comes off). Pure, except the draft,
// which lives on this device only (localStorage) and is never sent anywhere
// until saved.

// Under the tags where a line is written, while "on today" is on: every line
// shows in your day anyway, so the chip is about the wall.
export const ON_TODAY_LINE_NOTE = 'also shows in your blooms on today, until you take it off'

// The first n words, then "…" if there were more. Whitespace collapses.
export function firstWords(text, n = 5) {
  const words = String(text ?? '').trim().split(/\s+/).filter(Boolean)
  if (words.length <= n) return words.join(' ')
  // "again.…" reads as a typo: drop the cut word's trailing punctuation
  return `${words.slice(0, n).join(' ').replace(/[.,;:!?…]+$/, '')}…`
}

// "2:14pm", lowercase, from a timestamp ('' when there is none).
export function timeLabel(createdAt) {
  if (!createdAt) return ''
  const d = new Date(createdAt)
  if (Number.isNaN(d.getTime())) return ''
  const h = d.getHours()
  const m = String(d.getMinutes()).padStart(2, '0')
  return `${h % 12 || 12}:${m}${h < 12 ? 'am' : 'pm'}`
}

// Whether the clock on a row is known (phase 47a). A written line (kind
// null) with no part of the day was written afterwards for a day that had
// passed (phase 46): its stamp carries the clock of the typing, which is not
// when anything happened, so no time is shown for it anywhere. (A row read
// without its slot at all says nothing either way, and keeps its clock.)
export const hasClock = row => !!row && (!!row.kind || !!row.slot || !('slot' in row))
// "2:14pm" for a row, '' when its clock is not known.
export const rowClock = row => (hasClock(row) ? timeLabel(row?.created_at) : '')

// { kept, today }: kept are lines on today from earlier days (newest first);
// today are this date's lines (oldest first), on today or not. A line from
// an earlier day that is not on today is in neither.
export function splitDay(rows = [], todayKey) {
  const time = r => new Date(r.created_at || 0).getTime()
  const kept = rows.filter(r => r.on_today && r.date_key && r.date_key < todayKey).sort((a, b) => time(b) - time(a))
  const today = rows.filter(r => r.date_key === todayKey).sort((a, b) => time(a) - time(b))
  return { kept, today }
}

const SHORT_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const pad2 = n => String(n).padStart(2, '0')
// a row's own day: its date_key, else the local date it was made on
function rowDay(row) {
  if (row?.date_key) return row.date_key
  const d = row?.created_at ? new Date(row.created_at) : null
  return d && !Number.isNaN(d.getTime()) ? `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}` : null
}

// "added to 12:40pm" for a line that continues another in the list. One that
// answers an entry from another day (written back to it on Threads, phase 43)
// reads "added to aug 29": a clock time would be that other day's.
//   others   the entries continued that are not in the list, by id:
//            { [id]: { date_key, created_at } }
// '' when it continues nothing, or what it continues is not known.
export function continuesLabel(row, rows = [], others = {}) {
  if (!row?.continues_id) return ''
  const parent = rows.find(r => r.id === row.continues_id) || others?.[row.continues_id]
  if (!parent) return ''
  const day = rowDay(parent)
  if (day && rowDay(row) && day !== rowDay(row)) {
    const [, m, d] = day.split('-').map(Number)
    return `added to ${SHORT_MONTHS[m - 1]} ${d}`
  }
  const at = rowClock(parent)
  return at ? `added to ${at}` : ''
}

// ── the draft ──
// { text, onToday, anchor, needId, custom, continuesId, at }. A draft with
// blank text is no draft. No storage: no draft, and nothing throws.
//
// Each thing being written has its own place on this device, so none can
// overwrite or hide another (phase 49b2):
//   bloom.lineDraft.<uid>                   the page: Today's field on a
//                                           phone, the right side on a desktop
//   bloom.lineDraft.<uid>.for.<date>        an entry for a day that has passed
//   bloom.lineDraft.<uid>.adds.<entry id>   an addition to an earlier line
// The id a place is asked for by is everything after "bloom.lineDraft.".
// Only an addition's place has a continuesId, and it is the one in its name.
const draftKey = userId => `bloom.lineDraft.${userId || 'anon'}`
const store = () => { try { return globalThis.localStorage || null } catch { return null } }

export const addsDraftId = (userId, entryId) => `${userId}.adds.${entryId}`
const addsOf = id => /\.adds\.(.+)$/.exec(String(id || ''))?.[1] || null
const isPlain = id => !/\.(adds|for)\./.test(String(id || ''))

/* Before phase 49b2 an addition was kept in the page's own place, with a
   continuesId. One still there is moved to its own place the first time the
   page's place is read or written, before anything can write over it. It is
   taken out of the page's place only once it is safely in its own.
   -> false if it is still there (it could not be moved): nothing may write
   over it. */
function moveOldAddition(userId) {
  try {
    const s = store()
    const raw = s?.getItem(draftKey(userId))
    if (!raw) return true
    let d = null
    try { d = JSON.parse(raw) } catch { return true }
    if (!d || typeof d.continuesId !== 'string' || !d.continuesId) return true
    if (typeof d.text !== 'string' || !d.text.trim()) { s.removeItem(draftKey(userId)); return true }
    const to = draftKey(addsDraftId(userId || 'anon', d.continuesId))
    let there = null
    try { there = JSON.parse(s.getItem(to) || 'null') } catch { there = null }
    const has = typeof there?.text === 'string' && there.text.trim() ? there.text : ''
    // (words already begun there are kept, these after them)
    const text = !has || has === d.text ? d.text : `${has}\n\n${d.text}`
    s.setItem(to, JSON.stringify({ ...d, text }))
    let kept = null
    try { kept = JSON.parse(s.getItem(to) || 'null') } catch { kept = null }
    if (kept?.text !== text) return false
    s.removeItem(draftKey(userId))
    return true
  } catch { return false }
}

export function readLineDraft(userId) {
  try {
    if (isPlain(userId)) moveOldAddition(userId)
    const raw = store()?.getItem(draftKey(userId))
    if (!raw) return null
    const d = JSON.parse(raw)
    if (!d || typeof d.text !== 'string' || !d.text.trim()) return null
    // (an old addition that could not be moved is not the page's words)
    if (isPlain(userId) && d.continuesId) return null
    return {
      text: d.text,
      onToday: !!d.onToday,
      anchor: !!d.anchor,
      needId: typeof d.needId === 'string' && d.needId ? d.needId : null,
      custom: typeof d.custom === 'string' && d.custom.trim() ? d.custom : null,
      continuesId: addsOf(userId),
      at: typeof d.at === 'string' ? d.at : null,
    }
  } catch { return null }
}

export function writeLineDraft(userId, draft) {
  try {
    const s = store()
    if (!s) return
    if (isPlain(userId) && !moveOldAddition(userId)) return
    if (!draft || typeof draft.text !== 'string' || !draft.text.trim()) { s.removeItem(draftKey(userId)); return }
    s.setItem(draftKey(userId), JSON.stringify({
      text: draft.text,
      onToday: !!draft.onToday,
      anchor: !!draft.anchor,
      needId: draft.needId || null,
      custom: draft.custom || null,
      continuesId: addsOf(userId),
      at: draft.at || new Date().toISOString(),
    }))
  } catch { /* storage unavailable: no draft */ }
}

// the entries this person has an unfinished addition to, on this device
export function additionDraftIds(userId) {
  try {
    const s = store()
    if (!s || !userId) return []
    const head = `${draftKey(addsDraftId(userId, ''))}`
    return Object.keys(s).filter(k => k.startsWith(head)).map(k => k.slice(head.length)).filter(Boolean)
  } catch { return [] }
}
