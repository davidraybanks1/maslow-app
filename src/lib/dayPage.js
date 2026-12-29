// A day, opened from Data (Bloom Scroll, phase 46): the pure parts. What the
// page offers to tap for one day, and the words it uses. Nothing here reads
// or writes the database, and nothing grades a day: a day with nothing is a
// day with nothing.
import { dayCount, needStart, dkOf, shortDay, longDay, weekdayOf, stepDay } from './dataBloom'
import { gridCells } from './mandala'
import { SLOTS, slotAt } from './slots'
import { normalizeBand, BANDS } from './frequency'

// Today's own matching of a check to a practice: by id when both have one,
// by label otherwise (usePracticeActions).
const isFor = (entry, practice) => (practice.id && entry.practice_id ? entry.practice_id === practice.id : entry.practice_text === practice.label)
const archivedOn = p => (p.archived_at ? dkOf(new Date(p.archived_at)) : null)

/* What a check's detail says, small, on its chip: "12 min", "2 of 3",
   "×8", "level 6". '' for a plain check (and for "kept", which says no more
   than the chip being on). A plain check counted twice says "×2". */
export function detailWords(entries = []) {
  const e = entries[entries.length - 1]
  const d = e?.detail
  if (d && typeof d === 'object') {
    if (Number.isFinite(d.minutes)) return `${d.minutes} min`
    if (Array.isArray(d.ticks)) return `${d.ticks.filter(Boolean).length} of ${d.ticks.length}`
    if (Number.isFinite(d.tally)) return `×${d.tally}`
    if (Number.isFinite(d.level)) return `level ${d.level}`
  }
  const count = entries.reduce((s, x) => s + (x.count || 1), 0)
  return count > 1 ? `×${count}` : ''
}

/* What is asked, once, before a check that carries a detail is taken off:
   "take off 12 minutes of quiet?". null when there is nothing to lose but
   the check itself (a plain check, a count of 2, "kept"). */
export function takeOffAsk(label, entries = []) {
  const d = entries[entries.length - 1]?.detail
  if (!d || typeof d !== 'object') return null
  const name = String(label || '').toLowerCase()
  if (Number.isFinite(d.minutes)) return `take off ${d.minutes} ${d.minutes === 1 ? 'minute' : 'minutes'} of ${name}?`
  if (Array.isArray(d.ticks)) return `take off ${name}, with ${d.ticks.filter(Boolean).length} of ${d.ticks.length} ticked?`
  if (Number.isFinite(d.tally)) return `take off ${name}, counted to ${d.tally}?`
  if (Number.isFinite(d.level)) return `take off ${name}, at level ${d.level}?`
  return null
}

/* "what you did" for one day: each placed need that had started by that day
   (needStart), in Today's order (the grid's), with all its practices as
   chips, on or off.
     -> [{ need, mode, done, total, chips: [{ key, label, practice, on,
           entries, small, ask, archived, gone }] }]
   A need's chips:
   - every live practice, in the need's own order. One added later than the
     day is offered too: someone may have done it before they listed it;
   - an archived practice that was checked that day, or was archived after
     it (it was still there to do that day);
   - a check whose practice is gone altogether, so it can be seen and taken
     off (gone: it cannot be turned on again once it is off).
   done and total are the day's own (dayCount), as Data counts everywhere.
   An extra need (one with no place on Today) is not offered, and neither is
   a need that had not begun. */
export function dayNeeds(ctx, dk) {
  const count = dayCount(ctx, dk)
  const rows = ctx.checkins?.[dk] || []
  return gridCells(ctx.groups)
    .filter(c => c.kind === 'need')
    .map(c => c.group)
    .filter(g => needStart(ctx, g.need.id) <= dk)
    .map(g => {
      const mine = rows.filter(e => e.need_id === g.need.id)
      const taken = new Set()
      const entriesOf = p => {
        const hit = mine.filter(e => !taken.has(e) && isFor(e, p))
        hit.forEach(e => taken.add(e))
        return hit
      }
      const all = ctx.every[g.need.id] || []
      const chip = (p, entries, extra = {}) => ({
        key: p.id || `label:${p.label}`, label: p.label, practice: p, on: entries.length > 0, entries,
        small: detailWords(entries), ask: takeOffAsk(p.label, entries), archived: !!p.archived_at, gone: false, ...extra,
      })
      // live first, so a check made by label goes to the practice Today shows
      const live = all.filter(p => !p.archived_at).map(p => chip(p, entriesOf(p)))
      const old = all
        .filter(p => p.archived_at)
        .map(p => ({ p, entries: entriesOf(p) }))
        .filter(({ p, entries }) => entries.length > 0 || archivedOn(p) > dk)
        .map(({ p, entries }) => chip(p, entries))
      const left = new Map()
      for (const e of mine) {
        if (taken.has(e)) continue
        const key = e.practice_id || `text:${e.practice_text || ''}`
        if (!left.has(key)) left.set(key, [])
        left.get(key).push(e)
      }
      const gone = [...left.entries()].map(([key, entries]) => chip({ id: entries[0].practice_id || null, label: entries[0].practice_text || '' }, entries, { key, gone: true }))
      const n = count.needs.find(x => x.need.id === g.need.id)
      return { need: g.need, mode: g.mode, done: n?.done || 0, total: n?.total || 0, chips: [...live, ...old, ...gone] }
    })
}

// The parts of a day that can be answered: all three for a day that has
// passed; for today, only the parts that have begun.
export function daySlots(dk, todayKey, now = Date.now()) {
  if (dk < todayKey) return SLOTS
  if (dk > todayKey) return []
  return SLOTS.slice(0, SLOTS.indexOf(slotAt(now)) + 1)
}

// The answers a day has, by part of the day: { morning: { band, feeling,
// note } | null, ... } for the parts given.
export function dayAnswers(moods = [], dk, slots = SLOTS) {
  const out = {}
  for (const slot of slots) {
    const m = (moods || []).find(x => x?.date_key === dk && x.prompt_time === slot)
    const band = m ? normalizeBand(m.mood) : null
    out[slot] = m && BANDS.includes(band) ? { band, feeling: m.feeling || null, note: m.note || null } : null
  }
  return out
}

// The page's top: the day before and after ("dec 9", "dec 11"), each null at
// an end. The ends are the person's first day and today.
export function dayNeighbours(ctx, dk) {
  const before = stepDay(dk, -1)
  const after = stepDay(dk, 1)
  return {
    before: before >= ctx.start ? { dk: before, label: shortDay(before) } : null,
    after: after <= ctx.todayKey ? { dk: after, label: shortDay(after) } : null,
  }
}

// "thursday, december 10" and, over the write screen, "for thursday, december 10".
export const dayTitle = dk => `${weekdayOf(dk)}, ${longDay(dk)}`
export const forDayLine = dk => `for ${dayTitle(dk)}`
