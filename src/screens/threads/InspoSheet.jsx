import { useState } from 'react'
import { allNeeds } from '../../lib/constants'
import { inspoOf, inspoFields } from '../../lib/threads'
import { setJournalInspo } from '../../lib/store'
import { Chip, Label } from '../../components/bloom/index.jsx'
import ThreadSheet from './ThreadSheet'
import InspoWhere from './InspoWhere'
import styles from './Threads.module.css'

/* Inspo (15d), as a sheet: off, or where it shows (on today, or with one of
   the mandala's needs). Saved with setJournalInspo, which keeps the two
   exclusive. onClose(). */
export default function InspoSheet({ row, canvas, onClose }) {
  const first = inspoOf(row)
  const [where, setWhere] = useState(first.where)
  const [needId, setNeedId] = useState(first.needId)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const needs = allNeeds().filter(n => canvas?.[n.id] || n.id === first.needId)
  const missing = where === 'need' && !needId

  async function save() {
    if (missing) return
    if (where === first.where && (where !== 'need' || needId === first.needId)) { onClose(); return }
    setBusy(true); setError(null)
    const choice = { where, needId: where === 'need' ? needId : null }
    const { error: e } = await setJournalInspo(row.id, choice)
    setBusy(false)
    if (e) { setError(where === 'need' ? 'couldn’t save inspo with a need yet. try again later.' : 'couldn’t save that. try again.'); return }
    window.dispatchEvent(new CustomEvent('maslow:entry-updated', { detail: { entry: { ...row, ...inspoFields(choice) } } }))
    onClose()
  }

  return (
    <ThreadSheet title="inspo" onClose={onClose}>
      <div className={styles.chipRow} role="group" aria-label="inspo">
        <Chip small on={!where} onClick={() => { setWhere(null); setNeedId(null) }}>off</Chip>
        <Chip small on={!!where} onClick={() => { if (!where) setWhere('today') }}>inspo</Chip>
      </div>
      {where && <InspoWhere where={where} needId={needId} needs={needs} onChange={c => { setWhere(c.where); setNeedId(c.needId || null) }} />}
      {error && <Label as="p" role="alert">{error}</Label>}
      <div className={styles.sheetFoot}>
        <button type="button" className={styles.solid} onClick={save} disabled={busy || missing}>{busy ? 'saving…' : 'save'}</button>
      </div>
    </ThreadSheet>
  )
}
