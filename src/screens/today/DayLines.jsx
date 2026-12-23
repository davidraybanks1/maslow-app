import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { loadDayLines, loadKeptLines, setJournalOnToday, setJournalAnchor } from '../../lib/store'
import { ANCHOR_WORD } from '../../lib/anchors'
import { firstWords, timeLabel, continuesLabel } from '../../lib/dayLines'
import { shortDate } from '../../lib/bloom'
import { needName } from '../../lib/constants'
import { BAND_LABEL, normalizeBand } from '../../lib/frequency'
import { Chip, Label } from '../../components/bloom/index.jsx'
import styles from './DayLines.module.css'

const moodWord = r => r.mood_feeling || (r.mood_band ? BAND_LABEL[normalizeBand(r.mood_band)] || r.mood_band : '')
const isLine = r => r && r.kind == null

/* Your day (design boards 47-49): the lines written today, under the wall,
   a quiet list. Lines kept on today from earlier days come first, shaded
   ("kept from dec 19"). A line is private: only its first few words show
   until it is opened in place (one at a time), with its whole text, its
   tags, "on today" (how a line is kept for later days) and "add to this".
   Nothing at all when there are no lines. */
export default function DayLines({ userId, dateKey }) {
  const navigate = useNavigate()
  const [today, setToday] = useState([])
  const [kept, setKept] = useState([])
  const [openId, setOpenId] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!userId || !dateKey) return undefined
    let live = true
    Promise.all([loadDayLines(userId, dateKey), loadKeptLines(userId, dateKey)]).then(([t, k]) => {
      if (!live) return
      setToday(t || [])
      setKept(k || [])
    })
    return () => { live = false }
  }, [userId, dateKey])

  // live: a line written now joins the day; an edited row is replaced
  useEffect(() => {
    const onAdded = e => {
      const row = e.detail?.entry
      if (!isLine(row) || (row.date_key || e.detail?.dateKey) !== dateKey) return
      setToday(p => (p.some(r => r.id === row.id) ? p : [...p, { date_key: dateKey, ...row }]))
    }
    const onUpdated = e => {
      const row = e.detail?.entry
      if (!row?.id) return
      const swap = p => p.map(r => (r.id === row.id ? { ...r, ...row } : r))
      setToday(swap)
      setKept(swap)
    }
    window.addEventListener('maslow:entry-added', onAdded)
    window.addEventListener('maslow:entry-updated', onUpdated)
    return () => {
      window.removeEventListener('maslow:entry-added', onAdded)
      window.removeEventListener('maslow:entry-updated', onUpdated)
    }
  }, [dateKey])

  const all = [...kept, ...today]
  if (!all.length) return null

  // a tag flipped in place: shown at once, put back if the write fails
  async function toggle(row, field, write) {
    const next = !row[field]
    const set = on => p => p.map(r => (r.id === row.id ? { ...r, [field]: on } : r))
    setError(null)
    setToday(set(next)); setKept(set(next))
    const { error: e } = await write(next)
    if (e) { setToday(set(!next)); setKept(set(!next)); setError('couldn’t change that. try again.'); return }
    window.dispatchEvent(new CustomEvent('maslow:entry-updated', { detail: { entry: { ...row, [field]: next } } }))
  }
  const toggleToday = row => toggle(row, 'on_today', on => setJournalOnToday(row.id, on))
  const toggleAnchor = row => toggle(row, 'anchor', on => setJournalAnchor(userId, row.id, on))

  function addTo(row) {
    navigate('/line', { state: { continues: { id: row.id, entry: row.entry, created_at: row.created_at, mood_band: row.mood_band || null, mood_feeling: row.mood_feeling || null } } })
  }

  const n = all.length
  const row = (r, isKept) => {
    const open = openId === r.id
    const meta = isKept
      ? ['kept from ' + shortDate(r.date_key || r.created_at), r.need_id ? needName(r.need_id) : ''].filter(Boolean).join(' · ')
      : [timeLabel(r.created_at), moodWord(r), continuesLabel(r, all)].filter(Boolean).join(' · ')
    const panel = `day-line-${r.id}`
    return (
      <li key={r.id} className={`${styles.item} ${isKept ? styles.kept : ''} ${open ? styles.itemOpen : ''}`} data-line-id={r.id} data-kept={isKept ? '' : undefined}>
        <button type="button" className={styles.row} aria-expanded={open} aria-controls={panel} onClick={() => setOpenId(open ? null : r.id)}>
          <span className={styles.rowText}>
            <Label faint as="span" className={styles.meta}>{meta}</Label>
            {!open && <span className={styles.words}>{firstWords(r.entry)}</span>}
          </span>
          <Label as="span" className={styles.open}>{open ? 'fold' : 'open'}</Label>
        </button>
        {open && (
          <div id={panel} className={styles.panel}>
            <p className={styles.full}>{r.entry}</p>
            <div className={styles.chips}>
              {r.need_id && <span className={styles.tag}>{needName(r.need_id)}</span>}
              {r.custom && <span className={styles.tag}>{r.custom}</span>}
              <Chip small on={!!r.on_today} onClick={() => toggleToday(r)}>on today</Chip>
              <Chip small on={!!r.anchor} onClick={() => toggleAnchor(r)}>{ANCHOR_WORD}</Chip>
            </div>
            <div className={styles.actions}>
              <button type="button" className={styles.action} onClick={() => addTo(r)}>add to this ↓</button>
              <button type="button" className={styles.action} onClick={() => setOpenId(null)}>fold ↑</button>
            </div>
          </div>
        )}
      </li>
    )
  }

  return (
    <section id="your-day" className={styles.day} aria-labelledby="your-day-head">
      <div className={styles.head}>
        <Label faint as="h2" id="your-day-head" className={styles.headLabel}>your day · {n} {n === 1 ? 'line' : 'lines'}</Label>
        <Label faint as="span">only you see these</Label>
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <ul className={styles.list}>
        {kept.map(r => row(r, true))}
        {today.map(r => row(r, false))}
      </ul>
    </section>
  )
}
