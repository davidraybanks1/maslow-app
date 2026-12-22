import { useEffect, useRef, useState } from 'react'
import { LENSES, lensGlyph, shortDate } from '../../lib/bloom'
import { formatClock } from '../../lib/formatTime'
import { needName } from '../../lib/constants'
import { tileKind, tileMarks } from '../../lib/todayBloom'
import { loadRewriteFor, updateScrollItem, updateNoteDeckCard } from '../../lib/store'
import { overlayText } from '../../lib/overlay'
import { knownRatio } from '../../lib/imageRatio'
import { isBg, onDark } from '../../lib/wordsStyle'
import ImageWithOverlay from '../../components/bloom/ImageWithOverlay'
import { Chip, Label, noteWords, markedText } from '../../components/bloom/index.jsx'
import { useScrollEdit, ScrollEditForm, PictureActions, useNoteEdit, NoteEditForm } from '../scroll/ScrollEditForm'
import SoundOpen from './SoundOpen'
import styles from './TodayBloom.module.css'

// a field (or a chosen background) on an opened card
const OPEN_FIELD = {
  pink: styles.noteOpenPink, blue: styles.noteOpenBlue, gold: styles.noteOpenGold,
  sage: styles.noteOpenSage, green: styles.noteOpenGreen, ink: styles.noteOpenInk,
}
const fieldClass = key => `${OPEN_FIELD[key] || ''} ${onDark(key) ? styles.openDark : ''}`

const WHAT = { photo: 'the photo', link: 'the link', quote: 'the quote', entry: 'the whole entry', sound: 'the sound' }

/* A card opened in place on Today's wall, across the full width: everything
   saved on it. Its date, time and lens at the top (the only place they
   show); the photo with its own words ("view photo" for the old full-screen
   view), the link's address ("open link →") and the person's line, a
   quote and its source, or the whole entry, or a sound (SoundOpen: it plays
   from the tap that opened it); the person's own "in my words" line (a
   sound's own line, or a rewrite's that pinned it); its lens and its "on today" chip (the way to
   take it off inspo); "edit" and "fold ↑". Not a page and not a dialog: the
   wall moves down to make room, and fold puts it back.
   "edit" turns it into the scroll's own editor (ScrollEditForm), in place:
   its words, lens, need, the today tag, and delete. Escape cancels the edit,
   then folds.
     id        the element id the tile's aria-controls names
     canvas    the person's needs, for the need chips
     onToggle  (row) => void, the today chip
     onImage   (url) => void, the full-screen photo
     onFold    () => void */
