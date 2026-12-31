/* Thorns (phase 52): a thought that is hard on the person writing it, what
   they found when they looked at it, and what keeps coming up.

   Pure: no store, no storage, no request. What a row is, the habits and
   their words, the questions, and the counts for patterns.

   The app never judges, labels or answers a thought. Everything counted
   here is something the person marked themselves; nothing is read from
   their words.

   These are the most private words in the app. Never log them, never put
   them in an address, an error or an event's name. Counts and codes only. */

// only accounts with users.thorns_on see any of it (anything but true is off:
// the column missing, null, a string)
export const thornsOn = state => state?.thornsOn === true

/* ── what a row may hold (as the database checks it) ─────────────────────── */

export const THOUGHT_MAX = 5000
export const TEXT_MAX = 2000
export const BELIEF_MAX = 500
export const LIST_MAX = 12
export const FACT_MAX = 500
export const FACTS_MAX = 40
export const TRUE_MAX = 10

/* ── the habits ──────────────────────────────────────────────────────────── */

// stored by key; the words can change, the keys cannot
export const HABITS = [
  { key: 'worst', name: 'expecting the worst', line: 'the bad ending feels like the only one' },
  { key: 'all_or_nothing', name: 'all or nothing', line: 'perfect, or a failure, with no middle' },
  { key: 'mind_reading', name: 'mind reading', line: 'you’re sure you know what they think' },
  { key: 'only_bad', name: 'only the bad part', line: 'the good parts didn’t count' },
  { key: 'all_on_me', name: 'all on me', line: 'it went wrong, so it was you' },
  { key: 'should', name: 'should', line: 'a rule you’d never hold a friend to' },
  { key: 'feels_true', name: 'it feels true, so it is', line: 'the feeling is the proof' },
]
const HABIT_KEYS = HABITS.map(h => h.key)
export const habitName = key => HABITS.find(h => h.key === key)?.name || ''
// the ones the app knows, each once, in the app's order
export const knownHabits = list => HABIT_KEYS.filter(k => (Array.isArray(list) ? list : []).includes(k))

/* ── the questions of the third step ─────────────────────────────────────── */

// "ask it another way" goes through these in order and round again
export const QUESTIONS = [
  'what do you actually know?',
  'what would you tell a friend who said this?',
  'what else could explain it?',
  'how will this look in a year?',
]
export const questionAt = i => QUESTIONS[((Math.trunc(Number(i)) || 0) % QUESTIONS.length + QUESTIONS.length) % QUESTIONS.length]
export const nextQuestion = i => ((Math.trunc(Number(i)) || 0) + 1) % QUESTIONS.length

/* ── the part of the day ─────────────────────────────────────────────────── */

// a thorn has four, not the day's three: a thought at 2am came at night
export const PARTS = ['morning', 'afternoon', 'evening', 'night']
export function partAt(ts) {
  const h = new Date(ts).getHours()
  if (h < 5 || h >= 22) return 'night'
  if (h < 12) return 'morning'
  if (h < 17) return 'afternoon'
  return 'evening'
}

/* ── what a row becomes ──────────────────────────────────────────────────── */

