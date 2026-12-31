/* The app's one outbox (phase 45): lib/outbox.js with the sending done by
   Supabase, started again when the app comes to the front or the phone says
   it is online, and announced to the screens.

   Never log or report what is in an op: it is journal text and moods. Kinds,
   counts and error codes only. */
import { supabase } from './supabase'
import { createOutbox, overlayRows, CLASH } from './outbox'
import { readLineDraft, writeLineDraft, additionDraftIds, addsDraftId } from './dayLines'

// what a write that cannot wait says when it cannot go
export const NEEDS_SIGNAL = 'this needs a signal. try again when you have one.'
export const needsSignal = () => ({ code: 'needs_signal', message: NEEDS_SIGNAL })
// the device would not take one more thing
export const notKept = () => ({ code: 'not_kept', message: 'this phone is full, so that was not kept.' })

/* What a screen says when a save did not go (phase 45b). own: the screen's
   own words for any other failure.
     - the phone would not keep it: that
     - the row is still waiting to be sent, or there was no connection for a
       save that cannot wait (a photo, a sound, a need, a practice, a tag, an
       edit, a delete, the account): "this needs a signal. try again when
       you have one."
   What the phone says about being online is used here for the words only. */
export function noSignal(error) {
  if (error?.code === 'needs_signal') return true
  if (/failed to fetch|load failed|networkerror|network request failed|network error/i.test(`${error?.message || ''}`)) return true
  return typeof navigator !== 'undefined' && navigator.onLine === false
}
export function failedWords(error, own) {
  if (error?.code === 'not_kept') return error.message
  return noSignal(error) ? NEEDS_SIGNAL : own
}
// a save made from the app's state (a need, a practice, a setting) did not
// go for want of a connection: the app says so once, in its notice
export function saidNoSignal(error) {
  if (noSignal(error)) announce('maslow:needs-signal', {})
}

// Whether a request failed because one of these columns isn't there yet.
export function missingColumn(error, names) {
  const text = `${error?.code || ''} ${error?.message || ''} ${error?.details || ''}`
  return /42703|PGRST204|column/i.test(text) && names.some(n => text.includes(n))
}

/* One request, as the outbox wants its answer. signal: the outbox's, which
   is aborted when it gives up on the send after 20 seconds, so that the
   request is stopped and cannot land later (phase 45c). */
async function ask(build, signal) {
  try {
    let q = build()
    if (signal && typeof q?.abortSignal === 'function') q = q.abortSignal(signal)
    const r = await q
    return { error: r?.error || null, status: r?.status || 0, data: r?.data ?? null }
  } catch {
    return { threw: true }
  }
}
/* An insert or the mood upsert counts as sent only with 200 or 201 (phase
   45c). The data client turns a 404 with an empty body into "no error,
   204", and such a 404 comes from something in between, not from the
   database: nothing was saved, so it waits. */
const made = r => (!r.threw && !r.error && r.status !== 200 && r.status !== 201 ? { threw: true } : r)
const clashed = r => r.error && String(r.error.code) === '23505' && `${r.error.message || ''} ${r.error.details || ''}`.includes(CLASH)

// The check another device already made for this practice on this day:
// { id } | { none: true } | { failed: true }
// (checkins_user_date_practice_key is unique on user_id, date_key,
// practice_id, and a trigger fills practice_id from the label when it is
// null: so by practice_id first, then by the label.)
async function findCheckin(row, signal) {
  const base = () => supabase.from('checkins').select('id').eq('user_id', row.user_id).eq('date_key', row.date_key)
  const ways = [q => q.eq('need_id', row.need_id).eq('practice_text', row.practice_text || '')]
  if (row.practice_id) ways.unshift(q => q.eq('practice_id', row.practice_id))
  for (const way of ways) {
    // (asked once: the outbox does its own trying again)
    const r = await ask(() => { const q = way(base()).limit(1); return typeof q.retry === 'function' ? q.retry(false) : q }, signal)
    if (r.threw || r.error) return { failed: true }
    if (r.data?.[0]?.id) return { id: r.data[0].id }
  }
  return { none: true }
}

async function sendCheckin(op, signal) {
  const insert = async () => made(await ask(() => supabase.from('checkins').insert(op.row), signal))
  let r = await insert()
  if (!clashed(r)) return r
  let found = await findCheckin(op.row, signal)
  if (found.none) {
    // it was there a moment ago and is gone now: once more
    r = await insert()
    if (!clashed(r)) return r
    found = await findCheckin(op.row, signal)
  }
  if (found.id === op.id) return { error: null, status: 200 }
  if (found.id) return { ...r, adopt: found.id }
  return { ...r, looked: !!found.none }
}

