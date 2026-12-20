import { useState } from 'react'
import { allNeeds } from '../../lib/constants'
import { LENSES } from '../../lib/bloom'
import { tileKind } from '../../lib/todayBloom'
import { scrollChanges, applyChanges } from '../../lib/scroll'
import { updateScrollItem, deleteJournalEntry } from '../../lib/store'
import OverlayEditor from '../../components/bloom/OverlayEditor'
import { hasOverlay } from '../../lib/overlay'
import { Chip, Label } from '../../components/bloom/index.jsx'
import styles from './Scroll.module.css'

/* Editing one captured thing: its words (a link's own line, a quote's
   source), the words and marks on a photo, its lens, its need, the "today"
   tag, and delete (asked twice). The one editor: the scroll's sheet
   (ScrollDetail) and a card opened in place on Today both use it. Save writes
   the changes in one go and announces the new row (maslow:entry-updated);
   delete announces maslow:entry-deleted. The photo itself is never changed.

   useScrollEdit(row, { bloom, onSaved, onDeleted, onClose }) -> the edit's
   state and actions; ScrollEditForm draws it. */
export function useScrollEdit(row, { bloom, onSaved, onDeleted, onClose }) {
  const kind = tileKind(row)
  const [text, setText] = useState(row.entry || '')
  const [linkTitle, setLinkTitle] = useState(row.link_title || '')
  const [lens, setLens] = useState(row.lens || '')
  const [needId, setNeedId] = useState(row.need_id || '')
  const [onToday, setOnToday] = useState(!!row.on_today)
  const [overlay, setOverlay] = useState(row.overlay || null)
  const [showOriginal, setShowOriginal] = useState(false)
  const [editing, setEditing] = useState(null) // 'text' | 'highlight' | null: the photo's own editor
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  // a photo or a link can stand without words; anything else needs them
  const blank = !text.trim() && kind !== 'photo' && kind !== 'link' && !row.quoted_text

  async function save() {
    if (busy || blank) return
    const changes = scrollChanges(row, {
      text, lens,
      needId,
      ...(kind === 'link' || kind === 'quote' ? { linkTitle } : {}),
      ...(bloom ? { onToday, overlay } : {}),
    })
    if (!bloom) { delete changes.lens; delete changes.linkTitle }
    if (!Object.keys(changes).length) { onClose(); return }
    setBusy(true); setError(null)
    const { error: e } = await updateScrollItem(row.id, changes)
    setBusy(false)
    if (e) { setError('couldn’t save that. try again.'); return }
    const next = applyChanges(row, changes)
    window.dispatchEvent(new CustomEvent('maslow:entry-updated', { detail: { entry: next } }))
    onSaved(next)
  }

  async function remove() {
    if (!confirmDelete) { setConfirmDelete(true); return }
    setBusy(true); setError(null)
    const { error: e } = await deleteJournalEntry(row.id, row.image_url)
    setBusy(false)
    if (e) { setError('couldn’t delete that. try again.'); return }
    window.dispatchEvent(new CustomEvent('maslow:entry-deleted', { detail: { id: row.id } }))
    onDeleted(row.id)
  }

  return {
    row, kind, bloom, onClose,
    text, setText, linkTitle, setLinkTitle, lens, setLens, needId, setNeedId, onToday, setOnToday,
    overlay, setOverlay, showOriginal, setShowOriginal, editing, setEditing,
    busy, error, confirmDelete, blank, save, remove,
  }
}

// The photo's own buttons: its words and marks (each in the overlay editor),
// and the original without them.
export function PictureActions({ edit }) {
  if (!edit.bloom || edit.kind !== 'photo') return null
  return (
    <div className={styles.pictureActions}>
      <button type="button" className={styles.deleteBtn} onClick={() => edit.setEditing('text')}>edit text</button>
      <button type="button" className={styles.deleteBtn} onClick={() => edit.setEditing('highlight')}>edit marks</button>
      {hasOverlay(edit.overlay) && (
        <button type="button" className={styles.deleteBtn} aria-pressed={edit.showOriginal} onClick={() => edit.setShowOriginal(v => !v)}>{edit.showOriginal ? 'show text and marks' : 'show original'}</button>
      )}
    </div>
  )
}