const text = (v, max) => {
  const s = typeof v === 'string' ? v.trim().slice(0, max) : ''
  return s || null
}
// how true: a whole number from 1 to 10, or nothing chosen
export function howTrue(v) {
  if (v == null || v === '') return null
  const n = Number(v)
  return Number.isInteger(n) && n >= 1 && n <= TRUE_MAX ? n : null
}
// a list of the person's lines: [{ id, text }], empty lines gone
export function facts(list, makeId) {
  const out = []
  for (const f of Array.isArray(list) ? list : []) {
    const t = text(typeof f === 'string' ? f : f?.text, FACT_MAX)
    if (!t) continue
    const id = (typeof f === 'object' && f?.id) || makeId?.()
    if (!id) continue
    out.push({ id: String(id), text: t })
    if (out.length >= FACTS_MAX) break
  }
  return out
}
const words = (list, max = 40) => {
  const out = []
  for (const w of Array.isArray(list) ? list : []) {
    const s = text(w, max)
    if (s && !out.includes(s)) out.push(s)
    if (out.length >= LIST_MAX) break
  }
  return out
}
const iso = v => {
  if (!v) return null
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

/* The row as it is kept and sent: every column, so that a put replaces the
   whole of what was there. -> null when there is no thought, no person, no
   id or no day (a thorn is its thought: everything else is optional).
     fields   what the screens hold (the same names as the columns)
     now      when this was saved (updated_at); created_at is kept from
              fields, or begins now
     makeId   makes an id for a line that has none yet */
export function thornRow(userId, fields = {}, { now = new Date(), makeId } = {}) {
  const thought = text(fields.thought, THOUGHT_MAX)
  if (!userId || !fields.id || !thought || !fields.date_key) return null
  const at = iso(now) || new Date().toISOString()
  return {
    id: String(fields.id),
    user_id: userId,
    date_key: String(fields.date_key),
    slot: PARTS.includes(fields.slot) ? fields.slot : null,
    thought,
    situation: text(fields.situation, TEXT_MAX),
    feelings: words(fields.feelings),
    true_before: howTrue(fields.true_before),
    facts_for: facts(fields.facts_for, makeId),
    facts_other: facts(fields.facts_other, makeId),
    habits: knownHabits(fields.habits),
    fairer: text(fields.fairer, TEXT_MAX),
    fairer_true: howTrue(fields.fairer_true),
    true_after: howTrue(fields.true_after),
    need_id: text(fields.need_id, 64),
    custom: text(fields.custom, 64),
    rose_id: fields.rose_id ? String(fields.rose_id) : null,
    belief_id: fields.belief_id ? String(fields.belief_id) : null,
    looked_at: iso(fields.looked_at),
    created_at: iso(fields.created_at) || at,
    updated_at: at,
  }
}

// A row as the screens read it, whatever came: a list is always a list, a
// habit the app does not know is left out, a number out of range is nothing.
export function readThorn(row) {
  if (!row || !row.id) return null
  const list = v => (Array.isArray(v) ? v : [])
  return {
    ...row,
    thought: typeof row.thought === 'string' ? row.thought : '',
    situation: row.situation || null,
    feelings: list(row.feelings).filter(f => typeof f === 'string'),
    true_before: howTrue(row.true_before),
    facts_for: facts(row.facts_for),
    facts_other: facts(row.facts_other),
    habits: knownHabits(row.habits),
    fairer: row.fairer || null,
    fairer_true: howTrue(row.fairer_true),
    true_after: howTrue(row.true_after),
    rose_id: row.rose_id || null,
    belief_id: row.belief_id || null,
    looked_at: row.looked_at || null,
  }
}

// "done" was pressed on it
export const lookedAt = thorn => !!thorn?.looked_at
// its first and last "how true", only when both are there
export function trueChange(thorn) {
  const before = howTrue(thorn?.true_before)
  const after = howTrue(thorn?.true_after)
  return before == null || after == null ? null : { before, after }
}
// "look at it again" keeps the first answer and replaces the last
export const lookAgain = (thorn, fields = {}) => ({ ...thorn, ...fields, true_before: thorn?.true_before ?? fields.true_before ?? null })

const newest = (a, b) => (a.created_at === b.created_at ? 0 : a.created_at < b.created_at ? 1 : -1)
export const newestFirst = list => [...(list || [])].sort(newest)

// "1 thorn", "12 thorns"
export const thornCount = n => `${n} ${n === 1 ? 'thorn' : 'thorns'}`

/* ── a belief ────────────────────────────────────────────────────────────── */

export const BELIEF_MIN_THORNS = 2
// what the person added to a belief later: [{ id, text, date_key }]
function noticed(list, makeId) {
  const out = []
  for (const f of Array.isArray(list) ? list : []) {
    const t = text(f?.text, FACT_MAX)
    const id = f?.id || makeId?.()
    if (!t || !id) continue
    out.push({ id: String(id), text: t, date_key: f?.date_key ? String(f.date_key) : null })
    if (out.length >= 200) break
  }
  return out
}
export function beliefRow(userId, fields = {}, { now = new Date(), makeId } = {}) {
  const said = text(fields.words, BELIEF_MAX)
  if (!userId || !fields.id || !said) return null
  const at = iso(now) || new Date().toISOString()
  return {
    id: String(fields.id),
    user_id: userId,
    words: said,
    noticed: noticed(fields.noticed, makeId),
    created_at: iso(fields.created_at) || at,
    updated_at: at,
  }
}
export function readBelief(row) {
  if (!row || !row.id) return null
  return { ...row, words: typeof row.words === 'string' ? row.words : '', noticed: noticed(row.noticed) }
}
export const thornsUnder = (beliefId, thorns) => (thorns || []).filter(t => beliefId && t.belief_id === beliefId)

/* "what doesn't fit it": every line from "what doesn't fit it" of the thorns
   under the belief, and those added to the belief itself, each with its day,
   newest first. What makes it feel true is not collected.
   -> [{ id, text, date_key, from: thorn id | null }] */
export function doesntFit(belief, thorns) {
  const lines = []
  for (const t of thornsUnder(belief?.id, thorns)) {
    for (const f of facts(t.facts_other)) lines.push({ id: f.id, text: f.text, date_key: t.date_key || null, from: t.id, at: t.created_at || '' })
  }
  for (const f of noticed(belief?.noticed)) lines.push({ id: f.id, text: f.text, date_key: f.date_key, from: null, at: '' })
  // by day, newest first; on one day in the order they were written
  return lines
    .map((l, i) => ({ l, i }))
    .sort((a, b) => ((b.l.date_key || '') === (a.l.date_key || '') ? a.i - b.i : (b.l.date_key || '') < (a.l.date_key || '') ? -1 : 1))
    .map(({ l }) => ({ id: l.id, text: l.text, date_key: l.date_key, from: l.from }))
}

/* ── what keeps coming up ────────────────────────────────────────────────── */

export const PATTERNS_FROM = 5
export const PATTERN_MIN = 3
export const PATTERNS_END = 'a pattern, not a cause.'

// the one with the most, and how many: null when nothing was marked, or when
// two share the top (then there is no "most", and nothing is said)
function most(counts) {
  let top = null
  let tied = false
  for (const [key, n] of counts) {
    if (!top || n > top.n) { top = { key, n }; tied = false } else if (n === top.n) tied = true
  }
  return top && !tied ? top : null
}
const tally = (thorns, of) => {
  const counts = new Map()
  for (const t of thorns) for (const k of of(t)) counts.set(k, (counts.get(k) || 0) + 1)
  return counts
}

/* Counts of what the person marked. Nothing is worked out beyond these, and
   nothing is read from the words.
   -> { count, show, since, habits, when, feeling, after }
     show     there are enough thorns for the page to be offered (5)
     since    the day of the oldest
     habits   [{ key, name, count }] for each that was marked, most first
              (the same number: in the app's order)
     when     { n, m, part }: n of all m came at that part of the day, when
              that is at least half and at least three
     feeling  { n, feeling }: the most common, in at least three
     after    { n, less, truer }: of the n with a first and a last answer
              (at least three), how many felt less true after and how many
              felt truer */
export function patterns(list) {
  const thorns = (list || []).map(readThorn).filter(Boolean)
  const count = thorns.length
  const days = thorns.map(t => t.date_key).filter(Boolean).sort()

  const marked = tally(thorns, t => t.habits)
  const habits = HABITS
    .map((h, i) => ({ key: h.key, name: h.name, count: marked.get(h.key) || 0, i }))
    .filter(h => h.count > 0)
    .sort((a, b) => b.count - a.count || a.i - b.i)
    .map(({ key, name, count: n }) => ({ key, name, count: n }))

  const part = most(tally(thorns, t => (PARTS.includes(t.slot) ? [t.slot] : [])))
  const when = part && part.n >= PATTERN_MIN && part.n * 2 >= count ? { n: part.n, m: count, part: part.key } : null

  const felt = most(tally(thorns, t => [...new Set(t.feelings)]))
  const feeling = felt && felt.n >= PATTERN_MIN ? { n: felt.n, feeling: felt.key } : null

  const both = thorns.map(trueChange).filter(Boolean)
  const after = both.length >= PATTERN_MIN
    ? { n: both.length, less: both.filter(c => c.after < c.before).length, truer: both.filter(c => c.after > c.before).length }
    : null

  return { count, show: count >= PATTERNS_FROM, since: days[0] || null, habits, when, feeling, after }
}

// The sentences of "when" and "after a second look", as they are shown.
export function whenWords(p) {
  const out = []
  // ("at night", but "in the morning": the brief's "at" only fits the night)
  if (p?.when) out.push(`${p.when.n} of ${p.when.m} came ${p.when.part === 'night' ? 'at night' : `in the ${p.when.part}`}.`)
  // ("of them" points at the sentence before: alone, it says of how many)
  if (p?.feeling) out.push(`you felt ${p.feeling.feeling} in ${p.feeling.n} of ${p.when ? 'them' : p.count}.`)
  return out.join(' ')
}
export function afterWords(p) {
  if (!p?.after) return ''
  const { n, less, truer } = p.after
  if (!less && !truer) return `you looked at ${n}. they felt as true as before.`
  return truer > less ? `you looked at ${n}. ${truer} felt truer.` : `you looked at ${n}. ${less} felt less true to you after.`
}

/* ── laying what waits over what was loaded ─────────────────────────────── */

/* Rows of one table ('thorn' or 'belief') with the outbox's ops for it laid
   over them, in order: a put replaces the row with that id or adds it, a
   remove takes it out. Safe to lay over a copy that already has them. A
   belief taken away is no longer named by any thorn (as the database does
   it). */
export function overlayPuts(rows = [], ops = [], name = 'thorn') {
  let out = rows
  for (const op of ops || []) {
    if (op.kind === `${name}.put` && op.row) {
      out = out.some(r => r.id === op.id) ? out.map(r => (r.id === op.id ? { ...r, ...op.row } : r)) : [...out, op.row]
    } else if (op.kind === `${name}.remove`) {
      if (out.some(r => r.id === op.id)) out = out.filter(r => r.id !== op.id)
    } else if (name === 'thorn' && op.kind === 'belief.remove') {
      if (out.some(r => r.belief_id === op.id)) out = out.map(r => (r.belief_id === op.id ? { ...r, belief_id: null } : r))
    }
  }
  return out
}
