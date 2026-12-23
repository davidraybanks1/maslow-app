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

// { kept, today }: kept are lines on today from earlier days (newest first);
// today are this date's lines (oldest first), on today or not. A line from
// an earlier day that is not on today is in neither.
export function splitDay(rows = [], todayKey) {
  const time = r => new Date(r.created_at || 0).getTime()
  const kept = rows.filter(r => r.on_today && r.date_key && r.date_key < todayKey).sort((a, b) => time(b) - time(a))
  const today = rows.filter(r => r.date_key === todayKey).sort((a, b) => time(a) - time(b))
  return { kept, today }
}

// "added to 12:40pm" for a line that continues another in the list; ''
// otherwise (none, or the line it continues isn't here).
export function continuesLabel(row, rows = []) {
  if (!row?.continues_id) return ''
  const parent = rows.find(r => r.id === row.continues_id)
  const at = parent && timeLabel(parent.created_at)
  return at ? `added to ${at}` : ''
}

// ── the draft ──
// { text, onToday, anchor, needId, custom, continuesId, at }, one per person on this
// device. A draft with blank text is no draft. No storage: no draft, and
// nothing throws.
const draftKey = userId => `bloom.lineDraft.${userId || 'anon'}`
const store = () => { try { return globalThis.localStorage || null } catch { return null } }

export function readLineDraft(userId) {
  try {
    const raw = store()?.getItem(draftKey(userId))
    if (!raw) return null
    const d = JSON.parse(raw)
    if (!d || typeof d.text !== 'string' || !d.text.trim()) return null
    return {
      text: d.text,
      onToday: !!d.onToday,
      anchor: !!d.anchor,
      needId: typeof d.needId === 'string' && d.needId ? d.needId : null,
      custom: typeof d.custom === 'string' && d.custom.trim() ? d.custom : null,
      continuesId: typeof d.continuesId === 'string' && d.continuesId ? d.continuesId : null,
      at: typeof d.at === 'string' ? d.at : null,
    }
  } catch { return null }
}

export function writeLineDraft(userId, draft) {
  try {
    const s = store()
    if (!s) return
    if (!draft || typeof draft.text !== 'string' || !draft.text.trim()) { s.removeItem(draftKey(userId)); return }
    s.setItem(draftKey(userId), JSON.stringify({
      text: draft.text,
      onToday: !!draft.onToday,
      anchor: !!draft.anchor,
      needId: draft.needId || null,
      custom: draft.custom || null,
      continuesId: draft.continuesId || null,
      at: draft.at || new Date().toISOString(),
    }))
  } catch { /* storage unavailable: no draft */ }
}
