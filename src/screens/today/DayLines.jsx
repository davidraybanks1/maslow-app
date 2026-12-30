import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { loadDayLines, loadRowDays, setJournalOnToday, setJournalAnchor } from '../../lib/store'
import { failedWords, waitingRows } from '../../lib/sync'
import { ROSE_CHIP_ON, ROSE_CHIP_OFF } from '../../lib/anchors'
import { rowClock, continuesLabel } from '../../lib/dayLines'
import { needName } from '../../lib/constants'
import { BAND_LABEL, normalizeBand } from '../../lib/frequency'
import { Chip, Label } from '../../components/bloom/index.jsx'
import { usePageSide } from '../../lib/pageSide'
import styles from './DayLines.module.css'

const moodWord = r => r.mood_feeling || (r.mood_band ? BAND_LABEL[normalizeBand(r.mood_band)] || r.mood_band : '')
const isLine = r => r && r.kind == null
const made = r => new Date(r.created_at || 0).getTime() || 0
// newest first: a line just added is right under the write block
const newestFirst = rows => [...rows].sort((a, b) => made(b) - made(a))

/* Your day (design boards 47-49): the lines written today, under the write
   block at the end of Today (phase 35), newest first. Only the lines whose
   day is today (the phone's local date): every morning it starts empty
   (phase 33). A line from an earlier day is never here; one tagged "on
   today" is a tile on the wall instead.
   Every line shows whole, with its line breaks, under its stamp (the time,
   the feeling, "added to 12:40pm"); the tags it carries show under it, read
   only. "more" on a line's row shows or hides that line's "on today" chip
   (it puts the line on the wall of blooms too, until it is taken off), its
   anchors chip and "add to this"; each line's own, all closed at first.
   Nothing at all when there are no lines. */
