import { useEffect, useState } from 'react'
import styles from './LoadingScreen.module.css'
import ScrollRows from './ScrollRows'
import { APP_NAME } from '../lib/brand'

/* The launch, shown once a day (phase 53b): the name rolls by and stops.

   Two layers of the same rows move together: a faint one, and over it one in
   full ink that shows only through a window two rows tall. So a word turns
   black as it passes through the middle and goes faint as it leaves. It rolls
   up by eight rows and stops with "bloom / scroll" in the window (2.1s), by
   transform only, so it stays smooth while the app loads behind it. With
   reduced motion it is there, stopped.

   It does not start in the fallback letters: it waits for the headline face,
   FONT_WAIT_MS at most, and tells App when it starts (onStart), which holds
   it for RITUAL_MS from then and fades it out.

   The rows are hidden from a screen reader, which hears the greeting.

   ABOVE and BELOW are the rows drawn before and after the window's two: enough
   that no part of the tallest screen is without one at any moment (the rows
   start eight lower than they end). */
export const FONT_WAIT_MS = 300
const ROLL_ROWS = 8
const ABOVE = ROLL_ROWS + 16
const BELOW = 30

export default function LoadingScreen({ greeting = 'Hey, you', fading = false, onStart }) {
  const [rolling, setRolling] = useState(false)
  useEffect(() => {
    let live = true
    const start = () => { if (live) { live = false; setRolling(true); onStart?.() } }
    const wait = setTimeout(start, FONT_WAIT_MS)
    let face = null
    try { face = document.fonts?.load('800 100px "Schibsted Grotesk"', 'bloom scroll') } catch { /* no font loading here: the wait decides */ }
    if (face) face.then(start, start)
    return () => { live = false; clearTimeout(wait) }
  }, []) // (once, when it opens)

  return (
    <div
      className={`${styles.overlay} ${fading ? styles.overlayFading : ''}`}
      role="status"
      aria-live="polite"
      data-launch={rolling ? 'rolling' : 'waiting'}
    >
      <div className={`${styles.stage} ${rolling ? styles.rolling : ''}`} aria-hidden="true">
        <div className={styles.faint} data-launch-faint="">
          <div className={`${styles.roll} ${styles.rollFaint}`} data-launch-roll=""><ScrollRows from={-ABOVE} to={1 + BELOW} /></div>
        </div>
        <div className={styles.window} data-launch-window="">
          <div className={`${styles.roll} ${styles.rollInk}`} data-launch-roll=""><ScrollRows from={-ROLL_ROWS} to={1} /></div>
        </div>
      </div>
      <span className={styles.srOnly}>{greeting} — welcome to {APP_NAME}</span>
    </div>
  )
}
