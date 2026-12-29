// The title of a page someone is keeping a link to (Bloom Scroll, phase 47).
//
// Who is asked: in the iPhone app, the phone asks the site itself, once, and
// nobody else: no server of ours and no preview service. On the web there is
// no lookup at all (a browser does not allow one), and the title is typed.
//
// What is sent: one GET to the address (without its "#" part), over https, with the phone's own
// network stack (CapacitorHttp, called directly: fetch is not patched). No
// header is added here: no cookie, no referrer, no browser name.
//
// What is kept from the answer: the title, as text. The page is parsed with
// DOMParser, which runs nothing and loads nothing; the rest is dropped.
//
// Nothing here writes an address, a title or any words to the console.
import { CapacitorHttp } from '@capacitor/core'
import { isNative } from './native'

export const TITLE_MAX = 300
export const GIVE_UP_MS = 8000
const HOPS = 3

const tidy = s => String(s ?? '').replace(/\s+/g, ' ').trim()

// Titles of a page that stands in front of the one asked for (a check, a
// refusal, a sign-in): no title, and nothing is done to get past it.
// The whole title is matched, never a word in it: the phrase alone, or with
// a separator and a site's name before or after it ("log in | site"). A
// title that only has such a word in it is a real one and is kept; so is
// any title in doubt, since the person sees it and can change it.
const PHRASES = [
  'just a moment', 'one moment(?:,? please)?', 'attention required', 'access denied',
  '(?:401|403)(?: (?:forbidden|unauthori[sz]ed|access denied))?', 'forbidden', 'unauthori[sz]ed',
  'are you a (?:robot|human)', 'verify(?:ing)? (?:that )?you are (?:a )?human', 'robot check', 'captcha',
  '(?:security|human) (?:check|verification)', 'checking your browser',
  '(?:please )?(?:log|sign) ?in(?: required| to continue)?',
  '(?:error )?404(?: error| not found| page not found)?', '(?:page )?not found', 'error',
  'redirecting', '(?:please )?enable javascript',
]
const BLOCKED = new RegExp(`^(?:${PHRASES.join('|')})[.!?…]*$`, 'i')
const SEP = /\s+[|·–—-]\s+|:\s+/g
// a site's name is a few words, not a sentence
const few = s => s.trim().split(/\s+/).length <= 4
export function notThePage(title) {
  const t = tidy(title)
  if (BLOCKED.test(t)) return true
  const seps = [...t.matchAll(SEP)]
  if (!seps.length) return false
  const first = seps[0]
  const last = seps[seps.length - 1]
  const head = t.slice(0, first.index).trim()
  const rest = t.slice(first.index + first[0].length).trim()
  if (BLOCKED.test(head) && few(rest)) return true
  const lead = t.slice(0, last.index).trim()
  const end = t.slice(last.index + last[0].length).trim()
  if (BLOCKED.test(end) && few(lead)) return true
  // "sign in to site · site"
  const to = head.match(/^(?:please )?(?:log|sign) ?in to (.+)$/i)
  return !!to && to[1].trim().toLowerCase() === rest.toLowerCase()
}

// What is asked for: the address without its "#" part. That part never goes
// to a site, and the iPhone would send it as "%23", a page that is not there.
const asked = url => String(url).split('#')[0]

/* The title in a page's html, or null.
   og:title, then twitter:title, then <title>: the first that says something.
   Text only: whatever is in it is characters, never markup. Spaces joined,
   trimmed, at most 300 characters. " | site" or " - site" comes off the end
   only when it is the page's own og:site_name. */
export function titleFromHtml(html) {
  if (typeof html !== 'string' || !html.trim() || typeof DOMParser === 'undefined') return null
  let doc
  try { doc = new DOMParser().parseFromString(html, 'text/html') } catch { return null }
  if (!doc) return null
  const meta = names => {
    for (const el of doc.querySelectorAll('meta')) {
      const key = (el.getAttribute('property') || el.getAttribute('name') || '').toLowerCase()
      if (names.includes(key)) { const v = tidy(el.getAttribute('content')); if (v) return v }
    }
    return ''
  }
  let title = meta(['og:title']) || meta(['twitter:title']) || tidy(doc.querySelector('head title, title')?.textContent)
  if (!title) return null
  const site = meta(['og:site_name'])
  if (site) {
    for (const sep of [' | ', ' - ']) {
      const end = sep + site
      if (title.length > end.length && title.toLowerCase().endsWith(end.toLowerCase())) { title = tidy(title.slice(0, -end.length)); break }
    }
  }
  if (!title || notThePage(title)) return null
  return title.slice(0, TITLE_MAX).trim() || null
}

/* May this address be asked? https only, and never this phone or the
   network it is on: not localhost, not a ".local" name, not a bare IP
   address. */
export function askable(url) {
  let u
  try { u = new URL(String(url || '')) } catch { return false }
  if (u.protocol !== 'https:') return false
  if (u.username || u.password) return false
  const host = u.hostname.toLowerCase().replace(/\.$/, '')
  if (!host.includes('.')) return false
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.lan')) return false
  if (/^\d+(\.\d+){3}$/.test(host) || /^\[|:/.test(host) || /^(0x[0-9a-f]+|\d+)$/i.test(host)) return false
  return true
}

const header = (headers, name) => {
  for (const [k, v] of Object.entries(headers || {})) if (k.toLowerCase() === name) return String(v || '')
  return ''
}
// the phone's own request: no header of ours, redirects left to this file
// (webFetchExtra is read only where the plugin runs in a browser, which is a
// developer's stand-in for the phone: no referrer and no cookies there too)
const nativeGet = url => CapacitorHttp.get({ url, responseType: 'text', connectTimeout: GIVE_UP_MS, readTimeout: GIVE_UP_MS, disableRedirects: true, webFetchExtra: { referrerPolicy: 'no-referrer', credentials: 'omit' } })

/* Ask the site for its page and read the title. -> the title, or null (not
   asked, no answer, not html, not 200, no title, took too long).
   A redirect is followed here, a few times at most, and only to an address
   that may itself be asked.
     native   is this the iPhone app (default: asked)
     get      url => Promise<{ status, headers, data }> (a stand-in, for tests)
     ms       give up after this long */
export async function findTitle(url, { native = isNative(), get = nativeGet, ms = GIVE_UP_MS } = {}) {
  if (!native || !askable(url)) return null
  let timer
  const gaveUp = new Promise(resolve => { timer = setTimeout(() => resolve(null), ms) })
  const ask = async () => {
    let at = asked(url)
    for (let hop = 0; hop <= HOPS; hop++) {
      const res = await get(at)
      const status = Number(res?.status)
      if (status >= 300 && status < 400) {
        const to = header(res.headers, 'location')
        if (!to) return null
        try { at = asked(new URL(to, at).toString()) } catch { return null }
        if (!askable(at)) return null
        continue
      }
      if (status !== 200 || typeof res.data !== 'string') return null
      const type = header(res.headers, 'content-type').toLowerCase()
      if (type && !type.includes('html')) return null
      return titleFromHtml(res.data)
    }
    return null
  }
  try { return await Promise.race([ask().catch(() => null), gaveUp]) } finally { clearTimeout(timer) }
}

/* One asker for a screen: each address is asked once, however often the
   field is left or pasted into. -> url => Promise<title | null> */
export function titleAsker(options) {
  const asked = new Map()
  return url => {
    if (!asked.has(url)) asked.set(url, findTitle(url, options))
    return asked.get(url)
  }
}
