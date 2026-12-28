import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { loadAnchors, markAnchorRead } from '../../lib/store'
import { failedWords } from '../../lib/sync'
import { pickAnchors, anchorProgress, isReadToday, findAnchorPractice, practiceChecked } from '../../lib/anchors'
import { wallSeed, useWallSeed, readThisVisit } from '../../lib/wallSeed'
import { hapticTick } from '../../lib/native'

const markedKey = userId => `bloom.anchorPractice.${userId}`
const readMarked = userId => { try { return localStorage.getItem(markedKey(userId)) } catch { return null } }
const writeMarked = (userId, day) => { try { localStorage.setItem(markedKey(userId), day) } catch { /* private mode */ } }

/* The day's anchors on Today (phase 26c).
   Loads every anchor, picks the day's set (pickAnchors) and holds those ids
   for the day, so a tag or untag mid-day does not move tiles under the
   finger: an untagged one leaves, a newly tagged one waits for the next
   load. An anchor is open while the route's state names it (so the hardware
   back closes it too); closing it, however, counts as read: marked at once,
   put back with a quiet message if the write fails.
   Read means two things, kept apart (phase 34):
     read this visit  how a tile looks. Held beside the wall's seed, in
                      memory (lib/wallSeed), so it outlasts a tab change and
                      starts over on each fresh open and each new day.
     read today       anchor_read_at on today's date: the day's set and the
                      practice. Written by the first read of the day only;
                      reading the same one again later writes nothing.
   When every one has been read today, the practice (findAnchorPractice) is
   checked once, unless it already was; nothing asks when there is none.
     -> { picked, progress, visitRead (ids), open(row), close(), openRow,
          practiceMarked, toast, clearToast } */
export function useAnchors({ userId, today, state, checked = [], checkIn, keeper = wallSeed }) {
  const navigate = useNavigate()
  const location = useLocation()
  const visitRead = readThisVisit(useWallSeed(keeper), today)
  const [rows, setRows] = useState([])
  const [pickedIds, setPickedIds] = useState([])
  const [toast, setToast] = useState(null)
  const [markedDay, setMarkedDay] = useState(() => (userId ? readMarked(userId) : null))

  useEffect(() => {
    if (!userId || !today) return undefined
    let live = true
    loadAnchors(userId).then(all => {
      if (!live) return
      setRows(all || [])
      setPickedIds(pickAnchors(all || [], today).map(r => r.id))
    })
    setMarkedDay(readMarked(userId))
    return () => { live = false }
  }, [userId, today])

  // edited, tagged or untagged elsewhere: the row changes; deleted: it goes
  useEffect(() => {
    const onUpdated = e => {
      const row = e.detail?.entry
      if (!row?.id) return
      setRows(prev => (prev.some(r => r.id === row.id)
        ? prev.map(r => (r.id === row.id ? { ...r, ...row } : r))
        : row.anchor ? [row, ...prev] : prev))
    }
    const onDeleted = e => { const id = e.detail?.id; if (id) setRows(prev => prev.filter(r => r.id !== id)) }
    window.addEventListener('maslow:entry-updated', onUpdated)
    window.addEventListener('maslow:entry-added', onUpdated)
    window.addEventListener('maslow:entry-deleted', onDeleted)
    return () => {
      window.removeEventListener('maslow:entry-updated', onUpdated)
      window.removeEventListener('maslow:entry-added', onUpdated)
      window.removeEventListener('maslow:entry-deleted', onDeleted)
    }
  }, [])

  const picked = useMemo(() => pickedIds.map(id => rows.find(r => r.id === id)).filter(r => r?.anchor), [pickedIds, rows])
  const progress = anchorProgress(picked, today)

  // open and close, through the route
  const openId = location.state?.anchor || null
  const openRow = openId ? rows.find(r => r.id === openId) || null : null
  function open(row) {
    if (!row?.id) return
    navigate(`${location.pathname}${location.search}`, { state: { anchor: row.id } })
  }
  function close() {
    if (location.key && location.key !== 'default') navigate(-1)
    else navigate(`${location.pathname}${location.search}`, { replace: true, state: {} })
  }

  // read: the moment it closes, however it closed
  const rowsRef = useRef(rows)
  rowsRef.current = rows
  const lastOpen = useRef(openId)
  useEffect(() => {
    const was = lastOpen.current
    lastOpen.current = openId
    if (!was || was === openId) return
    markRead(was)
    // focus back on its tile
    requestAnimationFrame(() => document.querySelector(`[data-wall-id="${was}"] button`)?.focus({ preventScroll: true }))
  }, [openId])

  async function markRead(id) {
    const row = rowsRef.current.find(r => r.id === id)
    if (!row) return
    keeper.read(id, today) // this visit: the tile
    if (isReadToday(row, today)) return // already counted today: nothing to write
    const before = row.anchor_read_at || null
    const at = new Date().toISOString()
    setRows(prev => prev.map(r => (r.id === id ? { ...r, anchor_read_at: at } : r)))
    const { error, readAt, changed } = await markAnchorRead(userId, id, { readAt: before })
    if (error) {
      setRows(prev => prev.map(r => (r.id === id ? { ...r, anchor_read_at: before } : r)))
      keeper.unread(id)
      setToast(failedWords(error, 'couldn’t save that. try again.'))
      return
    }
    if (changed && readAt) setRows(prev => prev.map(r => (r.id === id ? { ...r, anchor_read_at: readAt } : r)))
  }

  // all read: the practice, once
  const practice = findAnchorPractice(state || {})
  const isChecked = practiceChecked(checked, practice)
  const doneFor = useRef(null)
  useEffect(() => {
    if (!progress.allRead || !practice || doneFor.current === today) return
    doneFor.current = today
    if (isChecked) return
    checkIn?.(practice.needId, practice.label, state?.canvas?.[practice.needId], undefined, practice.id || undefined)
    hapticTick()
    writeMarked(userId, today)
    setMarkedDay(today)
  }, [progress.allRead, today, practice?.needId, practice?.label])

  return {
    picked,
    progress,
    visitRead,
    open,
    close,
    openRow,
    practiceMarked: !!practice && isChecked && markedDay === today,
    toast,
    clearToast: () => setToast(null),
  }
}
