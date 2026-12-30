import { useEffect, useRef, useState } from 'react'
import { useEscapeLayer } from '../../lib/escape'

/* A bottom sheet's ways out, shared by "add" (AddChooser) and "add to your
   scroll" (AddSheet): focus moves to its heading on open and back to what
   opened it on close; Escape calls onEscape; on a phone a swipe down on its
   top (past 80px) calls onClose.
     -> { headRef, drag, pull }: the heading's ref, the drag in px (move the
        sheet by it), and the handlers for the top */
export function useSheet({ onClose, onEscape = onClose, desk = false, giveBack = true, take = null }) {
  // (take: () => false leaves the focus where it is on open: a card reached
  // with an arrow key from the sidebar, phase 50)
  const takeRef = useRef(take)
  takeRef.current = take
  // (giveBack false: on the right side of a desktop the focus goes back to
  // the page for words, not to the tile that opened this: phase 49c)
  const giveBackRef = useRef(giveBack)
  giveBackRef.current = giveBack
  const [drag, setDrag] = useState(0)
  const headRef = useRef(null)
  const start = useRef(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  const escRef = useRef(onEscape)
  escRef.current = onEscape
  // only while nothing is open over it (lib/escape.js)
  useEscapeLayer(() => escRef.current())

  useEffect(() => {
    const opener = document.activeElement
    if (!takeRef.current || takeRef.current()) headRef.current?.focus({ preventScroll: true })
    return () => {
      if (!giveBackRef.current) return
      try { opener?.focus?.({ preventScroll: true }) } catch { /* gone */ }
    }
  }, [])

  // (not from a button in the top: capturing the pointer would take its click)
  const onPointerDown = e => {
    if (desk || (e.pointerType === 'mouse' && e.button !== 0) || e.target.closest?.('button')) return
    start.current = e.clientY
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const onPointerMove = e => { if (start.current != null) setDrag(Math.max(0, e.clientY - start.current)) }
  const onPointerUp = () => {
    if (start.current == null) return
    const pulled = drag
    start.current = null
    setDrag(0)
    if (pulled > 80) closeRef.current()
  }
  return { headRef, drag, pull: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp } }
}
