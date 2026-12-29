// Data, "what's doing" (Bloom Scroll, phase 39): the pure parts. Counts of
// the person's own days, described, never graded. Nothing here says or
// implies that a practice changes a mood.
import { normalizeBand, BAND_LABEL, BANDS } from './frequency'
import { needsWithPractices, needProgress, COUNT_WORD } from './todayBloom'
import { placeNeeds, gridCells } from './mandala'
import { fisherExact } from './ladder'

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
export const dkOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const dateOf = dk => new Date(`${dk}T12:00:00`)
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0)

// "dec 17", "december 17", "thursday", and the week's "dec 14 to 20".
export const shortDay = dk => { const [, m, d] = dk.split('-').map(Number); return `${MONTHS[m - 1].slice(0, 3)} ${d}` }
export const longDay = dk => { const [, m, d] = dk.split('-').map(Number); return `${MONTHS[m - 1]} ${d}` }
export const weekdayOf = dk => WEEKDAYS[dateOf(dk).getDay()]
export const monthName = dk => MONTHS[Number(dk.slice(5, 7)) - 1]
const spanLabel = (a, b) => (a.slice(0, 7) === b.slice(0, 7) ? `${shortDay(a)} to ${Number(b.slice(8))}` : `${shortDay(a)} to ${shortDay(b)}`)

// A week (Monday to Sunday) or a calendar month, `offset` periods back.
//   keys       every day of the period
//   elapsed    the days so far
//   prevKeys   the period before
//   current    is today in it?
//   label      "this week" | "dec 14 to 20" | "nov 30 to dec 6" | "december" | "december 2025"
//   against    the comparison's label: "against dec 7 to 13", or "to dec 23" while it runs
//   before     what the open dot stands for: "the week before" | "november"
export function buildRange(period, offset = 0, now = new Date()) {
  const todayKey = dkOf(now)
  const month = period === 'month'
  const span = n => {
    if (month) {
      const first = new Date(now.getFullYear(), now.getMonth() - n, 1)
      const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
      return Array.from({ length: days }, (_, i) => dkOf(new Date(first.getFullYear(), first.getMonth(), i + 1)))
    }
    const monday = new Date(now)
    monday.setHours(12, 0, 0, 0)
    monday.setDate(now.getDate() - ((now.getDay() + 6) % 7) - n * 7)
    return Array.from({ length: 7 }, (_, i) => { const d = new Date(monday); d.setDate(monday.getDate() + i); return dkOf(d) })
  }
  const name = keys => (month
    ? `${monthName(keys[0])}${keys[0].slice(0, 4) === String(now.getFullYear()) ? '' : ` ${keys[0].slice(0, 4)}`}`
    : spanLabel(keys[0], keys[keys.length - 1]))
  const keys = span(offset)
  const prevKeys = span(offset + 1)
  const current = keys.includes(todayKey)
  return {
    period: month ? 'month' : 'week',
    keys, prevKeys, todayKey, current,
    elapsed: keys.filter(dk => dk <= todayKey),
    label: !month && current ? 'this week' : name(keys),
    against: current ? `to ${shortDay(todayKey)}` : `against ${name(prevKeys)}`,
    before: month ? name(prevKeys) : 'the week before',
  }
}

/* ── a day's practices ─────────────────────────────────────────────────────
   The same rule as Today's percent: only the placed needs count (placeNeeds),
   each up to its mode's number (needProgress), so 13 when all nine places are
   filled. A day is counted against the needs as they are placed now: the app
   keeps no history of the canvas. So a need that moved from one mode to
   another counts by the mode it is in now, on every day, the days before the
   move too.

   What the app does know is when a need began (phase 42): a need asks for
   nothing on the days before its own start, so adding one never changes a
   day that is already past. */

// The day the person started: the first day with a practice checked or a mood
// check-in, whichever is earlier. null when there is neither yet.
export function startDay(checkins, moods) {
  return [firstCheckedDay(checkins), ...(moods || []).map(m => m?.date_key)].filter(Boolean).sort()[0] || null
}

