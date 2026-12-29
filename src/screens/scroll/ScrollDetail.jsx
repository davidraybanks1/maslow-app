import { useEffect, useRef } from 'react'
import { shortDate } from '../../lib/bloom'
import { formatClock } from '../../lib/formatTime'
import { hasClock } from '../../lib/dayLines'
import ImageWithOverlay from '../../components/bloom/ImageWithOverlay'
import { Label } from '../../components/bloom/index.jsx'
import OverBody from '../../components/OverBody'
import { useScrollEdit, ScrollEditForm, PictureActions } from './ScrollEditForm'
import LinkView, { ReadIt } from '../today/LinkView'
import styles from './Scroll.module.css'

const KIND_WORD = { photo: 'photo', link: 'link', quote: 'quote', entry: 'entry' }

/* One captured thing, opened from the scroll as a sheet: the picture, then
   the editor (ScrollEditForm: its words, need, "today" tag, delete). */
export default function ScrollDetail({ row, state, bloom, onSaved, onDeleted, onClose }) {
  const edit = useScrollEdit(row, { bloom, onSaved, onDeleted, onClose })
  const { kind } = edit
  const box = useRef(null)

  useEffect(() => {
    const prev = document.activeElement
    box.current?.querySelector('textarea, input, button')?.focus()
    return () => { try { prev?.focus?.() } catch { /* gone */ } }
  }, [])

  function onKeyDown(e) {
    if (e.key === 'Escape') { if (edit.editing) return; e.stopPropagation(); onClose() }
    else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); edit.save() }
  }

  const when = [KIND_WORD[kind], shortDate(row.date_key || row.created_at), row.created_at && hasClock(row) ? formatClock(row.created_at).toLowerCase() : ''].filter(Boolean).join(' · ')

  return (
    <OverBody>
    <div className={styles.scrim} onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={box} className={styles.sheet} role="dialog" aria-modal="true" aria-label={`${KIND_WORD[kind]} from ${shortDate(row.date_key || row.created_at)}`} onKeyDown={onKeyDown}>
        <div className={styles.sheetHead}>
          <Label faint>{when}</Label>
          <button type="button" className={styles.close} onClick={onClose} aria-label="close">✕</button>
        </div>

        {row.image_url && (
          <div className={styles.picture}>
            <div className={styles.sheetImg}>
              <ImageWithOverlay src={row.image_url} overlay={edit.overlay} show={!edit.showOriginal} fit="contain" alt={kind === 'photo' ? `${row.kind === 'screenshot' ? 'screenshot' : 'photo'}` : 'preview image'} />
            </div>
            <PictureActions edit={edit} />
          </div>
        )}
        {/* a link as it opens everywhere (47): what is kept of it, and "read
            it"; its fields are in the form under it */}
        {kind === 'link' ? (
          <div className={styles.sheetLink}>
            <LinkView row={row} small />
            <ReadIt row={row} />
          </div>
        ) : row.quoted_text && <blockquote className={styles.sheetQuote}>{row.quoted_text}</blockquote>}

        <ScrollEditForm edit={edit} canvas={state.canvas} userId={state.userId} withAnchor />
      </div>
    </div>
    </OverBody>
  )
}
