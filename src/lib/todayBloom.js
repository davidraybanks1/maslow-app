import { marksForTrimmed } from './wordsStyle'
import { isBloom } from './threads'
import { siteName } from './capture'
// Today (Bloom Scroll): the pure parts, kept apart from the screen so they can
// be tested. Nothing here reads or writes the database.
import { allNeeds, MODE_ORDER, MODE_MAX_BUBBLES } from './constants'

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

// The checks a day one need asks for: its mode's number (MODE_MAX_BUBBLES).
export function needTarget(group) {
  return MODE_MAX_BUBBLES[group?.mode] || 0
}

// Today's percent across the needs given (the nine placed needs; a need with
// no place is not counted): each need counts up to its own number, so checks
// beyond it never push past 100%.
//   groups  the placed needs (placeNeeds(...))
//   isDone  (need, practice) => boolean
// -> { done, total, pct }: done and total in required checks.
export function practicePercent(groups, isDone) {
  let done = 0
  let total = 0
  for (const g of groups) {
    const p = needProgress(g, isDone)
    done += p.done
    total += p.total
  }
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 }
}

// What a journal row is, as a tile.
export function tileKind(row) {
  if (row.kind === 'sound') return 'sound'
  if (row.kind === 'photo' || row.kind === 'screenshot') return 'photo'
  if (row.kind === 'link') return 'link'
  if (row.kind === 'quote' || (row.quoted_text && !row.entry)) return 'quote'
  if (row.image_url && !(row.entry || '').trim()) return 'photo'
  return 'entry'
}

/* What a link shows, wherever it is drawn (phase 47): the words kept from the
   page, its title, and the site (worked out from the address, never
   stored). Any of them may be ''. The words lead; with none the title does;
   with neither, the site. `own` is the person's own words about it (not
   shown again when they only repeat the title, as older links did). */
export function linkFace(row = {}) {
  const words = String(row.quoted_text || '').trim()
  const title = String(row.link_title || '').trim()
  const site = siteName(row.link_url)
  const entry = String(row.entry || '').trim()
  return { words, title, site, own: entry && entry !== title ? entry : '', lead: words || title || site || String(row.link_url || '').trim() }
}

