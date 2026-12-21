import { useState } from 'react'
import { allNeeds, needName } from '../../lib/constants'
import { FEELINGS } from '../../lib/frequency'
import { MOODS, tagOf } from '../../lib/threads'
import { updateJournalEntryTags } from '../../lib/store'
import { Chip, Label } from '../../components/bloom/index.jsx'
import ThreadSheet from './ThreadSheet'
import styles from './Threads.module.css'

const BAND = Object.fromEntries(Object.entries(FEELINGS).flatMap(([band, list]) => list.map(f => [f, band])))

/* Retag (15c): the three types of tag as chips, one of each at most (as
   the row holds them): its mood (the twelve check-in feelings), its need
   (the mandala's, and the one it has) and one of the person's own tags.
   Saved with updateJournalEntryTags, only what changed; a mood keeps its
   band. onClose(changed). */
export default function RetagSheet({ row, canvas, tags = [], onClose }) {
  const [mood, setMood] = useState(tagOf(row, 'mood'))
  const [need, setNeed] = useState(row.need_id || null)
  const [tag, setTag] = useState(tagOf(row, 'tag'))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const needs = allNeeds().filter(n => canvas?.[n.id] || n.id === row.need_id)
  const own = [...new Set([...tags, ...(tag ? [tag] : [])])]

  async function save() {
    const changes = {}
    if (mood !== tagOf(row, 'mood')) { changes.moodFeeling = mood; changes.moodBand = mood ? BAND[mood] : null }
    if (need !== (row.need_id || null)) changes.needId = need
    if (tag !== tagOf(row, 'tag')) changes.customLabel = tag
    if (!Object.keys(changes).length) { onClose(false); return }
    setBusy(true); setError(null)
    const { error: e } = await updateJournalEntryTags(row.id, changes)
    setBusy(false)
    if (e) { setError('couldn’t save that. try again.'); return }
    const next = {
      ...row,
      ...(changes.moodFeeling !== undefined ? { mood_feeling: changes.moodFeeling, mood_band: changes.moodBand } : {}),
      ...(changes.needId !== undefined ? { need_id: changes.needId } : {}),
      ...(changes.customLabel !== undefined ? { custom: changes.customLabel } : {}),
    }
    window.dispatchEvent(new CustomEvent('maslow:entry-updated', { detail: { entry: next } }))
    onClose(true)
  }

  const group = (name, list, value, set, label = x => x) => (
    <div className={styles.retagGroup}>
      <Label faint as="div" id={`retag-${name.replace(/\s+/g, '-')}`}>{name}</Label>
      <div className={styles.chipRow} role="group" aria-labelledby={`retag-${name.replace(/\s+/g, '-')}`}>
        <Chip small on={!value} onClick={() => set(null)}>none</Chip>
        {list.map(k => <Chip key={k} small on={value === k} onClick={() => set(value === k ? null : k)}>{label(k)}</Chip>)}
      </div>
    </div>
  )

  return (
    <ThreadSheet title="retag" onClose={() => onClose(false)}>
      {group('mood', MOODS, mood, setMood)}
      {group('need', needs.map(n => n.id), need, setNeed, needName)}
      {own.length > 0
        ? group('your tags', own, tag, setTag)
        : <div className={styles.retagGroup}><Label faint as="div">your tags</Label><Label faint as="p">none yet. add one from “+ new” in threads.</Label></div>}
      {error && <Label as="p" role="alert">{error}</Label>}
      <div className={styles.sheetFoot}>
        <button type="button" className={styles.solid} onClick={save} disabled={busy}>{busy ? 'saving…' : 'save'}</button>
      </div>
    </ThreadSheet>
  )
}
