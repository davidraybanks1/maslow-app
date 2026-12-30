import { useEffect, useRef, useState } from 'react'
import { shortDate } from '../../lib/bloom'
import { formatClock } from '../../lib/formatTime'
import { hasClock } from '../../lib/dayLines'
import { needName } from '../../lib/constants'
import { tileKind, tileMarks } from '../../lib/todayBloom'
import { isBloom } from '../../lib/threads'
import { useNavigate } from 'react-router-dom'
import { loadRewriteFor, setJournalAnchor } from '../../lib/store'
import { failedWords } from '../../lib/sync'
import { ROSE_CHIP_ON, ROSE_CHIP_OFF } from '../../lib/anchors'
import { overlayText } from '../../lib/overlay'
import { knownRatio } from '../../lib/imageRatio'
import { isBg, onDark } from '../../lib/wordsStyle'
import ImageWithOverlay from '../../components/bloom/ImageWithOverlay'
import { Chip, Label, markedText } from '../../components/bloom/index.jsx'
import { useScrollEdit, ScrollEditForm, PictureActions } from '../scroll/ScrollEditForm'
import SoundOpen from './SoundOpen'
import LinkView, { ReadIt } from './LinkView'
import { usePageSide } from '../../lib/pageSide'
import styles from './TodayBloom.module.css'

// a field (or a chosen background) on an opened card
const OPEN_FIELD = {
  pink: styles.noteOpenPink, blue: styles.noteOpenBlue, gold: styles.noteOpenGold,
  sage: styles.noteOpenSage, green: styles.noteOpenGreen, ink: styles.noteOpenInk,
}
const fieldClass = key => `${OPEN_FIELD[key] || ''} ${onDark(key) ? styles.openDark : ''}`

const WHAT = { photo: 'the photo', link: 'the link', quote: 'the quote', entry: 'the whole entry', sound: 'the sound' }

/* A card opened in place on a desktop wall, across the full width: everything
   saved on it. (On a phone every tile opens full screen instead: OpenCard,
   phase 37.) Its date and time at the top (the only place they show); the photo with its own words ("view photo" for the old full-screen
   view), a link as it opens everywhere (LinkView and "read it"), a
   quote and its source, or the whole entry, or a sound (SoundOpen: it plays
   from the tap that opened it); the person's own "in my words" line (a
   sound's own line, or a rewrite's that pinned it); its "on today" chip (a
   bloom's quick way on or off Today: it never touches the need); "edit" and
   "fold ↑". Not a page and not a dialog: the
   wall moves down to make room, and fold puts it back.
   "edit" turns it into the scroll's own editor (ScrollEditForm), in place:
   its words, need, the today tag, and delete. Escape cancels the edit,
   then folds.
     id        the element id the tile's aria-controls names
     canvas    the person's needs, for the need chips
     onToggle  (row) => void, the today chip
     onImage   (url) => void, the full-screen photo
     onFold    () => void */
