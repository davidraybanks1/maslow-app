import { useSyncExternalStore } from 'react'

/* The seed for Today's fresh wall order (shuffleWall in scrollWall.js), held
   in memory only, never stored. It lives here, at module level, so it outlasts
   Today itself (Today unmounts on every tab change).
   A new seed: on a cold start (this module loading: an app launch or a page
   reload), and on coming back after AWAY_MS or more away. Nothing else makes
   one: not tabs, scrolling, opening a card, edit mode, saving or deleting.
   Away and back:
     phone  Capacitor's own document "pause" (the app went to the background)
            and "resume" (it is coming back to the foreground)
     web    document visibilitychange: hidden, then visible again
   Both fire on a phone; the first "away" starts the clock and the first
   "back" ends it, so the pair counts once.
   Cards added this session (maslow:entry-added, on today) show first, newest
   first, until the next new seed.
   The same boundary is one visit for the anchors (phase 34): the ids of the
   anchors read this visit are kept beside the seed (read, with the day they
   were read on, readDay) and go with it, so every anchor shows its words
   again on each fresh open. A new day empties them too, whatever the seed:
   readThisVisit only counts reads made on the day it is asked about. */

export const AWAY_MS = 10 * 60 * 1000

// A seed keeper; pure apart from now() and random(), so it can be tested.
export function createWallSeed({ now = () => Date.now(), random = () => Math.random() } = {}) {
  const fresh = () => Math.floor(random() * 4294967296) >>> 0
  const opened = () => ({ seed: fresh(), first: [], read: [], readDay: null })
  let state = opened()
  let leftAt = null
  let reading = false // false | true | 'once' (see stay)
  const subs = new Set()
  const set = next => { state = next; subs.forEach(f => f()) }
  return {
    get: () => state,
    away() { if (leftAt == null) leftAt = now() },
    back() {
      if (leftAt == null) return
      const gone = now() - leftAt
      leftAt = null
      // away reading a page opened from a card: however long it took, the
      // wall is as it was left (phase 47)
      if (reading) { if (reading === 'once') reading = false; return }
      if (gone >= AWAY_MS) set(opened())
    },
    // A page was opened from the app (native.js openPage): time away reading
    // it never makes a new seed. true: until stay(false) (the iPhone's
    // reader says when it is closed); 'once': the next time back (a browser
    // tab, which never says).
    stay(on) { reading = on === 'once' ? 'once' : !!on },
    added(id) {
      if (!id || state.first[0] === id) return
      set({ ...state, first: [id, ...state.first.filter(x => x !== id)] })
    },
    // an anchor read this visit, on the day `day` (a date key)
    read(id, day) {
      if (!id || !day) return
      const kept = state.readDay === day ? state.read : []
      if (state.readDay === day && kept.includes(id)) return
      set({ ...state, read: [...kept, id], readDay: day })
    },
    // taken back (its write failed)
    unread(id) {
      if (!state.read.includes(id)) return
      set({ ...state, read: state.read.filter(x => x !== id) })
    },
    subscribe(f) { subs.add(f); return () => { subs.delete(f) } },
  }
}

export const wallSeed = createWallSeed()

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => (document.visibilityState === 'hidden' ? wallSeed.away() : wallSeed.back()))
  document.addEventListener('pause', () => wallSeed.away())
  document.addEventListener('resume', () => wallSeed.back())
}
if (typeof window !== 'undefined') {
  window.addEventListener('maslow:entry-added', e => {
    const row = e.detail?.entry
    if (row?.id && row.on_today) wallSeed.added(row.id)
  })
}

// The ids of the anchors read this visit, on the day `day`: none of another
// day's count.
export const readThisVisit = (state, day) => (state && day && state.readDay === day ? state.read : [])

// { seed, first, read, readDay } for this render; a new one only when the
// seed keeper changes.
export function useWallSeed(keeper = wallSeed) {
  return useSyncExternalStore(keeper.subscribe, keeper.get, keeper.get)
}
