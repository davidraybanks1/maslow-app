import { useEffect, useState } from 'react'
import { loadAnchors } from './store'

/* How many anchors a person has, for the profile's anchors tile. Loaded once
   for the person and again whenever something is written, edited or deleted
   (tagging or untagging an anchor goes through those same events). */
export function useAnchorCount(userId) {
  const [count, setCount] = useState(0)
  useEffect(() => {
    if (!userId) { setCount(0); return }
    let live = true
    const load = () => loadAnchors(userId).then(rows => { if (live) setCount((rows || []).length) })
    load()
    const events = ['maslow:entry-added', 'maslow:entry-updated', 'maslow:entry-deleted']
    events.forEach(e => window.addEventListener(e, load))
    return () => {
      live = false
      events.forEach(e => window.removeEventListener(e, load))
    }
  }, [userId])
  return count
}