// the line this one answers is gone (deleted since): the database refuses
// the row for its continues_id
const answersNothing = (error, row) => !!row.continues_id && String(error?.code) === '23503' && `${error.message || ''} ${error.details || ''}`.includes('continues_id')

// A journal row; a newer column that isn't there yet is left out and the row
// sent again (each group at most once), so the words themselves always go.
// An answer to a line that has been deleted is sent once more as an
// ordinary entry (phase 45c): refused, it would come back as a draft that
// still answers the same line, and be refused again for ever.
async function sendJournal(op, signal) {
  let row = { ...op.row }
  const groups = op.groups || []
  const insert = async () => { const now = row; return made(await ask(() => supabase.from('journal').insert(now), signal)) }
  let r = await insert()
  let plain = false
  for (let i = 0; r.error && i <= groups.length; i++) {
    const g = groups.find(names => names.some(n => n in row) && missingColumn(r.error, names))
    if (g) {
      row = { ...row }
      for (const n of g) delete row[n]
    } else if (!plain && answersNothing(r.error, row)) {
      plain = true
      row = { ...row }
      delete row.continues_id
    } else break
    r = await insert()
  }
  return r
}

/* A thorn or a belief (phase 52): the whole row, an upsert by the id the
   phone made, so sending it twice leaves one row and a later one replaces
   an earlier one. A thorn that names a rose or a belief that has been
   deleted since is refused for that name only (23503): it is sent once
   more without it, as the database itself would have left it (ON DELETE
   SET NULL). */
const namesGone = (error, row, name) => !!row[name] && String(error?.code) === '23503' && `${error.message || ''} ${error.details || ''}`.includes(name)
async function sendPut(table, op, signal) {
  let row = { ...op.row }
  const put = async () => { const now = row; return made(await ask(() => supabase.from(table).upsert(now, { onConflict: 'id' }), signal)) }
  let r = await put()
  for (const name of table === 'thorns' ? ['rose_id', 'belief_id'] : []) {
    if (!r.error || !namesGone(r.error, row, name)) continue
    row = { ...row, [name]: null }
    r = await put()
  }
  return r
}

/* One op to the server. The outbox has just seen that its person is signed
   in. If the answer is "not allowed" and by then nobody is (the session ran
   out in between, so the request went without them), that is not a refusal
   of the thing itself: it waits. */
export async function sendOp(op, { signal } = {}) {
  const r = await sendKind(op, signal)
  const notAllowed = r.error && (r.status === 401 || r.status === 403 || String(r.error.code) === '42501')
  if (notAllowed && !(await signedIn().catch(() => null))) return { threw: true }
  return r
}

async function sendKind(op, signal) {
  switch (op.kind) {
    case 'checkin.add': return sendCheckin(op, signal)
    case 'checkin.remove': return ask(() => supabase.from('checkins').delete().eq('id', op.id), signal)
    case 'checkin.count': return ask(() => supabase.from('checkins').update({ count: op.count }).eq('id', op.id), signal)
    case 'checkin.detail': return ask(() => supabase.from('checkins').update({ detail: op.detail }).eq('id', op.id), signal)
    case 'mood.set': return made(await ask(() => supabase.from('moods').upsert(op.row, { onConflict: 'user_id,date_key,prompt_time' }), signal))
    // (phase 46) that part of a day has no answer any more; taking away one
    // that is already gone is no error
    case 'mood.clear': return ask(() => supabase.from('moods').delete().eq('user_id', op.row.user_id).eq('date_key', op.row.date_key).eq('prompt_time', op.row.prompt_time), signal)
    case 'journal.add': return sendJournal(op, signal)
    // (phase 52) taking away one that is already gone is no error
    case 'thorn.put': return sendPut('thorns', op, signal)
    case 'thorn.remove': return ask(() => supabase.from('thorns').delete().eq('id', op.id), signal)
    case 'belief.put': return sendPut('beliefs', op, signal)
    case 'belief.remove': return ask(() => supabase.from('beliefs').delete().eq('id', op.id), signal)
    // a kind this build does not know (left by a newer one): not ours to send or drop
    default: return { threw: true }
  }
}

/* A practice whose own save has not come back yet (phase 45c). A check on
   it waits in the outbox, not handed to send, until the save is over: then
   it goes (the practice is there), or it is taken out whole with the
   practice (the save failed). Only in memory: after a restart nothing is
   held. */
