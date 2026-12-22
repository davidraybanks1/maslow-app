import { useSyncExternalStore } from 'react'

/* The seed for Today's fresh wall order (shuffleWall in scrollWall.js), held
   in memory only, never stored. It lives here, at module level, so it outlasts
   Today itself (Today unmounts on every tab change).
   A new seed: on a cold start (this module loading: an app launch or a page
   reload), and on coming back after AWAY_MS or more away. Nothing else makes
   one: not tabs, lenses, scrolling, opening a card, edit mode, saving or
   deleting.
   Away and back:
     phone  Capacitor's own document "pause" (the app went to the background)
            and "resume" (it is coming back to the foreground)
     web    document visibilitychange: hidden, then visible again
   Both fire on a phone; the first "away" starts the clock and the first
   "back" ends it, so the pair counts once.
   Cards added this session (maslow:entry-added, on today) show first, newest
   first, until the next new seed. */

export const AWAY_MS = 10 * 60 * 1000

// A seed keeper; pure apart from now() and random(), so it can be tested.
export function createWallSeed({ now = () => Date.now(), random = () => Math.random() } = {}) {
  const fresh = () => Math.floor(random() * 4294967296) >>> 0
  let state = { seed: fresh(), first: [] }
  let leftAt = null
  const subs = new Set()
  const set = next => { state = next; subs.forEach(f => f()) }
  return {
    get: () => state,
    away() { if (leftAt == null) leftAt = now() },
    back() {
      if (leftAt == null) return
      const gone = now() - leftAt
      leftAt = null
      if (gone >= AWAY_MS) set({ seed: fresh(), first: [] })
    },
    added(id) {
      if (!id || state.first[0] === id) return
      set({ ...state, first: [id, ...state.first.filter(x => x !== id)] })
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

// { seed, first } for this render; a new one only when the seed keeper changes.
export function useWallSeed(keeper = wallSeed) {
  return useSyncExternalStore(keeper.subscribe, keeper.get, keeper.get)
}
