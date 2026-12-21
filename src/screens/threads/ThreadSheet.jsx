import { useEffect, useRef } from 'react'
import scroll from '../scroll/Scroll.module.css'
import styles from './Threads.module.css'

/* A sheet over threads (retag, inspo): the scroll's own sheet, with its
   title and "close"; Escape or a tap outside closes it. */
export default function ThreadSheet({ title, onClose, children }) {
  const box = useRef(null)
  useEffect(() => {
    const prev = document.activeElement
    box.current?.querySelector('button')?.focus()
    return () => { try { prev?.focus?.() } catch { /* gone */ } }
  }, [])
  return (
    <div className={scroll.scrim} onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={box} className={scroll.sheet} role="dialog" aria-modal="true" aria-label={title} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}>
        <div className={styles.sheetTitle}>
          <h2 className={styles.sheetWord}>{title}</h2>
          <button type="button" className={styles.link} onClick={onClose}>close</button>
        </div>
        {children}
      </div>
    </div>
  )
}