// The text a tile shows for a journal row.
export function tileText(row) {
  const kind = tileKind(row)
  if (kind === 'link') return linkFace(row).lead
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

// "Kept for today": the blooms the person put on today, of any date (newest
// first). The old notes to self are no longer here (phase 26: they are
// anchors now); the second argument is ignored.
// lines (Today's wall, phase 33): a written line (kind null) tagged on today
// is on the wall too, of any date, until the tag comes off. A line is still
// not a bloom (isBloom, threads.js): without `lines` it is left out, and an
// untagged line is never here.
// onlyToday false: every row given, as given (a need's focus lists
// everything tagged with that need; threads lists what it chose).
// without: ids left out (the day's anchors, which the wall weaves in itself).
export const isLine = row => !!row && row.kind == null
export function keptForToday(rows = [], _deck = null, { onlyToday = true, without = null, lines = false } = {}) {
  return rows
    .filter(r => !onlyToday || (r.on_today && (isBloom(r) || (lines && isLine(r) && !!(r.entry || '').trim()))))
    .filter(r => !without || !without.has(r.id))
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
    .map(r => ({ type: 'journal', id: r.id, row: r }))
}

// The kind word for a tile, as an anchor shows it once read.
export function anchorKindWord(row) {
  if (row.kind == null) return 'line'
  const kind = tileKind(row)
  return kind === 'entry' ? 'words' : kind
}

// The day's anchors as wall items: a line shows its first words only (it
// is private until it is opened); source is the row itself.
export function anchorItems(anchors = [], firstWords) {
  return anchors.map(r => ({
    type: 'journal',
    id: r.id,
    anchor: true,
    source: r,
    row: r.kind == null ? { ...r, kind: 'entry', entry: firstWords(r.entry), marks: null, tile_bg: null } : r,
  }))
}

// "add to your scroll" (add, then bloom): four ways in, in the
// sheet's order, a 2x2 grid of big tiles. Each opens its capture at once; the
// tags come after, on the capture itself. Image is a photo or a screenshot
// (one kind, 'photo': a screenshot is chosen from the photos). Words is one
// field, the person's own or someone else's (a quote). Sound is a recording
// of up to 30 seconds, or 30 seconds chosen from a file.
export const ADD_TYPES = [
  { type: 'image', label: 'image', glyph: 'svg:image', line: 'photo · screenshot' },
  { type: 'words', label: 'words', glyph: 'Aa', line: 'a line · a page · a quote' },
  { type: 'link', label: 'link', glyph: '↗', line: 'a page + the words worth keeping' },
  { type: 'sound', label: 'sound', glyph: '∿', line: 'up to 30 seconds' },
]
const ADD_KIND = { image: 'photo', words: 'words', link: 'link', sound: 'sound' }

// What the add sheet hands the capture: the kind it opens ('photo', 'words',
// 'link'), "for today" on (the capture's chip can turn it off), and for an
// image where it comes from ('camera' | 'library'), for a sound ('record' |
// 'file'). null for anything else.
export function addPreset({ type, source = null } = {}) {
  const kind = ADD_KIND[type]
  if (!kind) return null
  return { kind, onToday: true, needId: null, ...((kind === 'photo' || kind === 'sound') && source ? { source } : {}) }
}

// The rows after the person's "today" dot is tapped on one of them.
export function withOnToday(rows = [], id, on) {
  return rows.map(r => (r.id === id ? { ...r, on_today: !!on } : r))
}

// One need today, for its cell on the mandala: a need is met when its mode's
// number of practices is checked, however many practices it has.
//   group   one of needsWithPractices(...)
//   isDone  (need, practice) => boolean
//   target  the checks it asks for (default: its mode's, needTarget)
// -> { done, total, extra, complete }
//   done   checked today, up to the target
//   total  the target
//   extra  checked beyond the target (they count in the data, not here)
// A need with no practices is never complete.
export function needProgress(group, isDone, target = needTarget(group)) {
  const practices = group?.practices || []
  const checked = practices.length ? practices.filter(p => isDone(group.need, p)).length : 0
  const total = Math.max(0, target || 0)
  const done = Math.min(checked, total)
  return { done, total, extra: checked - done, complete: practices.length > 0 && isNeedComplete({ done, total }) }
}

// The practices checked beyond a need's number: the ones checked after the
// first `target`, by the time each was first checked today (no time sorts
// last; a tie keeps the list order). Returns their indexes in group.practices.
//   checkedAt  (need, practice) => { done, at }  (at: ISO time or null)
export function extraPractices(group, checkedAt, target = needTarget(group)) {
  const checked = (group?.practices || [])
    .map((p, i) => ({ i, ...checkedAt(group.need, p) }))
    .filter(x => x.done)
    .sort((a, b) => (a.at && b.at ? (a.at < b.at ? -1 : a.at > b.at ? 1 : a.i - b.i) : a.at ? -1 : b.at ? 1 : a.i - b.i))
  return new Set(checked.slice(Math.max(0, target)).map(x => x.i))
}

// "one check meets rest for the day…": the number as a word.
export const COUNT_WORD = ['no', 'one', 'two', 'three', 'four', 'five']
export function countWord(n) {
  return COUNT_WORD[n] || String(n)
}

export function isNeedComplete({ done, total } = {}) {
  return total > 0 && done >= total
}

// The need before or after this one, in the order given (the placed needs),
// wrapping round at the ends. dir: 1 next, -1 previous.
export function stepNeed(ids = [], id, dir = 1) {
  if (!ids.length) return null
  const i = ids.indexOf(id)
  if (i === -1) return ids[0]
  return ids[(i + dir + ids.length) % ids.length]
}
