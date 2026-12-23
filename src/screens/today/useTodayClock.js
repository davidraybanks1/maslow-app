import { useEffect, useState } from 'react'
import { todayKey } from '../../lib/store'
import { currentSlot } from '../../lib/slots'

/* Today's day and the part of it, from the phone's own clock (its local
   date). Checked every minute, and at once when the app comes back to the
   front: a timer does not run while the app is in the background, so on
   opening it in the morning the minute's wait would still show yesterday.
   Everything on Today reads this one `today`: the needs and the percent
   (state.checkins[today]), the mood ask, the anchors and "your day". So they
   turn over together, and the page is never half yesterday (phase 33).
     -> { today, slot } */
export function useTodayClock() {
  const [today, setToday] = useState(() => todayKey())
  const [slot, setSlot] = useState(() => currentSlot())
  useEffect(() => {
    const tick = () => { setToday(todayKey()); setSlot(currentSlot()) }
    const onShown = () => { if (document.visibilityState !== 'hidden') tick() }
    const id = setInterval(tick, 60_000)
    document.addEventListener('visibilitychange', onShown)
    document.addEventListener('resume', tick) // Capacitor: back to the foreground
    window.addEventListener('focus', tick)
    window.addEventListener('pageshow', tick)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onShown)
      document.removeEventListener('resume', tick)
      window.removeEventListener('focus', tick)
      window.removeEventListener('pageshow', tick)
    }
  }, [])
  return { today, slot }
}
