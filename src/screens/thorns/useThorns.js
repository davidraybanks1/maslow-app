import { useCallback, useEffect, useRef, useState } from 'react'
import { thornsOn } from '../../lib/thorns'
import { loadThorns, loadBeliefs, waitingThorns, waitingBeliefs, layThorns, layBeliefs } from '../../lib/thornStore'

// what the last screen had, so the next one shows it at once (in memory
// only, and only this person's)
let held = { userId: null, thorns: null, beliefs: null }

/* The person's thorns and beliefs, for a screen (phase 52c). For an account
   that does not have thorns switched on this asks nothing and holds
   nothing: `on` is false and both lists are empty.

   What this phone holds (waiting to be sent, or refused) is laid over what
   the server gave, and again whenever something is kept or taken away here
   (the maslow:thorns event), with no new request. With no signal the lists
   are what was already here and what the phone holds; `failed` says the
   rest could not be loaded.
   -> { on, thorns, beliefs, loaded, failed, retry } */
export function useThorns(state) {
  const on = thornsOn(state)
  const userId = state?.userId || null
  const mine = on && held.userId === userId
  const [thorns, setThorns] = useState(() => (on ? (mine && held.thorns ? layThorns(held.thorns, userId) : waitingThorns(userId)) : []))
  const [beliefs, setBeliefs] = useState(() => (on ? (mine && held.beliefs ? layBeliefs(held.beliefs, userId) : waitingBeliefs(userId)) : []))
  const [loaded, setLoaded] = useState(() => !on || (mine && !!held.thorns))
  const [failed, setFailed] = useState(false)
  const now = useRef({ thorns, beliefs })
  now.current = { thorns, beliefs }
  const keep = (t, b) => { held = { userId, thorns: t, beliefs: b }; setThorns(t); setBeliefs(b) }

  const load = useCallback(async () => {
    if (!on || !userId) return
    const [t, b] = await Promise.all([loadThorns(userId, true), loadBeliefs(userId, true)])
    // (what could not be loaded is not taken for "there is none": what was
    // here stays, with what the phone holds laid over it)
    keep(t.error ? layThorns(now.current.thorns, userId) : t.data, b.error ? layBeliefs(now.current.beliefs, userId) : b.data)
    setFailed(!!(t.error || b.error))
    setLoaded(true)
  }, [on, userId])
  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!on || !userId) return undefined
    const again = () => keep(layThorns(now.current.thorns, userId), layBeliefs(now.current.beliefs, userId))
    window.addEventListener('maslow:thorns', again)
    return () => window.removeEventListener('maslow:thorns', again)
  }, [on, userId])

  return { on, thorns, beliefs, loaded, failed, retry: load }
}

// (a test starts with nothing held)
export function forgetThorns() { held = { userId: null, thorns: null, beliefs: null } }
