import { useEffect, useRef, useState } from 'react'
import ImageWithOverlay, { textStyle, MarkShape } from './ImageWithOverlay'
import { cleanOverlay, cleanMark, rectBetween, stepSize, clamp01, TEXT_STYLES, TEXT_SIZES, TEXT_COLORS, MARK_TYPES, MAX_TEXTS } from '../../lib/overlay'
import OverBody from '../OverBody'
import styles from './OverlayEditor.module.css'
import iwo from './ImageWithOverlay.module.css'

const SIZE_WORD = { s: 'small', m: 'medium', l: 'large' }
const SWATCH = { white: '#ffffff', ink: 'var(--bloom-ink)', red: 'var(--bloom-signal)' }
const NEW_TEXT = { text: '', style: 'headline', size: 'l', color: 'white', x: 0.06, y: 0.58 }
let seq = 0
const withIds = list => list.map(t => ({ ...t, _id: ++seq }))

/* Text and marks over a photo or screenshot, as data on top of it. Two tabs:
   text (type, drag to move, pinch or a size control to resize; three styles,
   sizes and colours) and highlight (marker, underline, box, spotlight; red or
   ink; undo and clear). Done hands back the cleaned overlay; the picture is
   never changed. Nothing here reads what is in the picture.
     tab   which tab to open on ('text' | 'highlight') */
