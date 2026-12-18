import { useEffect, useRef, useState } from 'react'
import { allNeeds } from '../../lib/constants'
import { LENSES, shortDate } from '../../lib/bloom'
import { tileKind } from '../../lib/todayBloom'
import { scrollChanges, applyChanges } from '../../lib/scroll'
import { formatClock } from '../../lib/formatTime'
import { updateScrollItem, deleteJournalEntry } from '../../lib/store'
import ImageWithOverlay from '../../components/bloom/ImageWithOverlay'
import OverlayEditor from '../../components/bloom/OverlayEditor'
import { hasOverlay } from '../../lib/overlay'
import { Chip, Label } from '../../components/bloom/index.jsx'
import styles from './Scroll.module.css'

const KIND_WORD = { photo: 'photo', link: 'link', quote: 'quote', entry: 'entry' }

/* One captured thing, opened from the scroll: its words (a link's own line),
   its lens, its need, the red "today" dot, and delete. Save writes the
   changes in one go and announces the new row (maslow:entry-updated), so Today
   picks up the dot; delete announces maslow:entry-deleted. The photo itself
   is never changed. */
export default function ScrollDetail({ row, state, bloom, onSaved, onDeleted, onClose }) {
  const kind = tileKind(row)
  const [text, setText] = useState(row.entry || '')
  const [linkTitle, setLinkTitle] = useState(row.link_title || '')
  const [lens, setLens] = useState(row.lens || '')
  const [needId, setNeedId] = useState(row.need_id || '')
  const [onToday, setOnToday] = useState(!!row.on_today)
  const [overlay, setOverlay] = useState(row.overlay || null)
  const [showOriginal, setShowOriginal] = useState(false)
  const [editing, setEditing] = useState(null) // 'text' | 'highlight' | null
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const box = useRef(null)
  const needs = allNeeds().filter(n => state.canvas?.[n.id] || n.id === row.need_id)

  useEffect(() => {
    const prev = document.activeElement
    box.current?.querySelector('textarea, input, button')?.focus()
    return () => { try { prev?.focus?.() } catch { /* gone */ } }
  }, [])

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

  function onKeyDown(e) {
    if (e.key === 'Escape') { if (editing) return; e.stopPropagation(); onClose() }
    else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save() }
  }

  const when = [KIND_WORD[kind], shortDate(row.date_key || row.created_at), row.created_at ? formatClock(row.created_at).toLowerCase() : ''].filter(Boolean).join(' · ')

  return (
    <div className={styles.scrim} onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={box} className={styles.sheet} role="dialog" aria-modal="true" aria-label={`${KIND_WORD[kind]} from ${shortDate(row.date_key || row.created_at)}`} onKeyDown={onKeyDown}>
        <div className={styles.sheetHead}>
          <Label faint>{when}</Label>
          <button type="button" className={styles.close} onClick={onClose} aria-label="close">✕</button>
        </div>

        {row.image_url && (
          <div className={styles.picture}>
            <div className={styles.sheetImg}>
              <ImageWithOverlay src={row.image_url} overlay={overlay} show={!showOriginal} fit="contain" alt={kind === 'photo' ? `${row.kind === 'screenshot' ? 'screenshot' : 'photo'}` : 'preview image'} />
            </div>
            {bloom && kind === 'photo' && (
              <div className={styles.pictureActions}>
                <button type="button" className={styles.deleteBtn} onClick={() => setEditing('text')}>edit text</button>
                <button type="button" className={styles.deleteBtn} onClick={() => setEditing('highlight')}>edit marks</button>
                {hasOverlay(overlay) && (
                  <button type="button" className={styles.deleteBtn} aria-pressed={showOriginal} onClick={() => setShowOriginal(v => !v)}>{showOriginal ? 'show text and marks' : 'show original'}</button>
                )}
              </div>
            )}
          </div>
        )}
        {row.quoted_text && <blockquote className={styles.sheetQuote}>{row.quoted_text}</blockquote>}

        {kind === 'link' ? (
          <>
            {row.link_url && (
              <a className={styles.sheetUrl} href={row.link_url} target="_blank" rel="noopener noreferrer">{row.link_url} ↗</a>
            )}
            <label className={styles.field}>
              <Label faint as="span">your line</Label>
              <input className={styles.input} value={linkTitle} maxLength={300} onChange={e => setLinkTitle(e.target.value)} />
            </label>
          </>
        ) : (
          <label className={styles.field}>
            <Label faint as="span">{kind === 'photo' ? 'your words (optional)' : 'your words'}</Label>
            <textarea className={styles.textarea} value={text} rows={kind === 'photo' ? 2 : 5} maxLength={20000} onChange={e => setText(e.target.value)} />
          </label>
        )}
        {kind === 'quote' && (
          <label className={styles.field}>
            <Label faint as="span">source · optional</Label>
            <input className={styles.input} value={linkTitle} maxLength={300} onChange={e => setLinkTitle(e.target.value)} />
          </label>
        )}

        {bloom && (
          <div className={styles.field}>
            <Label faint as="span" id="detail-lens">seen as</Label>
            <div role="group" aria-labelledby="detail-lens">
              <Chip small on={!lens} onClick={() => setLens('')}>no lens</Chip>
              {LENSES.map(l => <Chip key={l.key} small on={lens === l.key} onClick={() => setLens(l.key)}>{l.glyph} {l.key}</Chip>)}
            </div>
          </div>
        )}

        <div className={styles.field}>
          <Label faint as="span" id="detail-need">need</Label>
          <div role="group" aria-labelledby="detail-need">
            <Chip small on={!needId} onClick={() => setNeedId('')}>none</Chip>
            {needs.map(n => <Chip key={n.id} small on={needId === n.id} onClick={() => setNeedId(n.id)}>{n.name}</Chip>)}
          </div>
        </div>

        {bloom && (
          <button type="button" className={styles.todayToggle} aria-pressed={onToday} onClick={() => setOnToday(v => !v)}>
            <span className={`${styles.todayDot} ${onToday ? '' : styles.todayDotOff}`} aria-hidden="true" />
            {onToday ? 'kept for today' : 'keep for today'}
          </button>
        )}

        {error && <p className={styles.error} role="alert">{error}</p>}
        {editing && (
          <OverlayEditor
            src={row.image_url}
            kind={row.kind === 'screenshot' ? 'screenshot' : 'photo'}
            overlay={overlay}
            tab={editing}
            onDone={o => { setOverlay(o); setShowOriginal(false); setEditing(null) }}
            onCancel={() => setEditing(null)}
          />
        )}

        <div className={styles.sheetFoot}>
          <button type="button" className={`${styles.deleteBtn} ${confirmDelete ? styles.deleteSure : ''}`} onClick={remove} disabled={busy}>
            {confirmDelete ? 'delete for good?' : 'delete'}
          </button>
          <span className={styles.sheetActions}>
            <button type="button" className={styles.secondary} onClick={onClose}>cancel</button>
            <button type="button" className={styles.primary} onClick={save} disabled={busy || blank}>{busy ? 'saving…' : 'save'}</button>
          </span>
        </div>
      </div>
    </div>
  )
}
