import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Chip, Label } from '../../components/bloom/index.jsx'
import { ADD_TYPES, addPreset } from '../../lib/todayBloom'
import styles from './AddSheet.module.css'

const SHOWN_NEEDS = 3 // needs shown before "+ need" opens the rest

/* "add to your scroll": what to add (five ways in), then the tags, all
   optional: "for today" on by default, one of the person's needs. The button
   hands the choice to the existing capture sheet (BloomWrite), which does the
   picking, the writing and the saving; nothing is saved here.

   A bottom sheet over a dim on a phone (closes by "close", the dim, a swipe
   down or Escape); a centred panel on a desktop.
     needs  the person's needs, [{ id, name }]
     lift   the add square's box ({ left, top, width, height }) on a phone: a
            copy of it sits above the dim, so it is clear what opened the sheet
     onAdd  ({ kind, onToday, needId }) => void */
export default function AddSheet({ needs = [], onClose, onAdd, desk = false, lift = null }) {
  const [type, setType] = useState(null)
  const [onToday, setOnToday] = useState(true)
  const [needId, setNeedId] = useState(null)
  const [allNeeds, setAllNeeds] = useState(false)
  const [drag, setDrag] = useState(0)
  const sheetRef = useRef(null)
  const headRef = useRef(null)
  const start = useRef(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  // focus in on open, back to the tag on close; Escape closes
  useEffect(() => {
    const opener = document.activeElement
    headRef.current?.focus({ preventScroll: true })
    const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); closeRef.current() } }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      try { opener?.focus?.({ preventScroll: true }) } catch { /* gone */ }
    }
  }, [])

  // a swipe down on the sheet's top closes it
  const onPointerDown = e => {
    if (desk || (e.pointerType === 'mouse' && e.button !== 0)) return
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

  const shown = allNeeds || needs.length <= SHOWN_NEEDS + 1 ? needs : needs.slice(0, SHOWN_NEEDS)
  const add = () => { const p = addPreset({ type, onToday, needId }); if (p) onAdd(p) }

  return createPortal(
    <div className={`${styles.layer} ${desk ? styles.layerDesk : ''}`}>
      <div className={styles.dim} onClick={() => closeRef.current()} aria-hidden="true" />
      {lift && !desk && (
        <span className={`${styles.addSq} ${styles.lift} ${lift.left < 0 ? styles.addSqEdge : ''}`} style={{ left: lift.left, top: lift.top, width: lift.width, height: lift.height }} aria-hidden="true">
          <span className={styles.addPlus}>+</span><span className={styles.addWord}>add</span>
        </span>
      )}
      <div
        ref={sheetRef}
        className={`${styles.sheet} ${desk ? styles.sheetDesk : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-sheet-title"
        style={drag ? { transform: `translateY(${drag}px)`, transition: 'none' } : undefined}
      >
        <div className={styles.pull} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
          {!desk && <span className={styles.grab} aria-hidden="true" />}
          <div className={styles.head}>
            <h2 id="add-sheet-title" ref={headRef} tabIndex={-1} className={styles.title}>add to your scroll</h2>
            <button type="button" className={styles.close} onClick={() => closeRef.current()}>close</button>
          </div>
        </div>

        <div className={styles.types} role="group" aria-label="what to add">
          {ADD_TYPES.map(t => (
            <button
              key={t.type}
              type="button"
              className={`${styles.type} ${type === t.type ? styles.typeOn : ''}`}
              aria-pressed={type === t.type}
              onClick={() => setType(t.type)}
            >
              <span className={styles.glyph} aria-hidden="true">{t.glyph}</span>
              <span className={styles.typeName}>{t.label}</span>
            </button>
          ))}
        </div>

        <div className={styles.tags}>
          <Label faint as="div">tag it · all optional</Label>
          <div className={styles.chips}>
            <Chip small on={onToday} onClick={() => setOnToday(v => !v)}>
              <span className={styles.todayDot} aria-hidden="true">●</span> for today
            </Chip>
            {shown.map(n => (
              <Chip key={n.id} small on={needId === n.id} onClick={() => setNeedId(id => (id === n.id ? null : n.id))}>{n.name}</Chip>
            ))}
            {shown.length < needs.length && <Chip small onClick={() => setAllNeeds(true)}>+ need</Chip>}
          </div>
        </div>

        <button type="button" className={styles.addBtn} onClick={add} disabled={!type}>add to my scroll</button>
        {!type && <Label faint as="p" className={styles.pickFirst}>pick what to add first.</Label>}
      </div>
    </div>,
    document.body,
  )
}
