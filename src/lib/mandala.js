// The mandala: the person's nine needs, each in a place kept for its mode.
// Pure, so it can be tested; the screens and the store call it.
//
// users.mandala = { bench: [need ids], ... } (older accounts also hold
// middle, middle_at and history there; see readMandala).
// The order within a mode is the canvas order (needsWithPractices). Needs
// that don't have a place sit on the bench.

export const MAX_PINS = 5
const HISTORY_MAX = 60

// The nine places of the 3x3, row-major, each kept for one mode. Passion
// (exploration) is the centre:
//   joy       joy       function
//   function  passion   function
//   survive   survive   survive
// So the places per mode are MODE_NEED_CAP (1, 2, 3, 3), and the checks a day
// per need are MODE_MAX_BUBBLES (3, 2, 1, 1): 13 in all.
export const GRID_MODES = [
  'appreciation', 'appreciation', 'nourishment',
  'nourishment', 'exploration', 'nourishment',
  'survival', 'survival', 'survival',
]
export const GRID_SIZE = GRID_MODES.length
const placesFor = mode => GRID_MODES.filter(m => m === mode).length

// The old eight-around-a-middle layout, still read by onboarding's sorter
// preview until it moves to the nine places.
export const RING_SIZE = 8
export const RING_CELL = [1, 2, 5, 8, 7, 6, 3, 0]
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

// groups: needsWithPractices(state), in canvas order.
// { ring: [group x<=9], bench: [group] }
// A need takes the next free place of its own mode. One past its mode's places
// (a fourth survive need from before there were three) waits on the bench, as
// do the needs the person set there themselves.
export function ringAndBench(groups = [], bench = []) {
  const benched = new Set(bench)
  const used = {}
  const ring = []
  const rest = []
  for (const g of groups) {
    const room = placesFor(g.mode) - (used[g.mode] || 0)
    if (!benched.has(g.need.id) && room > 0) {
      used[g.mode] = (used[g.mode] || 0) + 1
      ring.push(g)
    } else rest.push(g)
  }
  return { ring, bench: rest }
}

// The nine cells of the 3x3: { kind: 'need', group, position, mode } | { kind: 'empty', mode }
// Each need fills the next free cell of its mode, in the order given; a mode
// with fewer needs than places leaves the rest empty. position: 1-9, the cell's
// place in reading order.
export function gridCells(ring = []) {
  const cells = GRID_MODES.map(mode => ({ kind: 'empty', mode }))
  for (const g of ring) {
    const i = cells.findIndex((c, j) => c.kind === 'empty' && GRID_MODES[j] === g.mode)
    if (i !== -1) cells[i] = { kind: 'need', group: g, position: i + 1, mode: g.mode }
  }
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
