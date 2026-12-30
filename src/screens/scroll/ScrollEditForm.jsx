import { useState } from 'react'
import { allNeeds } from '../../lib/constants'
import { isBloom } from '../../lib/threads'
import { tileKind } from '../../lib/todayBloom'
import { scrollChanges, applyChanges } from '../../lib/scroll'
import { updateScrollItem, deleteJournalEntry } from '../../lib/store'
import { failedWords } from '../../lib/sync'
import OverlayEditor from '../../components/bloom/OverlayEditor'
import { hasOverlay } from '../../lib/overlay'
import { shownBg, storedBg } from '../../lib/wordsStyle'
import { SOUND_LINE_MAX, QUOTED_MAX, siteName } from '../../lib/capture'
import { openPage, COULD_NOT_OPEN } from '../../lib/native'
import RoseSwitch from '../write/RoseSwitch'
import { FEELINGS } from '../../lib/frequency'
import { Chip, Label } from '../../components/bloom/index.jsx'
import { BgRow } from '../../components/bloom/WordsStyle'
import MarkWords from '../../components/bloom/MarkWords'
import { useOwnTags, OwnTagPicker } from '../write/OwnTag'
import styles from './Scroll.module.css'

/* Editing one captured thing: its words (a link's own line, a quote's
   source), the words and marks on a photo, its tags (on today, for a
   bloom; a need or none; your own tag or none: independent), and delete
   (asked twice). Words (an entry or a quote) also take a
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
  const [quotedText, setQuotedText] = useState(row.quoted_text || '') // a link's words from the page
  const [openSaid, setOpenSaid] = useState(null)
  const openLink = async () => { setOpenSaid(null); if (!(await openPage(row.link_url))) setOpenSaid(COULD_NOT_OPEN) }
  // the two tags, independent: a need (or none) and on today
  const [needId, setNeedId] = useState(row.need_id || '')
  const [onToday, setOnToday] = useState(!!row.on_today)
  const [anchor, setAnchor] = useState(!!row.anchor) // the anchor tag; taking it off leaves anchor_read_at alone
  const [custom, setCustom] = useState(row.custom || '') // your own tag's label, '' for none
  // its mood, where the form offers it (withMood): undefined until touched,
  // then a feeling or null for none
  const [mood, setMood] = useState(undefined)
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

  async function save() {
    if (busy || blank) return
    const changes = scrollChanges(row, {
      text,
      needId,
      custom,
      anchor,
      ...(mood !== undefined ? { moodFeeling: mood } : {}),
      ...(kind === 'link' || kind === 'quote' ? { linkTitle } : {}),
      ...(kind === 'link' ? { quotedText } : {}),
      ...(bloom ? { overlay } : {}),
      ...(bloom && isBloom(row) ? { onToday } : {}),
      ...(bloom && words ? { tileBg: storedBg(kind, bgKey), marks } : {}),
      ...(bloom && sound ? { tileBg: storedBg(kind, bgKey) } : {}),
    })
    if (!bloom) { delete changes.linkTitle; delete changes.tileBg; delete changes.marks }
    if (!Object.keys(changes).length) { onClose(); return }
    setBusy(true); setError(null)
    const { error: e } = await updateScrollItem(row.id, changes)
    setBusy(false)
    if (e) { setError(failedWords(e, 'couldn’t save that. try again.')); return }
    const next = applyChanges(row, changes)
    window.dispatchEvent(new CustomEvent('maslow:entry-updated', { detail: { entry: next } }))
    onSaved(next)
  }

  async function remove() {
    if (!confirmDelete) { setConfirmDelete(true); return }
    setBusy(true); setError(null)
    const { error: e } = await deleteJournalEntry(row.id, row.image_url, row.audio_path)
    setBusy(false)
    if (e) { setError(failedWords(e, 'couldn’t delete that. try again.')); return }
    window.dispatchEvent(new CustomEvent('maslow:entry-deleted', { detail: { id: row.id } }))
    onDeleted(row.id)
  }

  return {
    row, kind, bloom, onClose,
    text, setText, linkTitle, setLinkTitle, quotedText, setQuotedText, openSaid, openLink, needId, setNeedId, onToday, setOnToday, anchor, setAnchor, custom, setCustom, mood, setMood,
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
// the need chips); userId: for their own tags. idPrefix keeps the group
// labels' ids apart on one page.
// withAnchor: offer the anchor tag (any line or bloom), first of the tags.
// withMood: offer its mood too (Threads, phase 43d): the twelve check-in
// feelings and "no mood", one at most; a feeling brings its band.
export function ScrollEditForm({ edit, canvas, userId = null, idPrefix = 'detail', withAnchor = false, withMood = false }) {
  const { row, kind, bloom } = edit
  const feeling = edit.mood !== undefined ? edit.mood : (row.mood_feeling || null)
  const noMood = edit.mood !== undefined ? edit.mood === null : !row.mood_feeling && !row.mood_band
  const needs = allNeeds().filter(n => canvas?.[n.id] || n.id === row.need_id)
  const own = useOwnTags(userId)
  return (
    <>
      {kind === 'link' ? (
        <>
          {/* the whole address is here, and only here (phase 47): the card
              shows the site. It opens as "read it" does. */}
          {row.link_url && (
            <>
              <button type="button" className={styles.sheetUrl} onClick={edit.openLink} aria-label={`open the page, ${siteName(row.link_url) || 'the link'}`} data-link-address="">{row.link_url} <span aria-hidden="true">↗</span></button>
              {edit.openSaid && <p className={styles.error} role="status">{edit.openSaid}</p>}
            </>
          )}
          <label className={styles.field}>
            <Label faint as="span">title</Label>
            <input className={styles.input} value={edit.linkTitle} maxLength={300} onChange={e => edit.setLinkTitle(e.target.value)} />
          </label>
          <label className={styles.field}>
            <Label faint as="span">words from it (optional)</Label>
            <textarea className={styles.textarea} value={edit.quotedText} rows={3} maxLength={QUOTED_MAX} onChange={e => edit.setQuotedText(e.target.value)} />
          </label>
          <label className={styles.field}>
            <Label faint as="span">your own words (optional)</Label>
            <textarea className={styles.textarea} value={edit.text} rows={2} maxLength={20000} onChange={e => edit.setText(e.target.value)} />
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

      {/* the two tags, independent: on today (a bloom only: a plain line
          never shows on Today's wall), and a need or none */}
      {/* (51e) the same row as on a capture screen. While it is on, "on
          today" is not shown (a rose is on Today already); what it was set
          to is kept, and comes back if the switch goes off. */}
      {withAnchor && (
        <div className={styles.field} data-edit-rose="">
          <RoseSwitch on={!!edit.anchor} onChange={next => edit.setAnchor(next)} />
        </div>
      )}
      {bloom && isBloom(row) && !(withAnchor && edit.anchor) && (
        <div className={styles.field}>
          <Label faint as="span" id={`${idPrefix}-today`}>today</Label>
          <div role="group" aria-labelledby={`${idPrefix}-today`}>
            <Chip small on={edit.onToday} onClick={() => edit.setOnToday(v => !v)}>on today</Chip>
          </div>
        </div>
      )}
      {withMood && (
        <div className={styles.field}>
          <Label faint as="span" id={`${idPrefix}-mood`}>mood</Label>
          <div role="group" aria-labelledby={`${idPrefix}-mood`}>
            <Chip small on={noMood} onClick={() => edit.setMood(null)}>no mood</Chip>
            {Object.values(FEELINGS).flat().map(f => <Chip key={f} small on={feeling === f} onClick={() => edit.setMood(f)}>{f}</Chip>)}
          </div>
        </div>
      )}
      <div className={styles.field}>
        <Label faint as="span" id={`${idPrefix}-need`}>need</Label>
        <div role="group" aria-labelledby={`${idPrefix}-need`}>
          <Chip small on={!edit.needId} onClick={() => edit.setNeedId('')}>no need</Chip>
          {needs.map(n => <Chip key={n.id} small on={edit.needId === n.id} onClick={() => edit.setNeedId(n.id)}>{n.name}</Chip>)}
        </div>
      </div>
      <div className={styles.field}>
        <Label faint as="span">your tag</Label>
        <OwnTagPicker none tags={own.tags} add={own.add} value={edit.custom || null} onPick={label => edit.setCustom(label || '')} label="your tag" />
      </div>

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
