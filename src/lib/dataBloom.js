// Data, "what's working" (Bloom Scroll, phase 6): the pure parts. Counts of
// the person's own days, described, never graded.
import { allNeeds, MODE_ORDER } from './constants'
import { normalizeBand, BAND_LABEL } from './frequency'

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
export const dkOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const short = dk => { const [, m, d] = dk.split('-').map(Number); return `${MONTHS[m - 1].slice(0, 3)} ${d}` }

// A week (Monday to Sunday) or a calendar month, `offset` periods back.
// { keys, prevKeys, elapsed (days so far), label, todayKey }
export function buildRange(period, offset = 0, now = new Date()) {
  const todayKey = dkOf(now)
  const span = n => {
    if (period === 'month') {
      const first = new Date(now.getFullYear(), now.getMonth() - n, 1)
      const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
      return Array.from({ length: days }, (_, i) => dkOf(new Date(first.getFullYear(), first.getMonth(), i + 1)))
    }
    const monday = new Date(now)
    monday.setHours(12, 0, 0, 0)
    monday.setDate(now.getDate() - ((now.getDay() + 6) % 7) - n * 7)
    return Array.from({ length: 7 }, (_, i) => { const d = new Date(monday); d.setDate(monday.getDate() + i); return dkOf(d) })
  }
  const keys = span(offset)
  const prevKeys = span(offset + 1)
  const label = period === 'month'
    ? `${MONTHS[Number(keys[0].slice(5, 7)) - 1]}${keys[0].slice(0, 4) === String(now.getFullYear()) ? '' : ` ${keys[0].slice(0, 4)}`}`
    : `${short(keys[0])} – ${short(keys[6])}`
  return { keys, prevKeys, label, todayKey, elapsed: keys.filter(dk => dk <= todayKey) }
}

const didNeed = (checkins, dk, id) => (checkins?.[dk] || []).some(e => e.need_id === id)

// The needs in canvas order (mode by mode).
export function canvasNeeds(canvas) {
  const out = []
  for (const mode of MODE_ORDER) for (const n of allNeeds().filter(x => canvas?.[x.id] === mode)) out.push({ need: n, mode })
  return out
}

// Every need by day: 'done' (did something for it), 'none', or 'future'.
// Each row counts the days done out of the days so far.
export function needGrid({ canvas, checkins, keys, todayKey }) {
  return canvasNeeds(canvas).map(({ need, mode }) => {
    const cells = keys.map(dk => ({ dateKey: dk, state: dk > todayKey ? 'future' : didNeed(checkins, dk, need.id) ? 'done' : 'none' }))
    return { need, mode, cells, done: cells.filter(c => c.state === 'done').length, sofar: cells.filter(c => c.state !== 'future').length }
  })
}

// How each day felt: the day's last check-in, as its feeling word (or its
// band's word when no feeling was picked). null when nothing was logged.
const SLOT_RANK = { morning: 0, midday: 1, evening: 2 }
export function dayFeelings(moods, keys) {
  const byDay = {}
  for (const m of moods || []) if (m?.date_key) (byDay[m.date_key] ||= []).push(m)
  return keys.map(dk => {
    const list = (byDay[dk] || []).slice().sort((a, b) => (SLOT_RANK[a.prompt_time] ?? 9) - (SLOT_RANK[b.prompt_time] ?? 9))
    const last = list[list.length - 1]
    if (!last) return { dateKey: dk, word: null, band: null }
    const band = normalizeBand(last.mood)
    return { dateKey: dk, word: last.feeling || BAND_LABEL[band] || null, band }
  })
}

// What changed against the period before: days met so far, against the same
// number of days at the start of the period before. The three biggest moves,
// up or down; no move, no row.
export function movers({ canvas, checkins, elapsed, prevKeys, max = 3 }) {
  const n = elapsed.length
  if (!n) return []
  const before = prevKeys.slice(0, n)
  return canvasNeeds(canvas)
    .map(({ need, mode }) => {
      const now = elapsed.filter(dk => didNeed(checkins, dk, need.id)).length
      const was = before.filter(dk => didNeed(checkins, dk, need.id)).length
      return { need, mode, was, now, delta: now - was }
    })
    .filter(r => r.delta !== 0)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.need.name.localeCompare(b.need.name))
    .slice(0, max)
}

// A need that leans on one or two of its practices: it has three or more,
// and over the last 30 days every check-in for it came from one or two of
// them (at least six check-ins). The need with the most check-ins wins.
export const LEAN_MIN = 6
export function leanNote({ canvas, practicesDB, checkins, todayKey, days = 30 }) {
  const t = new Date(`${todayKey}T12:00:00`)
  const window = Array.from({ length: days }, (_, i) => { const d = new Date(t); d.setDate(t.getDate() - i); return dkOf(d) })
  let best = null
  for (const { need } of canvasNeeds(canvas)) {
    const live = (practicesDB || []).filter(p => p.need_id === need.id && !p.archived_at)
    if (live.length < 3) continue
    const used = new Map()
    let total = 0
    for (const dk of window) {
      for (const e of checkins?.[dk] || []) {
        if (e.need_id !== need.id) continue
        const key = e.practice_id || e.practice_text
        if (!key) continue
        used.set(key, (used.get(key) || 0) + (e.count || 1))
        total += e.count || 1
      }
    }
    if (total < LEAN_MIN || used.size > 2) continue
    if (!best || total > best.total) best = { need, used: used.size, of: live.length, total }
  }
  return best
}

// Has there been a week of check-ins yet (days with any practice checked)?
export function checkedDays(checkins) {
  return Object.keys(checkins || {}).filter(dk => (checkins[dk] || []).length > 0).length
}
