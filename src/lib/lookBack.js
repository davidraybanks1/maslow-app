// Threads as a place to look back (phase 43): the pure parts. They count and
// quote what the person wrote and never explain it. Nothing here reads or
// writes the database, and nothing here is sent or logged: the words used
// again and the search are worked out on the device, from rows already loaded.
import { normalizeBand } from './frequency'
import { isBloom, tagOf } from './threads'

/* ── days ──────────────────────────────────────────────────────────────── */

const pad = n => String(n).padStart(2, '0')
export const keyOfDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
// A row's own day: its date_key, else the local date it was made on.
export function dayOf(row) {
  if (row?.date_key) return row.date_key
  const d = row?.created_at ? new Date(row.created_at) : null
  return d && !Number.isNaN(d.getTime()) ? keyOfDate(d) : null
}
const noon = dk => new Date(`${dk}T12:00:00`).getTime()
// Whole days from one day to a later one (negative when it is earlier).
export const daysBetween = (from, to) => Math.round((noon(to) - noon(from)) / 86400000)
// How old a row is today, in days. null when it has no date.
export function ageDays(row, todayKey) {
  const dk = dayOf(row)
  return dk ? daysBetween(dk, todayKey) : null
}
const newestFirst = (a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''))
const oldestFirst = (a, b) => String(a.created_at || '').localeCompare(String(b.created_at || ''))

// An entry is a written line: no kind. A bloom is what isBloom says.
export const isEntry = row => !!row && !row.kind
const words = row => String(row?.entry || '').trim()

/* ── answers ───────────────────────────────────────────────────────────────
   A row whose continues_id points at another row is an answer to it. An
   answer to an answer sits in the same group, under the row at the start.
   When the original was deleted the column is null (or points at nothing
   loaded), and the answer is an ordinary entry. */

// -> { under: Map(id -> [answers, oldest first]), rootOf: Map(answer id -> root id) }
export function answerGroups(rows = []) {
  const byId = new Map(rows.map(r => [r.id, r]))
  const rootOf = new Map()
  for (const r of rows) {
    if (!r.continues_id || !byId.has(r.continues_id)) continue
    // walk up to the row that answers nothing (a ring of answers has no start
    // and is left as ordinary entries)
    const seen = new Set([r.id])
    let at = byId.get(r.continues_id)
    while (at && at.continues_id && byId.has(at.continues_id) && !seen.has(at.id)) { seen.add(at.id); at = byId.get(at.continues_id) }
    if (at && !seen.has(at.id)) rootOf.set(r.id, at.id)
  }
  const under = new Map()
  for (const r of rows) {
    const root = rootOf.get(r.id)
    if (!root) continue
    if (!under.has(root)) under.set(root, [])
    under.get(root).push(r)
  }
  for (const list of under.values()) list.sort(oldestFirst)
  return { under, rootOf }
}

/* ── the old entry ─────────────────────────────────────────────────────────
   Eligible: an entry with some words, at least 30 days old, whose own mood
   is good or fine. Never one marked bad; never one with no mood (the app
   cannot know it was not a hard day); never one that is itself an answer;
   and not one answered in the last 30 days. */
export const OLD_ENTRY_DAYS = 30

export function eligibleOld(rows = [], todayKey) {
  const { under } = answerGroups(rows)
  return rows.filter(r => {
    if (!isEntry(r) || !words(r) || r.continues_id) return false
    const band = normalizeBand(r.mood_band)
    if (band !== 'good' && band !== 'mid') return false
    const age = ageDays(r, todayKey)
    if (age == null || age < OLD_ENTRY_DAYS) return false
    return !(under.get(r.id) || []).some(a => { const n = ageDays(a, todayKey); return n != null && n < OLD_ENTRY_DAYS })
  })
}

// A small steady hash of a string (FNV-1a, 32 bits).
export function hashOf(text) {
  let h = 0x811c9dc5
  const s = String(text)
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  return h >>> 0
}

