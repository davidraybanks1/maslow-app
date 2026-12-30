import { useCallback, useEffect, useRef, useState } from 'react'
import * as player from './soundPlayer'
import { usePageSide, useOpenStep, showTile, focusBackOnTile } from './pageSide'

/* What is open on a wall or a list, and the set it was opened from (phase
   50). The one place that knows: an anchor, a bloom and a tagged line are
   all the same thing to it.

   A set is the things the person was looking at, in the order they see
   them, fixed as ids when a card is opened. It does not loop. The rows stay
   live (rowOf), so an edit shows. Opening from the screen again makes a new
   set.
     - still there (has): the id is still on this screen. One that has left
       (taken off today) stays while it is the one shown, so it can be put
       back, and is out of the set once the person moves on.
     - deleted (rowOf gives nothing): the next one shows, or the one before
       if it was the last, or the card closes if it was the only one.

   The history: on a phone the set's card has App's one step for the whole
   visit (OpenStepContext): opening adds it, moving on keeps it, closing
   goes back over it, and the browser's back closes the card. On a desktop
   the card is on the right side and App's step for that side does the same
   (screens/page/useSide). In a test with no App there is no step at all.

   On a desktop ← and → go to the one before and the next while something is
   open, wherever the focus is, but not while the cursor is in a field, the
   waveform has the focus (it uses them), an editor is open, or ⌘ ⌥ ⌃ ⇧ is
   held. ↑ and ↓ scroll a long one. A held key never moves faster than the
   cards are drawn.

     rowOf(id)   the row now, or null once it is deleted
     has(id)     it is still on this screen (default: it has a row)
     onLeft(id)  the one shown was left: moved on from, or closed. Not for
                 one that was only a neighbour. (Today: an anchor is read.)
   -> { id, row, at, total, prevId, nextId, moved, n, alone, rowOf,
        openAt(id, ids), move(dir, how), close(), gone(id) }
        moved   how the one shown came to be: null (opened from its tile),
                'swipe', 'key', 'prev', 'next' (the buttons), 'gone'
        alone   it was opened with no set (a written entry) */

// The card that was open when the window was loaded again: the step is
// still in the history, so the wall it is on opens it again (Today: an
// anchor stays open over a reload, as it always did).
function atLoad() {
  try {
    const s = window.history.state?.usr?.side
    return typeof s === 'string' && s.startsWith('card:') ? s.slice(5) : null
  } catch { return null }
}
let waiting = typeof window === 'undefined' ? null : atLoad()
export function takeAtLoad(ids) {
  if (!waiting) return null
  // (only while the history is still on that step)
  if (atLoad() !== waiting) { waiting = null; return null }
  if (!ids.includes(waiting)) return null
  const id = waiting
  waiting = null
  return id
}

const FIELD = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="slider"]'