export default function DayLines({ userId, dateKey }) {
  const navigate = useNavigate()
  const side = usePageSide()
  const [today, setToday] = useState([])
  const [more, setMore] = useState(() => new Set()) // the lines whose "more" is open
  const [error, setError] = useState(null)
  const [others, setOthers] = useState({}) // entries from other days that a line here was added to, by id

  useEffect(() => {
    if (!userId || !dateKey) return undefined
    let live = true
    // a new day: yesterday's lines go at once, before the new day's load
    // (phase 45) what was written on this phone and not sent yet shows at
    // once, before the load comes back (with no connection that takes a while)
    setToday(newestFirst(waitingRows(userId).filter(r => r.date_key === dateKey && !r.kind))); setMore(new Set()); setError(null)
    loadDayLines(userId, dateKey).then(t => { if (live) setToday(newestFirst((t || []).filter(r => (r.date_key || dateKey) === dateKey))) })
    return () => { live = false }
  }, [userId, dateKey])

  // live: a line written now joins the day, first; an edited row is replaced
  useEffect(() => {
    const onAdded = e => {
      const row = e.detail?.entry
      if (!isLine(row) || (row.date_key || e.detail?.dateKey) !== dateKey) return
      // (put first as it is, not sorted in: it is the newest whatever the
      // clocks that stamped the others say)
      setToday(p => (p.some(r => r.id === row.id) ? p : [{ date_key: dateKey, ...row }, ...p]))
    }
    const onUpdated = e => {
      const row = e.detail?.entry
      if (!row?.id) return
      setToday(p => p.map(r => (r.id === row.id ? { ...r, ...row } : r)))
    }
    window.addEventListener('maslow:entry-added', onAdded)
    window.addEventListener('maslow:entry-updated', onUpdated)
    return () => {
      window.removeEventListener('maslow:entry-added', onAdded)
      window.removeEventListener('maslow:entry-updated', onUpdated)
    }
  }, [dateKey])

  // a line written back to an entry from another day: that entry's day is
  // asked for once, so the stamp can say "added to aug 29"
  const missing = today.filter(r => r.continues_id && !today.some(p => p.id === r.continues_id) && !(r.continues_id in others)).map(r => r.continues_id)
  const missingKey = missing.join(',')
  useEffect(() => {
    if (!userId || !missingKey) return undefined
    let live = true
    const ids = missingKey.split(',')
    loadRowDays(userId, ids).then(list => {
      if (!live) return
      // (one that is not found is noted too, so it is not asked for again)
      setOthers(p => ({ ...Object.fromEntries(ids.map(id => [id, null])), ...p, ...Object.fromEntries((list || []).map(x => [x.id, x])) }))
    })
    return () => { live = false }
  }, [userId, missingKey])

  const all = today
  if (!all.length) return null

  // a tag flipped in place: shown at once, put back if the write fails
  async function toggle(row, field, write) {
    const next = !row[field]
    const set = on => p => p.map(r => (r.id === row.id ? { ...r, [field]: on } : r))
    setError(null)
    setToday(set(next))
    const { error: e } = await write(next)
    if (e) { setToday(set(!next)); setError(failedWords(e, 'couldn’t change that. try again.')); return }
    window.dispatchEvent(new CustomEvent('maslow:entry-updated', { detail: { entry: { ...row, [field]: next } } }))
  }
  const toggleToday = row => toggle(row, 'on_today', on => setJournalOnToday(row.id, on))
  const toggleAnchor = row => toggle(row, 'anchor', on => setJournalAnchor(userId, row.id, on))

  function addTo(row) {
    // (phase 49c) on a desktop it opens on the right, the line above the writer
    if (side) { side.openPane({ kind: 'entry', mode: 'adds', row, answers: today.filter(r => r.continues_id === row.id) }); return }
    navigate('/line', { state: { continues: { id: row.id, entry: row.entry, created_at: row.created_at, mood_band: row.mood_band || null, mood_feeling: row.mood_feeling || null } } })
  }
  const flip = id => setMore(prev => {
    const next = new Set(prev)
    if (!next.delete(id)) next.add(id)
    return next
  })

  const n = all.length
  const row = r => {
    const open = more.has(r.id)
    const at = rowClock(r)
    const meta = [at, moodWord(r), continuesLabel(r, all, others)].filter(Boolean).join(' · ')
    const panel = `day-line-${r.id}`
    return (
      <li key={r.id} className={styles.item} data-line-id={r.id}>
        <div className={styles.row}>
          <Label faint as="span" className={styles.meta}>{meta}</Label>
          <button type="button" className={styles.more} aria-label={at ? `more, ${at} line` : 'more'} aria-expanded={open} aria-controls={panel} onClick={() => flip(r.id)}>more</button>
        </div>
        <p className={styles.full}>{r.entry}</p>
        {(r.need_id || r.custom) && (
          <div className={styles.tags}>
            {r.need_id && <span className={styles.tag}>{needName(r.need_id)}</span>}
            {r.custom && <span className={styles.tag}>{r.custom}</span>}
          </div>
        )}
        {open && (
          <div id={panel} className={styles.panel}>
            <Chip small on={!!r.on_today} onClick={() => toggleToday(r)}>on today</Chip>
            {/* (51e) a line becomes a rose here, from the line itself */}
            <Chip small on={!!r.anchor} onClick={() => toggleAnchor(r)}>{r.anchor ? ROSE_CHIP_ON : ROSE_CHIP_OFF}</Chip>
            <button type="button" className={styles.action} onClick={() => addTo(r)}>add to this ↓</button>
          </div>
        )}
      </li>
    )
  }

  return (
    <section id="your-day" className={styles.day} aria-labelledby="your-day-head">
      <Label faint as="h2" id="your-day-head" className={styles.headLabel}>your day · {n} {n === 1 ? 'line' : 'lines'}</Label>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <ul className={styles.list}>
        {today.map(row)}
      </ul>
    </section>
  )
}