// Everything the counts read, worked out once.
//   state     { canvas, checkins, practicesDB, practices, moods }
//   todayKey  'YYYY-MM-DD'
// start is the person's first day (today, for someone with nothing yet, and
// never later than today). Days before it are not theirs: they are 'before',
// drawn blank and left out of every count.
// floor (phase 46): the starts already known on this device ({ start,
// starts }, lib/began.js). A start is never later than the one known: a day
// can now be edited, and taking the only check off someone's first day must
// not move when they, or a need, started.
export function dataContext(state, todayKey = dkOf(new Date()), floor = null) {
  const earlier = (a, b) => (b && b <= todayKey && (!a || b < a) ? b : a)
  const began = earlier(startDay(state?.checkins, state?.moods), floor?.start)
  const start = began && began < todayKey ? began : todayKey
  const groups = placeNeeds(needsWithPractices(state))
  const db = state?.practicesDB || []
  const useDB = db.length > 0
  // every practice a need has ever had, the archived ones too
  const every = {}
  for (const g of groups) {
    every[g.need.id] = useDB
      ? db.filter(p => p.need_id === g.need.id)
      : (state?.practices?.[g.need.id] || []).map(label => ({ id: null, label }))
  }
  // Each placed need's own first day: the earlier of its first check and the
  // day its first practice was made (an archived practice counts; created_at
  // as a local date; a practice with no date says nothing). A need with
  // neither starts today. Never before the person's own start, and never
  // after today, so on today's date every placed need has started and the
  // day's total is Today's.
  const checkins = state?.checkins || {}
  const firstCheck = {}
  for (const dk of Object.keys(checkins)) {
    for (const e of checkins[dk] || []) {
      if (e?.need_id && (!firstCheck[e.need_id] || dk < firstCheck[e.need_id])) firstCheck[e.need_id] = dk
    }
  }
  const starts = {}
  const known = { start: began || null, starts: {} }
  for (const g of groups) {
    const made = every[g.need.id]
      .map(p => (p.created_at ? new Date(p.created_at) : null))
      .filter(d => d && !Number.isNaN(d.getTime()))
      .map(dkOf)
    const found = earlier([firstCheck[g.need.id], ...made].filter(Boolean).sort()[0] || null, floor?.starts?.[g.need.id])
    if (found) known.starts[g.need.id] = found
    const first = found || todayKey
    starts[g.need.id] = first < start ? start : first > todayKey ? todayKey : first
  }
  return {
    groups, every, todayKey, start, starts,
    // the starts there is something to show for (not the "today" a person
    // or a need with nothing yet is given): what lib/began.js keeps
    known,
    checkins,
    // what today asks for: every placed need (a past day has its own total,
    // dayCount(ctx, dk).total)
    total: groups.reduce((s, g) => s + needProgress(g, () => false).total, 0),
    cache: new Map(),
  }
}

// The practices checked for one need on one day: [{ key, label }].
// A check counts for the practice it was made on (Today's own matching: by
// id when both have one, by label otherwise). A practice archived since then
// still counts on the days it was checked; one archived on or before the day
// does not (Today no longer showed it). A check whose practice is gone counts
// on past days, and not today, where Today has no row for it.
function checkedOn(ctx, group, dk) {
  const all = ctx.every[group.need.id] || []
  const seen = new Map()
  for (const e of ctx.checkins[dk] || []) {
    if (e.need_id !== group.need.id) continue
    const p = (e.practice_id && all.find(x => x.id && x.id === e.practice_id))
      || all.find(x => !(x.id && e.practice_id) && x.label === e.practice_text && !x.archived_at)
      || all.find(x => !(x.id && e.practice_id) && x.label === e.practice_text)
    if (p) {
      if (p.archived_at && dkOf(new Date(p.archived_at)) <= dk) continue
      const key = p.id || `label:${p.label}`
      if (!seen.has(key)) seen.set(key, { key, label: p.label })
    } else if (dk < ctx.todayKey) {
      const key = e.practice_id || `text:${e.practice_text || ''}`
      if (!seen.has(key)) seen.set(key, { key, label: e.practice_text || '' })
    }
  }
  return [...seen.values()]
}

// A need's day: 'met' (reached its mode's number), 'part' (something, not
// all), 'none', 'future', or 'before' (earlier than the person's first day).
// A need that asks for one check has no 'part'.
const stateOf = (p, off) => (off || (p.total > 0 && p.done >= p.total ? 'met' : p.done > 0 ? 'part' : 'none'))

