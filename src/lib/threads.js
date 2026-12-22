// Threads (phase 15): the pure parts of the threads screen, so they can be
// tested. Nothing here reads or writes the database.
import { FEELINGS } from './frequency'

// ── The mode ────────────────────────────────────────────────────────────────
// Two modes, named by a colour edge and one tab: full (everything, by mood,
// need and the person's own tags) and inspo, shown as "blooms" (every bloom,
// by the needs on their mandala, and those on today). It opens on full; the
// last mode is remembered on this device; ?mode=inspo (Today's "more by need
// →") opens blooms.
export const MODES = ['full', 'inspo']
export const MODE_KEY = 'bloom.threads.mode'
export const MODE_COLOUR = { full: '#B4D0EA', inspo: '#F2AE1A' }
// What the person reads (phase 22). The stored and addressed values stay
// 'full' and 'inspo', so a remembered mode and ?mode=inspo keep working.
export const MODE_LABEL = { full: 'everything', inspo: 'blooms' }

// The mode to open on: the address first, then the one remembered, else full.
export function openingMode(search = '', remembered = null) {
  let asked = null
  try { asked = new URLSearchParams(search).get('mode') } catch { /* no address */ }
  if (MODES.includes(asked)) return asked
  return MODES.includes(remembered) ? remembered : 'full'
}

export function rememberedMode(storage = globalThis.localStorage) {
  try { return storage?.getItem(MODE_KEY) || null } catch { return null }
}

export function rememberMode(mode, storage = globalThis.localStorage) {
  try { storage?.setItem(MODE_KEY, mode) } catch { /* the page works without it */ }
}

// ── Full: the tag filter ────────────────────────────────────────────────────
// Three types of tag on a journal row: its mood (mood_feeling, one of the
// twelve check-in feelings), its need (need_id, built in or the person's
// own) and their own tag (custom). Picking is AND across the types and OR
// within one (restless or calm, and rest).
export const TYPES = ['mood', 'need', 'tag']
export const TYPE_NAME = { mood: 'moods', need: 'needs', tag: 'your tags' }
export const MOODS = Object.values(FEELINGS).flat()

// A row's value for one type of tag (null when it has none).
export function tagOf(row, type) {
  if (type === 'mood') return MOODS.includes(row?.mood_feeling) ? row.mood_feeling : null
  if (type === 'need') return row?.need_id || null
  if (type === 'tag') return (typeof row?.custom === 'string' && row.custom.trim()) || null
  return null
}

// Every tag of each type with its all-time count, most used first; the rest
// (count 0) after, in their own order.
//   needs       [{ id, name }]: every need, built in and the person's own
//   customTags  the person's own tags' labels (loadCustomTags)
// -> { mood: [{ type, key, name, count }], need: [...], tag: [...] }
export function tagIndex(rows = [], { needs = [], customTags = [] } = {}) {
  const count = type => {
    const m = new Map()
    for (const r of rows) { const k = tagOf(r, type); if (k) m.set(k, (m.get(k) || 0) + 1) }
    return m
  }
  const list = (type, entries) => {
    const c = count(type)
    const seen = new Set()
    const out = []
    for (const [key, name] of entries) {
      if (seen.has(key)) continue
      seen.add(key)
      out.push({ type, key, name, count: c.get(key) || 0 })
    }
    // a tag on a row but not in the list (a removed need, an old label)
    for (const [key, n] of c) if (!seen.has(key)) out.push({ type, key, name: type === 'need' ? null : key, count: n })
    return out
      .map((t, i) => ({ ...t, i }))
      .sort((a, b) => b.count - a.count || a.i - b.i)
      .map(({ i: _i, ...t }) => t)
  }
  return {
    mood: list('mood', MOODS.map(m => [m, m])),
    need: list('need', needs.map(n => [n.id, n.name])),
    tag: list('tag', customTags.filter(Boolean).map(l => [l, l])),
  }
}

// Picks: { mood: [key], need: [key], tag: [key] }.
export const NO_PICKS = { mood: [], need: [], tag: [] }
export function pickCount(picks = NO_PICKS) {
  return TYPES.reduce((n, t) => n + (picks[t]?.length || 0), 0)
}
export function isPicked(picks, type, key) {
  return !!picks?.[type]?.includes(key)
}
export function togglePick(picks = NO_PICKS, type, key) {
  const now = picks[type] || []
  return { ...NO_PICKS, ...picks, [type]: now.includes(key) ? now.filter(k => k !== key) : [...now, key] }
}

// The rows that carry the picks: every type picked must match (AND), any of
// a type's picks will do (OR). Newest first.
export function filterRows(rows = [], picks = NO_PICKS) {
  return rows
    .filter(r => TYPES.every(t => !picks[t]?.length || picks[t].includes(tagOf(r, t))))
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
}

// Would picking this tag as well leave nothing? (Its tile fades and can't be
// tapped.) A tag already picked never fades: tapping it takes it away.
export function wouldEmpty(rows, picks, type, key) {
  if (isPicked(picks, type, key)) return false
  return filterRows(rows, togglePick(picks, type, key)).length === 0
}

// A tile as wide as its word, in a four-column grid: how many columns.
export function tileSpan(name = '') {
  const letters = String(name).length
  return Math.max(1, Math.min(4, Math.ceil((22 + 10.2 * letters + 8) / 88.5)))
}

// The columns a tile's small mono line needs (about 8.6px a letter).
export function topSpan(top = '') {
  const letters = String(top ?? '').length
  return Math.max(1, Math.min(4, Math.ceil((26 + 8.6 * letters) / 88.5)))
}

// "restless or calm and rest": the picks in words, each type's with "or",
// the types with "and". name(type, key) gives a tag's name.
export function picksLabel(picks = NO_PICKS, name = (_t, k) => k) {
  return TYPES
    .filter(t => picks[t]?.length)
    .map(t => picks[t].map(k => name(t, k)).join(' or '))
    .join(' and ')
}

// How many different days have something on them (threads begin to form
// after about a week of them).
export function distinctDays(rows = []) {
  return new Set(rows.map(r => r.date_key || String(r.created_at || '').slice(0, 10)).filter(Boolean)).size
}

// ── Blooms (phase 22) ───────────────────────────────────────────────────────
// A bloom is a thing the capture flow made: a photo, words, a quote, a link or
// a sound. Every one of them has a kind (BLOOM_KINDS; words have said 'entry'
// since phase 22, and 'screenshot' is an older photo). A plain written line
// (the old Write screen) has none, and is not a bloom.
// Its tags are independent: on today (on_today; withOnToday in todayBloom.js)
// and a need (need_id; withNeed). It can carry both.
export const BLOOM_KINDS = ['entry', 'photo', 'screenshot', 'link', 'quote', 'sound']
export const isBloom = row => BLOOM_KINDS.includes(row?.kind)
export function withNeed(rows = [], id, needId) {
  return rows.map(r => (r.id === id ? { ...r, need_id: needId || null } : r))
}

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
// The own tags these rows carry, most used first (then the first seen): the
// filter offers only tags in use.
export function tagsInUse(rows = []) {
  const count = new Map()
  for (const r of rows) {
    const t = tagOf(r, 'tag')
    if (t) count.set(t, (count.get(t) || 0) + 1)
  }
  return [...count.entries()].map(([label, n]) => ({ label, count: n })).sort((a, b) => b.count - a.count)
}
// Rows with this own tag (all of them when none is picked).
export function withOwnTag(rows = [], label = null) {
  return label ? rows.filter(r => tagOf(r, 'tag') === label) : rows
}
