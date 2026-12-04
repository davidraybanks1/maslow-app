import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { allNeeds, needName } from '../lib/constants'
import { BAND_LABEL, normalizeBand } from '../lib/frequency'
import { loadCustomTags, updateJournalEntry } from '../lib/store'
import { MOOD_PIP_COLOR } from './FrequencyCard'
import TagPicker from './TagPicker'
import styles from './EntryEditor.module.css'

/* A written entry made editable where it sits: its words become a textarea in
   the same type (the surface passes its text class), its feeling, need and
   custom tag become chips with an ×, and the shared pickers add or replace
   one. The room, the part of the day, the time, the photo and the quote are
   not editable here.

   Save writes text and tags in one go, shows them at once (onPatch) and puts
   them back if the write fails, with one quiet line under the editor. A saved
   edit is announced as `maslow:entry-updated` { entry } so every list showing
   this entry (Today, Drafts, earlier today) takes the new version. A room's
   entry is its prompts and answers as one text: it is edited as that text.
   Mood tags here are the entry's own; the day's check-ins are never written. */
export default function EntryEditor({ entry, state, label, textClass = '', media = null, onPatch, onClose }) {
  const [text, setText] = useState(entry.entry || '')
  const [band, setBand] = useState(normalizeBand(entry.mood_band) || null)
  const [feeling, setFeeling] = useState(entry.mood_feeling || null)
  const [needId, setNeedId] = useState(entry.need_id || null)
  const [custom, setCustom] = useState(entry.custom || null)
  const [customTags, setCustomTags] = useState([])
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const area = useRef(null)
  const needs = allNeeds().filter(n => state?.canvas?.[n.id])

  useEffect(() => {
    if (!state?.userId) return
    let live = true
    loadCustomTags(state.userId).then(t => { if (live) setCustomTags(t || []) })
    return () => { live = false }
  }, [state?.userId])

  // grow with the words; on opening, the caret goes to the end
  function fit() {
    const el = area.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }
  useLayoutEffect(fit, [text])
  useEffect(() => {
    const el = area.current
    if (!el) return
    el.focus({ preventScroll: true })
    const end = el.value.length
    el.setSelectionRange(end, end)
  }, [])

  // a photo or a quote can stand on its own; otherwise an entry needs words
  const canBeEmpty = !!(entry.image_url || entry.quoted_text)
  const blank = !text.trim() && !canBeEmpty

  function onPick(patch) {
    if ('needId' in patch) setNeedId(patch.needId)
    if ('customLabel' in patch) setCustom(patch.customLabel)
    if ('moodBand' in patch) { setBand(patch.moodBand); setFeeling(patch.moodFeeling || null) }
  }

  async function save() {
    if (blank || saving) return
    const changes = {}
    if (text !== (entry.entry || '')) changes.text = text
    if (needId !== (entry.need_id || null)) changes.needId = needId
    if (custom !== (entry.custom || null)) changes.customLabel = custom
    if (band !== (normalizeBand(entry.mood_band) || null) || feeling !== (entry.mood_feeling || null)) {
      changes.moodBand = band
      changes.moodFeeling = band ? feeling : null
    }
    if (!Object.keys(changes).length) { onClose(); return }
    const next = {
      ...entry,
      ...(changes.text !== undefined ? { entry: changes.text } : {}),
      ...(changes.needId !== undefined ? { need_id: changes.needId } : {}),
      ...(changes.customLabel !== undefined ? { custom: changes.customLabel } : {}),
      ...(changes.moodBand !== undefined ? { mood_band: changes.moodBand, mood_feeling: changes.moodFeeling } : {}),
    }
    setSaving(true)
    setFailed(false)
    onPatch(next)
    const { error } = await updateJournalEntry(entry.id, changes)
    setSaving(false)
    if (error) {
      onPatch(entry)
      setFailed(true)
      return
    }
    window.dispatchEvent(new CustomEvent('maslow:entry-updated', { detail: { entry: next } }))
    onClose()
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() }
    else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save() }
  }

  const chips = []
  if (band) chips.push({
    key: 'feeling',
    what: 'feeling',
    node: <><span className={styles.dot} style={{ background: MOOD_PIP_COLOR[band] }} />{feeling || BAND_LABEL[band]}</>,
    name: feeling || BAND_LABEL[band],
    clear: () => { setBand(null); setFeeling(null) },
  })
  if (needId) chips.push({ key: 'need', what: 'need', node: needName(needId), name: needName(needId), clear: () => setNeedId(null) })
  if (custom) chips.push({ key: 'custom', what: 'tag', node: custom, name: custom, clear: () => setCustom(null) })
  const fixed = [entry.state].filter(Boolean)

  return (
    <form
      className={styles.editor}
      aria-label={`edit entry from ${label}`}
      onSubmit={e => { e.preventDefault(); save() }}
      onKeyDown={onKeyDown}
    >
      <textarea
        ref={area}
        className={`${textClass} ${styles.area}`}
        value={text}
        rows={1}
        aria-label="entry text"
        onChange={e => setText(e.target.value)}
      />
      {media}
      {(chips.length > 0 || fixed.length > 0) && (
        <div className={styles.chips}>
          {chips.map(c => (
            <span key={c.key} className={styles.chip}>
              {c.node}
              <button type="button" className={styles.x} aria-label={`remove ${c.what} ${c.name}`} onClick={c.clear}>×</button>
            </span>
          ))}
          {fixed.map(f => <span key={f} className={`${styles.chip} ${styles.chipFixed}`}>{f}</span>)}
        </div>
      )}
      <TagPicker needs={needs} customTags={customTags} onPick={onPick} />
      <div className={styles.foot}>
        <button type="button" className={styles.cancel} onClick={onClose}>cancel</button>
        <button type="submit" className={styles.save} disabled={blank || saving}>{saving ? 'saving…' : 'save'}</button>
      </div>
      {failed && <p className={styles.error} role="alert">couldn’t save that. try again.</p>}
    </form>
  )
}
