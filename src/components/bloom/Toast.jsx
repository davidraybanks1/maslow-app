import { useEffect, useRef } from 'react'
import styles from './Toast.module.css'

/* A small confirmation at the foot of the screen, above the bar: ink, light
   words, read out politely. It goes after ms (about three seconds); an
   action ("see it ↓") may sit at its end.
     message   the words
     action    { label, onClick } or null
     onDone    () => void, when it goes */
export default function Toast({ message, action = null, onDone, ms = 3000 }) {
  const done = useRef(onDone)
  done.current = onDone
  useEffect(() => {
    if (!message) return undefined
    const t = setTimeout(() => done.current?.(), ms)
    return () => clearTimeout(t)
  }, [message, ms])
  return (
    <div className={styles.region} role="status" aria-live="polite">
      {message && (
        <div className={styles.toast}>
          <span>{message}</span>
          {action && <button type="button" className={styles.action} onClick={() => { action.onClick(); done.current?.() }}>{action.label}</button>}
        </div>
      )}
    </div>
  )
}