export default function OverlayEditor({ src, kind = 'photo', overlay, tab: startTab = 'text', onDone, onCancel }) {
  const start = cleanOverlay(overlay) || { texts: [], marks: [] }
  const [tab, setTab] = useState(startTab)
  const [texts, setTexts] = useState(() => withIds(start.texts))
  const [marks, setMarks] = useState(start.marks)
  const [sel, setSel] = useState(() => (startTab === 'text' && start.texts.length ? 0 : null))
  const [tool, setTool] = useState('marker')
  const [markColor, setMarkColor] = useState('red')
  const [drawing, setDrawing] = useState(null)
  const [box, setBox] = useState(null)
  const layer = useRef(null)
  const gesture = useRef({ pointers: new Map(), drag: null, pinch: null, draw: null })
  const input = useRef(null)
  const dialog = useRef(null)

  useEffect(() => {
    const prev = document.activeElement
    dialog.current?.focus()
    return () => { try { prev?.focus?.() } catch { /* gone */ } }
  }, [])

  const current = sel != null ? texts[sel] : null
  const setText = (i, patch) => setTexts(ts => ts.map((t, j) => (j === i ? { ...t, ...patch } : t)))
  function addText() {
    if (texts.length >= MAX_TEXTS) return
    const t = { ...NEW_TEXT, y: Math.min(0.85, NEW_TEXT.y + texts.length * 0.08), _id: ++seq }
    setTexts(ts => [...ts, t])
    setSel(texts.length)
    setTab('text')
    setTimeout(() => input.current?.focus(), 0)
  }
  function removeText() {
    if (sel == null) return
    setTexts(ts => ts.filter((_, j) => j !== sel))
    setSel(null)
  }

  // a point on the picture, as fractions of it
  function at(e) {
    const r = layer.current.getBoundingClientRect()
    return { x: clamp01((e.clientX - r.left) / r.width), y: clamp01((e.clientY - r.top) / r.height) }
  }

  function onPointerDown(e) {
    const g = gesture.current
    g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    layer.current.setPointerCapture?.(e.pointerId)
    if (g.pointers.size === 2 && tab === 'text' && sel != null) {
      // two fingers: pinch to resize the chosen text
      const [a, b] = [...g.pointers.values()]
      g.pinch = { base: Math.hypot(a.x - b.x, a.y - b.y) || 1 }
      g.pinched = true
      g.drag = null
      return
    }
    if (tab === 'text') {
      const idx = Number(e.target.closest('[data-text]')?.dataset.text)
      if (Number.isInteger(idx)) {
        setSel(idx)
        g.drag = { idx, from: at(e), x: texts[idx].x, y: texts[idx].y }
      } else if (g.pointers.size === 1) {
        // a tap on the bare picture lets go of the text, unless it turns into a pinch
        g.tapEmpty = true
        g.pinched = false
      }
    } else {
      const p = at(e)
      g.draw = { from: p }
      setDrawing({ type: tool, color: markColor, rect: rectBetween(p, p) })
    }
  }
  function onPointerMove(e) {
    const g = gesture.current
    if (!g.pointers.has(e.pointerId)) return
    g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (g.pinch && g.pointers.size >= 2 && sel != null) {
      const [a, b] = [...g.pointers.values()]
      const ratio = Math.hypot(a.x - b.x, a.y - b.y) / g.pinch.base
      if (ratio > 1.3 || ratio < 0.77) {
        setText(sel, { size: stepSize(texts[sel].size, ratio > 1 ? 1 : -1) })
        g.pinch.base = Math.hypot(a.x - b.x, a.y - b.y) || 1
      }
      return
    }
    if (g.drag) {
      const p = at(e)
      setText(g.drag.idx, { x: clamp01(g.drag.x + p.x - g.drag.from.x), y: clamp01(g.drag.y + p.y - g.drag.from.y) })
    } else if (g.draw) {
      setDrawing(d => (d ? { ...d, rect: rectBetween(g.draw.from, at(e)) } : d))
    }
  }
  function onPointerUp(e) {
    const g = gesture.current
    g.pointers.delete(e.pointerId)
    if (g.pointers.size < 2) g.pinch = null
    if (g.draw) {
      const mark = cleanMark({ type: tool, color: markColor, rect: rectBetween(g.draw.from, at(e)) })
      if (mark) setMarks(ms => [...ms, mark])
      g.draw = null
      setDrawing(null)
    }
    if (!g.pointers.size) {
      if (g.tapEmpty && !g.pinched && !g.drag) setSel(null)
      g.tapEmpty = false
      g.drag = null
    }
  }

  // the keyboard moves the chosen text (shift for bigger steps)
  function onTextKey(e, i) {
    const step = e.shiftKey ? 0.05 : 0.01
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key]
    if (!d) return
    e.preventDefault()
    setText(i, { x: clamp01(texts[i].x + d[0]), y: clamp01(texts[i].y + d[1]) })
  }

  function done() { onDone(cleanOverlay({ texts, marks })) }
  function onKeyDown(e) {
    if (e.key === 'Escape') { e.stopPropagation(); onCancel() }
  }

  const title = tab === 'text' ? `text on ${kind === 'screenshot' ? 'screenshot' : 'photo'}` : `highlight on ${kind === 'screenshot' ? 'screenshot' : 'photo'}`
  const coarse = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches

  return (
    <OverBody side="page">
    <div className={styles.scrim}>
      <div ref={dialog} className={styles.dialog} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onKeyDown={onKeyDown}>
        <div className={styles.head}>
          <button type="button" className={styles.cancel} onClick={onCancel}>cancel</button>
          <span className={styles.title}>{title}</span>
          <button type="button" className={styles.done} onClick={done}>done</button>
        </div>

        <div className={styles.stage}>
          <ImageWithOverlay src={src} overlay={{ texts: [], marks }} hideTexts fit="contain" onBox={setBox}>
            <div
              ref={layer}
              data-draw-surface=""
              className={`${styles.layer} ${tab === 'highlight' ? styles.drawLayer : ''}`}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
            >
              {drawing && drawing.type !== 'spotlight' && <MarkShape m={drawing} width={box?.width || 300} />}
              {drawing && drawing.type === 'spotlight' && (
                <span className={styles.spotDraft} style={{ left: `${drawing.rect.x * 100}%`, top: `${drawing.rect.y * 100}%`, width: `${drawing.rect.w * 100}%`, height: `${drawing.rect.h * 100}%` }} />
              )}
              {texts.map((t, i) => (
                <button
                  key={t._id}
                  type="button"
                  data-text={i}
                  className={`${iwo.text} ${iwo[t.style]} ${styles.textBlock} ${sel === i && tab === 'text' ? styles.textOn : ''} ${tab !== 'text' ? styles.textQuiet : ''}`}
                  style={textStyle(t, box?.width || 300)}
                  aria-label={`text: ${t.text || 'empty'}. arrow keys move it`}
                  aria-pressed={sel === i}
                  onKeyDown={e => onTextKey(e, i)}
                  onClick={() => { setSel(i); setTab('text') }}
                >{t.text || 'your words'}</button>
              ))}
            </div>
          </ImageWithOverlay>
          <span className={styles.hint} aria-hidden="true">
            {tab === 'text'
              ? (texts.length ? `drag to move · ${coarse ? 'pinch' : 'size below'} to resize` : 'add text, then drag it where it goes')
              : 'drag across the part that matters'}
          </span>
        </div>

        <div className={styles.panel}>
          <div className={styles.tabs} role="tablist" aria-label="edit">
            <button type="button" role="tab" aria-selected={tab === 'text'} className={`${styles.tab} ${tab === 'text' ? styles.tabOn : ''}`} onClick={() => setTab('text')}>text</button>
            <button type="button" role="tab" aria-selected={tab === 'highlight'} className={`${styles.tab} ${tab === 'highlight' ? styles.tabOn : ''}`} onClick={() => { setTab('highlight'); setSel(null) }}>highlight</button>
          </div>

          {tab === 'text' ? (
            current ? (
              <div className={styles.controls}>
                <label className={styles.field}>
                  <span className={styles.label}>your words</span>
                  <textarea ref={input} className={styles.words} rows={2} maxLength={200} value={current.text} onChange={e => setText(sel, { text: e.target.value })} />
                </label>
                <span className={styles.label} id="ov-style">style</span>
                <div className={styles.seg} role="group" aria-labelledby="ov-style">
                  {TEXT_STYLES.map(s => <button key={s} type="button" aria-pressed={current.style === s} className={current.style === s ? styles.segOn : ''} onClick={() => setText(sel, { style: s })}>{s}</button>)}
                </div>
                <span className={styles.label} id="ov-size">size</span>
                <div className={styles.seg} role="group" aria-labelledby="ov-size">
                  {TEXT_SIZES.map(s => <button key={s} type="button" aria-pressed={current.size === s} className={current.size === s ? styles.segOn : ''} onClick={() => setText(sel, { size: s })}>{SIZE_WORD[s]}</button>)}
                </div>
                <div className={styles.row}>
                  <span className={styles.swatches} role="group" aria-label="colour">
                    {TEXT_COLORS.map(c => <button key={c} type="button" aria-label={c} aria-pressed={current.color === c} className={`${styles.swatch} ${current.color === c ? styles.swatchOn : ''}`} style={{ background: SWATCH[c] }} onClick={() => setText(sel, { color: c })} />)}
                  </span>
                  <span className={styles.rowEnd}>
                    {texts.length < MAX_TEXTS && <button type="button" className={styles.small} onClick={addText}>+ more text</button>}
                    <button type="button" className={styles.small} onClick={removeText}>remove text</button>
                  </span>
                </div>
              </div>
            ) : (
              <div className={styles.controls}>
                <button type="button" className={styles.add} onClick={addText} disabled={texts.length >= MAX_TEXTS}>Aa add text</button>
                {texts.length > 0 && <span className={styles.label}>or tap a text on the picture to change it</span>}
              </div>
            )
          ) : (
            <div className={styles.controls}>
              <div className={styles.seg} role="group" aria-label="mark">
                {MARK_TYPES.map(m => <button key={m} type="button" aria-pressed={tool === m} className={tool === m ? styles.segOn : ''} onClick={() => setTool(m)}>{m}</button>)}
              </div>
              <div className={styles.row}>
                <span className={styles.swatches} role="group" aria-label="colour">
                  {['red', 'ink'].map(c => <button key={c} type="button" aria-label={c} aria-pressed={markColor === c} className={`${styles.swatch} ${markColor === c ? styles.swatchOn : ''}`} style={{ background: SWATCH[c] }} onClick={() => setMarkColor(c)} />)}
                </span>
                <span className={styles.rowEnd}>
                  <button type="button" className={styles.small} onClick={() => setMarks(ms => ms.slice(0, -1))} disabled={!marks.length}>undo</button>
                  <button type="button" className={styles.small} onClick={() => setMarks([])} disabled={!marks.length}>clear marks</button>
                </span>
              </div>
            </div>
          )}
          <span className={styles.note}>your original stays untouched. text and marks sit on top and can be changed any time.</span>
        </div>
      </div>
    </div>
    </OverBody>
  )
}
