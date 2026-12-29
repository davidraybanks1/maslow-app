// Capture and write (Bloom Scroll, phase 3): what each kind of capture saves
// as a journal row. Pure, so every payload can be tested.
//
//   entry       words of the person's own                kind 'entry' (phase 22;
//               earlier captured words, and every plain written line, have
//               kind null: isBloom in threads.js)
//   photo       a photo or a screenshot, with optional words   kind 'photo', image_url
//               (older rows may say 'screenshot': read as a photo, never written)
//   link        an address, its title, words from the page the person chose
//               to keep, and words of their own (phase 47). On the iPhone
//               the phone itself looks up the title (lib/linkTitle.js);
//               nothing else comes from the page. A link from before then
//               has the person's own line as its title and maybe a picture
//               they chose: both stay as they are.
//                                                      kind 'link', link_url, link_title, quoted_text, entry (, image_url)
//   quote       the words, and an optional source line kind 'quote', entry, link_title (the source)
//
// Tags at save time, each on its own: on today (on_today), a need (need_id)
// and the person's own tag (custom: its label, phase 23). A thing can carry
// all three. (inspo_need, phase 15d, is retired: never written or read.)
// Words (an entry or a quote) may carry their background (tileBg, a palette
// key: tile_bg, migration 20261220000001), written only when it isn't the
// tile's own, so unstyled words save exactly as before. Their marks (marks,
// made on the words as typed) go only when there are some that fit.

import { cleanOverlay } from './overlay'
import { storedBg, marksForTrimmed, validMarks } from './wordsStyle'

export const CAPTURE_KINDS = ['entry', 'photo', 'link', 'quote']
// an older draft's screenshot is a photo now
const kindOf = k => (k === 'screenshot' ? 'photo' : CAPTURE_KINDS.includes(k) ? k : 'entry')

const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

// A link address as typed, made into a full URL, or null when it isn't one.
export function normalizeUrl(raw) {
  const t = clean(raw, 2048)
  if (!t || /\s/.test(t)) return null
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : `https://${t}`
  try {
    const u = new URL(withScheme)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    if (!u.hostname.includes('.')) return null
    return u.toString()
  } catch { return null }
}

// The site a link is on, said short: its host without "www.". Worked out
// from the address every time, never stored. '' when there is no address.
export function siteName(url) {
  const full = normalizeUrl(url)
  if (!full) return ''
  try { return new URL(full).hostname.replace(/^www\./i, '').toLowerCase() } catch { return '' }
}
// The address said short, for one small line: no scheme, no "www.", no
// trailing slash.
export function shortAddress(url) {
  const full = normalizeUrl(url)
  if (!full) return ''
  return full.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '')
}

