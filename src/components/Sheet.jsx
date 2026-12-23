import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import styles from './Sheet.module.css'

// Bottom sheet. Rendered into <body> so no transformed ancestor can trap its
// fixed positioning. Escape and the scrim close it; focus moves in on open and
// returns to whatever opened it on close.
//   variant    'flush': the Bloom Scroll look (ground, a 2px ink rule on top),
//              used by the profile and its pages; the default is left as it was
//   kicker     flush only: the small mono label on the top row ("move", "tag")
//   closeText  flush only: a plain close word on the right of that row
// The flush parts (headline, choice rows, buttons, field) are the classes in
// Sheet.module.css; a caller imports that module for them.
export default function Sheet({ label, onClose, children, variant, kicker, closeText }) {
  const [on, setOn] = useState(false)
  const ref = useRef(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    const opener = document.activeElement
    const raf = requestAnimationFrame(() => setOn(true))
    const t = setTimeout(() => { ref.current?.focus({ preventScroll: true }) }, 0)
    function onKey(e) { if (e.key === 'Escape') closeRef.current() }
    document.addEventListener('keydown', onKey)
    return () => {
      cancelAnimationFrame(raf)
      clearTimeout(t)
      document.removeEventListener('keydown', onKey)
      if (opener && typeof opener.focus === 'function') {
        try { opener.focus({ preventScroll: true }) } catch { /* element gone */ }
      }
    }
  }, [])

  return createPortal(
    <>
      <div className={`${styles.scrim} ${on ? styles.scrimOn : ''}`} onClick={() => closeRef.current()} />
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className={`${styles.sheet} ${variant === 'flush' ? styles.flush : ''} ${on ? styles.sheetOn : ''}`}
        style={{ outline: 'none' }}
      >
        {(kicker || closeText) && (
          <div className={styles.top}>
            <span className={styles.kicker}>{kicker}</span>
            {closeText && <button type="button" className={styles.closeText} onClick={() => closeRef.current()}>{closeText}</button>}
          </div>
        )}
        {children}
      </div>
    </>,
    document.body,
  )
}