export function useOpenSet({ rowOf, has = null, onLeft = null }) {
  const side = usePageSide()
  const step = useOpenStep()
  const [open, setOpen] = useState(null) // { ids, id, moved, n, alone }
  const ref = useRef(null)
  const fns = useRef(null)
  fns.current = { rowOf, has: has || (id => !!rowOf(id)), onLeft }
  const put = v => { ref.current = v; setOpen(v) }
  const listOf = o => (o ? o.ids.filter(id => id === o.id || fns.current.has(id)) : [])

  const openAt = useCallback((id, ids = null) => {
    if (!id) return
    const was = ref.current
    if (was && was.id !== id) fns.current.onLeft?.(was.id)
    const set = ids && ids.includes(id)
    put({ ids: set ? [...ids] : [id], id, moved: null, n: (was?.n || 0) + 1, alone: !set })
  }, [])
  const move = useCallback((dir, how = 'key') => {
    const o = ref.current
    if (!o) return false
    const list = listOf(o)
    const to = list[list.indexOf(o.id) + dir]
    if (to == null) return false
    player.stop() // moving on stops a sound; the one moved to never starts itself
    fns.current.onLeft?.(o.id)
    put({ ...o, ids: list.filter(id => id !== o.id || fns.current.has(id)), id: to, moved: how, n: o.n + 1 })
    return true
  }, [])
  const shut = useRef(null)
  const close = useCallback(() => {
    const o = ref.current
    if (!o) return
    player.stop()
    fns.current.onLeft?.(o.id)
    put(null)
    shut.current?.(o.id)
  }, [])
  // (on a desktop a line is App's pane: when the set closes, that goes too)
  shut.current = id => step?.dropPane?.(id)
  // App's pane for a line of this set went (its own "back to your page ✕",
  // Escape, the browser's back, or something else opened there). If the
  // line is still the one shown, the set closes; if it went because the
  // line was deleted, the set moves on by itself (below).
  const gone = useCallback(id => {
    setTimeout(() => {
      if (ref.current?.id === id && fns.current.rowOf(id)) close()
    }, 0)
  }, [close])

  // The screen itself went with one still open (on a desktop: another
  // screen chosen in the sidebar). That is leaving it too. A reload is not:
  // nothing here runs then, and the one that was open opens again.
  useEffect(() => () => {
    const o = ref.current
    if (!o) return
    ref.current = null
    fns.current.onLeft?.(o.id)
  }, [])

  // deleted: the next one, or the one before, or nothing
  const row = open ? rowOf(open.id) : null
  useEffect(() => {
    const o = ref.current
    if (!o || !open || o.id !== open.id || row) return
    const i = o.ids.indexOf(o.id)
    const ok = id => fns.current.has(id)
    const next = o.ids.slice(i + 1).find(ok) ?? o.ids.slice(0, i).reverse().find(ok)
    if (next == null) { put(null); shut.current?.(o.id); return }
    put({ ...o, ids: o.ids.filter(id => id !== o.id), id: next, moved: 'gone', n: o.n + 1 })
  })

  const id = open && row ? open.id : null
  const list = id ? listOf(open) : []
  const at = id ? list.indexOf(id) : -1
  const total = list.length
  const moved = open?.moved || null

  // a phone: the one step in the history
  const closeRef = useRef(close)
  closeRef.current = close
  useEffect(() => {
    if (side || !step || !id) return undefined
    step.opened(id, () => closeRef.current())
    return () => step.closed(id)
  }, [side, step, id])

  // the tile of the one shown is in view: under the card on a phone, in the
  // sidebar on a desktop. (Not for the one the person has just tapped: the
  // screen stays where they left it.)
  useEffect(() => { if (id && moved) showTile(id) }, [id, moved])
  // closed: on a phone the focus goes to the tile of the last one shown
  const last = useRef(null)
  useEffect(() => {
    if (id) { last.current = id; return }
    const was = last.current
    last.current = null
    if (was) focusBackOnTile(was)
  }, [id])

  // a desktop: the arrows, and the two buttons a pane draws
  const setNav = side?.setNav
  useEffect(() => {
    if (!setNav || !id) return undefined
    setNav({ at, total, go: dir => move(dir, dir > 0 ? 'next' : 'prev') })
    return () => setNav(null)
  }, [setNav, id, at, total, move])
  const on = !!side && !!id
  useEffect(() => {
    if (!on) return undefined
    let drawn = true
    const onKey = e => {
      if (e.defaultPrevented || e.metaKey || e.altKey || e.ctrlKey || e.shiftKey) return
      const k = e.key
      if (k !== 'ArrowLeft' && k !== 'ArrowRight' && k !== 'ArrowUp' && k !== 'ArrowDown') return
      if (e.target?.closest?.(FIELD)) return
      if (document.querySelector('[data-open-card][data-editing], [data-pane-edit]')) return
      if (k === 'ArrowUp' || k === 'ArrowDown') {
        // (in the sidebar they are the sidebar's own)
        if (e.target !== document.body && !e.target?.closest?.('[data-page]')) return
        const box = document.querySelector('[data-page] [data-card-body], [data-page] [data-pane-scroll]')
        if (!box) return
        e.preventDefault()
        box.scrollTop += k === 'ArrowDown' ? 60 : -60
        return
      }
      e.preventDefault()
      if (e.repeat) {
        if (!drawn) return
        drawn = false
        requestAnimationFrame(() => requestAnimationFrame(() => { drawn = true }))
      }
      move(k === 'ArrowRight' ? 1 : -1, 'key')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [on, move])

  return {
    id,
    row: id ? row : null,
    at,
    total,
    prevId: at > 0 ? list[at - 1] : null,
    nextId: at >= 0 && at < total - 1 ? list[at + 1] : null,
    moved,
    n: open?.n || 0,
    alone: !!open?.alone,
    rowOf,
    openAt,
    move,
    close,
    gone,
  }
}