// The web address in some text (what "paste" was given): the text itself
// when it is one, else the first address inside it. null when there is none.
// The whole of it an address: kept exactly as it is, whatever it ends in.
// Inside a sentence, what the sentence put around it comes off; a closing
// bracket only when its opening one is not in the address.
const NAKED = /^([a-z0-9-]+\.)+[a-z]{2,}(:\d+)?([/?#]\S*)?$/i
const OPENS = { ')': '(', ']': '[', '}': '{' }
const count = (s, ch) => s.split(ch).length - 1
function strip(word) {
  let s = word.replace(/^[<([{"'“‘«]+/, '')
  for (;;) {
    const last = s.slice(-1)
    if (last && '>"\'”’».,;:!?'.includes(last)) s = s.slice(0, -1)
    else if (OPENS[last] && count(s, OPENS[last]) < count(s, last)) s = s.slice(0, -1)
    else return s
  }
}
export function addressIn(text) {
  const t = typeof text === 'string' ? text.trim() : ''
  if (!t) return null
  if (/^https?:\/\/\S+$/i.test(t) || (NAKED.test(t) && !t.includes('@'))) { const u = normalizeUrl(t); if (u) return u }
  const full = t.match(/https?:\/\/[^\s<>"]+/i)
  if (full) { const u = normalizeUrl(strip(full[0])); if (u) return u }
  for (const word of t.split(/\s+/)) {
    const w = strip(word)
    if (NAKED.test(w) && !w.includes('@')) { const u = normalizeUrl(w); if (u) return u }
  }
  return null
}

// Words kept from a page: trimmed, at most 2000 characters, and without the
// quote marks someone pasted around the whole of them (the app draws its own).
export const QUOTED_MAX = 2000
const PAIRS = [['"', '"'], ['“', '”'], ['‘', '’'], ["'", "'"], ['«', '»'], ['„', '“']]
export function cleanQuoted(raw) {
  let t = typeof raw === 'string' ? raw.trim() : ''
  for (const [a, b] of PAIRS) {
    if (t.length >= 2 && t.startsWith(a) && t.endsWith(b) && !t.slice(1, -1).includes(a) && !t.slice(1, -1).includes(b)) { t = t.slice(1, -1).trim(); break }
  }
  return t.slice(0, QUOTED_MAX).trim()
}

// Is there enough to save? (The save button waits for this.)
export function canSave(draft) {
  const kind = kindOf(draft?.kind)
  if (kind === 'photo') return !!draft.imageUrl
  if (kind === 'link') return !!normalizeUrl(draft.linkUrl)
  return !!clean(draft?.text, 20000)
}

// The journal row a capture saves as (without user_id / date_key / slot, which
// the store adds), or null when there is nothing to save.
export function capturePayload(draft, { moodBand = null, moodFeeling = null } = {}) {
  if (!canSave(draft)) return null
  const kind = kindOf(draft.kind)
  const text = clean(draft.text, 20000)
  const row = { entry: text }
  if (kind === 'photo') {
    row.kind = 'photo'
    row.image_url = draft.imageUrl
    // its own size, so the scroll keeps its proportions (none: measured later)
    if (pixels(draft.imageW) && pixels(draft.imageH)) { row.image_w = draft.imageW; row.image_h = draft.imageH }
    // text and marks on it, as data only (the picture itself is untouched)
    const overlay = cleanOverlay(draft.overlay)
    if (overlay) row.overlay = overlay
  } else if (kind === 'link') {
    row.kind = 'link'
    row.link_url = normalizeUrl(draft.linkUrl)
    const title = clean(draft.linkTitle, 300).replace(/\s+/g, ' ')
    if (title) row.link_title = title
    const words = cleanQuoted(draft.quotedText)
    if (words) row.quoted_text = words
    // (a picture is no longer offered; a draft from before that has one keeps it)
    if (draft.imageUrl) row.image_url = draft.imageUrl
  } else if (kind === 'quote') {
    row.kind = 'quote'
    const source = clean(draft.source, 300)
    if (source) row.link_title = source
  } else {
    row.kind = 'entry' // a bloom of words, told apart from a plain written line
    // a free write keeps the mood of the moment, as the old composer did
    if (moodBand) row.mood_band = moodBand
    if (moodBand && moodFeeling) row.mood_feeling = moodFeeling
  }
  if (kind === 'entry' || kind === 'quote') {
    const bg = storedBg(kind, draft.tileBg)
    if (bg) row.tile_bg = bg
    const marks = validMarks(text, marksForTrimmed(draft.text, draft.marks))
    if (marks.length) row.marks = marks
  }
  tagsTo(row, draft)
  return row
}

// The tags, independent: on today, a need, and the person's own tag (its
// label as chosen from their tags, written as it is).
function tagsTo(row, { onToday, needId, custom, anchor } = {}) {
  if (onToday) row.on_today = true
  if (needId) row.need_id = needId
  if (typeof custom === 'string' && custom.trim()) row.custom = custom
  if (anchor) row.anchor = true // written only when set (migration 20261223000001)
}
// A sound (phase 14): its stored clip (path, length, waveform) and the
// person's own optional line (120 characters), tagged like everything else.
// Its background defaults to ink and is written only when it isn't.
// -> the journal row, or null without a clip.
export const SOUND_LINE_MAX = 120
export function soundPayload({ audioPath, ms, peaks, line = '', tileBg, needId, onToday, custom, anchor } = {}) {
  if (!audioPath || !(ms > 0)) return null
  const row = {
    kind: 'sound',
    entry: clean(line, SOUND_LINE_MAX),
    audio_path: audioPath,
    audio_ms: Math.min(30000, Math.round(ms)),
    audio_peaks: (Array.isArray(peaks) ? peaks : []).map(x => Math.max(0, Math.min(100, Math.round(Number(x) || 0)))),
  }
  const bg = storedBg('sound', tileBg)
  if (bg) row.tile_bg = bg
  tagsTo(row, { onToday, needId, custom, anchor })
  return row
}

// A picture's side in pixels: a whole number above 0.
const pixels = n => Number.isInteger(n) && n > 0 && n < 100000

// A draft with nothing in it.
export function emptyDraft() {
  return { kind: 'entry', text: '', needId: null, onToday: false, anchor: false, custom: null, imageUrl: null, imageW: null, imageH: null, linkUrl: '', linkTitle: '', source: '', overlay: null, quotedText: '', linkSet: false, linkTitleFound: '' }
}

// Read back a saved draft, keeping only what a draft may hold (keys it no
// longer holds, from older saved drafts, are left behind). An older draft's
// "inspo with a need" (inspoNeed) becomes its need when it has none, so
// nothing the person chose is lost.
export function restoreDraft(raw) {
  const base = emptyDraft()
  if (!raw || typeof raw !== 'object') return base
  return {
    kind: kindOf(raw.kind),
    text: typeof raw.text === 'string' ? raw.text : '',
    needId: typeof raw.needId === 'string' ? raw.needId : typeof raw.inspoNeed === 'string' ? raw.inspoNeed : null,
    onToday: !!raw.onToday,
    anchor: !!raw.anchor,
    custom: typeof raw.custom === 'string' && raw.custom.trim() ? raw.custom : null,
    imageUrl: typeof raw.imageUrl === 'string' ? raw.imageUrl : null,
    imageW: typeof raw.imageUrl === 'string' && pixels(raw.imageW) ? raw.imageW : null,
    imageH: typeof raw.imageUrl === 'string' && pixels(raw.imageH) ? raw.imageH : null,
    linkUrl: typeof raw.linkUrl === 'string' ? raw.linkUrl : '',
    linkTitle: typeof raw.linkTitle === 'string' ? raw.linkTitle : '',
    source: typeof raw.source === 'string' ? raw.source : '',
    overlay: cleanOverlay(raw.overlay),
    // a link (phase 47): words from the page, whether its address has been
    // settled (the rest of the form is showing), and the title the phone
    // found for it, so a title the person typed is told from one it found
    quotedText: typeof raw.quotedText === 'string' ? raw.quotedText : '',
    linkSet: !!raw.linkSet && !!normalizeUrl(raw.linkUrl),
    linkTitleFound: typeof raw.linkTitleFound === 'string' ? raw.linkTitleFound : '',
  }
}

// Is a draft worth keeping on close?
export function draftIsEmpty(d) {
  return !d || (!clean(d.text, 1) && !d.imageUrl && !clean(d.linkUrl, 1) && !clean(d.linkTitle, 1) && !clean(d.source, 1) && !clean(d.quotedText, 1))
}
