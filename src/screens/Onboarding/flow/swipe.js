// The picture deck's rules: turning swipes into a first placement of the
// needs. Pure, so it can be tested; the swipe screens and the flow call it.
//
// A swipe is a card: { id, need, said: 'yes' | 'no', mode: zone key | null }.
// The result is a `placed` in the need sorter's own shape (data.js), built to
// its rules, so "looks right" hands it on exactly as the sorter would and
// "change something" opens the sorter already filled in.

import { FLOW_NEEDS, NEED_BY_ID, ZONE_BY_KEY, MODE_KEYS, emptyPlaced, isZoneDisabled, recommendationFrom } from './data'
import { GRID_SIZE, ringAndBench } from '../../../lib/mandala'
import { needsWithPractices } from '../../../lib/todayBloom'

// A yes with no mode answered ("not sure? tap next") lands in "function"; a
// need that is always kept but got no yes at all lands in "survive".
export const DEFAULT_MODE = 'nourishment'
export const UNPICKED_MANDATORY_MODE = 'survival'

const MANDATORY = FLOW_NEEDS.filter(n => n.mandatory).map(n => n.id)

// Per need: how many yeses, where its first yes was, and the mode answers.
export function tallyPicks(cards = []) {
  const out = {}
  cards.forEach((c, i) => {
    if (!c || c.said !== 'yes' || !NEED_BY_ID[c.need]) return
    const t = out[c.need] || (out[c.need] = { need: c.need, yes: 0, first: i, modes: {} })
    t.yes += 1
    if (c.mode && MODE_KEYS.includes(c.mode)) t.modes[c.mode] = (t.modes[c.mode] || 0) + 1
  })
  return out
}

// The mode most answered for a need; a tie goes to the stronger mode
// (passion before joy before function before survive). null if none answered.
export function modeFromTally(t) {
  if (!t) return null
  let best = null
  for (const m of MODE_KEYS) if ((t.modes[m] || 0) > 0 && (!best || t.modes[m] > t.modes[best])) best = m
  return best
}

// The needs with at least one yes, most yeses first, then whichever was said
// yes to first.
export function rankedNeeds(cards = []) {
  return Object.values(tallyPicks(cards))
    .sort((a, b) => b.yes - a.yes || a.first - b.first)
    .map(t => t.need)
}

// Which needs take a mode (the ring): the always-kept needs (the sorter never
// lets them sit in "doesn't matter"), then the most-picked of the rest until
// there are nine, the mandala's places. Everything else goes on the bench.
export function ringNeeds(cards = []) {
  const room = Math.max(GRID_SIZE - MANDATORY.length, 0)
  const optional = rankedNeeds(cards).filter(id => !NEED_BY_ID[id].mandatory).slice(0, room)
  return [...MANDATORY, ...optional]
}

// Ring needs that got a yes but no mode answer: these are asked once more at
// the end of the deck ("we'll ask again later").
export function needsToAsk(cards = []) {
  const tally = tallyPicks(cards)
  return ringNeeds(cards).filter(id => tally[id] && !modeFromTally(tally[id]))
}

// Where a need wants to sit, and where it may: the wanted mode, then the modes
// below it, then the ones above it, nearest first, skipping any the need can't
// take (rest never goes above function).
function zoneOrder(need, wanted) {
  const i = MODE_KEYS.indexOf(wanted)
  const order = [...MODE_KEYS.slice(i), ...MODE_KEYS.slice(0, i).reverse()]
  return order.filter(k => !isZoneDisabled(need, ZONE_BY_KEY[k]))
}

// Each mode's real target, as the sorter's trim pass enforces it.
function hasRoom(placed, key) {
  return placed[key].length < ZONE_BY_KEY[key].cap
}

// cards -> the sorter's `placed`. Every bucket stays inside its target, so the
// sorter's trim screens never have anything to ask.
export function placedFromPicks(cards = []) {
  const tally = tallyPicks(cards)
  const inRing = ringNeeds(cards)
  const placed = emptyPlaced()
  // A restricted need (rest) is seated first, so it always finds a mode it
  // can take; then the picked needs in the order they were most picked; then
  // the always-kept needs nobody said yes to.
  const picked = rankedNeeds(cards).filter(id => inRing.includes(id))
  const unpicked = inRing.filter(id => !tally[id])
  const order = [...picked, ...unpicked].sort((a, b) => (NEED_BY_ID[b].restrict ? 1 : 0) - (NEED_BY_ID[a].restrict ? 1 : 0))
  for (const id of order) {
    const need = NEED_BY_ID[id]
    const wanted = tally[id] ? modeFromTally(tally[id]) || DEFAULT_MODE : UNPICKED_MANDATORY_MODE
    const zones = zoneOrder(need, wanted)
    const key = zones.find(k => hasRoom(placed, k)) || zones[zones.length - 1]
    placed[key].push(id)
  }
  for (const n of FLOW_NEEDS) if (!inRing.includes(n.id)) placed.unassigned.push(n.id)
  return placed
}

// Everything the "your first mandala" screen shows, in the order the mandala
// itself will draw it (the canvas order), so what they see is what they get.
//   placed  the sorter's shape, for "looks right" / "change something"
//   ring    [{ id, mode }] up to nine, in canvas order (gridCells lays them out)
//   bench   need ids not in the ring
//   picked  need ids with at least one yes, most picked first
//   seen, yes, needs  counts for the summary line
export function groupPicks(cards = []) {
  const placed = placedFromPicks(cards)
  const rec = recommendationFrom(placed)
  const canvas = { ...rec.universal, ...rec.personal }
  const { ring } = ringAndBench(needsWithPractices({ canvas }))
  const ringIds = ring.map(g => g.need.id)
  return {
    placed,
    ring: ring.map(g => ({ id: g.need.id, mode: g.mode })),
    bench: FLOW_NEEDS.map(n => n.id).filter(id => !ringIds.includes(id)),
    seen: cards.length,
    yes: cards.filter(c => c && c.said === 'yes').length,
    picked: rankedNeeds(cards),
    needs: rankedNeeds(cards).length,
  }
}

// What users.onboarding_picks stores: the swipes themselves, not the result
// (the result is the canvas).
export function picksPayload(cards = [], { deck, outcome, at = new Date().toISOString() } = {}) {
  return {
    v: 1,
    deck: deck || null,
    outcome: outcome === 'changed' ? 'changed' : 'looks_right',
    at,
    cards: cards.filter(Boolean).map(c => ({
      id: String(c.id),
      need: c.need,
      said: c.said === 'yes' ? 'yes' : 'no',
      mode: c.said === 'yes' && MODE_KEYS.includes(c.mode) ? c.mode : null,
    })),
  }
}

// Set the mode on a need's first yes (the "asked again" answer).
export function answerForNeed(cards = [], needId, mode) {
  const i = cards.findIndex(c => c.said === 'yes' && c.need === needId)
  if (i === -1) return cards
  return cards.map((c, j) => (j === i ? { ...c, mode } : c))
}
