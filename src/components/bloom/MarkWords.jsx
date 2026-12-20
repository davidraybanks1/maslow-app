import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { wordSpans, wordRange, wordsIn, validMarks, markAt, applyMark, clearMarks, onDark } from '../../lib/wordsStyle'
import { Label } from './index.jsx'
import bloom from './bloom.module.css'
import styles from './MarkWords.module.css'

// the app's own marks (as on the note tiles and the onboarding cards)
const MARK_CLS = { marker: bloom.markMarker, underline: bloom.markUnderline, box: bloom.markBox }
const BG_CLS = { white: styles.bgWhite, pink: styles.bgPink, blue: styles.bgBlue, gold: styles.bgGold, sage: styles.bgSage, green: styles.bgGreen, ink: styles.bgInk }

/* "mark words": the words large on their background. Tap a word, or drag
   across words, then choose a mark from the small bar over them: marker,
   underline, box, or clear. Tap a marked word to take up its mark again and
   change or clear it. One mark per run of words; a new one over an old one
   replaces it. Whole words only, and the words themselves never change.
   Its own full screen, over whatever opened it; "done" (or Escape) hands
   the marks back.
     text   the words as they are now
     marks  [{ s, e, k, t }] (lib/wordsStyle)
     bg     a palette key
     onDone (marks) => void */
export default function MarkWords({ text, marks: initial, bg = 'white', onDone }) {
  const [marks, setMarks] = useState(() => validMarks(text, initial))
  const [sel, setSel] = useState(null) // [first word, last word], either way round
  const [bar, setBar] = useState(null) // { top, left }
  const words = useMemo(() => wordSpans(text), [text])
  const drag = useRef(null)
  const wrapRef = useRef(null)
  const textRef = useRef(null)
  const barRef = useRef(null)
  const doneRef = useRef(null)
  const marksRef = useRef(marks)
  marksRef.current = marks
  const doneCb = useRef(onDone)
  doneCb.current = onDone

  const range = sel ? wordRange(words, sel[0], sel[1]) : null
  const lo = sel ? Math.min(sel[0], sel[1]) : -1
  const hi = sel ? Math.max(sel[0], sel[1]) : -1
  // the mark the selection is, exactly (its button shows pressed)
  const current = range ? marks.find(m => m.s === range.s && m.e === range.e)?.k || null : null

  // focus in on "done"; back where it was on close
  useEffect(() => {
    const opener = document.activeElement
    doneRef.current?.focus({ preventScroll: true })
    return () => { try { opener?.focus?.({ preventScroll: true }) } catch { /* gone */ } }
  }, [])

  // the bar floats over the first word chosen (under the last, if the
  // screen has no room above)
  useLayoutEffect(() => {
    const wrap = wrapRef.current
    if (!sel || !wrap) { setBar(null); return }
    const first = wrap.querySelector(`[data-w="${lo}"]`)
    const last = wrap.querySelector(`[data-w="${hi}"]`)
    if (!first || !last) return
    const box = wrap.getBoundingClientRect()
    const a = first.getBoundingClientRect()
    const b = last.getBoundingClientRect()
    const bw = barRef.current?.offsetWidth || 208
    const bh = barRef.current?.offsetHeight || 48
    // above the words (over the hint if need be), unless that is off the screen
    let top = a.top - box.top - bh - 10
    if (a.top - bh - 10 < 8) top = b.bottom - box.top + 10
    const left = Math.max(0, Math.min(a.left - box.left, box.width - bw))
    setBar(p => (p && p.top === top && p.left === left ? p : { top, left }))
  }, [sel, lo, hi, marks])

  const indexAt = (x, y) => {
    const el = document.elementFromPoint?.(x, y)?.closest?.('[data-w]')
    return el && textRef.current?.contains(el) ? Number(el.dataset.w) : null
  }
  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const el = e.target.closest?.('[data-w]')
    if (!el) { setSel(null); return }
    const i = Number(el.dataset.w)
    drag.current = { anchor: i, moved: false }
    setSel([i, i])
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  function onPointerMove(e) {
    const d = drag.current
    if (!d) return
    const j = indexAt(e.clientX, e.clientY)
    if (j == null) return
    if (j !== d.anchor) d.moved = true
    setSel(s => (s && s[1] === j ? s : [d.anchor, j]))
  }
  function onPointerUp() {
    const d = drag.current
    drag.current = null
    if (!d || d.moved) return
    // a tap on a marked word takes up its whole mark
    const m = markAt(marksRef.current, words[d.anchor].s)
    if (m) setSel(wordsIn(words, m))
  }

  const mark = k => { setMarks(ms => (k ? applyMark(text, ms, range, k) : clearMarks(text, ms, range))); setSel(null) }
  const done = () => doneCb.current(marksRef.current)
  function onKeyDown(e) {
    if (e.key !== 'Escape') return
    e.preventDefault(); e.stopPropagation()
    if (sel) setSel(null)
    else done()
  }

  // the words, each its own span, runs of marked words inside their mark
  const nodes = []
  let pos = 0
  let w = 0
  const word = i => <span key={`w${i}`} data-w={i} className={i >= lo && i <= hi ? styles.sel : undefined}>{text.slice(words[i].s, words[i].e)}</span>
  while (w < words.length) {
    const at = words[w]
    if (at.s > pos) nodes.push(text.slice(pos, at.s))
    const m = marks.find(x => x.s === at.s)
    if (m) {
      const inner = []
      let p = at.s
      while (w < words.length && words[w].s < m.e) {
        if (words[w].s > p) inner.push(text.slice(p, words[w].s))
        inner.push(word(w))
        p = words[w].e
        w++
      }
      nodes.push(<span key={`m${m.s}`} className={MARK_CLS[m.k]} data-mark={m.k}>{inner}</span>)
      pos = p
    } else {
      nodes.push(word(w))
      pos = at.e
      w++
    }
  }
  if (pos < text.length) nodes.push(text.slice(pos))

  return createPortal(
    <div className={styles.screen} role="dialog" aria-modal="true" aria-labelledby="mark-words-title" onKeyDown={onKeyDown}>
      <div className={styles.inner}>
        <div className={styles.head}>
          <h2 id="mark-words-title" className={styles.title}>mark words</h2>
          <button ref={doneRef} type="button" className={styles.done} onClick={done}>done</button>
        </div>
        <Label faint as="p" className={styles.hint}>drag across words, then choose a mark</Label>
        <div ref={wrapRef} className={styles.wrap}>
          <p
            ref={textRef}
            className={`${styles.text} ${BG_CLS[bg] || styles.bgWhite} ${onDark(bg) ? styles.dark : ''}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={() => { drag.current = null }}
          >{nodes}</p>
          {sel && (
            <div ref={barRef} className={styles.bar} role="toolbar" aria-label="mark the words chosen" style={bar ? { top: bar.top, left: bar.left } : { visibility: 'hidden' }}>
              {['marker', 'underline', 'box'].map(k => (
                <button key={k} type="button" className={styles.barBtn} aria-label={k} aria-pressed={current === k} onClick={() => mark(k)}>
                  <span className={MARK_CLS[k]}>ab</span>
                </button>
              ))}
              <button type="button" className={styles.barBtn} aria-label="clear" onClick={() => mark(null)}>ab</button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
