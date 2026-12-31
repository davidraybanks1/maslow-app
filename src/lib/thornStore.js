/* Thorns and beliefs, kept and loaded (phase 52a). What a row is lives in
   lib/thorns.js; this is only where it goes.

   Every write goes through the outbox: it is on the phone first and sent
   when it can be, the whole row each time, under an id the phone made.

   Every load is asked for with `on` (thornsOn(state)): for an account that
   does not have thorns switched on nothing here makes a request, and the
   answer is an empty list.

   Never log a thorn's or a belief's words: counts and codes only. */
import { supabase } from './supabase'
import { newId } from './outbox'
import { outbox, notKept, readKeptThorns, dropKeptThorn } from './sync'
import { thornRow, beliefRow, readThorn, readBelief, overlayPuts, newestFirst } from './thorns'

const TABLE = { thorn: 'thorns', belief: 'beliefs' }
const READ = { thorn: readThorn, belief: readBelief }

/* What a load brought, with what this phone holds laid over it: what was
   sent since the load began and what still waits, then what the server
   would not take, each of those marked with the code it was refused with
   (refused), so the screen can say so where the thorn is. Newest first. */
function laidOver(name, rows, userId, began) {
  let out = overlayPuts(rows, outbox.ops(userId, began), name)
  const kept = readKeptThorns(userId)[name]
  for (const [id, k] of Object.entries(kept)) {
    if (!k?.row) continue
    const row = { ...k.row, refused: k.code || 'refused' }
    out = out.some(r => r.id === id) ? out.map(r => (r.id === id ? { ...r, ...row } : r)) : [...out, row]
  }
  return newestFirst(out.map(READ[name]).filter(Boolean))
}

/* -> { data, error }. With no answer from the server the list is what this
   phone holds (error says the rest did not come). */
async function load(name, userId, on) {
  if (!userId || on !== true) return { data: [], error: null }
  const began = Date.now()
  let rows = []
  let error = null
  try {
    const r = await supabase.from(TABLE[name]).select('*').eq('user_id', userId).order('created_at', { ascending: false })
    if (r.error) error = { code: r.error.code || '', message: 'not loaded' }
    else rows = r.data || []
  } catch { error = { code: '', message: 'not loaded' } }
  if (error) console.warn(`[${TABLE[name]}] not loaded`, error.code)
  return { data: laidOver(name, rows, userId, began), error }
}
export const loadThorns = (userId, on) => load('thorn', userId, on)
export const loadBeliefs = (userId, on) => load('belief', userId, on)
// what this phone holds, at once, before a load has come back
export const waitingThorns = userId => (userId ? laidOver('thorn', [], userId, 0) : [])
export const waitingBeliefs = userId => (userId ? laidOver('belief', [], userId, 0) : [])
// rows a screen already has, with what this phone holds laid over them
// again (after something was kept or taken away here): no request
const again = name => (rows, userId) => (userId ? laidOver(name, (rows || []).map(({ refused: _was, ...r }) => r), userId, 0) : [])
export const layThorns = again('thorn')
export const layBeliefs = again('belief')
// said to the screens whenever what this phone holds has changed
const changed = name => { try { globalThis.window?.dispatchEvent(new CustomEvent('maslow:thorns', { detail: { name } })) } catch { /* no window */ } }

/* Keep a thorn: a new one (no id yet) or one changed. fields: what the
   screens hold. -> { data: the row as kept, error }: error when there is
   no thought, or when the phone would not keep it. */
function put(name, make, userId, fields) {
  const row = make(userId, { ...fields, id: fields?.id || newId() }, { makeId: newId })
  if (!row) return { data: null, error: { code: 'empty', message: 'nothing to keep.' } }
  if (!outbox.add({ kind: `${name}.put`, id: row.id, row }, userId)) return { data: null, error: notKept() }
  // one the server refused before is being tried again with this
  dropKeptThorn(userId, name, row.id)
  changed(name)
  return { data: READ[name](row), error: null }
}
function remove(name, userId, id) {
  if (!userId || !id) return { error: { code: 'empty', message: 'nothing to take away.' } }
  if (!outbox.add({ kind: `${name}.remove`, id }, userId)) return { error: notKept() }
  dropKeptThorn(userId, name, id)
  changed(name)
  return { error: null }
}
export const saveThorn = (userId, fields) => put('thorn', thornRow, userId, fields)
// (its rose stays where it is)
export const removeThorn = (userId, id) => remove('thorn', userId, id)
export const saveBelief = (userId, fields) => put('belief', beliefRow, userId, fields)
// (deletes no thorn: those under it are simply under none)
export const removeBelief = (userId, id) => remove('belief', userId, id)
