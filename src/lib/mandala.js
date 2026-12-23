// The mandala: the person's nine needs, each in a place kept for its mode.
// Pure, so it can be tested; the screens and the store call it.
//
// The nine places are the whole mandala; there is no bench. The order within
// a mode is the canvas order (needsWithPractices). A need past its mode's
// places is simply not placed (it stays on the canvas, untouched).
//
// users.mandala: older accounts hold bench, middle, middle_at and history
// there. Nothing reads them for display; see readMandala.

export const MAX_PINS = 5

// The nine places of the 3x3, row-major, each kept for one mode. They read
// like a page (phase 38b), top left to bottom right, in the modes' order
// (MODE_ORDER; a person reads the words in MODE_WORDS):
//   exploration  joy       joy
//   function     function  function
//   survival     survival  survival
// No place is special: the one-need mode is simply first. So the places per
// mode are MODE_NEED_CAP (1, 2, 3, 3), and the checks a day per need are
// MODE_MAX_BUBBLES (3, 2, 1, 1): 13 in all.
export const GRID_MODES = [
  'exploration', 'appreciation', 'appreciation',
  'nourishment', 'nourishment', 'nourishment',
  'survival', 'survival', 'survival',
]
export const GRID_SIZE = GRID_MODES.length
const placesFor = mode => GRID_MODES.filter(m => m === mode).length

// users.mandala as stored: an object, every field kept exactly as it is
// (bench, middle, middle_at, history). None is read for display; store.js
// saveMandala merges into this, so a save never overwrites them.
export function readMandala(raw) {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? { ...raw } : {}
}

// groups: needsWithPractices(state), in canvas order -> the placed needs
// (at most nine). A need takes the next free place of its own mode; one past
// its mode's places (a fourth survival need from before there were three) is
// not placed: the three before it keep their places, it is on no grid, and
// the needs page says so under that mode ("only the first 3 show on today").
// A bench stored on users.mandala is not looked at.
export function placeNeeds(groups = []) {
  const used = {}
  const ring = []
  for (const g of groups) {
    if ((used[g.mode] || 0) < placesFor(g.mode)) {
      used[g.mode] = (used[g.mode] || 0) + 1
      ring.push(g)
    }
  }
  return ring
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

// A rewrite's topic: a need id. The old 'middle' topic is gone, so it (or
// nothing) means no topic chosen.
export function rewriteTopic(t) {
  return typeof t === 'string' && t && t !== 'middle' ? t : null
}

// What a rewrite saves.
//   topic   a need id
//   pins    the pinned journal ids (0-5)
//   body    what the pinned things are telling them, in their words
//   oneLine the same, in one line (required)
// -> { row } for the rewrites table, or { error }.
export function rewritePayload({ topic, pins = [], body = '', oneLine = '' }) {
  const line = String(oneLine || '').replace(/\s+/g, ' ').trim().slice(0, 300)
  if (!rewriteTopic(topic)) return { error: 'pick what to rewrite' }
  if (!line) return { error: 'say it in one line' }
  if (pins.length > MAX_PINS) return { error: `pin no more than ${MAX_PINS}` }
  const unique = [...new Set(pins)]
  return {
    row: {
      need_id: topic,
      pinned_item_ids: unique,
      body: String(body || '').trim().slice(0, 20000) || null,
      one_line: line,
    },
  }
}
