import { useCallback, useEffect, useRef, useState } from 'react'
import { addCapture } from '../../lib/store'
import { localDateKey } from '../../lib/anchors'
import { currentSlot } from '../../lib/slots'
import { partAt } from '../../lib/thorns'
import { saveThorn } from '../../lib/thornStore'
import { readThornDraft, writeThornDraft, thornDraftKey } from '../../lib/thornDraft'

/* A thorn as it is being written: what the screen holds, kept on the device
   at once with every change (lib/thornDraft), so leaving at any moment loses
   nothing.
     id     one already kept, being looked at again or edited (its draft is
            its own); null: the one being written
     seed   what to begin from when there is no draft (the kept thorn)
   -> [draft, set(patch | fn), clear()]
   Another window of the app that changes the same draft is followed, unless
   this one was typed in during the last few seconds. */
export function useThornDraft(userId, id = null, seed = null) {
  const [draft, put] = useState(() => readThornDraft(userId, id) || seed || {})
  const now = useRef(draft)
  const typedAt = useRef(0)
  const set = useCallback(patch => {
    const next = { ...now.current, ...(typeof patch === 'function' ? patch(now.current) : patch) }
    now.current = next
    typedAt.current = Date.now()
    put(next)
    writeThornDraft(userId, next, id)
  }, [userId, id])
  const clear = useCallback(() => {
    now.current = {}
    put({})
    writeThornDraft(userId, null, id)
  }, [userId, id])
  useEffect(() => {
    const onStorage = e => {
      if (e.key !== thornDraftKey(userId, id) || Date.now() - typedAt.current < 3000) return
      const d = readThornDraft(userId, id) || {}
      now.current = d
      put(d)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [userId, id])
  return [draft, set, clear]
}

/* Keep what is in a draft as a thorn (through the outbox, so it works with
   no signal).
     done   "done" was pressed: it has been looked at. With "keep it as a
            rose" on and fairer words there, a bloom is made of those words
            first (kind entry, a rose, the thorn's need), and the thorn names
            it. One that already has a rose keeps that one.
   -> { data: the thorn, rose: the bloom made | null, error } */
export async function keepThorn(userId, draft, { done = false } = {}) {
  const at = new Date()
  const began = draft.created_at || draft.at || at.toISOString()
  let roseId = draft.rose_id || null
  let rose = null
  const fairer = typeof draft.fairer === 'string' ? draft.fairer.trim() : ''
  if (done && draft.rose && !roseId && fairer) {
    const day = localDateKey(at)
    const made = await addCapture(userId, day, currentSlot(), { kind: 'entry', entry: fairer, anchor: true, need_id: draft.need_id || null, custom: draft.custom || null })
    if (made.error || !made.data) return { data: null, rose: null, error: made.error || { code: 'not_kept', message: 'not kept.' } }
    rose = made.data
    roseId = rose.id
    try { window.dispatchEvent(new CustomEvent('maslow:entry-added', { detail: { entry: rose, dateKey: day } })) } catch { /* no window */ }
  }
  const { data, error } = saveThorn(userId, {
    ...draft,
    date_key: draft.date_key || localDateKey(began),
    slot: draft.slot || partAt(began),
    rose_id: roseId,
    looked_at: done ? at.toISOString() : draft.looked_at || null,
    created_at: began,
  })
  return { data, rose, error }
}
