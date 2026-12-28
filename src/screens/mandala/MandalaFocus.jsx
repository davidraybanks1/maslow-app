import { cloneElement, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { todayKey, loadScroll, setJournalOnToday } from '../../lib/store'
import { failedWords } from '../../lib/sync'
import { createDataStats } from '../../lib/dataStats'
import { needsWithPractices, practicePercent, withOnToday } from '../../lib/todayBloom'
import { needWeek } from '../../lib/mandala'
import { usePracticeActions } from '../../lib/usePracticeActions'
import { useIsDesktop } from '../../lib/useIsDesktop'
import { modeWord } from '../../lib/constants'
import { BloomDesk, BloomMark, Headline, Label, Segments } from '../../components/bloom/index.jsx'
import { PracticeList } from '../today/BloomNeeds'
import KeptForToday from '../today/KeptForToday'
import PracticeLayer from '../today/PracticeLayer'
import ScrollDetail from '../scroll/ScrollDetail'
import OpenCard from '../today/OpenCard'
import today from '../today/TodayBloom.module.css'
import styles from './Mandala.module.css'

// A need's name as the headline, sized so the word and its dots fit on one line
// (Schibsted 800 at -.055em runs about .62em a letter; the dots take ~1.6 more).
export const fitHeadline = (text, width, max) => Math.max(40, Math.min(max, Math.floor(width / ((String(text).length + 1.6) * 0.62))))
// A name too long for one line even at the smallest size (a need of the
// person's own can be 24 characters with no space) breaks onto a second line
// instead of running off the side.
export const headlineWraps = (text, width) => (String(text).length + 1.6) * 0.62 * 40 > width


/* A need's focus: Today narrowed to one need. Its percent and segments, this
   week's seven days, its practices (the same rows and panels as Today), and
   everything the person tagged with it, with the today dot. "rewrite {need}…" opens the rewrite with this need chosen. */
export default function MandalaFocus({ state, checkIn, clearPracticeCheckins, incrementCheckinCount, setCheckinDetail, updatePractice, updateRemindersEnabled, profileMenu, profileMenuRef }) {
  const { needId } = useParams()
  const navigate = useNavigate()
  // back: to Today if it opened from there (Today's need, "see it all"),
  // otherwise to the mandala on "make it yours"
  const fromToday = useLocation().state?.from === '/today'
  const backTo = fromToday ? '/today' : '/you'
  const isDesktop = useIsDesktop()
  const day = todayKey()
  const checked = state.checkins?.[day] || []
  const practices = usePracticeActions({ today: day, checked, checkIn, clearPracticeCheckins, incrementCheckinCount, setCheckinDetail })
  const [editingPractice, setEditingPractice] = useState(null)
  const [rows, setRows] = useState([])
  const [bloom, setBloom] = useState(true)
  const [openId, setOpenId] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!state.userId) return
    let live = true
    loadScroll(state.userId).then(r => { if (live) { setRows(r.rows); setBloom(r.bloom) } })
    const onUpdated = e => { const row = e.detail?.entry; if (row) setRows(p => (p.some(x => x.id === row.id) ? p.map(x => (x.id === row.id ? { ...x, ...row } : x)) : [row, ...p])) }
    const onDeleted = e => { const id = e.detail?.id; if (id) setRows(p => p.filter(x => x.id !== id)) }
    window.addEventListener('maslow:entry-updated', onUpdated)
    window.addEventListener('maslow:entry-added', onUpdated)
    window.addEventListener('maslow:entry-deleted', onDeleted)
    return () => {
      live = false
      window.removeEventListener('maslow:entry-updated', onUpdated)
      window.removeEventListener('maslow:entry-added', onUpdated)
      window.removeEventListener('maslow:entry-deleted', onDeleted)
    }
  }, [state.userId])

  const group = needsWithPractices(state).find(g => g.need.id === needId)
  const profileInitial = ((state.profile?.name || state.email || '?').trim()[0] || '?').toUpperCase()
  const account = <button type="button" className={styles.account} onClick={() => profileMenuRef?.current?.open()} aria-label="your account and settings">{profileInitial}</button>

  if (!group) {
    return (
      <div className={styles.root}>
        <div className={styles.phone}>
          <p className={today.quiet}>that need isn’t on your mandala.</p>
          <Link to={backTo} className={styles.small}>{fromToday ? '‹ today' : '‹ your mandala'}</Link>
        </div>
      </div>
    )
  }

  const stats = createDataStats({ canvas: state.canvas || {}, checkins: state.checkins || {}, moods: state.moods || [], practices: state.practices || {}, practicesDB: state.practicesDB || [] })
  const lastDoneMap = new Map(stats.getPracticeStats().map(p => [p.practice?.id || `${p.need.id}_${p.text}`, p.daysSinceLast]))
  const percent = practicePercent([group], (need, p) => practices.statusOf(need, p).done)
  const week = needWeek(state.checkins || {}, needId, day)
  const tagged = rows.filter(r => r.need_id === needId)
  const openRow = rows.find(r => r.id === openId) || null
  const name = group.need.name

  async function toggle(row) {
    const next = !row.on_today
    setError(null)
    setRows(p => withOnToday(p, row.id, next)) // only on today: its need stays
    const { error: e } = await setJournalOnToday(row.id, next)
    if (e) { setRows(p => p.map(x => (x.id === row.id ? row : x))); setError(failedWords(e, 'couldn’t change that. try again.')); return }
    window.dispatchEvent(new CustomEvent('maslow:entry-updated', { detail: { entry: { ...row, on_today: next } } }))
  }

  const back = <Link to={backTo} className={styles.backLine}>{fromToday ? '‹ today' : '‹ your mandala'} · {modeWord(group.mode)}</Link>
  const progress = (
    <div className={today.progress}>
      <Label faint as="div">practices checked today</Label>
      <div className={`${today.pct} ${styles.focusPct}`}>{percent.pct}%</div>
      <Segments done={percent.done} total={percent.total} label={`${percent.done} of ${percent.total} needed today for ${name}`} />
    </div>
  )
  const weekStrip = (
    <div className={styles.week}>
      <Label faint>this week</Label>
      <span className={styles.weekDays} role="img" aria-label={`${week.done} of ${week.sofar} days so far this week`}>
        {week.days.map(d => <i key={d.dateKey} className={`${styles.weekDay} ${d.done ? styles.weekOn : ''} ${d.future ? styles.weekFuture : ''}`} />)}
      </span>
      <Label>{week.done} of {week.sofar}</Label>
    </div>
  )
  const rewrite = (
    <button type="button" className={styles.red} onClick={() => navigate(`/rewrite?topic=${encodeURIComponent(needId)}`)}>rewrite {name}… →</button>
  )
  const list = (
    <PracticeList
      group={group}
      practices={practices}
      lastDoneMap={lastDoneMap}
      onEditPractice={(need, practice) => setEditingPractice({ need, practice })}
      label={`${name} practices`}
    />
  )
  const feed = (
    <KeptForToday
      rows={tagged}
      onlyToday={false}
      title={`kept for ${name}`}
      hint={`everything you’ve tagged ${name}. a filled dot means it’s on today too.`}
      empty={`nothing tagged ${name} yet. tag things when you write, or from the scroll.`}
      onToggle={toggle}
      onOpen={row => setOpenId(row.id)}
      error={error}
      desk={isDesktop}
    />
  )

  return (
    <div className={styles.root}>
      {cloneElement(profileMenu, { hideTrigger: true })}
      {isDesktop ? (
        <BloomDesk
          current={null}
          account={account}
          head={(
            <>
              <div className={styles.deskBack}>{back}</div>
              <Headline size={fitHeadline(name, 428, 118)} className={`${styles.focusHeadline} ${headlineWraps(name, 428) ? styles.focusHeadlineWrap : ''}`}>{name}</Headline>
            </>
          )}
          foot={(
            <>
              {progress}
              {weekStrip}
              {rewrite}
              <Link to={backTo} className={styles.small}>{fromToday ? 'back to today' : 'back to the mandala'}</Link>
            </>
          )}
        >
          <div className={today.deskCols}>
            <div>
              <div className={today.colHead}>
                <Label faint>do · {name} practices</Label>
                <button type="button" className={today.textBtn} onClick={() => navigate('/practices', { state: { returnTo: `/mandala/${needId}` } })}>edit</button>
              </div>
              <div className={styles.listTop}>{list}</div>
            </div>
            <div className={today.keptCol}>{feed}</div>
          </div>
        </BloomDesk>
      ) : (
        <div className={styles.phone}>
          <div className={styles.phoneTop}>
            <BloomMark />
            <span className={styles.phoneTopRight}><Label faint className={styles.topName}>{name}</Label>{account}</span>
          </div>
          <div className={styles.phoneBack}>{back}</div>
          {/* 276: the room at 320 wide, the narrowest phone */}
          <Headline size={fitHeadline(name, 346, 62)} className={`${styles.focusHeadlinePhone} ${headlineWraps(name, 276) ? styles.focusHeadlineWrap : ''}`}>{name}</Headline>
          {progress}
          {weekStrip}
          <div className={styles.listTop}>{list}</div>
          <div className={styles.phoneFeed}>{feed}</div>
          {rewrite}
        </div>
      )}
      {/* a phone opens it full screen, as every wall does (phase 37): the
          card, with "edit" in it; a desktop keeps the editor's sheet */}
      {openRow && !isDesktop && (
        <OpenCard
          key={openRow.id}
          row={openRow}
          editable
          userId={state.userId}
          canvas={state.canvas}
          onToggle={toggle}
          onClose={() => setOpenId(null)}
        />
      )}
      {openRow && isDesktop && (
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
      <PracticeLayer
        state={state}
        practices={practices}
        editingPractice={editingPractice}
        onEditDone={() => setEditingPractice(null)}
        updatePractice={updatePractice}
        updateRemindersEnabled={updateRemindersEnabled}
      />
    </div>
  )
}