// The days of a list that are the person's own: from their first day to today.
export const ownDays = (ctx, keys) => keys.filter(dk => dk >= ctx.start && dk <= ctx.todayKey)

// The first day a need counts on (the person's own start for a need the
// context does not know).
export const needStart = (ctx, id) => ctx.starts?.[id] || ctx.start

// One day: { dateKey, future, before, done, total, pct, needs: [{ need, mode,
// done, total, extra, state, practices }] }, the needs in their places' order.
// A need is 'before' on a day earlier than its own start: blank, and it asks
// for nothing, so the day's total is the sum over the needs that had started
// by then. (A day still to come is given today's total.)
export function dayCount(ctx, dk) {
  const hit = ctx.cache.get(dk)
  if (hit) return hit
  const future = dk > ctx.todayKey
  const before = dk < ctx.start
  let done = 0, total = 0
  const needs = ctx.groups.map(g => {
    const off = future ? 'future' : before || dk < needStart(ctx, g.need.id) ? 'before' : null
    const day = { need: g.need, mode: g.mode, practices: off ? [] : checkedOn(ctx, g, dk) }
    const p = needProgress(day, () => true)
    if (off !== 'before') { done += p.done; total += p.total }
    return { ...day, done: p.done, total: p.total, extra: p.extra, state: stateOf(p, off) }
  })
  const out = { dateKey: dk, future, before, done, total, pct: pct(done, total), needs }
  ctx.cache.set(dk, out)
  return out
}

// The one total every one of the person's days in a list asked for, or null
// when they differ (or there is no such day, or it is 0).
export function sharedTotal(ctx, keys) {
  const totals = new Set(ownDays(ctx, keys).map(dk => dayCount(ctx, dk).total))
  const only = totals.size === 1 ? [...totals][0] : 0
  return only > 0 ? only : null
}

/* ── a day's check-ins ─────────────────────────────────────────────────── */

const SLOT_RANK = { morning: 0, midday: 1, evening: 2 }
// moods by day: Map(dateKey -> rows)
export function moodsByDay(moods) {
  const by = new Map()
  for (const m of moods || []) {
    if (!m?.date_key) continue
    const band = normalizeBand(m.mood)
    if (!BANDS.includes(band)) continue
    const list = by.get(m.date_key) || []
    list.push({ band, feeling: m.feeling || null, slot: m.prompt_time || null, word: m.feeling || BAND_LABEL[band] })
    by.set(m.date_key, list)
  }
  return by
}
// One day's check-ins, sorted good, then fine, then bad (the part of the day
// settles a tie): [{ band, feeling, slot, word }]. by: moodsByDay(moods).
export function dayCheckins(by, dk) {
  return (by.get(dk) || []).slice().sort((a, b) => BANDS.indexOf(a.band) - BANDS.indexOf(b.band) || (SLOT_RANK[a.slot] ?? 9) - (SLOT_RANK[b.slot] ?? 9))
}
// The same check-ins in the day's own order: morning, midday, evening.
export function dayCheckinsInOrder(by, dk) {
  return (by.get(dk) || []).slice().sort((a, b) => (SLOT_RANK[a.slot] ?? 9) - (SLOT_RANK[b.slot] ?? 9))
}

/* ── a period ──────────────────────────────────────────────────────────── */

// Practices done as a percent of what the days asked for, and good check-ins
// as a count, a total and a percent. keys: the days to count (days still to
// come, and days before the person started, are left out).
export function periodTotals(ctx, by, keys) {
  let done = 0, asked = 0, good = 0, all = 0
  for (const dk of ownDays(ctx, keys)) {
    const d = dayCount(ctx, dk)
    done += d.done
    asked += d.total
    for (const c of by.get(dk) || []) { all++; if (c.band === 'good') good++ }
  }
  return { done, asked, pct: pct(done, asked), good, all, goodPct: pct(good, all) }
}

