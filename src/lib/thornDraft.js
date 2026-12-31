/* A thorn that is being written (phase 52b), kept on this device as it is
   typed, so that closing, going back, a reload or a crash loses nothing.

   It has a place of its own, never the page's (bloom.lineDraft.<uid>): the
   page's words and a thorn's are never mixed, and never in both.
     bloom.thornDraft.<uid>        the one being written
     bloom.thornDraft.<uid>.<id>   one already kept, being looked at again
                                   or edited

   What it holds: the thorn's own fields under the columns' names (thought,
   situation, feelings, true_before, facts_for, facts_other, habits, fairer,
   fairer_true, true_after, need_id, custom, and for one already kept its
   id, date_key, slot, rose_id, belief_id, looked_at, created_at), and:
     step      the step it was left on (1 to 5)
     question  which way the third step's question is asked
     rose      "keep it as a rose" is on
     at        when it was begun (its day and part of the day come from this)

   These are the most private words in the app: never log one. */

export const THORN_DRAFT_PREFIX = 'bloom.thornDraft.'
export const thornDraftKey = (userId, id = null) => `${THORN_DRAFT_PREFIX}${userId || 'anon'}${id ? `.${id}` : ''}`

const store = () => { try { return globalThis.localStorage || null } catch { return null } }

export function readThornDraft(userId, id = null) {
  try {
    const d = JSON.parse(store()?.getItem(thornDraftKey(userId, id)) || 'null')
    return d && typeof d === 'object' && !Array.isArray(d) ? d : null
  } catch { return null }
}

// whether anything in it is the person's (an untouched one is not kept)
export function thornDraftHasWords(d) {
  if (!d) return false
  const any = v => typeof v === 'string' && !!v.trim()
  const list = v => Array.isArray(v) && v.length > 0
  return any(d.thought) || any(d.situation) || any(d.fairer) || list(d.feelings) || list(d.habits)
    || (d.facts_for || []).some(f => any(f?.text)) || (d.facts_other || []).some(f => any(f?.text))
    || d.true_before != null || d.fairer_true != null || d.true_after != null
}

// draft: null takes it away. -> true once it is on the device (or gone)
export function writeThornDraft(userId, draft, id = null) {
  try {
    const s = store()
    if (!s) return false
    if (!draft || !thornDraftHasWords(draft)) s.removeItem(thornDraftKey(userId, id))
    else s.setItem(thornDraftKey(userId, id), JSON.stringify({ ...draft, at: draft.at || new Date().toISOString() }))
    return true
  } catch { return false }
}
