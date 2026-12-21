// Threads (phase 15): the pure parts of the threads screen, so they can be
// tested. Nothing here reads or writes the database.

// ── The mode ────────────────────────────────────────────────────────────────
// Two modes, named by a colour edge and one tab: full (everything, by mood,
// need and the person's own tags) and inspo (what they marked inspo, by the
// needs on their mandala). It opens on full; the last mode is remembered on
// this device; ?mode=inspo (Today's "more by need →") opens inspo.
export const MODES = ['full', 'inspo']
export const MODE_KEY = 'bloom.threads.mode'
export const MODE_COLOUR = { full: '#B4D0EA', inspo: '#F2AE1A' }

// The mode to open on: the address first, then the one remembered, else full.
export function openingMode(search = '', remembered = null) {
  let asked = null
  try { asked = new URLSearchParams(search).get('mode') } catch { /* no address */ }
  if (MODES.includes(asked)) return asked
  return MODES.includes(remembered) ? remembered : 'full'
}

export function rememberedMode(storage = globalThis.localStorage) {
  try { return storage?.getItem(MODE_KEY) || null } catch { return null }
}

export function rememberMode(mode, storage = globalThis.localStorage) {
  try { storage?.setItem(MODE_KEY, mode) } catch { /* the page works without it */ }
}