// The fields, then delete, cancel and save. canvas: the person's needs (for
// the need chips). idPrefix keeps the group labels' ids apart on one page.
export function ScrollEditForm({ edit, canvas, idPrefix = 'detail' }) {
  const { row, kind, bloom } = edit
  const needs = allNeeds().filter(n => canvas?.[n.id] || n.id === row.need_id)
  return (
    <>
      {kind === 'link' ? (
        <>
          {row.link_url && (
            <a className={styles.sheetUrl} href={row.link_url} target="_blank" rel="noopener noreferrer">{row.link_url} ↗</a>
          )}
          <label className={styles.field}>
            <Label faint as="span">your line</Label>
            <input className={styles.input} value={edit.linkTitle} maxLength={300} onChange={e => edit.setLinkTitle(e.target.value)} />
          </label>
        </>
      ) : (
        <label className={styles.field}>
          <Label faint as="span">{kind === 'photo' ? 'your words (optional)' : 'your words'}</Label>
          <textarea className={styles.textarea} value={edit.text} rows={kind === 'photo' ? 2 : 5} maxLength={20000} onChange={e => edit.setText(e.target.value)} />
        </label>
      )}
      {kind === 'quote' && (
        <label className={styles.field}>
          <Label faint as="span">source · optional</Label>
          <input className={styles.input} value={edit.linkTitle} maxLength={300} onChange={e => edit.setLinkTitle(e.target.value)} />
        </label>
      )}

      {bloom && (
        <div className={styles.field}>
          <Label faint as="span" id={`${idPrefix}-lens`}>seen as</Label>
          <div role="group" aria-labelledby={`${idPrefix}-lens`}>
            <Chip small on={!edit.lens} onClick={() => edit.setLens('')}>no lens</Chip>
            {LENSES.map(l => <Chip key={l.key} small on={edit.lens === l.key} onClick={() => edit.setLens(l.key)}>{l.glyph} {l.key}</Chip>)}
          </div>
        </div>
      )}

      <div className={styles.field}>
        <Label faint as="span" id={`${idPrefix}-need`}>need</Label>
        <div role="group" aria-labelledby={`${idPrefix}-need`}>
          <Chip small on={!edit.needId} onClick={() => edit.setNeedId('')}>none</Chip>
          {needs.map(n => <Chip key={n.id} small on={edit.needId === n.id} onClick={() => edit.setNeedId(n.id)}>{n.name}</Chip>)}
        </div>
      </div>

      {bloom && (
        <button type="button" className={styles.todayToggle} aria-pressed={edit.onToday} onClick={() => edit.setOnToday(v => !v)}>
          <span className={`${styles.todayDot} ${edit.onToday ? '' : styles.todayDotOff}`} aria-hidden="true" />
          {edit.onToday ? 'kept for today' : 'keep for today'}
        </button>
      )}

      {edit.error && <p className={styles.error} role="alert">{edit.error}</p>}
      {edit.editing && (
        <OverlayEditor
          src={row.image_url}
          kind={row.kind === 'screenshot' ? 'screenshot' : 'photo'}
          overlay={edit.overlay}
          tab={edit.editing}
          onDone={o => { edit.setOverlay(o); edit.setShowOriginal(false); edit.setEditing(null) }}
          onCancel={() => edit.setEditing(null)}
        />
      )}

      <div className={styles.sheetFoot}>
        <button type="button" className={`${styles.deleteBtn} ${edit.confirmDelete ? styles.deleteSure : ''}`} onClick={edit.remove} disabled={edit.busy}>
          {edit.confirmDelete ? 'delete for good?' : 'delete'}
        </button>
        <span className={styles.sheetActions}>
          <button type="button" className={styles.secondary} onClick={edit.onClose}>cancel</button>
          <button type="button" className={styles.primary} onClick={edit.save} disabled={edit.busy || edit.blank}>{edit.busy ? 'saving…' : 'save'}</button>
        </span>
      </div>
    </>
  )
}

// A note to self's text, edited in place (notes are text alone). onSave(text)
// -> Promise<{ error }>.
export function useNoteEdit(card, { onSave, onClose }) {
  const [text, setText] = useState(card.text || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  async function save() {
    if (busy || !text.trim()) return
    if (text.trim() === (card.text || '').trim()) { onClose(); return }
    setBusy(true); setError(null)
    const { error: e } = await onSave(text.trim())
    setBusy(false)
    if (e) { setError('couldn’t save that. try again.'); return }
    onClose()
  }
  return { text, setText, busy, error, save, onClose }
}

export function NoteEditForm({ edit }) {
  return (
    <>
      <label className={styles.field}>
        <Label faint as="span">your note</Label>
        <textarea className={styles.textarea} value={edit.text} rows={4} maxLength={2000} onChange={e => edit.setText(e.target.value)} />
      </label>
      {edit.error && <p className={styles.error} role="alert">{edit.error}</p>}
      <div className={styles.sheetFoot}>
        <span />
        <span className={styles.sheetActions}>
          <button type="button" className={styles.secondary} onClick={edit.onClose}>cancel</button>
          <button type="button" className={styles.primary} onClick={edit.save} disabled={edit.busy || !edit.text.trim()}>{edit.busy ? 'saving…' : 'save'}</button>
        </span>
      </div>
    </>
  )
}