// The eligible entries in today's order: the lowest hash of today's date plus
// the entry's id first. Each entry's place depends only on itself and the
// date, so the order is steady all day, different tomorrow, and adding
// something never moves the ones already there.
export function oldEntryOrder(rows = [], todayKey) {
  return eligibleOld(rows, todayKey)
    .map(r => ({ r, h: hashOf(`${todayKey}${r.id}`) }))
    .sort((a, b) => a.h - b.h || String(a.r.id).localeCompare(String(b.r.id)))
    .map(x => x.r)
}

// The entries answered today: an old entry (30 days or more, good or fine,
// not itself an answer) with an answer whose day is today. An answer takes
// its entry out of eligibleOld at once, and the block must keep showing the
// two together for the rest of the day, on any device, so this is read from
// the rows and not remembered apart. The one answered last comes first.
export function answeredToday(rows = [], todayKey) {
  const { under } = answerGroups(rows)
  const out = []
  for (const r of rows) {
    if (!isEntry(r) || !words(r) || r.continues_id) continue
    const band = normalizeBand(r.mood_band)
    if (band !== 'good' && band !== 'mid') continue
    const age = ageDays(r, todayKey)
    if (age == null || age < OLD_ENTRY_DAYS) continue
    const now = (under.get(r.id) || []).filter(a => dayOf(a) === todayKey)
    if (now.length) out.push({ r, at: String(now[now.length - 1].created_at || '') })
  }
  return out.sort((a, b) => b.at.localeCompare(a.at)).map(x => x.r)
}

// Today's old entry; "another" is step 1, 2, ... and wraps. An entry answered
// today is first, so it stays in the block; "another" moves on from it.
// -> { row, count, answered } (row null when there is nothing to show)
export function oldEntry(rows = [], todayKey, step = 0) {
  const done = answeredToday(rows, todayKey)
  const order = [...done, ...oldEntryOrder(rows, todayKey)]
  if (!order.length) return { row: null, count: 0, answered: false }
  const row = order[((step % order.length) + order.length) % order.length]
  return { row, count: order.length, answered: done.includes(row) }
}

/* ── the words round an entry and its answers ──────────────────────────── */

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
// "aug 29" from a day key ('' when there is none).
export function shortDay(dk) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dk || '')
  return m ? `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}` : ''
}
// "you, 119 days ago" (an old entry is never younger than 30 days; the small
// numbers are here for the card, which opens any entry).
export function agoLabel(row, todayKey) {
  const n = ageDays(row, todayKey)
  if (n == null) return 'you'
  return n <= 0 ? 'you, today' : n === 1 ? 'you, yesterday' : `you, ${n} days ago`
}
// "you, 119 days later · dec 26": an answer, under what it answers. Always in
// days, so it reads against "119 days ago".
export function answerLabel(root, answer) {
  const a = dayOf(root), b = dayOf(answer)
  if (!a || !b) return 'you'
  const n = daysBetween(a, b)
  const gap = n <= 0 ? 'the same day' : n === 1 ? 'the next day' : `${n} days later`
  return `you, ${gap} · ${shortDay(b)}`
}

// "your third day": the day's number in words, up to the thirtieth.
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth',
  'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth',
  'twenty-first', 'twenty-second', 'twenty-third', 'twenty-fourth', 'twenty-fifth', 'twenty-sixth', 'twenty-seventh', 'twenty-eighth', 'twenty-ninth', 'thirtieth']
export const dayOrdinal = n => ORDINALS[n - 1] || ''
// Which day of theirs today is: counted from the day they began (a day key),
// or else from their first row. 1 on the first day; null when neither is known.
export function daysIn(startKey, rows = [], todayKey) {
  const first = rows.reduce((min, r) => { const d = dayOf(r); return d && (!min || d < min) ? d : min }, null)
  const from = /^\d{4}-\d{2}-\d{2}/.test(startKey || '') ? startKey.slice(0, 10) : first
  if (!from) return null
  return Math.max(1, daysBetween(from, todayKey) + 1)
}

