/* What the quiet bar under the top bar says (phase 45b). One state for the
   whole app, so the three screens that draw the bar agree, hiding it on one
   hides it on all, and it is announced once.

     kind   null       nothing to say
            'offline'  things have waited, and the phone says it is offline
            'unsent'   things have waited, and it says it is online
            'sent'     they have all gone (for two seconds, then null)
            'aside'    words the server refused are set aside on the phone
     count  how many things wait (or, for 'aside', how many are set aside)

   Something has to have waited about three seconds before anything shows:
   an ordinary save is gone long before. ✕ hides it until the number goes up.
   What the phone says about being online only picks the words; it is never
   used to decide whether to try sending (lib/outbox.js). */
import { useSyncExternalStore } from 'react'
import { outbox, readSetAside } from './sync'

export const WAIT_MS = 3000
export const SENT_MS = 2000

const NOTHING = { kind: null, count: 0 }
let snap = NOTHING
let before = 0 // how many waited at the last look
let hidden = false // ✕ was pressed, and the number has not gone up since
let showing = false // the bar was saying that things wait
let sentUntil = 0
let timer = null
let started = false
const subs = new Set()

const online = () => !(typeof navigator !== 'undefined' && navigator.onLine === false)

function look() {
  const now = Date.now()
  const st = outbox.status()
  const user = outbox.user()
  if (st.count > before) hidden = false
  if (st.count === 0) {
    if (before > 0 && showing) sentUntil = now + SENT_MS
    hidden = false
  } else sentUntil = 0
  before = st.count

  let next = NOTHING
  let again = null
  const aside = user ? readSetAside(user).length : 0
  if (aside > 0) next = { kind: 'aside', count: aside }
  else if (st.count > 0) {
    const due = (st.oldest || now) + WAIT_MS
    if (now < due) again = due - now
    else if (!hidden) next = { kind: online() ? 'unsent' : 'offline', count: st.count }
  } else if (now < sentUntil) {
    next = { kind: 'sent', count: 0 }
    again = sentUntil - now
  }
  showing = st.count > 0 && (next.kind === 'offline' || next.kind === 'unsent')

  clearTimeout(timer)
  timer = again == null ? null : setTimeout(look, again + 20)
  if (next.kind !== snap.kind || next.count !== snap.count) {
    snap = next.kind ? next : NOTHING
    for (const fn of [...subs]) fn()
  }
}

function start() {
  if (started || typeof window === 'undefined') return
  started = true
  for (const name of ['maslow:outbox', 'maslow:set-aside', 'online', 'offline']) window.addEventListener(name, look)
}

function subscribe(fn) {
  start()
  subs.add(fn)
  look()
  return () => { subs.delete(fn) }
}

// -> { kind, count }
export function useSignal() {
  return useSyncExternalStore(subscribe, () => snap, () => NOTHING)
}

// ✕: hide it until the number goes up
export function hideSignal() {
  hidden = true
  look()
}

// (tests start each case from nothing)
export function forgetSignal() {
  clearTimeout(timer)
  timer = null; snap = NOTHING; before = 0; hidden = false; showing = false; sentUntil = 0
}

// the bar's words
export function signalWords({ kind, count }) {
  const things = count === 1 ? '1 thing' : `${count} things`
  if (kind === 'offline') return `no signal. ${things} kept on this phone.`
  if (kind === 'unsent') return `not sent yet. ${things} kept on this phone.`
  if (kind === 'sent') return 'all sent.'
  if (kind === 'aside') return count === 1 ? '1 thing you wrote was not saved.' : `${count} things you wrote were not saved.`
  return ''
}