// The nine places (GRID_MODES order), each a need by day or null when empty:
// { need, mode, target, cells: [{ dateKey, state }], met, part, sofar }.
// A need with no place on Today is not here either.
export function needGrid(ctx, keys) {
  return gridCells(ctx.groups).map(c => {
    if (c.kind !== 'need') return null
    const id = c.group.need.id
    const cells = keys.map(dk => ({ dateKey: dk, state: dayCount(ctx, dk).needs.find(n => n.need.id === id).state }))
    return {
      need: c.group.need, mode: c.group.mode, target: needProgress(c.group, () => false).total, cells,
      met: cells.filter(x => x.state === 'met').length,
      part: cells.filter(x => x.state === 'part').length,
      sofar: cells.filter(x => x.state !== 'future' && x.state !== 'before').length,
    }
  })
}

const metDays = (ctx, id, keys) => ownDays(ctx, keys).filter(dk => dayCount(ctx, dk).needs.some(n => n.need.id === id && n.state === 'met')).length

// Is the period before wholly the person's own? If it starts earlier than
// they did, there is no fair "before" to set the days so far against.
const fairBefore = (ctx, prevKeys) => prevKeys.length > 0 && prevKeys[0] >= ctx.start

// What moved against the period before: days met so far, against the same
// number of days at the start of the period before. The five biggest moves,
// no row for no move, from the biggest gain to the biggest drop. Nothing
// when the period before is not wholly the person's.
export function movers(ctx, { elapsed, prevKeys }, max = 5) {
  const n = elapsed.length
  if (!n || !fairBefore(ctx, prevKeys)) return []
  const before = prevKeys.slice(0, n)
  return ctx.groups
    // a need that began after the period before did has no fair "before"
    .filter(({ need }) => needStart(ctx, need.id) <= prevKeys[0])
    .map(({ need, mode }) => {
      const now = metDays(ctx, need.id, elapsed)
      const was = metDays(ctx, need.id, before)
      return { need, mode, was, now, delta: now - was, days: n }
    })
    .filter(r => r.delta !== 0)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.need.name.localeCompare(b.need.name))
    .slice(0, max)
    .sort((a, b) => b.delta - a.delta || a.need.name.localeCompare(b.need.name))
}

// The comparison's two numbers, now and before, over the same number of days.
// before is null when the period before has nothing in it, or starts earlier
// than the person did.
export function compare(ctx, by, { elapsed, prevKeys }) {
  const now = periodTotals(ctx, by, elapsed)
  const was = periodTotals(ctx, by, prevKeys.slice(0, elapsed.length))
  return { now, before: !fairBefore(ctx, prevKeys) || (was.done === 0 && was.all === 0) ? null : was, days: elapsed.length }
}

/* ── the fuller-days line and the headlines ────────────────────────────── */

// A fuller day has this many practices or more: 8 of 13. No line under 4.
export const fullLine = total => (total >= 4 ? Math.ceil(0.6 * total) : null)
export const SPLIT_MIN_DAYS = 8
export const SPLIT_MIN_ROWS = 10
export const NO_CHECKINS = 'up is what you did. down is how it felt.'
export const NOTE = 'a pattern, not a cause.'
const goodLine = (good, all) => `${good} of ${all} check-ins were good.`

export const FULL_SHARE = 0.6

// The line over a list of days. A day is fuller at 60% of its own total or
// more. When every day that asked for anything asked for the same, the line
// is a number of practices ({ mixed: false, total, full }); when the totals
// differ it is a share ({ mixed: true }). null when no day asked for 4.
export function fullerLine(ctx, keys) {
  const totals = [...new Set(ownDays(ctx, keys).map(dk => dayCount(ctx, dk).total).filter(t => t > 0))]
  if (!totals.some(t => t >= 4)) return null
  return totals.length === 1 ? { mixed: false, total: totals[0], full: fullLine(totals[0]) } : { mixed: true, total: null, full: null }
}

// The check-ins on days at or over the line, against those under it. A day
// that asked for fewer than 4 is left out.
// -> null with no line, else { full, mixed, hi, lo }: each side { days, good,
//    all, pct }; full is null when mixed.
export function fullerSplit(ctx, by, keys) {
  const line = fullerLine(ctx, keys)
  if (!line) return null
  const { full, mixed } = line
  const side = () => ({ days: 0, good: 0, all: 0, pct: 0 })
  const hi = side(), lo = side()
  for (const dk of ownDays(ctx, keys)) {
    const rows = by.get(dk) || []
    if (!rows.length) continue
    const d = dayCount(ctx, dk)
    if (d.total < 4) continue
    const s = d.done >= FULL_SHARE * d.total ? hi : lo
    s.days++
    s.all += rows.length
    s.good += rows.filter(c => c.band === 'good').length
  }
  hi.pct = pct(hi.good, hi.all)
  lo.pct = pct(lo.good, lo.all)
  return { full, mixed, hi, lo }
}

