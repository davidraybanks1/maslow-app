import { readLineDraft, writeLineDraft } from './dayLines'
import { asideKey, readSetAside } from './sync'

/* The old desktop writing page kept its draft on the device under one key,
   for whoever was signed in: { text, needId, custom, image }. That page is
   gone on a desktop (phase 49): the page on the right is the phone's writer,
   with the phone's draft. Nothing typed on the old page may be lost, so the
   first time the new page opens:

   - the new draft is empty: the old words become it, with their need and
     their tag;
   - the new draft has words: the old words are put with "not saved" (the
     list the quiet bar shows, lib/sync), for the person to see and take;
   - a picture was on the old draft: a line cannot carry one, so it is named
     in "not saved" (its file name), whichever way the words went.

   The old key is cleared only once its words are safely somewhere else; if
   the device will not keep them, it stays and this runs again next time.
   Nothing here is sent anywhere, and nothing is logged.

   -> null (nothing was there) | { words: 'draft' | 'aside' | null, picture: name | null } */
export const OLD_PAGE_DRAFT_KEY = 'loam_write_draft'

const fileName = image => {
  if (typeof image !== 'string' || !image.trim()) return null
  const path = image.split(/[?#]/)[0]
  return path.slice(path.lastIndexOf('/') + 1) || 'a picture'
}

function setAside(userId, text) {
  const list = [...readSetAside(userId), { text, at: new Date().toISOString() }]
  globalThis.localStorage.setItem(asideKey(userId), JSON.stringify(list))
  // (read back: the device may have refused it)
  return readSetAside(userId).length === list.length
}

export function moveOldPageDraft(userId) {
  if (!userId) return null
  let raw = null
  try { raw = globalThis.localStorage?.getItem(OLD_PAGE_DRAFT_KEY) || null } catch { return null }
  if (!raw) return null
  let old = null
  try { old = JSON.parse(raw) } catch { old = null }
  const clear = () => { try { globalThis.localStorage.removeItem(OLD_PAGE_DRAFT_KEY) } catch { /* it stays */ } }
  const text = old && typeof old.text === 'string' ? old.text : ''
  if (!text.trim()) { clear(); return null }

  const picture = fileName(old.image)
  let words = null
  let asides = 0
  try {
    if (!readLineDraft(userId)) {
      writeLineDraft(userId, {
        text,
        needId: typeof old.needId === 'string' ? old.needId : null,
        custom: typeof old.custom === 'string' ? old.custom : null,
        at: new Date().toISOString(),
      })
      if (readLineDraft(userId)?.text === text) words = 'draft'
    }
    if (!words) {
      if (!setAside(userId, text)) return { words: null, picture }
      words = 'aside'
      asides += 1
    }
    if (picture && setAside(userId, `a picture was on your old page and could not come along: ${picture}`)) asides += 1
  } catch {
    // the device would not keep it: the old draft stays where it is
    return { words, picture }
  }
  clear()
  if (asides) {
    try { globalThis.window?.dispatchEvent(new CustomEvent('maslow:set-aside', { detail: { count: readSetAside(userId).length } })) } catch { /* no window */ }
  }
  return { words, picture }
}
