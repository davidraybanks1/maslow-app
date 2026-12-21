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

// Where the four places live. A tab owns its paths and anything under them
// (/mandala/movement is the mandala's).
export const BLOOM_TABS = [
  { key: 'today', label: 'today', to: '/today', match: ['/today'] },
  { key: 'threads', label: 'threads', to: '/threads', match: ['/threads', '/scroll', '/log', '/drafts'] },
  { key: 'mandala', label: 'mandala', to: '/mandala', match: ['/mandala', '/canvas', '/practices', '/rewrite'] },
  { key: 'data', label: 'data', to: '/data', match: ['/data'] },
]

export function bloomTabFor(pathname) {
  return BLOOM_TABS.find(t => t.match.some(m => pathname === m || pathname.startsWith(`${m}/`)))?.key || null
}

// The screens already rebuilt as The Bloom Scroll: they carry their own frame
// on a desktop (the old desk strip steps aside) and the bloom ground behind.
const BLOOM_SCREENS = ['/today', '/threads', '/scroll', '/capture', '/mandala', '/rewrite', '/data']
export function isBloomPath(pathname) {
  return BLOOM_SCREENS.some(m => pathname === m || pathname.startsWith(`${m}/`))
}

// "oct 3" for a date key ("2026-10-03") or a timestamp, lowercase like the rest.
export function shortDate(value) {
  if (!value) return ''
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toLowerCase()
}