const unsavedPractices = new Set()
export function holdPractice(id) { unsavedPractices.add(id) }
export function releasePractice(id) {
  unsavedPractices.delete(id)
  outbox.flush()
}
const held = op => op.kind === 'checkin.add' && !!op.row?.practice_id && unsavedPractices.has(op.row.practice_id)

// who is signed in now; null when nobody, or when it cannot be told in time
async function signedIn() {
  const got = await Promise.race([
    supabase.auth.getSession(),
    new Promise(resolve => setTimeout(() => resolve(null), 5000)),
  ])
  return got?.data?.session?.user?.id || null
}

const listeners = { sent: new Set(), refused: new Set() }
// on('sent', (op, adopt) => …) / on('refused', (op, why) => …) -> stop()
export function onOutbox(what, fn) {
  listeners[what].add(fn)
  return () => listeners[what].delete(fn)
}
const tell = (what, ...args) => { for (const fn of [...listeners[what]]) { try { fn(...args) } catch { /* a listener's own trouble */ } } }
const announce = (name, detail) => { try { globalThis.window?.dispatchEvent(new CustomEvent(name, { detail })) } catch { /* no window */ } }

// ── words that were refused ──
// A refused line goes back as the draft of the writing page when that is
// empty. Otherwise (a draft is already there, or it was a bloom) the words
// are set aside on the device, for the person to see and take.
export const asideKey = userId => `bloom.setAside.${userId}`
export function readSetAside(userId) {
  try { const list = JSON.parse(globalThis.localStorage?.getItem(asideKey(userId)) || '[]'); return Array.isArray(list) ? list : [] } catch { return [] }
}
export function clearSetAside(userId) {
  try { globalThis.localStorage?.removeItem(asideKey(userId)) } catch { /* nothing kept there */ }
  announce('maslow:set-aside', { count: 0 })
}
const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
function keepWords(op) {
  const userId = op.row.user_id
  const row = op.local || op.row
  // (phase 47) a link's title and the words kept from its page are the
  // person's too: all of it is set aside, the address last
  const text = (row.kind === 'link' ? [row.link_title, row.quoted_text, row.entry, row.link_url] : [row.entry, row.link_url]).filter(Boolean).join('\n')
  if (!text.trim()) return null
  // (phase 47a) Today's draft is saved as today's: words written for a day
  // that has passed (phase 46) are set aside instead, never put there.
  const todays = !row.date_key || row.date_key === localDay()
  // (phase 49b2) nor is an addition to an earlier line: the page's draft
  // never adds to a line, and the line it was for may be gone too.
  if (todays && !row.kind && !row.quoted_text && !row.continues_id && !readLineDraft(userId)) {
    writeLineDraft(userId, { text: row.entry, onToday: !!row.on_today, anchor: !!row.anchor, needId: row.need_id, custom: row.custom })
    if (readLineDraft(userId)) return 'draft'
  }
  return putAside(userId, text, op.at) ? 'aside' : null
}
// -> true once the words are in the list on the device
function putAside(userId, text, at) {
  try {
    const before = readSetAside(userId)
    globalThis.localStorage.setItem(asideKey(userId), JSON.stringify([...before, { text, at }]))
    const after = readSetAside(userId)
    if (after.length !== before.length + 1 || after[after.length - 1]?.text !== text) return false
    announce('maslow:set-aside', { count: after.length })
    return true
  } catch { return false }
}

/* Additions nobody can get back to (phase 49b2). An addition to an earlier
   line is kept under that line, and "add to this" on the line brings it
   back. It can no longer be reached when the line is deleted, or once the
   day is over and the line has left "your day". Words like that are set
   aside ("not saved"), and their own place is cleared only after they are
   safely there.
     only   one entry's id (it was deleted); without it, every addition
            begun on a day before this one
   -> how many were set aside */
export function setAsideLostAdditions(userId, only = null) {
  if (!userId) return 0
  // (an addition still in the page's place, from an older build, is moved
  // to its own first)
  readLineDraft(userId)
  let moved = 0
  for (const id of additionDraftIds(userId)) {
    if (only && id !== only) continue
    const place = addsDraftId(userId, id)
    const d = readLineDraft(place)
    if (!d) continue
    const began = d.at ? new Date(d.at) : null
    const old = !began || Number.isNaN(began.getTime()) || localDay(began) < localDay()
    if (!only && !old) continue
    if (!putAside(userId, d.text, d.at || new Date().toISOString())) continue
    writeLineDraft(place, null)
    moved += 1
  }
  return moved
}