// The month's headline: { text, footnote, split }. split is the two percents
// ({ full, hi, lo }), or null when they are not shown. It claims a pattern
// only when the split is unlikely by chance (fisherExact under 0.05).
export function monthHeadline(ctx, by, range) {
  const { good, all } = periodTotals(ctx, by, range.elapsed)
  if (!all) return { text: NO_CHECKINS, footnote: null, split: null }
  const split = fullerSplit(ctx, by, range.elapsed)
  const thin = !split || [split.hi, split.lo].some(s => s.days < SPLIT_MIN_DAYS || s.all < SPLIT_MIN_ROWS)
  if (thin) return { text: goodLine(good, all), footnote: null, split: null }
  const { hi, lo } = split
  const p = fisherExact(hi.good, hi.all - hi.good, lo.good, lo.all - lo.good)
  const month = monthName(range.keys[0])
  if (p < 0.05) return { text: hi.pct >= lo.pct ? 'your fuller days felt good more often.' : 'your lighter days felt good more often.', footnote: NOTE, split, p }
  if (Math.abs(hi.pct - lo.pct) < 10) return { text: 'fuller or lighter, your days felt about the same.', footnote: `no clear pattern in ${month}.`, split, p }
  return { text: `no clear pattern in ${month}.`, footnote: null, split, p }
}

// The week's headline never claims a pattern: seven days are too few. A
// finished week (and the current one on its Sunday) counts its check-ins;
// before that, the current week says how far in it is.
const DAYS_IN = ['', 'one day in.', 'two days in.', 'three days in.', 'four days in.', 'five days in.', 'six days in.']
export function weekHeadline(ctx, by, range) {
  const n = range.elapsed.length
  if (range.current && n < 7) return { text: DAYS_IN[n] || NO_CHECKINS, footnote: null, split: null }
  const { good, all } = periodTotals(ctx, by, range.elapsed)
  return { text: all ? goodLine(good, all) : NO_CHECKINS, footnote: null, split: null }
}

/* ── the days themselves ───────────────────────────────────────────────── */

// The days with any practice checked, and the first of them.
export function checkedDays(checkins) {
  return Object.keys(checkins || {}).filter(dk => (checkins[dk] || []).length > 0).length
}
export function firstCheckedDay(checkins) {
  return Object.keys(checkins || {}).filter(dk => (checkins[dk] || []).length > 0).sort()[0] || null
}

// The latest day of the period that has anything (a practice or a check-in),
// or the latest day so far when none has. null when the period has not begun
// or ended before the person did.
export function latestDayWithAnything(ctx, by, range) {
  const days = ownDays(ctx, range.keys)
  for (let i = days.length - 1; i >= 0; i--) if (dayCount(ctx, days[i]).done > 0 || (by.get(days[i]) || []).length) return days[i]
  return days[days.length - 1] || null
}

// Did the day ask for anything? A past day from before any need began did
// not: it draws nothing up and its count is left unsaid. (Today always says
// its count, as Today does.)
const asked = (ctx, d) => d.total > 0 || d.dateKey >= ctx.todayKey

// What the chart says for a day: "thursday, december 17, 9 of 13 practices,
// check-ins good, good, good".
export function daySpoken(ctx, by, dk) {
  const d = dayCount(ctx, dk)
  const rows = dayCheckins(by, dk)
  return `${weekdayOf(dk)}, ${longDay(dk)}, ${asked(ctx, d) ? `${d.done} of ${d.total} practices, ` : ''}${rows.length ? `check-ins ${rows.map(c => BAND_LABEL[c.band]).join(', ')}` : 'no check-ins'}`
}
// The chosen day's row: its title, and "9 of 13. calm, calm, confident."
export function dayRow(ctx, by, dk) {
  const d = dayCount(ctx, dk)
  const rows = dayCheckinsInOrder(by, dk)
  return {
    title: `${weekdayOf(dk)}, ${shortDay(dk)}${dk === ctx.todayKey ? ', so far' : ''}`,
    line: `${asked(ctx, d) ? `${d.done} of ${d.total}. ` : ''}${rows.length ? `${rows.map(c => c.word).join(', ')}.` : 'no check-ins.'}`,
  }
}

