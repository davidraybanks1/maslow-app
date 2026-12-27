// Threads: the pure parts about a row's tags, so they can be tested. Nothing
// here reads or writes the database. (The old screen's mode bar and tag
// tiles went in phase 43d, and what only they used with them.)
import { FEELINGS } from './frequency'

// ── A row's tags ────────────────────────────────────────────────────────────
// Three types of tag on a journal row: its mood (mood_feeling, one of the
// twelve check-in feelings), its need (need_id, built in or the person's
// own) and their own tag (custom). Picking is AND across the types and OR
// within one (restless or calm, and rest).
export const TYPES = ['mood', 'need', 'tag']
export const MOODS = Object.values(FEELINGS).flat()

// A row's value for one type of tag (null when it has none).
export function tagOf(row, type) {
  if (type === 'mood') return MOODS.includes(row?.mood_feeling) ? row.mood_feeling : null
  if (type === 'need') return row?.need_id || null
  if (type === 'tag') return (typeof row?.custom === 'string' && row.custom.trim()) || null
  return null
}

// Picks: { mood: [key], need: [key], tag: [key] }.
export const NO_PICKS = { mood: [], need: [], tag: [] }

// The rows that carry the picks: every type picked must match (AND), any of
// a type's picks will do (OR). Newest first. (A tag's page narrows with it:
// "+ another tag".)
export function filterRows(rows = [], picks = NO_PICKS) {
  return rows
    .filter(r => TYPES.every(t => !picks[t]?.length || picks[t].includes(tagOf(r, t))))
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
}

// ── Blooms (phase 22) ───────────────────────────────────────────────────────
// A bloom is a thing the capture flow made: a photo, words, a quote, a link or
// a sound. Every one of them has a kind (BLOOM_KINDS; words have said 'entry'
// since phase 22, and 'screenshot' is an older photo). A plain written line
// (the old Write screen) has none, and is not a bloom.
// Its tags are independent: on today (on_today; withOnToday in todayBloom.js)
// and a need (need_id). It can carry both.
export const BLOOM_KINDS = ['entry', 'photo', 'screenshot', 'link', 'quote', 'sound']
export const isBloom = row => BLOOM_KINDS.includes(row?.kind)

// ── Your own tag (phase 23) ─────────────────────────────────────────────────
// The third tag: one label from the person's own tags (custom_tags), kept as
// its text in journal.custom, as the old Write screen keeps it.
// A label as typed, made into a tag: spaces closed up, trimmed, lowercase
// (as ManageTags does), and cut to max when given. A new tag from the capture
// or the editor is at most OWN_TAG_MAX long.
export const OWN_TAG_MAX = 24
export function cleanTagLabel(raw, max = Infinity) {
  return String(raw ?? '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, max).trim()
}
