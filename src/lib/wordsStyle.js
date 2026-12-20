// Words, styled by the person (Bloom Scroll, phase 13): the background a words
// tile sits on (journal.tile_bg and note_deck.tile_bg, a palette key). null is
// the tile as it always was: an entry on white, a quote on ink, a note on the
// field its id picks. Text turns white on green and ink by itself; there is no
// free text colour, and no red background (red is only what the person marks).

export const PALETTE = [
  { key: 'white', hex: '#FFFFFF' },
  { key: 'pink', hex: '#F4C4D0' },
  { key: 'blue', hex: '#B4D0EA' },
  { key: 'gold', hex: '#F2AE1A' },
  { key: 'sage', hex: '#A8BFA0' },
  { key: 'green', hex: '#1E3B2E' },
  { key: 'ink', hex: '#0C0C10' },
]
export const BG_KEYS = PALETTE.map(p => p.key)
export const isBg = key => BG_KEYS.includes(key)
// white words on these
export const onDark = key => key === 'green' || key === 'ink'

// The background a words tile has when none is chosen: 'quote' or anything else.
export function defaultBg(kind) {
  return kind === 'quote' ? 'ink' : 'white'
}
// What to store for a chosen background: null when it is the tile's own
// (nothing new is written for words left as they were).
export function storedBg(kind, key) {
  return isBg(key) && key !== defaultBg(kind) ? key : null
}
// The background a row shows.
export function shownBg(kind, tileBg) {
  return isBg(tileBg) ? tileBg : defaultBg(kind)
}

// The last background chosen for words on this device (none: white).
const LAST_BG = 'bloom_words_bg'
export function lastBg() {
  try {
    const k = localStorage.getItem(LAST_BG)
    return isBg(k) ? k : null
  } catch { return null }
}
export function rememberBg(key) {
  try { if (isBg(key)) localStorage.setItem(LAST_BG, key) } catch { /* storage unavailable */ }
}