/* ── the month as a calendar (phase 46) ────────────────────────────────────
   The same days as the chart, drawn as weeks, Monday to Sunday. A day with
   nothing is a day with nothing: it has no state of its own here, no mark
   and no count. */

// Rows of seven: null for a place outside the month, else
// { dk, day, own, future, before, today, done, total, share, marks }.
//   own     the person's day: from their first day to today (it can be opened)
//   share   done out of that day's own total, 0 to 1 (as the chart's line)
//   marks   the day's check-ins as bands, good first
export function monthCalendar(ctx, by, keys) {
  if (!keys?.length) return []
  const lead = (dateOf(keys[0]).getDay() + 6) % 7
  const cells = [...Array.from({ length: lead }, () => null), ...keys.map(dk => {
    const d = dayCount(ctx, dk)
    const own = !d.future && !d.before
    return {
      dk, day: Number(dk.slice(8)), own, future: d.future, before: d.before, today: dk === ctx.todayKey,
      done: own ? d.done : 0, total: own ? d.total : 0,
      share: own && d.total ? Math.min(1, d.done / d.total) : 0,
      marks: own ? dayCheckins(by, dk).map(c => c.band) : [],
    }
  })]
  while (cells.length % 7) cells.push(null)
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7))
}

// Has the day anything at all: a practice checked or a check-in?
export const dayHasAnything = (ctx, by, dk) => dayCount(ctx, dk).done > 0 || (by.get(dk) || []).length > 0

// How many months back from today's a day's month is (0: this month).
export function monthsBack(todayKey, dk) {
  const [ty, tm] = todayKey.split('-').map(Number)
  const [y, m] = dk.split('-').map(Number)
  return Math.max(0, (ty - y) * 12 + (tm - m))
}
// How many weeks (Monday to Sunday) back from today's a day's week is.
export function weeksBack(todayKey, dk) {
  const monday = k => { const d = dateOf(k); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d }
  return Math.max(0, Math.round((monday(todayKey) - monday(dk)) / (7 * 86400000)))
}
// The day before or after (dir -1 | 1), as a key.
export function stepDay(dk, dir) {
  const d = dateOf(dk)
  d.setDate(d.getDate() + dir)
  return dkOf(d)
}

/* ── an opened need, an opened day ─────────────────────────────────────── */

const days = n => `${n} ${n === 1 ? 'day' : 'days'}`

// One need across a period, and what it was made of.
//   row        its place in needGrid: cells, met, part, target
//   line       "met on 18 days, partway on 4. two practices meet it."
//   practices  one per practice checked in the period, most days first:
//              { key, label, days, cells: [{ dateKey, on, off }] }, on the
//              (off: a day still to come or before the person started)
//              same days as the need's own strip. A practice archived since
//              then is here if it was checked.
//   from, to   the first and last date, for under the strip
export function needDetail(ctx, range, needId) {
  const row = needGrid(ctx, range.keys).find(r => r?.need.id === needId)
  if (!row) return null
  const began = needStart(ctx, needId)
  const by = new Map()
  for (const dk of ownDays(ctx, range.keys)) {
    for (const p of dayCount(ctx, dk).needs.find(n => n.need.id === needId).practices) {
      const hit = by.get(p.key) || { key: p.key, label: p.label, on: new Set() }
      hit.on.add(dk)
      by.set(p.key, hit)
    }
  }
  const practices = [...by.values()]
    .map(p => ({ key: p.key, label: p.label, days: p.on.size, cells: range.keys.map(dk => ({ dateKey: dk, on: p.on.has(dk), off: dk > ctx.todayKey || dk < began })) }))
    .sort((a, b) => b.days - a.days || a.label.localeCompare(b.label))
  const meets = row.target === 1 ? 'one practice meets it.' : `${COUNT_WORD[row.target] || row.target} practices meet it.`
  return {
    row, practices,
    line: `met on ${days(row.met)}${row.target > 1 ? `, partway on ${row.part}` : ''}. ${meets}`,
    from: shortDay(range.keys[0]),
    to: shortDay(range.keys[range.keys.length - 1]),
  }
}

