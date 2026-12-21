// Capture and write (Bloom Scroll, phase 3): what each kind of capture saves
// as a journal row. Pure, so every payload can be tested.
//
//   entry       a free write: the words (kind stays null, as for every older entry)
//   photo       a photo or a screenshot, with optional words   kind 'photo', image_url
//               (older rows may say 'screenshot': read as a photo, never written)
//   link        an address, the person's own line, and an optional preview
//               image they chose. The app never fetches the page or keeps
//               anything from it.                      kind 'link', link_url, link_title, image_url
//   quote       the words, and an optional source line kind 'quote', entry, link_title (the source)
//
// Tags at save time: lens (calm | confident | curious), need, and inspo:
// on today (on_today) or with a need (inspo_need). The new columns are only written when used, so a plain free
// write still saves before migration 20261218000001 has been run.
// Words (an entry or a quote) may carry their background (tileBg, a palette
// key: tile_bg, migration 20261220000001), written only when it isn't the
// tile's own, so unstyled words save exactly as before. Their marks (marks,
// made on the words as typed) go only when there are some that fit.

import { cleanOverlay } from './overlay'
import { storedBg, marksForTrimmed, validMarks } from './wordsStyle'

export const CAPTURE_KINDS = ['entry', 'photo', 'link', 'quote']
// an older draft's screenshot is a photo now
const kindOf = k => (k === 'screenshot' ? 'photo' : CAPTURE_KINDS.includes(k) ? k : 'entry')
const LENS_KEYS = ['calm', 'confident', 'curious']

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
    const line = clean(draft.linkTitle, 300)
    if (line) row.link_title = line
    if (draft.imageUrl) row.image_url = draft.imageUrl
  } else if (kind === 'quote') {
    row.kind = 'quote'
    const source = clean(draft.source, 300)
    if (source) row.link_title = source
  } else {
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
  if (draft.needId) row.need_id = draft.needId
  if (LENS_KEYS.includes(draft.lens)) row.lens = draft.lens
  inspoTo(row, draft)
  return row
}

// Inspo (phase 15d): on today (on_today), or with a need (inspo_need, one of
// the person's mandala needs). Never both; "with a need" needs its need
// chosen before the thing can be kept (inspoMissing).
function inspoTo(row, { onToday, inspoWhere, inspoNeed } = {}) {
  if (onToday && inspoWhere !== 'need') row.on_today = true
  else if (inspoWhere === 'need' && inspoNeed) row.inspo_need = inspoNeed
}
export function inspoMissing(tags = {}) {
  return tags.inspoWhere === 'need' && !tags.inspoNeed
}

// A sound (phase 14): its stored clip (path, length, waveform) and the
// person's own optional line (120 characters), tagged like everything else.
// Its background defaults to ink and is written only when it isn't.
// -> the journal row, or null without a clip.
export const SOUND_LINE_MAX = 120
export function soundPayload({ audioPath, ms, peaks, line = '', tileBg, lens, needId, onToday, inspoWhere, inspoNeed } = {}) {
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
  if (needId) row.need_id = needId
  if (LENS_KEYS.includes(lens)) row.lens = lens
  inspoTo(row, { onToday, inspoWhere, inspoNeed })
  return row
}

// A picture's side in pixels: a whole number above 0.
const pixels = n => Number.isInteger(n) && n > 0 && n < 100000

// A draft with nothing in it.
export function emptyDraft() {
  return { kind: 'entry', text: '', lens: null, needId: null, onToday: false, inspoWhere: null, inspoNeed: null, imageUrl: null, imageW: null, imageH: null, linkUrl: '', linkTitle: '', source: '', overlay: null }
}

// Read back a saved draft, keeping only what a draft may hold.
export function restoreDraft(raw) {
  const base = emptyDraft()
  if (!raw || typeof raw !== 'object') return base
  return {
    kind: kindOf(raw.kind),
    text: typeof raw.text === 'string' ? raw.text : '',
    lens: LENS_KEYS.includes(raw.lens) ? raw.lens : null,
    needId: typeof raw.needId === 'string' ? raw.needId : null,
    onToday: !!raw.onToday,
    inspoWhere: raw.inspoWhere === 'today' || raw.inspoWhere === 'need' ? raw.inspoWhere : null,
    inspoNeed: typeof raw.inspoNeed === 'string' ? raw.inspoNeed : null,
    imageUrl: typeof raw.imageUrl === 'string' ? raw.imageUrl : null,
    imageW: typeof raw.imageUrl === 'string' && pixels(raw.imageW) ? raw.imageW : null,
    imageH: typeof raw.imageUrl === 'string' && pixels(raw.imageH) ? raw.imageH : null,
    linkUrl: typeof raw.linkUrl === 'string' ? raw.linkUrl : '',
    linkTitle: typeof raw.linkTitle === 'string' ? raw.linkTitle : '',
    source: typeof raw.source === 'string' ? raw.source : '',
    overlay: cleanOverlay(raw.overlay),
  }
}

// Is a draft worth keeping on close?
export function draftIsEmpty(d) {
  return !d || (!clean(d.text, 1) && !d.imageUrl && !clean(d.linkUrl, 1) && !clean(d.linkTitle, 1) && !clean(d.source, 1))
}
