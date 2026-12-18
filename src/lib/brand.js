// The product's name, for every place a person reads it. Code, CSS tokens
// (--loam-*), storage keys (loam_*) and file names keep the old name on purpose.
export const APP_NAME = 'The Bloom Scroll'

// The wordmark, lowercase like the rest of the type, split for where it has to
// fit: one line where there is room, two on a phone-width cover, three in a
// narrow strip. The last line carries the gold full stop.
const WORDS = ['the', 'bloom', 'scroll']
export function wordmarkLines(lines = 2) {
  if (lines === 1) return [WORDS.join(' ')]
  if (lines === 3) return [...WORDS]
  return [`${WORDS[0]} ${WORDS[1]}`, WORDS[2]]
}