// One day, read only: its date, "9 of 13 practices", each need that had
// something with the practices checked under it, and the check-ins in the
// day's order. No journal text.
export function dayDetail(ctx, by, dk) {
  const d = dayCount(ctx, dk)
  return {
    title: `${weekdayOf(dk)}, ${longDay(dk)}`,
    line: asked(ctx, d) ? `${d.done} of ${d.total} practices` : '',
    needs: d.needs.filter(n => n.practices.length).map(n => ({ need: n.need, state: n.state, practices: n.practices.map(p => p.label) })),
    checkins: dayCheckinsInOrder(by, dk),
  }
}

/* ── "by feeling" ──────────────────────────────────────────────────────────
   Over all the person's days, whatever the switch says. A {feeling} day is a
   day with at least one check-in of that feeling; the "other days" are the
   other days that have any feeling logged. A practice is shown only if its
   share of days is at least 15 points higher on the feeling's days, the least
   likely by chance first (fisherExact), and each says how sure it is. It is a
   count of days side by side, never a reason. */
export const FEELING_MIN_DAYS = 8
export const FEELING_GAP = 15

// feeling -> the days it was logged on; and every day with any feeling.
export function feelingDays(by) {
  const of = new Map()
  const any = new Set()
  for (const [dk, rows] of by) {
    for (const c of rows) {
      if (!c.feeling) continue
      any.add(dk)
      if (!of.has(c.feeling)) of.set(c.feeling, new Set())
      of.get(c.feeling).add(dk)
    }
  }
  return { of, any, since: [...any].sort()[0] || null }
}

// -> { feeling, n, others, state, rows, compared }
//   state  'short' (fewer than 8 days on a side; short: which side, 'feeling'
//          or 'other') | 'none' (nothing stood out) | 'ok'
//   rows   up to three: { key, label, on, n, off, others, pctOn, pctOff, p, clear }
//          clear: p under 0.05 divided by the number of practices compared
export function byFeeling(ctx, by, feeling, days = feelingDays(by)) {
  const on = [...(days.of.get(feeling) || [])].filter(dk => dk <= ctx.todayKey)
  const off = [...days.any].filter(dk => dk <= ctx.todayKey && !days.of.get(feeling)?.has(dk))
  const out = { feeling, n: on.length, others: off.length, state: 'ok', rows: [], compared: 0 }
  if (on.length < FEELING_MIN_DAYS) return { ...out, state: 'short', short: 'feeling' }
  if (off.length < FEELING_MIN_DAYS) return { ...out, state: 'short', short: 'other' }
  // A practice is compared only over the days since its need began: before
  // that it could not have been there, on either kind of day. So each has its
  // own two counts of days (n, others), and one with fewer than 8 on a side
  // is not compared yet.
  const seen = new Map()
  const count = (list, side) => {
    for (const dk of list) {
      for (const n of dayCount(ctx, dk).needs) {
        for (const p of n.practices) {
          const hit = seen.get(p.key) || { key: p.key, label: p.label, since: needStart(ctx, n.need.id), on: 0, off: 0 }
          hit[side]++
          seen.set(p.key, hit)
        }
      }
    }
  }
  count(on, 'on')
  count(off, 'off')
  const sized = [...seen.values()]
    .map(r => ({ ...r, n: on.filter(dk => dk >= r.since).length, others: off.filter(dk => dk >= r.since).length }))
    .filter(r => r.n >= FEELING_MIN_DAYS && r.others >= FEELING_MIN_DAYS)
  const compared = sized.length
  const rows = sized
    .filter(r => (r.on / r.n - r.off / r.others) * 100 >= FEELING_GAP)
    .map(r => {
      const p = fisherExact(r.on, r.n - r.on, r.off, r.others - r.off)
      return { ...r, pctOn: pct(r.on, r.n), pctOff: pct(r.off, r.others), p, clear: p < 0.05 / compared }
    })
    .sort((a, b) => a.p - b.p || a.label.localeCompare(b.label))
    .slice(0, 3)
  return { ...out, compared, rows, state: rows.length ? 'ok' : 'none' }
}

