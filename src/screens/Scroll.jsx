import { cloneElement, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { needName } from '../lib/constants'
import { LENSES } from '../lib/bloom'
import { tileKind, tileText, tileMarks, withOnToday } from '../lib/todayBloom'
import { monthsOf, monthName, scrollDays, needsIn, dayLabel } from '../lib/scroll'
import { formatClock } from '../lib/formatTime'
import { loadScroll, setJournalOnToday } from '../lib/store'
import { useIsDesktop } from '../lib/useIsDesktop'
import { BloomDesk, BloomMark, Headline, Label, Tile } from '../components/bloom/index.jsx'
import ScrollDetail from './scroll/ScrollDetail'
import styles from './scroll/Scroll.module.css'

/* The Scroll (Bloom Scroll, phase 2): everything the person captured, a month
   at a time, grouped by day, newest first; filtered by lens and by need. Only
   theirs, and finite: each month ends with "that's all of {month}." Tapping a
   tile opens it (words, lens, need, the today dot, delete); the dot on a tile
   puts it on Today or takes it off at once. */
export default function Scroll({ state, profileMenu, profileMenuRef }) {
  const isDesktop = useIsDesktop()
  const [rows, setRows] = useState([])
  const [bloom, setBloom] = useState(true)
  const [loaded, setLoaded] = useState(false)
  const [month, setMonth] = useState(null)
  const [lens, setLens] = useState('all')
  const [need, setNeed] = useState(null)
  const [needsOpen, setNeedsOpen] = useState(false)
  const [openId, setOpenId] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!state.userId) return
    let live = true
    loadScroll(state.userId).then(({ rows: r, bloom: b }) => {
      if (!live) return
      setRows(r); setBloom(b); setLoaded(true)
    })
    return () => { live = false }
  }, [state.userId])

  // something written, edited or deleted elsewhere lands here too
  useEffect(() => {
    const onAdded = e => { const { entry, dateKey } = e.detail || {}; if (entry) setRows(p => (p.some(x => x.id === entry.id) ? p : [{ ...entry, date_key: entry.date_key || dateKey }, ...p])) }
    const onUpdated = e => { const row = e.detail?.entry; if (row) setRows(p => p.map(x => (x.id === row.id ? { ...x, ...row } : x))) }
    const onDeleted = e => { const id = e.detail?.id; if (id) setRows(p => p.filter(x => x.id !== id)) }
    window.addEventListener('maslow:entry-added', onAdded)
    window.addEventListener('maslow:entry-updated', onUpdated)
    window.addEventListener('maslow:entry-deleted', onDeleted)
    return () => {
      window.removeEventListener('maslow:entry-added', onAdded)
      window.removeEventListener('maslow:entry-updated', onUpdated)
      window.removeEventListener('maslow:entry-deleted', onDeleted)
    }
  }, [])

  const months = useMemo(() => monthsOf(rows), [rows])
  const current = month && months.includes(month) ? month : months[0] || null
  const days = scrollDays(rows, { month: current, lens, need })
  const count = days.reduce((n, d) => n + d.rows.length, 0)
  const older = months[months.indexOf(current) + 1] || null
  const newer = months.indexOf(current) > 0 ? months[months.indexOf(current) - 1] : null
  const needIds = needsIn(rows)
  const openRow = rows.find(r => r.id === openId) || null
  const name = monthName(current)

  async function toggleToday(row) {
    const next = !row.on_today
    setError(null)
    setRows(p => withOnToday(p, row.id, next))
    const { error: e } = await setJournalOnToday(row.id, next)
    if (e) {
      setRows(p => withOnToday(p, row.id, row.on_today))
      setError('couldn’t change that. try again.')
      return
    }
    window.dispatchEvent(new CustomEvent('maslow:entry-updated', { detail: { entry: { ...row, on_today: next } } }))
  }

  const profileInitial = ((state.profile?.name || state.email || '?').trim()[0] || '?').toUpperCase()
  const account = (
    <button type="button" className={styles.account} onClick={() => profileMenuRef?.current?.open()} aria-label="your account and settings">
      {profileInitial}
    </button>
  )

  const lensFilter = (
    <div className={isDesktop ? styles.lensList : styles.lensLine} role="group" aria-label="lens">
      <button type="button" className={`${styles.lensBtn} ${lens === 'all' ? styles.lensOn : ''}`} aria-pressed={lens === 'all'} onClick={() => setLens('all')}>
        {isDesktop ? '○ △ □  all' : 'all'}
      </button>
      {LENSES.map(l => (
        <button key={l.key} type="button" className={`${styles.lensBtn} ${lens === l.key ? styles.lensOn : ''}`} aria-pressed={lens === l.key} onClick={() => setLens(l.key)}>
          {l.glyph} {l.key}
        </button>
      ))}
      <button type="button" className={`${styles.lensBtn} ${need ? styles.lensOn : ''}`} aria-expanded={needsOpen} onClick={() => setNeedsOpen(o => !o)}>
        {need ? `need: ${needName(need)}` : 'by need'} {needsOpen ? '▴' : '▾'}
      </button>
      {needsOpen && (
        <div className={styles.needChips} role="group" aria-label="need">
          <button type="button" className={`${styles.needChip} ${!need ? styles.needChipOn : ''}`} aria-pressed={!need} onClick={() => { setNeed(null); setNeedsOpen(false) }}>every need</button>
          {needIds.map(id => (
            <button key={id} type="button" className={`${styles.needChip} ${need === id ? styles.needChipOn : ''}`} aria-pressed={need === id} onClick={() => { setNeed(id); setNeedsOpen(false) }}>{needName(id)}</button>
          ))}
          {needIds.length === 0 && <Label faint>nothing is tagged with a need yet.</Label>}
        </div>
      )}
    </div>
  )

  const list = (
    <>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {!loaded ? (
        <p className={styles.quiet}>loading…</p>
      ) : rows.length === 0 ? (
        <p className={styles.quiet}>nothing here yet. what you write, and what you keep, lands here.</p>
      ) : days.length === 0 ? (
        <p className={styles.quiet}>nothing in {name} {lens !== 'all' ? `seen as ${lens}` : ''}{need ? ` for ${needName(need)}` : ''}.</p>
      ) : days.map(d => (
        <section key={d.dateKey} className={styles.day} aria-label={dayLabel(d.dateKey)}>
          <div className={styles.dayHead}>
            <Label faint>{dayLabel(d.dateKey)}</Label>
            <Label faint>{d.rows.length} {d.rows.length === 1 ? 'thing' : 'things'}</Label>
          </div>
          <div className={styles.grid}>
            {d.rows.map(r => {
              const kind = tileKind(r)
              return (
                <Tile
                  key={r.id}
                  kind={kind}
                  bg={r.tile_bg || undefined}
                  marks={tileMarks(r)}
                  text={tileText(r)}
                  imageUrl={r.image_url || undefined}
                  overlay={r.overlay || undefined}
                  peaks={r.audio_peaks || undefined}
                  ms={r.audio_ms || undefined}
                  lens={r.lens || undefined}
                  meta={[r.need_id ? needName(r.need_id) : null, r.created_at ? formatClock(r.created_at).toLowerCase() : null].filter(Boolean).join(' · ')}
                  onToday={bloom ? !!r.on_today : undefined}
                  todayLabel={r.on_today ? 'take this off today' : 'keep this for today'}
                  onToggleToday={() => toggleToday(r)}
                  onOpen={() => setOpenId(r.id)}
                />
              )
            })}
          </div>
        </section>
      ))}
      {loaded && current && (
        <div className={styles.end}>
          <p className={styles.endLine}>that’s all of {name}.</p>
          <span className={styles.endNav}>
            <Label faint>{count} {count === 1 ? 'thing' : 'things'} · only yours</Label>
            {newer && <button type="button" className={styles.monthBtn} onClick={() => { setMonth(newer); window.scrollTo?.(0, 0) }}>← {monthName(newer)}</button>}
            {older && <button type="button" className={styles.monthBtn} onClick={() => setMonth(older)}>{monthName(older)} →</button>}
          </span>
        </div>
      )}
      <Link to="/log" className={styles.oldLink}>threads, calendar and revisit are still on the old drafts page →</Link>
    </>
  )

  return (
    <div className={styles.scroll}>
      {cloneElement(profileMenu, { hideTrigger: true })}
      {isDesktop ? (
        <BloomDesk
          current="scroll"
          account={account}
          head={<Headline size="desk" className={styles.deskHeadline}>what<br />holds<br />me up</Headline>}
          foot={(
            <>
              <Label faint as="div" className={styles.count}>{count} {count === 1 ? 'thing' : 'things'} · {name || 'nothing yet'} · only yours</Label>
              {lensFilter}
              <button type="button" className={styles.writeLink} onClick={() => window.dispatchEvent(new CustomEvent('maslow:open-capture', { detail: { kind: 'words', onToday: false, needId: null } }))}>write something →</button>
            </>
          )}
        >
          {list}
        </BloomDesk>
      ) : (
        <div className={styles.phone}>
          <div className={styles.phoneTop}>
            <BloomMark />
            <span className={styles.phoneTopRight}>
              <Label faint>{name}</Label>
              {account}
            </span>
          </div>
          <Headline size={56} className={styles.phoneHeadline}>what<br />holds me<br />up</Headline>
          {lensFilter}
          {list}
        </div>
      )}
      {openRow && (
        <ScrollDetail
          key={openRow.id}
          row={openRow}
          state={state}
          bloom={bloom}
          onSaved={next => { setRows(p => p.map(x => (x.id === next.id ? next : x))); setOpenId(null) }}
          onDeleted={id => { setRows(p => p.filter(x => x.id !== id)); setOpenId(null) }}
          onClose={() => setOpenId(null)}
        />
      )}
    </div>
  )
}
