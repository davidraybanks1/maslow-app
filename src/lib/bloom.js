// The Bloom Scroll: small shared facts the bloom screens agree on.

// The places along the bar (after add). A tab owns its paths and anything
// under them. The mandala is not a place: it lives on "make it yours" (/you,
// from the profile menu), so /you, /mandala, /canvas, /practices and
// /rewrite have no tab.
export const BLOOM_TABS = [
  { key: 'today', label: 'today', to: '/today', match: ['/today'] },
  { key: 'threads', label: 'threads', to: '/threads', match: ['/threads', '/scroll', '/log', '/drafts'] },
  { key: 'data', label: 'data', to: '/data', match: ['/data'] },
]

export function bloomTabFor(pathname) {
  return BLOOM_TABS.find(t => t.match.some(m => pathname === m || pathname.startsWith(`${m}/`)))?.key || null
}

// The screens already rebuilt as The Bloom Scroll: they carry their own frame
// on a desktop (the old desk strip steps aside) and the bloom ground behind.
const BLOOM_SCREENS = ['/today', '/threads', '/scroll', '/capture', '/line', '/you', '/mandala', '/rewrite', '/data']
export function isBloomPath(pathname) {
  return BLOOM_SCREENS.some(m => pathname === m || pathname.startsWith(`${m}/`))
}

// Screens in the Bloom look that are NOT Bloom paths, because on a desktop
// they still live inside the old desk shell (isBloomPath decides that). On a
// phone they fill the screen, so the scroll container behind them, which is
// what shows behind the status bar, takes the bloom ground too.
const BLOOM_GROUND_PHONE_ONLY = ['/canvas', '/practices']
// Sign in and update your password (phase 53c): in the Bloom look with no
// sidebar and no desk shell, so the ground is behind them at every width.
const BLOOM_GROUND_ALWAYS = ['/signin', '/password']
// Whether the scroll container is painted with the bloom ground.
export function hasBloomGround(pathname, isDesktop) {
  if (isBloomPath(pathname) || BLOOM_GROUND_ALWAYS.includes(pathname)) return true
  return !isDesktop && BLOOM_GROUND_PHONE_ONLY.includes(pathname)
}

// "oct 3" for a date key ("2026-10-03") or a timestamp, lowercase like the rest.
export function shortDate(value) {
  if (!value) return ''
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toLowerCase()
}