// onInspo: threads' inspo mode. The chips are then "put on today", "edit"
// and "take off inspo" (onInspo(row, { where })), and the head says what it
// is inspo for.
// editable (default true): false is Today's wall with edit mode off. The card
// is read-only: what is saved on it and nothing that changes it (no "edit",
// lens or inspo chips), and a tap on it anywhere but a control folds it.
export default function KeptOpen({ row, id, userId, canvas, onToggle, onImage, onFold, onInspo, editable = true }) {
  const kind = tileKind(row)
  const [line, setLine] = useState(null)
  const [lens, setLens] = useState(row.lens || null)
  const [error, setError] = useState(null)
  const [editing, setEditing] = useState(false)
  const foldRef = useRef(null)
  const editRef = useRef(null)
  const was = useRef(false)

  useEffect(() => { foldRef.current?.focus({ preventScroll: true }) }, [])
  // edit mode turned off while the editor is open: back to the card as saved
  useEffect(() => { if (!editable) setEditing(false) }, [editable])
  useEffect(() => { setLens(row.lens || null) }, [row.lens])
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

  // the lens is the person's own: tap one to set it, tap it again to clear it
  async function pick(key) {
    const prev = lens
    const next = lens === key ? null : key
    setLens(next); setError(null)
    const { error: e } = await updateScrollItem(row.id, { lens: next })
    if (e) { setLens(prev); setError('couldn’t save that. try again.'); return }
    window.dispatchEvent(new CustomEvent('maslow:entry-updated', { detail: { entry: { ...row, lens: next } } }))
  }

  function onKeyDown(e) {
    if (e.key !== 'Escape' || editing) return // the editor cancels itself first
    e.stopPropagation(); onFold()
  }

  // the date, time and lens: shown here only, never on the tile
  const when = [
    shortDate(row.date_key || row.created_at),
    row.created_at ? formatClock(row.created_at) : '',
    lens ? `${lensGlyph(lens)} ${lens}` : '',
    onInspo ? (row.on_today ? 'inspo on today' : row.inspo_need ? `inspo for ${needName(row.inspo_need)}` : '') : '',
  ].filter(Boolean).join(' · ')
  const text = (row.entry || '').trim()
  // words on the background the person chose, as on their tile
  const bg = (kind === 'entry' || kind === 'quote') && isBg(row.tile_bg) ? row.tile_bg : null
  const onBg = node => (bg ? <div className={`${styles.openWords} ${fieldClass(bg)}`}>{node}</div> : node)
  return (
    <div className={`${styles.open} ${editable ? '' : styles.openRead}`} id={id} role="region" aria-label={WHAT[kind]} onKeyDown={onKeyDown} onClick={editable ? undefined : e => tapToFold(e, onFold)}>
      <div className={styles.openHead}>
        <Label faint as="span">{when}</Label>
        <span className={styles.openHeadActions}>
          {editable && !editing && !onInspo && <button ref={editRef} type="button" className={styles.fold} onClick={() => setEditing(true)}>edit</button>}
          <button ref={foldRef} type="button" className={styles.fold} aria-expanded="true" aria-controls={id} onClick={onFold}>fold ↑</button>
        </span>
      </div>
      {editable && editing ? (
        <KeptEdit row={row} canvas={canvas} onDone={() => setEditing(false)} />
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
              {row.link_title && <p className={styles.openText}>{row.link_title}</p>}
              {row.link_url && <p className={styles.openUrl}>{row.link_url}</p>}
              {row.link_url && (
                <div className={styles.openActions}>
                  <a className={styles.openAction} href={row.link_url} target="_blank" rel="noopener noreferrer">open link →</a>
                </div>
              )}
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
          ) : (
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
          {!editable ? null : onInspo ? (
            <div className={styles.openChips} role="group" aria-label="inspo">
              <Chip small on={!!row.on_today} onClick={() => { if (!row.on_today) onInspo(row, { where: 'today' }) }}>put on today</Chip>
              <Chip small onClick={() => setEditing(true)}>edit</Chip>
              <Chip small onClick={() => onInspo(row, { where: null })}>take off inspo</Chip>
            </div>
          ) : (
          <div className={styles.openChips} role="group" aria-label="lens and inspo">
            {LENSES.map(l => (
              <Chip key={l.key} small on={lens === l.key} onClick={() => pick(l.key)}>{l.glyph} {l.key}</Chip>
            ))}
            {/* inspo on today: on, it takes it off inspo; off (or inspo with a
                need), it puts it on today */}
            <Chip small on={!!row.on_today} onClick={() => onToggle(row)} aria-label={row.on_today ? 'take off inspo' : 'put on today'}>
              on today
            </Chip>
          </div>
          )}
          {error && <p className={styles.keptError} role="alert">{error}</p>}
        </>
      )}
    </div>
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
function KeptEdit({ row, canvas, onDone }) {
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
      <ScrollEditForm edit={edit} canvas={canvas} idPrefix={`kept-${row.id}`} />
    </div>
  )
}

/* A note to self opened in place: the whole note in large type on its own
   field, with its marks, and "fold ↑". "edit" turns its words into a field,
   with its background and "mark words". A note has no date or lens.
     field   'white' | 'pink' | 'blue', as on its tile
     onSaved (card) => void, the note as saved
     editable  false: read-only, no "edit"; a tap folds it (as KeptOpen) */
export function NoteOpen({ card, field, id, userId, onSaved, onFold, editable = true }) {
  const [editing, setEditing] = useState(false)
  const foldRef = useRef(null)
  const editRef = useRef(null)
  const was = useRef(false)
  useEffect(() => { foldRef.current?.focus({ preventScroll: true }) }, [])
  useEffect(() => { if (!editable) setEditing(false) }, [editable])
  useEffect(() => {
    if (was.current && !editing && editable) editRef.current?.focus({ preventScroll: true })
    was.current = editing
  }, [editing, editable])
  function onKeyDown(e) {
    if (e.key !== 'Escape') return
    e.stopPropagation()
    if (editing) setEditing(false)
    else onFold()
  }
  return (
    <div className={`${styles.open} ${styles.noteOpen} ${editable && editing ? '' : fieldClass(field)} ${editable ? '' : styles.openRead}`} id={id} role="region" aria-label="the whole note" onKeyDown={onKeyDown} onClick={editable ? undefined : e => tapToFold(e, onFold)}>
      <div className={styles.openHead}>
        <span />
        <span className={styles.openHeadActions}>
          {editable && !editing && <button ref={editRef} type="button" className={styles.fold} onClick={() => setEditing(true)}>edit</button>}
          <button ref={foldRef} type="button" className={styles.fold} aria-expanded="true" aria-controls={id} onClick={onFold}>fold ↑</button>
        </span>
      </div>
      {editable && editing
        ? <NoteEdit card={card} field={field} userId={userId} onSaved={onSaved} onDone={() => setEditing(false)} />
        : <p className={styles.noteOpenText}>{noteWords(card.text || '', card.parts, card.marks)}</p>}
    </div>
  )
}

function NoteEdit({ card, field, userId, onSaved, onDone }) {
  const edit = useNoteEdit(card, {
    field,
    onClose: onDone,
    onSave: async ({ text, tileBg, marks }) => {
      const { data, error } = await updateNoteDeckCard(card.id, { text, imageUrl: card.image_url, userId, previousText: card.text, tileBg, marks })
      if (!error) {
        onSaved?.({
          ...card, ...(data || {}), text, parts: undefined,
          ...(tileBg !== undefined ? { tile_bg: tileBg } : {}),
          ...(marks !== undefined ? { marks } : {}),
        })
      }
      return { error }
    },
  })
  const box = useRef(null)
  useEffect(() => { box.current?.querySelector('textarea')?.focus({ preventScroll: true }) }, [])
  return (
    <div ref={box} className={styles.openEdit} onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); edit.save() } }}>
      <NoteEditForm edit={edit} idPrefix={`note-${card.id}`} />
    </div>
  )
}
