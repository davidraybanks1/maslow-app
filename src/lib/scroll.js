import { cleanOverlay } from './overlay'
import { storedMarks } from './wordsStyle'
import { FEELINGS } from './frequency'
import { cleanQuoted } from './capture'

// The Scroll (Bloom Scroll, phase 2): everything the person captured, a month
// at a time, grouped by day. Pure, so it can be tested.

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']

// "2026-12" from a row's date_key (or its created_at).
export function monthOf(row) {
  const dk = row?.date_key || (row?.created_at ? localDateKey(new Date(row.created_at)) : '')
  return dk.slice(0, 7)
}

function localDateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// The months that have anything in them, newest first.
export function monthsOf(rows = []) {
  return [...new Set(rows.map(monthOf).filter(Boolean))].sort().reverse()
}

// "december" (and "december 2025" when it isn't this year).
export function monthName(key, now = new Date()) {
  if (!key) return ''
  const [y, m] = key.split('-').map(Number)
  const name = MONTHS[m - 1] || ''
  return y === now.getFullYear() ? name : `${name} ${y}`
}

// Does a row pass the filter? need: null | need id.
export function matches(row, { need = null } = {}) {
  if (need && row.need_id !== need) return false
  return true
}

// One month's rows that pass the filters, as days (newest first), each day's
// rows newest first.
export function scrollDays(rows = [], { month, need = null } = {}) {
  const byDay = new Map()
  for (const r of rows) {
    if (month && monthOf(r) !== month) continue
    if (!matches(r, { need })) continue
    const day = r.date_key || localDateKey(new Date(r.created_at))
    if (!byDay.has(day)) byDay.set(day, [])
    byDay.get(day).push(r)
  }
  return [...byDay.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([dateKey, list]) => ({
      dateKey,
      rows: list.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''))),
    }))
}

// The needs that actually appear in the person's captures, for the need filter.
export function needsIn(rows = []) {
  return [...new Set(rows.map(r => r.need_id).filter(Boolean))]
}

// "thu · dec 17"
export function dayLabel(dateKey) {
  const d = new Date(`${dateKey}T12:00:00`)
  if (Number.isNaN(d.getTime())) return dateKey
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).toLowerCase().replace(',', ' ·')
}

// What a save changes, as the store's update fields (only what differs). The
// picture itself (image_url) is never one of them.
export function scrollChanges(row, draft) {
  const out = {}
  if (draft.overlay !== undefined) {
    const next = cleanOverlay(draft.overlay)
    if (JSON.stringify(next) !== JSON.stringify(cleanOverlay(row.overlay))) out.overlay = next
  }
  if (draft.text !== undefined && draft.text !== (row.entry || '')) out.text = draft.text
  if (draft.linkTitle !== undefined && draft.linkTitle !== (row.link_title || '')) out.linkTitle = draft.linkTitle || null
  // a link's words from the page (phase 47): cleaned as where it is added
  if (draft.quotedText !== undefined) {
    const next = cleanQuoted(draft.quotedText) || null
    if (next !== (row.quoted_text || null)) out.quotedText = next
  }
  if (draft.needId !== undefined && (draft.needId || null) !== (row.need_id || null)) out.needId = draft.needId || null
  if (draft.onToday !== undefined && !!draft.onToday !== !!row.on_today) out.onToday = !!draft.onToday
  if (draft.anchor !== undefined && !!draft.anchor !== !!row.anchor) out.anchor = !!draft.anchor
  // the person's own tag (its label; '' or null clears it)
  if (draft.custom !== undefined && (draft.custom || null) !== (row.custom || null)) out.custom = draft.custom || null
  // its mood: one of the twelve feelings, which brings its band, or none
  // (which also clears a band that had no feeling). undefined: not touched.
  if (draft.moodFeeling !== undefined) {
    const next = draft.moodFeeling || null
    if (next !== (row.mood_feeling || null) || (next === null && row.mood_band)) {
      out.moodFeeling = next
      out.moodBand = next ? (Object.keys(FEELINGS).find(b => FEELINGS[b].includes(next)) || null) : null
    }
  }
  // the words' own style: a background (null: the tile's own), and marks on
  // the words as edited (those that no longer fit them are dropped)
  if (draft.tileBg !== undefined && (draft.tileBg || null) !== (row.tile_bg || null)) out.tileBg = draft.tileBg || null
  if (draft.marks !== undefined) {
    const next = storedMarks(draft.text ?? row.entry ?? '', draft.marks)
    const prev = row.marks?.length ? row.marks : null
    if (JSON.stringify(next) !== JSON.stringify(prev)) out.marks = next
  }
  return out
}

// The row after those changes.
export function applyChanges(row, c) {
  return {
    ...row,
    ...(c.text !== undefined ? { entry: c.text } : {}),
    ...(c.linkTitle !== undefined ? { link_title: c.linkTitle } : {}),
    ...(c.quotedText !== undefined ? { quoted_text: c.quotedText } : {}),
    ...(c.needId !== undefined ? { need_id: c.needId } : {}),
    ...(c.onToday !== undefined ? { on_today: c.onToday } : {}),
    ...(c.anchor !== undefined ? { anchor: c.anchor } : {}),
    ...(c.custom !== undefined ? { custom: c.custom } : {}),
    ...(c.moodFeeling !== undefined ? { mood_feeling: c.moodFeeling, mood_band: c.moodBand ?? null } : {}),
    ...(c.overlay !== undefined ? { overlay: c.overlay } : {}),
    ...(c.tileBg !== undefined ? { tile_bg: c.tileBg } : {}),
    ...(c.marks !== undefined ? { marks: c.marks } : {}),
  }
}
