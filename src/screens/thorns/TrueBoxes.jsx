import { useRef } from 'react'
import { TRUE_MAX } from '../../lib/thorns'
import s from './Thorns.module.css'

// "8 of 10", or nothing while none is chosen
export const trueWords = v => (v == null ? '' : `${v} of ${TRUE_MAX}`)

/* "how true does it feel?": ten boxes that are one slider for a keyboard and
   a screen reader. Each box is at least 24px wide and 44px tall to touch.
   Nothing is chosen to begin with; tapping the last chosen box again clears
   it.
     value     1 to 10, or null
     onChange  (next) => void
     label     what it asks, for a screen reader (the question is drawn by
               the screen, with the number beside it)
   Keys: left and down one less, right and up one more, home and end the
   two ends, backspace or delete clears. */
export default function TrueBoxes({ value = null, onChange, label, id, readOnly = false }) {
  const box = useRef(null)
  // (readOnly: an answer given before, shown as it was)
  const set = v => { if (!readOnly) onChange?.(v == null || v < 1 ? null : Math.min(TRUE_MAX, v)) }
  function onKeyDown(e) {
    const at = value || 0
    let next
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = at + 1
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = at - 1
    else if (e.key === 'Home') next = 1
    else if (e.key === 'End') next = TRUE_MAX
    else if (e.key === 'Backspace' || e.key === 'Delete') next = 0
    else return
    e.preventDefault()
    set(next)
  }
  // a finger dragged along the row chooses as it goes
  const at = e => {
    const r = box.current?.getBoundingClientRect()
    if (!r || !r.width) return null
    return Math.min(TRUE_MAX, Math.max(1, Math.ceil(((e.clientX - r.left) / r.width) * TRUE_MAX)))
  }
  const dragging = useRef(false)
  return (
    <div
      ref={box}
      id={id}
      className={`${s.true} ${readOnly ? s.trueFixed : ''}`}
      aria-readonly={readOnly || undefined}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={TRUE_MAX}
      aria-valuenow={value || 0}
      aria-valuetext={value ? trueWords(value) : 'not chosen'}
      onKeyDown={onKeyDown}
      // (the box that was just cleared is not chosen again by the same
      // touch: only moving on to another box chooses)
      onPointerDown={e => { const v = at(e); if (v == null) return; dragging.current = v; set(v === value ? null : v) }}
      onPointerMove={e => { if (!dragging.current || e.buttons === 0) return; const v = at(e); if (v != null && v !== dragging.current) { dragging.current = v; set(v) } }}
      onPointerUp={() => { dragging.current = false }}
      onPointerCancel={() => { dragging.current = false }}
      data-true={value || 0}
    >
      {Array.from({ length: TRUE_MAX }, (_, i) => (
        <span key={i} className={`${s.trueBox} ${value && i < value ? s.trueOn : ''}`} data-true-box={i + 1} />
      ))}
    </div>
  )
}
