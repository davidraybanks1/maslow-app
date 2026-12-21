import { useState } from 'react'
import { allNeeds, needName } from '../../lib/constants'
import { inspoOf } from '../../lib/threads'
import { LENSES } from '../../lib/bloom'
import { tileKind } from '../../lib/todayBloom'
import { scrollChanges, applyChanges } from '../../lib/scroll'
import { updateScrollItem, deleteJournalEntry } from '../../lib/store'
import OverlayEditor from '../../components/bloom/OverlayEditor'
import { hasOverlay } from '../../lib/overlay'
import { shownBg, storedBg, storedMarks, marksForTrimmed } from '../../lib/wordsStyle'
import { noteField } from '../../lib/scrollWall'
import { SOUND_LINE_MAX } from '../../lib/capture'
import { Chip, Label } from '../../components/bloom/index.jsx'
import { BgRow } from '../../components/bloom/WordsStyle'
import MarkWords from '../../components/bloom/MarkWords'
import styles from './Scroll.module.css'

/* Editing one captured thing: its words (a link's own line, a quote's
   source), the words and marks on a photo, its lens, its need, the "today"
   tag, and delete (asked twice). Words (an entry or a quote) also take a
   background and the person's marks ("mark words", its own screen). The one editor: the scroll's sheet
   (ScrollDetail) and a card opened in place on Today both use it. A sound
   edits its line, background and tags; the sound itself never changes (to
   change it, delete it and add a new one), and delete takes its file too. Save writes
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
  // inspo: off, on today, or with a need (one must be chosen)
  const [inspoWhere, setInspoWhere] = useState(() => inspoOf(row).where)
  const [inspoNeed, setInspoNeed] = useState(() => inspoOf(row).needId)
  const onToday = inspoWhere === 'today'
  const setOnToday = v => { setInspoWhere(v ? 'today' : null); setInspoNeed(null) }
  const [overlay, setOverlay] = useState(row.overlay || null)
  const [showOriginal, setShowOriginal] = useState(false)
  const [editing, setEditing] = useState(null) // 'text' | 'highlight' | null: the photo's own editor
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  // words: their background (a palette key, as shown) and marks
  const words = kind === 'entry' || kind === 'quote'
  const sound = kind === 'sound'
  const [bgKey, setBgKey] = useState(() => shownBg(kind, row.tile_bg))
  const [marks, setMarks] = useState(() => row.marks || [])
  const [marking, setMarking] = useState(false)

  // a photo or a link can stand without words; anything else needs them
  const blank = !text.trim() && kind !== 'photo' && kind !== 'link' && !sound && !row.quoted_text
  const inspoMissing = bloom && inspoWhere === 'need' && !inspoNeed

  async function save() {
    if (busy || blank || inspoMissing) return
    const changes = scrollChanges(row, {
      text, lens,
      needId,
      ...(kind === 'link' || kind === 'quote' ? { linkTitle } : {}),
      ...(bloom ? { onToday, inspoNeed: inspoWhere === 'need' ? inspoNeed : null, overlay } : {}),
      ...(bloom && words ? { tileBg: storedBg(kind, bgKey), marks } : {}),
      ...(bloom && sound ? { tileBg: storedBg(kind, bgKey) } : {}),
    })
    if (!bloom) { delete changes.lens; delete changes.linkTitle; delete changes.tileBg; delete changes.marks }
    if (!Object.keys(changes).length) { onClose(); return }
    setBusy(true); setError(null)
    const { error: e } = await updateScrollItem(row.id, changes)
    setBusy(false)
    if (e) { setError(changes.inspoNeed ? 'couldn’t save inspo with a need yet. try again later.' : 'couldn’t save that. try again.'); return }
    const next = applyChanges(row, changes)
    window.dispatchEvent(new CustomEvent('maslow:entry-updated', { detail: { entry: next } }))
    onSaved(next)
  }

  async function remove() {
    if (!confirmDelete) { setConfirmDelete(true); return }
    setBusy(true); setError(null)
    const { error: e } = await deleteJournalEntry(row.id, row.image_url, row.audio_path)
    setBusy(false)
    if (e) { setError('couldn’t delete that. try again.'); return }
    window.dispatchEvent(new CustomEvent('maslow:entry-deleted', { detail: { id: row.id } }))
    onDeleted(row.id)
  }

  return {
    row, kind, bloom, onClose,
    text, setText, linkTitle, setLinkTitle, lens, setLens, needId, setNeedId, onToday, setOnToday,
    inspoWhere, setInspoWhere, inspoNeed, setInspoNeed, inspoMissing,
    overlay, setOverlay, showOriginal, setShowOriginal, editing, setEditing,
    words, sound, bgKey, setBgKey, marks, setMarks, marking, setMarking,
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
      ) : kind === 'sound' ? (
        <>
          <label className={styles.field}>
            <Label faint as="span">a line in your words · optional</Label>
            <input className={styles.input} value={edit.text} maxLength={SOUND_LINE_MAX} onChange={e => edit.setText(e.target.value)} />
          </label>
          {bloom && (
            <div className={styles.field}>
              <Label faint as="span" id={`${idPrefix}-bg`}>background</Label>
              <BgRow value={edit.bgKey} onChange={edit.setBgKey} label="background" />
            </div>
          )}
          <Label faint as="p" className={styles.soundNote}>the sound itself stays as it is. to change it, delete this and add a new one.</Label>
        </>
      ) : (
        <label className={styles.field}>
          <Label faint as="span">{kind === 'photo' ? 'your words (optional)' : 'your words'}</Label>
          <textarea className={styles.textarea} value={edit.text} rows={kind === 'photo' ? 2 : 5} maxLength={20000} onChange={e => edit.setText(e.target.value)} />
        </label>
      )}
      {bloom && edit.words && <WordsStyleFields edit={edit} idPrefix={idPrefix} />}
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

      {bloom && <InspoField edit={edit} canvas={canvas} idPrefix={idPrefix} />}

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
          <button type="button" className={styles.primary} onClick={edit.save} disabled={edit.busy || edit.blank || edit.inspoMissing}>{edit.busy ? 'saving…' : 'save'}</button>
        </span>
      </div>
    </>
  )
}

// Inspo (15d), beside mood and need: off, on today, or with one of the
// mandala's needs ("with rest"), whose chips show when it is chosen.
function InspoField({ edit, canvas, idPrefix }) {
  const needs = allNeeds().filter(n => canvas?.[n.id] || n.id === edit.inspoNeed)
  const where = edit.inspoWhere
  return (
    <div className={styles.field}>
      <Label faint as="span" id={`${idPrefix}-inspo`}>inspo</Label>
      <div role="group" aria-labelledby={`${idPrefix}-inspo`}>
        <Chip small on={!where} onClick={() => { edit.setInspoWhere(null); edit.setInspoNeed(null) }}>off</Chip>
        <Chip small on={where === 'today'} onClick={() => { edit.setInspoWhere('today'); edit.setInspoNeed(null) }}>on today</Chip>
        <Chip small on={where === 'need'} onClick={() => edit.setInspoWhere('need')}>{where === 'need' && edit.inspoNeed ? `with ${needName(edit.inspoNeed)}` : 'with a need'}</Chip>
      </div>
      {where === 'need' && (
        <div role="group" aria-label="inspo with which need" className={styles.inspoNeeds}>
          {needs.map(n => <Chip key={n.id} small on={edit.inspoNeed === n.id} onClick={() => edit.setInspoNeed(n.id)}>{n.name}</Chip>)}
          {!needs.length && <Label faint>no needs on your mandala yet.</Label>}
        </div>
      )}
      {edit.inspoMissing && <Label faint as="p">choose a need for it, or turn inspo off.</Label>}
    </div>
  )
}

// A words row's background and "mark words" (the marks open on their own
// screen, over the editor), below its text field.
function WordsStyleFields({ edit, idPrefix }) {
  return (
    <div className={styles.field}>
      <Label faint as="span" id={`${idPrefix}-bg`}>background</Label>
      <BgRow value={edit.bgKey} onChange={edit.setBgKey} label="background" />
      <button type="button" className={styles.markWords} onClick={() => edit.setMarking(true)} disabled={!edit.text.trim()}>mark words</button>
      {edit.marking && <MarkWords text={edit.text} marks={edit.marks} bg={edit.bgKey} onDone={m => { edit.setMarks(m); edit.setMarking(false) }} />}
    </div>
  )
}

// A note to self, edited in place: its words, its background and its marks.
// field: the field it shows now. onSave({ text, tileBg?, marks? }) ->
// Promise<{ error }>; tileBg and marks only when they changed.
export function useNoteEdit(card, { onSave, onClose, field }) {
  const shown = field || noteField(card)
  const [text, setText] = useState(card.text || '')
  const [bgKey, setBgKey] = useState(shown)
  const [marks, setMarks] = useState(() => card.marks || [])
  const [marking, setMarking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  async function save() {
    if (busy || !text.trim()) return
    const t = text.trim()
    const tileBg = bgKey !== (card.tile_bg || shown) ? bgKey : undefined
    const next = storedMarks(t, marksForTrimmed(text, marks))
    const prev = card.marks?.length ? card.marks : null
    const marksChange = JSON.stringify(next) !== JSON.stringify(prev) ? next : undefined
    if (t === (card.text || '').trim() && tileBg === undefined && marksChange === undefined) { onClose(); return }
    setBusy(true); setError(null)
    const { error: e } = await onSave({ text: t, tileBg, marks: marksChange })
    setBusy(false)
    if (e) { setError('couldn’t save that. try again.'); return }
    onClose()
  }
  return { text, setText, bgKey, setBgKey, marks, setMarks, marking, setMarking, busy, error, save, onClose }
}

export function NoteEditForm({ edit, idPrefix = 'note' }) {
  return (
    <>
      <label className={styles.field}>
        <Label faint as="span">your note</Label>
        <textarea className={styles.textarea} value={edit.text} rows={4} maxLength={2000} onChange={e => edit.setText(e.target.value)} />
      </label>
      <WordsStyleFields edit={edit} idPrefix={idPrefix} />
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
