import { useEffect, useRef, useState } from 'react'
import OverBody from './OverBody'
import { useKeyboardInset } from '../lib/keyboard'
import { useEscapeLayer } from '../lib/escape'
import styles from './Sheet.module.css'

// Bottom sheet. Rendered into <body> so no transformed ancestor can trap its
// fixed positioning (on a desktop, into the sidebar: see OverBody). Escape and the scrim close it; focus moves in on open and
// returns to whatever opened it on close.
//   variant    'flush': the Bloom Scroll look (ground, a 2px ink rule on top),
//              used by the profile and its pages; the default is left as it was
//   kicker     flush only: the small mono label on the top row ("move", "tag")
//   closeText  flush only: a plain close word on the right of that row
//   aboveKeyboard  for a sheet with a field and things under it: while the
//              software keyboard covers part of the screen the sheet sits on
//              top of the keys and is no taller than the room left, so what
//              is under the field can be scrolled to (phase 41)
// The flush parts (headline, choice rows, buttons, field) are the classes in
// Sheet.module.css; a caller imports that module for them.
export default function Sheet({ label, onClose, children, variant, kicker, closeText, aboveKeyboard = false }) {
  const kb = useKeyboardInset()
  const lift = aboveKeyboard && kb > 0 ? { bottom: kb, maxHeight: `calc(100% - ${kb}px - var(--safe-top, 0px) - 8px)`, paddingBottom: 18 } : null
  const [on, setOn] = useState(false)
  const ref = useRef(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  // Escape closes this sheet only while nothing is open over it
  useEscapeLayer(() => closeRef.current())

  useEffect(() => {
    const opener = document.activeElement
    const raf = requestAnimationFrame(() => setOn(true))
    // focus goes to the sheet itself, or to the one thing in it that asks to
    // start with it (data-autofocus: the create sheet's name field)
    const t = setTimeout(() => { (ref.current?.querySelector('[data-autofocus]') || ref.current)?.focus({ preventScroll: true }) }, 0)
    return () => {
      cancelAnimationFrame(raf)
      clearTimeout(t)
      if (opener && typeof opener.focus === 'function') {
        try { opener.focus({ preventScroll: true }) } catch { /* element gone */ }
      }
    }
  }, [])

  return (
    <OverBody>
      <div className={`${styles.scrim} ${on ? styles.scrimOn : ''}`} onClick={() => closeRef.current()} />
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className={`${styles.sheet} ${variant === 'flush' ? styles.flush : ''} ${on ? styles.sheetOn : ''}`}
        style={{ outline: 'none', ...lift }}
        data-lifted={lift ? '' : undefined}
      >
        {(kicker || closeText) && (
          <div className={styles.top}>
            <span className={styles.kicker}>{kicker}</span>
            {closeText && <button type="button" className={styles.closeText} onClick={() => closeRef.current()}>{closeText}</button>}
          </div>
        )}
        {children}
      </div>
    </OverBody>
  )
}
