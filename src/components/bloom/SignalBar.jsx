import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useSignal, hideSignal, signalWords } from '../../lib/signal'
import { outbox, readSetAside, clearSetAside, NEEDS_SIGNAL } from '../../lib/sync'
import Sheet from '../Sheet'
import styles from './SignalBar.module.css'

/* The quiet bar (phase 45b): one ink strip under the top bar on Today,
   Threads and Data, only while something the person made has waited a few
   seconds to be sent: "no signal. 5 things kept on this phone." Then "all
   sent." for two seconds, then nothing. ✕ hides it until the number goes up.

   It sits in the page, so it covers nothing. Coming and going changes the
   page's height, so that is only done while no finger is down and the page
   is at its top (the only place the bar is seen); until then what is drawn
   stays as it was. Its words change freely.

   It is read out politely once when it comes, not each time the number
   changes: the strip itself is not a live region, and a hidden one beside
   it holds the words it came with.
     desk   in the desktop's main column (no bleed to the page's edges) */

// whether a finger is on the screen, for every bar there is
let fingers = 0
if (typeof window !== 'undefined') {
  const count = e => { fingers = e.touches ? e.touches.length : 0 }
  for (const name of ['touchstart', 'touchend', 'touchcancel']) window.addEventListener(name, count, { passive: true, capture: true })
}
const scroller = () => (typeof document === 'undefined' ? null : document.querySelector('[data-scroll]'))
const mayMove = () => fingers === 0 && (scroller()?.scrollTop || 0) <= 2

export default function SignalBar({ desk = false }) {
  const want = useSignal()
  const [drawn, setDrawn] = useState(() => (mayMove() ? want : { kind: null, count: 0 }))
  const [said, setSaid] = useState('')
  const [aside, setAside] = useState(false)
  const wantRef = useRef(want)
  wantRef.current = want

  // what is drawn follows what is wanted: at once when the bar's being
  // there does not change, otherwise when the page may move
  useLayoutEffect(() => {
    const same = !!want.kind === !!drawn.kind
    if (same || mayMove()) {
      if (want.kind !== drawn.kind || want.count !== drawn.count) setDrawn(want)
      return undefined
    }
    const tryNow = () => { if (mayMove()) setDrawn(wantRef.current) }
    const el = scroller()
    window.addEventListener('touchend', tryNow, { passive: true })
    window.addEventListener('touchcancel', tryNow, { passive: true })
    el?.addEventListener('scroll', tryNow, { passive: true })
    return () => {
      window.removeEventListener('touchend', tryNow)
      window.removeEventListener('touchcancel', tryNow)
      el?.removeEventListener('scroll', tryNow)
    }
  }, [want, drawn])

  // read out once when it comes, and once when everything has gone
  const group = drawn.kind === 'offline' || drawn.kind === 'unsent' ? 'waiting' : drawn.kind
  useEffect(() => { setSaid(group ? signalWords(drawn) : '') }, [group])

  const words = signalWords(drawn)
  return (
    <>
      {/* (out of the page's own flow, so the page is laid out as without it) */}
      {createPortal(<span className={styles.said} role="status" aria-live="polite" data-signal-said="">{said}</span>, document.body)}
      {drawn.kind && (
        <div className={`${styles.bar} ${desk ? styles.desk : ''}`} data-signal-bar={drawn.kind}>
          <span className={styles.words}>{words}</span>
          {drawn.kind === 'aside'
            ? <button type="button" className={styles.see} onClick={() => setAside(true)}>see</button>
            : drawn.kind !== 'sent' && <button type="button" className={styles.hide} aria-label="hide this" onClick={hideSignal}><span aria-hidden="true">✕</span></button>}
        </div>
      )}
      {aside && <SetAside onClose={() => setAside(false)} />}
    </>
  )
}

/* The words the server would not take, kept on the phone so they are not
   lost: each can be read and copied, and they stay until the person says
   they are done with them. */
function SetAside({ onClose }) {
  const userId = outbox.user()
  const list = userId ? readSetAside(userId) : []
  const [copied, setCopied] = useState(null)
  const copy = async (text, i) => {
    try { await navigator.clipboard.writeText(text); setCopied(i) } catch { setCopied(null) }
  }
  return (
    <Sheet variant="flush" label="not saved" onClose={onClose}>
      <div className={styles.sheet} data-sheet="set-aside">
        <span className={styles.label}>not saved</span>
        <p className={styles.sheetText}>these could not be saved. they are kept on this phone until you are done with them.</p>
        <ul className={styles.list}>
          {list.map((x, i) => (
            <li key={i} className={styles.item}>
              <p className={styles.text}>{x.text}</p>
              <button type="button" className={styles.copy} onClick={() => copy(x.text, i)}>{copied === i ? 'copied' : 'copy'}</button>
            </li>
          ))}
        </ul>
        <button type="button" className={styles.solid} onClick={() => { if (userId) clearSetAside(userId); onClose() }}>i’m done with these</button>
        <button type="button" className={styles.plain} onClick={onClose}>keep them for now</button>
      </div>
    </Sheet>
  )
}

/* A load that failed with nothing loaded already: never "nothing here yet".
     onRetry   () => void
     as        'p', or 'span' where it stands inside a line of its own */
export function NeedsSignal({ onRetry, className = '', as: Tag = 'p' }) {
  return (
    <Tag className={`${Tag === 'p' ? styles.needs : ''} ${className}`} role="status" data-needs-signal="">
      this needs a signal to load.{' '}
      {onRetry && <button type="button" className={styles.retry} onClick={onRetry}>try again</button>}
    </Tag>
  )
}

// what a write that cannot wait says when it cannot go (a photo, a sound, a
// need, a practice, a tag, an edit, a delete)
export { NEEDS_SIGNAL }
