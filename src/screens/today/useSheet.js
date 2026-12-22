import { useEffect, useRef, useState } from 'react'

/* A bottom sheet's ways out, shared by "add" (AddChooser) and "add to your
   scroll" (AddSheet): focus moves to its heading on open and back to what
   opened it on close; Escape calls onEscape; on a phone a swipe down on its
   top (past 80px) calls onClose.
     -> { headRef, drag, pull }: the heading's ref, the drag in px (move the
        sheet by it), and the handlers for the top */
export function useSheet({ onClose, onEscape = onClose, desk = false }) {
  const [drag, setDrag] = useState(0)
  const headRef = useRef(null)
  const start = useRef(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  const escRef = useRef(onEscape)
  escRef.current = onEscape

  useEffect(() => {
    const opener = document.activeElement
    headRef.current?.focus({ preventScroll: true })
    const onKey = e => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      escRef.current()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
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
