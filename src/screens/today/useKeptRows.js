import { useEffect, useState } from 'react'
import { loadKeptForToday, setJournalOnToday } from '../../lib/store'
import { withOnToday } from '../../lib/todayBloom'

/* The rows on Today's wall: everything the person tagged "on today"
   (on_today), of any date: blooms, and written lines too (phase 33; which of
   them the wall draws is keptForToday's rule). Loaded once, then kept live
   from the app's own events, so tagging or untagging anywhere (the write
   section, the write screen, a line's row in "your day", an opened card)
   shows on the wall at once, without a reload.
     onDeleted(id)  also told when a row is deleted
     -> { keptRows, keptError, toggleKept(row) } */
export function useKeptRows(userId, { onDeleted } = {}) {
  const [keptRows, setKeptRows] = useState([])
  const [keptError, setKeptError] = useState(null)
  useEffect(() => {
    if (!userId) return undefined
    let live = true
    loadKeptForToday(userId).then(rows => { if (live) setKeptRows(rows) })
    return () => { live = false }
  }, [userId])
  // something tagged or edited elsewhere comes and goes with its dot
  useEffect(() => {
    function onChanged(e) {
      const row = e.detail?.entry
      if (!row || row.on_today === undefined) return
      setKeptRows(prev => (prev.some(x => x.id === row.id)
        ? prev.map(x => (x.id === row.id ? { ...x, ...row } : x))
        : row.on_today ? [row, ...prev] : prev))
    }
    function onGone(e) {
      const id = e.detail?.id
      if (!id) return
      setKeptRows(prev => prev.filter(x => x.id !== id))
      onDeleted?.(id)
    }
    window.addEventListener('maslow:entry-updated', onChanged)
    window.addEventListener('maslow:entry-added', onChanged)
    window.addEventListener('maslow:entry-deleted', onGone)
    return () => {
      window.removeEventListener('maslow:entry-updated', onChanged)
      window.removeEventListener('maslow:entry-added', onChanged)
      window.removeEventListener('maslow:entry-deleted', onGone)
    }
  }, [])
  // the "on today" chip: take it off today (or put it back) at once; only
  // on_today changes, never its need; undo if the save fails
  async function toggleKept(row) {
    const next = !row.on_today
    setKeptError(null)
    setKeptRows(prev => withOnToday(prev, row.id, next))
    const { error } = await setJournalOnToday(row.id, next)
    if (error) {
      setKeptRows(prev => prev.map(x => (x.id === row.id ? row : x)))
      setKeptError(next ? 'couldn’t put that back on today. try again.' : 'couldn’t take that off today. try again.')
      return
    }
    window.dispatchEvent(new CustomEvent('maslow:entry-updated', { detail: { entry: { ...row, on_today: next } } }))
  }
  return { keptRows, keptError, toggleKept }
}
