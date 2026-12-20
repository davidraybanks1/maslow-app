import { marksForTrimmed } from './wordsStyle'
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

// The person's marks on a words tile's text (tileText): entries and quotes
// only, moved onto the words as shown (trimmed); undefined when none fit.
export function tileMarks(row) {
  const kind = tileKind(row)
  if ((kind !== 'entry' && kind !== 'quote') || !row.marks?.length || !(row.entry || '').trim()) return undefined
  const m = marksForTrimmed(row.entry, row.marks)
  return m.length ? m : undefined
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

// "add to your scroll" (the add square on Today): four ways in, in the
// sheet's order, a 2x2 grid of big tiles. Each opens its capture at once; the
// tags come after, on the capture itself. Image is a photo or a screenshot
// (one kind, 'photo': a screenshot is chosen from the photos). Words is one
// field, the person's own or someone else's (a quote). Sound waits for its
// recorder: hidden while SOUND_ENABLED is false, so nothing leads nowhere.
export const SOUND_ENABLED = false
export const ADD_TYPES = [
  { type: 'image', label: 'image', glyph: 'svg:image', line: 'photo · screenshot' },
  { type: 'words', label: 'words', glyph: 'Aa', line: 'a line · a page · a quote' },
  { type: 'link', label: 'link', glyph: '↗', line: 'a pointer + your line' },
  { type: 'sound', label: 'sound', glyph: '∿', line: 'up to 30 seconds' },
]
// the tiles the sheet shows
export function shownAddTypes(sound = SOUND_ENABLED) {
  return ADD_TYPES.filter(t => sound || t.type !== 'sound')
}
const ADD_KIND = { image: 'photo', words: 'words', link: 'link' }

// What the add sheet hands the capture: the kind it opens ('photo', 'words',
// 'link'), "for today" on (the capture's chip can turn it off), and for an
// image where it comes from ('camera' | 'library'). null for anything else.
export function addPreset({ type, source = null } = {}) {
  const kind = ADD_KIND[type]
  if (!kind) return null
  return { kind, onToday: true, needId: null, ...(kind === 'photo' && source ? { source } : {}) }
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