// The feeling a band opens on: the one with the most days that has something
// to show; failing that, the one with the most days; failing that, the first.
export function openingFeeling(ctx, by, feelings, days = feelingDays(by)) {
  const ranked = feelings
    .map((f, i) => ({ f, i, n: days.of.get(f)?.size || 0 }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
  return (ranked.find(x => byFeeling(ctx, by, x.f, days).state === 'ok') || ranked[0])?.f || null
}

/* ── "noticed" ─────────────────────────────────────────────────────────────
   Two counts of the nine, handed to buildInsights (so they too wait for 14
   days with a check-in), and the cards the screen shows. */
const backFrom = (todayKey, from, to) => Array.from({ length: to - from }, (_, i) => { const d = dateOf(todayKey); d.setDate(d.getDate() - from - i); return dkOf(d) })

export const MOST_MET_MIN_DAYS = 14
export function nineCounts(ctx) {
  const out = []
  // the need met on the most of the last 31 days (one need, clear of a tie).
  // Someone here for fewer than 31 days is told the days they have had.
  // Each need is counted over the days it has had, as a share, so a new need
  // is not the least for the days before it began; and it is left out until
  // it has had 14 days, so it cannot be the most on a handful.
  const last31 = backFrom(ctx.todayKey, 0, 31)
  const had = ownDays(ctx, last31).length
  const met = ctx.groups
    .map(g => ({ need: g.need, n: metDays(ctx, g.need.id, last31), had: ownDays(ctx, last31).filter(dk => dk >= needStart(ctx, g.need.id)).length }))
    .filter(x => x.had >= MOST_MET_MIN_DAYS)
    .sort((a, b) => b.n / b.had - a.n / a.had)
  if (met.length >= 2 && met[0].n >= 4 && met[0].n / met[0].had > met[1].n / met[1].had) {
    const top = met[0]
    // every need has had the same days: say the count, as before
    const even = met.every(x => x.had === had) && met.length === ctx.groups.length
    const over = top.had < had ? `its ${top.had} days` : had < 31 ? `your ${had} days` : 'the last 31 days'
    const rest = `was met on ${top.n} of ${over}, the most of your ${ctx.groups.length === 9 ? 'nine' : 'needs'}.`
    const basis = !even ? 'days met, as a share of the days each need has had' : had < 31 ? `days met, counted over your ${had} days` : 'days met, counted over the last 31 days'
    out.push({ id: 'obs-most-met', kind: 'obs', weight: 6, need: top.need.id, stat: top.need.name, rest, text: `${top.need.name} ${rest}`, basis })
  }
  // a need that came back: something on 3 or more of the last 35 days, after
  // none in the 35 before (and the person was here then)
  const first = firstCheckedDay(ctx.checkins)
  const now = backFrom(ctx.todayKey, 0, 35)
  const before = backFrom(ctx.todayKey, 35, 70)
  if (first && first <= before[before.length - 1]) {
    const did = (id, list) => list.filter(dk => (ctx.checkins[dk] || []).some(e => e.need_id === id)).length
    const back = ctx.groups
      .map(g => ({ need: g.need, now: did(g.need.id, now), was: did(g.need.id, before) }))
      .filter(x => x.now >= 3 && x.was === 0)
      .sort((a, b) => b.now - a.now)[0]
    if (back) {
      const rest = `came back. ${back.now} days in five weeks, after none in the five before.`
      out.push({ id: 'obs-came-back', kind: 'obs', weight: 7, need: back.need.id, stat: back.need.name, rest, text: `${back.need.name} ${rest}`, basis: 'days with anything checked for it, five weeks against the five before' })
    }
  }
  return out
}

// The cards "noticed" shows, from buildInsights: five at most, no more than
// two findings so the counts keep a place, and never the longest run with no
// good check-in (a hard thing to meet without asking for it).
export function noticedCards(insights, max = 5) {
  const list = (insights || []).filter(c => c.id !== 'obs-floor' && c.stat && c.rest)
  const found = list.filter(c => c.kind === 'finding').slice(0, 2)
  return [...found, ...list.filter(c => c.kind !== 'finding')].slice(0, max)
}