// editable (default true): false is Today's wall with edit mode off. The card
// is read-only: what is saved on it and nothing that changes it (no "edit",
// no today chip), and a tap on it anywhere but a control folds it.
// asLine (Today's wall, phase 33): the row is a written line tagged on today,
// not a bloom. It shows the whole line and only what a line can do: take it
// off today, the anchors chip and "add to this" (LineActions), the same with
// edit mode on or off. A line's words cannot be edited yet: no "edit" here.
export default function KeptOpen({ row, id, userId, canvas, onToggle, onImage, onFold, editable: mayEdit = true, asLine = false, mood = false }) {
  const kind = tileKind(row)
  const editable = mayEdit && !asLine // the bloom editor is never a line's
  const [line, setLine] = useState(null)
  const [editing, setEditing] = useState(false)
  const foldRef = useRef(null)
  const editRef = useRef(null)
  const was = useRef(false)

  useEffect(() => { foldRef.current?.focus({ preventScroll: true }) }, [])
  // edit mode turned off while the editor is open: back to the card as saved
  useEffect(() => { if (!editable) setEditing(false) }, [editable])
  useEffect(() => {
    let live = true
    loadRewriteFor(userId, row.id).then(r => { if (live) setLine(r?.one_line || null) })
    return () => { live = false }
  }, [userId, row.id])
  // back from the editor: focus on "edit" again
  useEffect(() => {
    if (was.current && !editing && editable) editRef.current?.focus({ preventScroll: true })
    was.current = editing
  }, [editing, editable])

  function onKeyDown(e) {
    if (e.key !== 'Escape' || editing) return // the editor cancels itself first
    e.stopPropagation(); onFold()
  }

  // the date, the time and its need (when it has one): shown here only,
  // never on the tile
  const when = [
    shortDate(row.date_key || row.created_at),
    row.created_at && hasClock(row) ? formatClock(row.created_at) : '',
    row.need_id ? needName(row.need_id) : '',
    row.custom || '', // your own tag, after the need
  ].filter(Boolean).join(' · ')
  const text = (row.entry || '').trim()
  // words on the background the person chose, as on their tile
  const bg = (kind === 'entry' || kind === 'quote') && isBg(row.tile_bg) ? row.tile_bg : null
  const onBg = node => (bg ? <div className={`${styles.openWords} ${fieldClass(bg)}`}>{node}</div> : node)
  return (
    <div className={`${styles.open} ${editable ? '' : styles.openRead}`} id={id} role="region" aria-label={asLine ? 'the whole line' : WHAT[kind]} data-open-line={asLine ? '' : undefined} onKeyDown={onKeyDown} onClick={editable ? undefined : e => tapToFold(e, onFold)}>
      <div className={styles.openHead}>
        <Label faint as="span">{when}</Label>
        <span className={styles.openHeadActions}>
          {editable && !editing && <button ref={editRef} type="button" className={styles.fold} onClick={() => setEditing(true)}>edit</button>}
          <button ref={foldRef} type="button" className={styles.fold} aria-expanded="true" aria-controls={id} onClick={onFold}>fold ↑</button>
        </span>
      </div>
      {editable && editing ? (
        <KeptEdit row={row} canvas={canvas} userId={userId} onDone={() => setEditing(false)} withMood={mood} />
      ) : (
        <>
          {kind === 'photo' && row.image_url && (
            <>
              <div {...imgBox(row)}>
                <ImageWithOverlay src={row.image_url} overlay={row.overlay} fit="contain" alt={overlayText(row.overlay) || (row.kind === 'screenshot' ? 'screenshot' : 'photo')} />
              </div>
              <div className={styles.openActions}>
                <button type="button" className={styles.openAction} onClick={() => onImage?.(row.image_url)}>view photo</button>
              </div>
            </>
          )}
          {kind === 'link' && (
            <>
              <LinkView row={row} canAdd={editable} small />
              <ReadIt row={row} />
            </>
          )}
          {kind === 'sound' ? (
            <SoundOpen row={row} />
          ) : kind === 'quote' ? (
            <>
              {onBg(<p className={styles.openText}>{text ? markedText(text, tileMarks(row)) : row.quoted_text}</p>)}
              {text && row.quoted_text && row.quoted_text !== text && <blockquote className={styles.openQuote}>{row.quoted_text}</blockquote>}
              {row.link_title && <Label faint as="p">{row.link_title}</Label>}
            </>
          ) : kind === 'link' ? null : (
            <>
              {kind === 'entry' && row.quoted_text && <blockquote className={styles.openQuote}>{row.quoted_text}</blockquote>}
              {text && onBg(<p className={styles.openText}>{markedText(text, tileMarks(row))}</p>)}
            </>
          )}
          {(kind === 'sound' ? text || line : line) && (
            <div className={styles.mine}>
              <Label faint as="span">in my words</Label>
              <p className={styles.mineLine}>{kind === 'sound' ? text || line : line}</p>
            </div>
          )}
          {asLine && <LineActions row={row} userId={userId} onToggle={onToggle} />}
          {editable && isBloom(row) && onToggle && (
            <div className={styles.openChips} role="group" aria-label="today">
              {/* on: it takes it off today; off: it puts it on. Only on_today
                  changes; its need stays as it is */}
              <Chip small on={!!row.on_today} onClick={() => onToggle(row)} aria-label={row.on_today ? 'take off today' : 'put on today'}>
                on today
              </Chip>
            </div>
          )}
        </>
      )}
    </div>
  )
}

// What a line on the wall offers, opened: "on today" (on: it takes the line
// off the wall; it stays in its own day), the anchors chip, and "add to
// this", which opens the write screen continuing it, as its row in "your
// day" does. Nothing here changes its words. (The full-screen card on a
// phone, OpenCard, draws the same.)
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

// A read-only card folds on a tap anywhere but a control of its own (a
// player, "open link", "view photo", "fold"), and not when the tap ends a
// text selection.
const CONTROL = 'button, a, input, textarea, select, label, audio, video, [role="slider"], [role="button"], [tabindex]:not([tabindex="-1"])'
function tapToFold(e, onFold) {
  if (e.target.closest(CONTROL)) return
  const sel = typeof window !== 'undefined' && window.getSelection?.()
  if (sel && !sel.isCollapsed && e.currentTarget.contains(sel.anchorNode)) return
  onFold()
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
// (The full-screen card on a phone, OpenCard, uses the same editor.)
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
