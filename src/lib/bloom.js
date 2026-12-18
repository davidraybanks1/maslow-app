// The Bloom Scroll: small shared facts the bloom screens agree on.

// The three lenses a captured thing can be seen through, with their glyphs.
export const LENSES = [
  { key: 'calm', glyph: '○' },
  { key: 'confident', glyph: '△' },
  { key: 'curious', glyph: '□' },
]
export const LENS_GLYPH = Object.fromEntries(LENSES.map(l => [l.key, l.glyph]))

export function lensGlyph(lens) {
  return LENS_GLYPH[lens] || ''
}

// Where the four places live. Scroll and mandala still open the current drafts
// and needs screens until their own bloom screens are built (phases 2 and 4).
export const BLOOM_TABS = [
  { key: 'today', label: 'today', to: '/today', match: ['/today'] },
  { key: 'scroll', label: 'scroll', to: '/log', match: ['/log', '/drafts'] },
  { key: 'mandala', label: 'mandala', to: '/canvas', match: ['/canvas', '/practices'] },
  { key: 'data', label: 'data', to: '/data', match: ['/data'] },
]

export function bloomTabFor(pathname) {
  return BLOOM_TABS.find(t => t.match.includes(pathname))?.key || null
}

// "oct 3" for a date key ("2026-10-03") or a timestamp, lowercase like the rest.
export function shortDate(value) {
  if (!value) return ''
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toLowerCase()
}