/* ── thorns the server would not take (phase 52) ──
   A refused thorn or belief keeps its words on the device, under the
   person's id, and is laid over the lists of thorns with the code it was
   refused with, so that it can be said where the thorn is. It never goes
   to "not saved" on Today, to the page's draft or to the words set aside:
   a thorn is shown nowhere but in thorns.
   { thorn: { [id]: { row, code, at } }, belief: { … } } */
export const keptThornsKey = userId => `bloom.thornsKept.${userId}`
const isThornOp = op => /^(thorn|belief)\./.test(op?.kind || '')
export function readKeptThorns(userId) {
  const none = { thorn: {}, belief: {} }
  if (!userId) return none
  try {
    const got = JSON.parse(globalThis.localStorage?.getItem(keptThornsKey(userId)) || 'null')
    const part = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})
    return got && typeof got === 'object' ? { thorn: part(got.thorn), belief: part(got.belief) } : none
  } catch { return none }
}
export const keptThornsCount = userId => { const k = readKeptThorns(userId); return Object.keys(k.thorn).length + Object.keys(k.belief).length }
// change: (kept) => kept. -> true once it is on the device
function writeKeptThorns(userId, change) {
  try {
    const next = change(readKeptThorns(userId))
    const empty = !Object.keys(next.thorn).length && !Object.keys(next.belief).length
    if (empty) globalThis.localStorage.removeItem(keptThornsKey(userId))
    else globalThis.localStorage.setItem(keptThornsKey(userId), JSON.stringify(next))
    return true
  } catch { return false }
}
// it was sent after all (the person changed it and it went), or taken away
export function dropKeptThorn(userId, name, id) {
  const kept = readKeptThorns(userId)
  if (!kept[name]?.[id]) return
  writeKeptThorns(userId, k => { const rest = { ...k[name] }; delete rest[id]; return { ...k, [name]: rest } })
  announce('maslow:thorns', { name })
}
function thornRefused(op, why) {
  const userId = op.row?.user_id || outbox.user()
  const [name, what] = op.kind.split('.')
  let kept = false
  if (what === 'put' && userId && op.row) kept = writeKeptThorns(userId, k => ({ ...k, [name]: { ...k[name], [op.id]: { row: op.row, code: why.code, at: op.at } } }))
  // (an id and a code: never a word of it)
  announce('maslow:thorn-refused', { name, what, id: op.id, code: why.code, kept })
  announce('maslow:thorns', { name })
}

export const outbox = createOutbox({
  storage: () => globalThis.localStorage,
  send: sendOp,
  signedIn,
  hold: held,
  onSent: (op, adopt) => {
    if (isThornOp(op)) {
      const userId = op.row?.user_id || outbox.user()
      if (userId) dropKeptThorn(userId, op.kind.split('.')[0], op.id)
    }
    tell('sent', op, adopt)
  },
  onRefused: (op, why) => {
    console.warn('[outbox] refused', op.kind, why.code, why.status)
    // (phase 52) a thorn says so where the thorn is, and nowhere else
    if (isThornOp(op)) { thornRefused(op, why); tell('refused', op, why); return }
    const words = op.kind === 'journal.add' ? keepWords(op) : null
    tell('refused', op, why)
    if (op.kind === 'journal.add') announce('maslow:entry-deleted', { id: op.id })
    announce('maslow:not-saved', { kind: op.kind, words })
  },
  onChange: () => announce('maslow:outbox', outbox.status()),
  onFull: () => announce('maslow:outbox-full', {}),
})

// The journal rows of this person still waiting to be sent, as the screens
// read them: for a list to show at once, before its load has come back.
export const waitingRows = userId => overlayRows([], userId ? outbox.waiting(userId) : [])

// again when the app comes to the front and when the phone says it is online
// (what the phone says is never used to decide whether to try)
if (typeof window !== 'undefined') {
  // and when the session has just been renewed or begun: after a while with
  // no connection the token has run out, and nothing can go until it is
  // renewed. (Never a Supabase call inside this callback: it holds the auth
  // lock. The flush is put off to the next turn.)
  try {
    supabase.auth?.onAuthStateChange?.(event => {
      if (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN') setTimeout(() => outbox.flush(), 0)
    })
  } catch { /* no auth here (a test's stand-in) */ }
  // a line that is deleted (or refused) takes its unfinished addition out of
  // reach: those words are set aside
  window.addEventListener('maslow:entry-deleted', e => {
    const id = e?.detail?.id
    const userId = outbox.user()
    if (id && userId) setAsideLostAdditions(userId, String(id))
  })
  window.addEventListener('online', () => outbox.flush())
  window.addEventListener('focus', () => outbox.flush())
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') outbox.flush() })
}
