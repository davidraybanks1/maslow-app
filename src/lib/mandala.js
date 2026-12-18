// The mandala (Bloom Scroll, phase 4): the person's needs around their own
// middle line. Pure, so it can be tested; the screens and the store call it.
//
// users.mandala = { middle, middle_at, history: [{ text, at }], bench: [need ids] }
// The ring order itself is the canvas order (needsWithPractices): the first
// eight needs not set on the bench, clockwise from the top. The rest sit on
// the bench. Nothing here suggests words: the middle is only ever theirs.

export const RING_SIZE = 8
export const MAX_PINS = 5
const HISTORY_MAX = 60

// Grid cells (row-major, 3x3) for ring positions 1-8, clockwise from the top
// middle; the centre (index 4) is the middle.
//   8 1 2
//   7 . 3
//   6 5 4
export const RING_CELL = [1, 2, 5, 8, 7, 6, 3, 0] // ring index 0..7 -> grid cell
export const MIDDLE_CELL = 4

export function readMandala(raw) {
  const m = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  return {
    middle: typeof m.middle === 'string' ? m.middle : '',
    middle_at: typeof m.middle_at === 'string' ? m.middle_at : null,
    history: Array.isArray(m.history) ? m.history.filter(h => h && typeof h.text === 'string') : [],
    bench: Array.isArray(m.bench) ? m.bench.filter(x => typeof x === 'string') : [],
  }
}

// groups: needsWithPractices(state). { ring: [group x<=8], bench: [group] }
export function ringAndBench(groups = [], bench = []) {
  const benched = new Set(bench)
  const ring = []
  const rest = []
  for (const g of groups) {
    if (!benched.has(g.need.id) && ring.length < RING_SIZE) ring.push(g)
    else rest.push(g)
  }
  return { ring, bench: rest }
}

// The nine cells of the 3x3: { kind: 'need', group, position } | { kind: 'middle' } | { kind: 'empty' }
export function gridCells(ring) {
  const cells = Array.from({ length: 9 }, () => ({ kind: 'empty' }))
  cells[MIDDLE_CELL] = { kind: 'middle' }
  ring.forEach((g, i) => { cells[RING_CELL[i]] = { kind: 'need', group: g, position: i + 1 } })
  return cells
}

// This week (Monday to Sunday) for one need: was anything checked that day?
// checkins: state.checkins ({ dateKey: [rows] }); today: 'YYYY-MM-DD'.
export function needWeek(checkins = {}, needId, today) {
  const t = new Date(`${today}T12:00:00`)
  const monday = new Date(t)
  monday.setDate(t.getDate() - ((t.getDay() + 6) % 7))
  const days = []
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday)
    d.setDate(monday.getDate() + i)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const future = key > today
    const done = !future && (checkins[key] || []).some(e => e.need_id === needId)
    days.push({ dateKey: key, done, future, today: key === today })
  }
  return { days, done: days.filter(d => d.done).length, sofar: days.filter(d => !d.future).length }
}

// Pin or unpin a captured thing; no more than five.
// { pins, full } - full: the pin was refused because five are already pinned.
export function togglePin(pins = [], id) {
  if (pins.includes(id)) return { pins: pins.filter(x => x !== id), full: false }
  if (pins.length >= MAX_PINS) return { pins, full: true }
  return { pins: [...pins, id], full: false }
}

// What a rewrite saves.
//   topic   a need id, or 'middle'
//   pins    the pinned journal ids (0-5)
//   body    what the pinned things are telling them, in their words
//   oneLine the same, in one line (required)
// -> { row } for the rewrites table (need_id null for the middle), or { error }.
export function rewritePayload({ topic, pins = [], body = '', oneLine = '' }) {
  const line = String(oneLine || '').replace(/\s+/g, ' ').trim().slice(0, 300)
  if (!topic) return { error: 'pick what to rewrite' }
  if (!line) return { error: 'say it in one line' }
  if (pins.length > MAX_PINS) return { error: `pin no more than ${MAX_PINS}` }
  const unique = [...new Set(pins)]
  return {
    row: {
      need_id: topic === 'middle' ? null : topic,
      pinned_item_ids: unique,
      body: String(body || '').trim().slice(0, 20000) || null,
      one_line: line,
    },
  }
}

// The mandala after a new middle: the old one (if any) goes to the top of the
// history with the date it was set.
export function withNewMiddle(mandala, line, at) {
  const m = readMandala(mandala)
  const text = String(line || '').trim()
  if (!text || text === m.middle) return { ...m, middle: text || m.middle, middle_at: text ? (m.middle_at || at) : m.middle_at }
  const history = m.middle ? [{ text: m.middle, at: m.middle_at || at }, ...m.history] : m.history
  return { ...m, middle: text, middle_at: at, history: history.slice(0, HISTORY_MAX) }
}
