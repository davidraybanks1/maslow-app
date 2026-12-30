import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { setJournalAnchor } from '../../lib/store'
import { failedWords } from '../../lib/sync'
import { ROSE_CHIP_ON, ROSE_CHIP_OFF } from '../../lib/anchors'
import { knownRatio } from '../../lib/imageRatio'
import ImageWithOverlay from '../../components/bloom/ImageWithOverlay'
import { Chip, Label } from '../../components/bloom/index.jsx'
import { useScrollEdit, ScrollEditForm, PictureActions } from '../scroll/ScrollEditForm'
import { usePageSide } from '../../lib/pageSide'
import styles from './TodayBloom.module.css'

/* Two parts of an opened card (OpenCard, and the desktop's pane), kept here
   from the card that used to open in place on a wall. That card itself
   (KeptOpen) is gone: since phase 37 on a phone and phase 49 on a desktop
   every tile opens as OpenCard, and no wall drew it. */

// What a line on the wall offers, opened: "on today" (on: it takes the line
// off the wall; it stays in its own day), the rose chip, and "add to
// this", which opens the write screen continuing it, as its row in "your
// day" does. Nothing here changes its words.
export function LineActions({ row, userId, onToggle }) {
  const navigate = useNavigate()
  const side = usePageSide()
  const [error, setError] = useState(null)
  async function toggleAnchor() {
    const next = !row.anchor
    setError(null)
    const { error: e } = await setJournalAnchor(userId, row.id, next)
    if (e) { setError(failedWords(e, 'couldn’t change that. try again.')); return }
    window.dispatchEvent(new CustomEvent('maslow:entry-updated', { detail: { entry: { ...row, anchor: next } } }))
  }
  function addTo() {
    // (phase 49c) on a desktop it opens on the right, the line above the writer
    if (side) { side.openPane({ kind: 'entry', mode: 'adds', row, answers: [] }); return }
    // (the card it is on has a step in the history, phase 50: the write
    // screen takes that step's place, so coming back is to the wall)
    navigate('/line', { replace: !!window.history.state?.usr?.side, state: { continues: { id: row.id, entry: row.entry, created_at: row.created_at, mood_band: row.mood_band || null, mood_feeling: row.mood_feeling || null } } })
  }
  return (
    <>
      <div className={styles.openChips} role="group" aria-label="this line">
        {onToggle && (
          <Chip small on={!!row.on_today} onClick={() => onToggle(row)} aria-label={row.on_today ? 'take off today' : 'put on today'}>
            on today
          </Chip>
        )}
        {/* (51e) a line becomes a rose here, from the line itself */}
        <Chip small on={!!row.anchor} onClick={toggleAnchor}>{row.anchor ? ROSE_CHIP_ON : ROSE_CHIP_OFF}</Chip>
      </div>
      {error && <Label as="p" role="alert">{error}</Label>}
      <div className={styles.openActions}>
        <button type="button" className={styles.openAction} onClick={addTo}>add to this ↓</button>
      </div>
    </>
  )
}

// The photo's box: at its own proportions when they're known (up to most of
// the screen's height), else a tall box it sits inside whole.
function imgBox(row) {
  const r = knownRatio(row)
  return r
    ? { className: `${styles.openImg} ${styles.openImgSized}`, style: { aspectRatio: String(r) } }
    : { className: styles.openImg }
}

// The scroll's editor, inside the opened card (mounted fresh each time, so
// it starts from the card as it is saved). Saving announces the new row
// (maslow:entry-updated) and Today's wall takes it; delete removes the card.
// withMood: the form offers its mood too (Threads).
export function KeptEdit({ row, canvas, userId, onDone, withMood = false }) {
  const edit = useScrollEdit(row, { bloom: true, onSaved: onDone, onDeleted: () => {}, onClose: onDone })
  const box = useRef(null)
  useEffect(() => { box.current?.querySelector('textarea, input')?.focus({ preventScroll: true }) }, [])
  function onKeyDown(e) {
    if (e.key === 'Escape') { if (edit.editing || edit.marking) return; e.stopPropagation(); onDone() }
    else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); edit.save() }
  }
  return (
    <div ref={box} className={styles.openEdit} onKeyDown={onKeyDown}>
      {row.image_url && edit.kind === 'photo' && (
        <div>
          <div {...imgBox(row)}>
            <ImageWithOverlay src={row.image_url} overlay={edit.overlay} show={!edit.showOriginal} fit="contain" alt={row.kind === 'screenshot' ? 'screenshot' : 'photo'} />
          </div>
          <PictureActions edit={edit} />
        </div>
      )}
      <ScrollEditForm edit={edit} canvas={canvas} userId={userId} idPrefix={`kept-${row.id}`} withAnchor withMood={withMood} />
    </div>
  )
}