// The tag page a row belongs to: its own tag first, else its need. null when
// it has neither.
export function threadOf(row) {
  if (row?.custom) return { type: 'tag', key: row.custom }
  if (row?.need_id) return { type: 'need', key: row.need_id }
  return null
}
export const threadPath = (type, key) => `/threads/tag/${type}/${encodeURIComponent(key)}`

/* ── three blooms ──────────────────────────────────────────────────────── */

// Three blooms at random (fewer when there are fewer). With more than three
// to choose from, never the same three as last time.
//   last  the ids shown on the last visit
//   rand  () => [0, 1)
export function threeBlooms(rows = [], last = [], rand = Math.random) {
  const pool = rows.filter(isBloom)
  const pick = []
  const left = [...pool]
  while (pick.length < 3 && left.length) pick.push(left.splice(Math.floor(rand() * left.length) % left.length, 1)[0])
  const same = pick.length === 3 && last.length === 3 && pick.every(r => last.includes(r.id))
  // the same three again: one of them gives its place to one not shown
  if (same && left.length) pick[2] = left[Math.floor(rand() * left.length) % left.length]
  return pick
}

/* ── tags ──────────────────────────────────────────────────────────────── */

// The last n calendar months, oldest first: ['2026-08', ..., '2026-12'].
export function lastMonths(todayKey, n = 5) {
  const [y, m] = todayKey.split('-').map(Number)
  return Array.from({ length: n }, (_, i) => { const d = new Date(y, m - 1 - (n - 1 - i), 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}` })
}
const monthCounts = (rows, months) => months.map(mk => rows.filter(r => (dayOf(r) || '').slice(0, 7) === mk).length)

// The three groups, in the order the page shows them, and what each is in a
// row: your tags (custom), feelings (mood_feeling), needs (need_id).
export const TAG_GROUPS = [['tag', 'your tags'], ['mood', 'feelings'], ['need', 'needs']]

// A tag's rows, entries and blooms alike.
export const rowsOf = (rows, type, key) => rows.filter(r => tagOf(r, type) === key)

// Every tag in use, by group, the most used first (then by name).
//   needs  [{ id, name }]: every need, built in and the person's own
// -> { tag: [...], mood: [...], need: [...], untagged }
//    each: { type, key, name, total, months: [5 counts, oldest first] }
//    untagged: the entries with no tag of any kind
export function tagUse(rows = [], { needs = [], todayKey } = {}) {
  const months = lastMonths(todayKey)
  const nameOf = new Map(needs.map(n => [n.id, n.name]))
  const out = {}
  for (const [type] of TAG_GROUPS) {
    const by = new Map()
    for (const r of rows) {
      const k = tagOf(r, type)
      if (!k) continue
      if (!by.has(k)) by.set(k, [])
      by.get(k).push(r)
    }
    out[type] = [...by.entries()]
      .map(([key, list]) => ({ type, key, name: type === 'need' ? nameOf.get(key) || 'removed need' : key, total: list.length, months: monthCounts(list, months) }))
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name))
  }
  out.untagged = rows.filter(r => isEntry(r) && TAG_GROUPS.every(([type]) => !tagOf(r, type))).length
  return out
}

/* ── most active ───────────────────────────────────────────────────────────
   Your tags and needs only, not feelings. A thread's score is the sum over
   its rows of 0.5 ^ (age in days / 30): a row from today counts 1, one from
   a month ago a half. At least 2 rows, and something in the last 90 days. */
export const ACTIVE_MAX = 6
export const ACTIVE_WITHIN = 90

// -> up to six: { type, key, name, total, recent, last, newest, months, score }
//    recent: rows in the last 30 days; last: the newest row's day; newest: that row
export function mostActive(rows = [], { needs = [], todayKey } = {}) {
  const months = lastMonths(todayKey)
  const nameOf = new Map(needs.map(n => [n.id, n.name]))
  const threads = []
  for (const type of ['tag', 'need']) {
    const by = new Map()
    for (const r of rows) {
      const k = tagOf(r, type)
      const age = ageDays(r, todayKey)
      if (!k || age == null) continue
      if (!by.has(k)) by.set(k, [])
      by.get(k).push({ r, age: Math.max(0, age) })
    }
    for (const [key, list] of by) {
      if (list.length < 2 || !list.some(x => x.age <= ACTIVE_WITHIN)) continue
      const newest = list.map(x => x.r).sort(newestFirst)[0]
      threads.push({
        type, key,
        name: type === 'need' ? nameOf.get(key) || 'removed need' : key,
        total: list.length,
        recent: list.filter(x => x.age < 30).length,
        last: dayOf(newest),
        newest,
        months: monthCounts(list.map(x => x.r), months),
        score: list.reduce((s, x) => s + 0.5 ** (x.age / 30), 0),
      })
    }
  }
  return threads.sort((a, b) => b.score - a.score || b.total - a.total || a.name.localeCompare(b.name)).slice(0, ACTIVE_MAX)
}

// The first line of a row's words, for a thread's newest row. With no words:
// "a photo", "a sound", or what kind of thing it is.
export function firstLine(row) {
  // (a link: the words kept from it, then its title, then the person's own)
  const text = String((row?.kind === 'link' ? row?.quoted_text || row?.link_title || row?.entry : row?.entry || row?.link_title || row?.quoted_text) || '').trim()
  if (text) return text.split('\n')[0].trim()
  const kind = row?.kind
  if (kind === 'photo' || kind === 'screenshot') return 'a photo'
  if (kind === 'sound') return 'a sound'
  if (kind === 'link') return 'a link'
  return 'a bloom'
}
// "4 in the last 30 days, last one yesterday"
export function activeLine(thread, todayKey) {
  const n = thread.last ? daysBetween(thread.last, todayKey) : null
  const last = n == null ? '' : n <= 0 ? 'today' : n === 1 ? 'yesterday' : shortDay(thread.last)
  return [`${thread.recent || 'none'} in the last 30 days`, last && `last one ${last}`].filter(Boolean).join(', ')
}

/* ── by day ────────────────────────────────────────────────────────────── */

const MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
// "december", and the year too when it is not this one: "december 2025"
export function monthTitle(monthKey, todayKey) {
  const [y, m] = String(monthKey).split('-').map(Number)
  const name = MONTH_NAMES[m - 1] || ''
  return todayKey && String(todayKey).slice(0, 4) === String(y) ? name : `${name} ${y}`
}
// "wed" for a day key
export const weekdayOf = dk => WEEKDAYS[new Date(`${dk}T12:00:00`).getDay()] || ''
// "december 16" for a day key
export function longDay(dk) {
  const [, m, d] = String(dk).split('-').map(Number)
  return `${MONTH_NAMES[m - 1] || ''} ${d}`
}

// What each day holds: Map(day key -> { key, entries (oldest first), blooms (oldest first) }).
// Only entries and blooms; a day with neither is not in it.
export function byDay(rows = []) {
  const days = new Map()
  for (const r of rows) {
    const entry = isEntry(r)
    if (!entry && !isBloom(r)) continue
    const dk = dayOf(r)
    if (!dk) continue
    if (!days.has(dk)) days.set(dk, { key: dk, entries: [], blooms: [] })
    days.get(dk)[entry ? 'entries' : 'blooms'].push(r)
  }
  for (const d of days.values()) { d.entries.sort(oldestFirst); d.blooms.sort(oldestFirst) }
  return days
}
// The months that have something, newest first: ['2026-12', '2026-11', ...]
export function monthsWith(days) {
  return [...new Set([...days.keys()].map(dk => dk.slice(0, 7)))].sort().reverse()
}
// A month as a calendar, Monday first: rows of seven, each null (outside the
// month) or { key, day, entries, blooms } (the two empty for a day with
// nothing).
export function monthGrid(days, monthKey) {
  const [y, m] = monthKey.split('-').map(Number)
  const count = new Date(y, m, 0).getDate()
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7 // Monday is 0
  const cells = Array.from({ length: lead }, () => null)
  for (let d = 1; d <= count; d++) {
    const dk = `${monthKey}-${pad(d)}`
    const has = days.get(dk)
    cells.push({ key: dk, day: d, entries: has?.entries || [], blooms: has?.blooms || [] })
  }
  while (cells.length % 7) cells.push(null)
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7))
}
// The days of a month that have something, newest first; from a day: that
// day and those before it.
export function daysDown(days, monthKey, from = null) {
  return [...days.values()]
    .filter(d => d.key.startsWith(monthKey) && (!from || d.key <= from))
    .sort((a, b) => b.key.localeCompare(a.key))
}
// How many entries a month holds.
export const monthEntries = (days, monthKey) => [...days.values()].reduce((n, d) => n + (d.key.startsWith(monthKey) ? d.entries.length : 0), 0)

// Where two links to the old Threads go now, from the address's search:
// ?mode=inspo (the blooms) -> all blooms; ?filter=anchors (the profile's
// link) -> the anchors' page. Anything else: null (Threads itself).
export const ANCHORS_PAGE = '/threads/tag/anchor/roses'
export function oldThreadsLink(search = '') {
  const q = new URLSearchParams(search)
  if (q.get('filter') === 'anchors' || q.get('filter') === 'roses') return ANCHORS_PAGE
  if (q.get('mode') === 'inspo') return '/threads/blooms'
  return null
}

/* ── a tag's page ──────────────────────────────────────────────────────── */

// The order a month's marks stand in, from the bottom up.
export const BAND_ORDER = ['good', 'mid', 'bad', 'none']
export const BAND_WORD = { good: 'good', mid: 'fine', bad: 'bad', none: 'not said' }
export const bandOf = row => { const b = normalizeBand(row?.mood_band); return b === 'good' || b === 'mid' || b === 'bad' ? b : 'none' }

// One column per month over the last five months: a mark for each entry,
// good first (the bottom), then fine, bad and not said.
// -> { months: [{ key, label: 'aug', marks: [band, ...] }], counts: { good, mid, bad, none }, most }
export function monthColumns(rows = [], todayKey) {
  const counts = { good: 0, mid: 0, bad: 0, none: 0 }
  const months = lastMonths(todayKey).map(mk => {
    const bands = rows.filter(r => isEntry(r) && (dayOf(r) || '').slice(0, 7) === mk).map(bandOf)
    for (const b of bands) counts[b]++
    return { key: mk, label: MONTHS[Number(mk.slice(5)) - 1], marks: BAND_ORDER.flatMap(b => bands.filter(x => x === b)) }
  })
  return { months, counts, most: Math.max(0, ...months.map(m => m.marks.length)) }
}
// How tall each mark is and the space between two, in px, so the fullest
// month is no taller than about 120px: every mark shorter by the same
// amount, never any cut off.
export const COLUMN_MAX = 120
export function markSize(most) {
  if (most * 17 - 3 <= COLUMN_MAX) return { height: 14, gap: 3 }
  if (most * 4 <= COLUMN_MAX) return { height: Math.floor(COLUMN_MAX / most) - 1, gap: 1 }
  return { height: Math.max(1, Math.floor(COLUMN_MAX / most)), gap: 0 }
}

// "morning 11, evening 8": when a tag's entries were written, in the day's order.
const PARTS = ['morning', 'midday', 'evening']
export function partsOfDay(rows = []) {
  const entries = rows.filter(isEntry)
  return PARTS.map(p => [p, entries.filter(r => r.slot === p).length]).filter(([, n]) => n > 0).map(([p, n]) => `${p} ${n}`).join(', ')
}

// A tag's entries as its page lists them, oldest first: each with the
// answers written back to it, and an answer not repeated at its own date
// when what it answers is in the list.
//   all   every row (to find the answers, whatever their own tags)
//   own   the tag's rows
// -> [{ row, answers }]
export function threadEntries(all = [], own = []) {
  const { under, rootOf } = answerGroups(all)
  const ids = new Set(own.filter(isEntry).map(r => r.id))
  return own
    .filter(r => isEntry(r) && !(rootOf.has(r.id) && ids.has(rootOf.get(r.id))))
    .sort(oldestFirst)
    .map(row => ({ row, answers: under.get(row.id) || [] }))
}

// The time between two entries of a list read newest first, in words: the
// gap going back.
export function gapBack(older, newer) {
  const a = dayOf(older), b = dayOf(newer)
  if (!a || !b) return ''
  const n = daysBetween(a, b)
  if (n <= 0) return 'the same day'
  if (n === 1) return 'the day before'
  if (n < 21) return `${n} days before`
  if (n < 60) return `${Math.floor(n / 7)} weeks before`
  return `${Math.floor(n / 30)} months before`
}

/* ── gaps ──────────────────────────────────────────────────────────────── */

// The time from one row to a later one, in words.
export function gapWords(from, to) {
  const a = dayOf(from), b = dayOf(to)
  if (!a || !b) return ''
  const n = daysBetween(a, b)
  if (n <= 0) return 'the same day'
  if (n === 1) return to?.slot === 'morning' ? 'the next morning' : 'the next day'
  if (n < 21) return `${n} days later`
  if (n < 60) return `${Math.floor(n / 7)} weeks later`
  return `${Math.floor(n / 30)} months later`
}

/* ── words used again ──────────────────────────────────────────────────────
   For a tag with 8 entries or more: lowercase whole words of at least 4
   letters that are not common English words and are in at least 3 of its
   entries. The number is how many entries have the word. The top four.
   Counted here, on the device; never sent or logged. */
export const AGAIN_MIN_ENTRIES = 8
export const AGAIN_MIN_IN = 3
export const AGAIN_MAX = 4

const STOP = new Set(`
about above after again against almost along already also although always among another anyone anything around away
back became because become been before being below between both came cannot come comes could
didn does doesn doing done dont down during each either else enough even ever every everyone everything
from gave gets getting give given goes going gone gonna have having here hers herself himself however
into itself just keep kept know knew known last later least less lets like little long look looked looking lots
made make makes making many maybe might mine more most much must myself need needs never next none nothing
often once only onto other others ours ourselves over own part past perhaps quite rather really
said same says seem seemed seems shall should since some someone something sometimes soon still such sure
take taken takes taking tell than that thats their theirs them themselves then there these they thing things think this those though thought through thus today together told took toward towards
under until upon used very want wanted wants well went were what whatever when where whether which while whom whose will with within without wont would
yeah year years yesterday tomorrow your yours yourself youre theyre weve youve cant didnt doesnt isnt wasnt werent wouldnt couldnt shouldnt hadnt hasnt havent arent
feel feels felt feeling gotten
`.split(/\s+/).filter(Boolean))

// A text's words: lowercase, letters only (an apostrophe inside a word is
// dropped, so "don't" is "dont").
export function wordsIn(text) {
  return (String(text || '').toLowerCase().match(/\p{L}+(?:['’]\p{L}+)*/gu) || []).map(w => w.replace(/['’]/g, ''))
}
// Does a text have this word, whole?
export const hasWord = (text, word) => wordsIn(text).includes(String(word).toLowerCase())

// rows: one tag's rows. -> [{ word, count }], at most four.
export function wordsUsedAgain(rows = []) {
  const entries = rows.filter(r => isEntry(r) && words(r))
  if (entries.length < AGAIN_MIN_ENTRIES) return []
  const count = new Map()
  for (const r of entries) {
    for (const w of new Set(wordsIn(r.entry))) {
      if (w.length < 4 || STOP.has(w)) continue
      count.set(w, (count.get(w) || 0) + 1)
    }
  }
  return [...count.entries()]
    .filter(([, n]) => n >= AGAIN_MIN_IN)
    .map(([word, n]) => ({ word, count: n }))
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
    .slice(0, AGAIN_MAX)
}

/* ── search ────────────────────────────────────────────────────────────────
   Over the rows already loaded: the entry, quoted text, a link's title, the
   text on a picture, and tag names. Case and accents are ignored, and a
   term matches from the start of a word ("tir" finds "tired", not
   "retired"). Every term asked for must be found. On the device only: the
   words asked for are never sent, logged or put in the address. */

// One character folded: lowercase, its accents off. Always what one
// character becomes, so places in the folded text can be traced back.
const foldChar = ch => {
  const f = ch.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  return f.length === 1 ? f : (f[0] || ch[0])
}
export const fold = text => Array.from(String(text || ''), foldChar).join('')
const termsOf = query => fold(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean)

// The texts a row is searched in.
//   needName  id => name
export function searchTexts(row, needName = () => '') {
  const picture = (row?.overlay?.texts || []).map(t => String(t?.text || ''))
  return [
    row?.entry, row?.quoted_text, row?.link_title, ...picture,
    tagOf(row, 'tag'), tagOf(row, 'mood'), row?.need_id ? needName(row.need_id) : '',
  ].filter(t => typeof t === 'string' && t.trim())
}

const startsAWord = (folded, term) => {
  for (let i = folded.indexOf(term); i >= 0; i = folded.indexOf(term, i + 1)) {
    if (i === 0 || !/[\p{L}\p{N}]/u.test(folded[i - 1])) return true
  }
  return false
}

// The rows that have every term, newest first. [] for an empty query.
export function searchRows(rows = [], query = '', { needName = () => '' } = {}) {
  const terms = termsOf(query)
  if (!terms.length) return []
  return rows
    .filter(r => { const texts = searchTexts(r, needName).map(fold); return terms.every(t => texts.some(x => startsAWord(x, t))) })
    .sort(newestFirst)
}

// "9 entries, 1 bloom": what was found, in words.
export function foundLine(found = []) {
  const blooms = found.filter(isBloom).length
  const entries = found.length - blooms
  const say = (n, one, many) => `${n} ${n === 1 ? one : many}`
  return [entries ? say(entries, 'entry', 'entries') : null, blooms ? say(blooms, 'bloom', 'blooms') : null].filter(Boolean).join(', ')
}

// Where the terms are in a text, to mark them: [{ start, end }] in the text's
// own characters (UTF-16 places), in order, none overlapping. Only a match
// at the start of a word; the mark covers what was typed, not the whole word.
export function matchRanges(text, query) {
  const src = String(text || '')
  const terms = termsOf(query)
  if (!terms.length || !src) return []
  // fold one code point at a time, remembering where each began
  const at = []
  let folded = ''
  let i = 0
  for (const ch of src) { folded += foldChar(ch); at.push(i); i += ch.length }
  at.push(src.length)
  const hits = []
  for (const term of terms) {
    for (let k = folded.indexOf(term); k >= 0; k = folded.indexOf(term, k + 1)) {
      if (k === 0 || !/[\p{L}\p{N}]/u.test(folded[k - 1])) hits.push({ start: at[k], end: at[k + term.length] })
    }
  }
  hits.sort((a, b) => a.start - b.start || b.end - a.end)
  const out = []
  for (const h of hits) if (!out.length || h.start >= out[out.length - 1].end) out.push(h)
  return out
}
