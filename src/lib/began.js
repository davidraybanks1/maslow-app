/* When the person, and each need, started: the earliest known on this device
   (phase 46).

   The app works a start out from what is there: the first day with a check
   or a check-in, a need's first check or first practice (dataBloom.js
   dataContext). Now that a past day can be edited, taking the only check off
   someone's first day would move their start later, and that day would
   close behind them. So the earliest start seen is kept here, per person,
   and handed to dataContext as a floor: a start can be found to be earlier
   than was known, never later.

   Dates only, no words. On this device only; signing out clears it with
   everything else. */
const key = userId => `bloom.began.${userId}`
const DAY = /^\d{4}-\d{2}-\d{2}$/
const store = () => { try { return globalThis.localStorage || null } catch { return null } }

// -> { start, starts } | null
export function readBegan(userId) {
  if (!userId) return null
  try {
    const raw = JSON.parse(store()?.getItem(key(userId)) || 'null')
    if (!raw || typeof raw !== 'object') return null
    const starts = {}
    for (const [id, dk] of Object.entries(raw.starts || {})) if (DAY.test(dk)) starts[id] = dk
    return { start: DAY.test(raw.start) ? raw.start : null, starts }
  } catch { return null }
}

// Keep what a context found, where it is earlier than what is kept.
//   known   dataContext(...).known: { start, starts }, only the starts there
//           is something to show for
// -> what is kept now ({ start, starts }), the same object as before when
//    nothing changed
export function keepBegan(userId, known, was = readBegan(userId)) {
  const kept = was || { start: null, starts: {} }
  if (!userId || !known) return kept
  const min = (a, b) => (a && b ? (a < b ? a : b) : a || b || null)
  const next = { start: min(kept.start, known.start), starts: { ...kept.starts } }
  for (const [id, dk] of Object.entries(known.starts || {})) next.starts[id] = min(kept.starts[id], dk)
  if (JSON.stringify(next) === JSON.stringify(kept)) return kept
  try { store()?.setItem(key(userId), JSON.stringify(next)) } catch { /* nothing kept: the start is worked out as before */ }
  return next
}
