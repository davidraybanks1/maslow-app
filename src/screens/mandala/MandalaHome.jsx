import { cloneElement, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { todayKey, loadMandala } from '../../lib/store'
import { needsWithPractices } from '../../lib/todayBloom'
import { readMandala, ringAndBench, gridCells } from '../../lib/mandala'
import { shortDate } from '../../lib/bloom'
import { ZONE_SHORT } from '../Onboarding/flow/data'
import { useIsDesktop } from '../../lib/useIsDesktop'
import { BloomDesk, BloomMark, Headline, Label, TickBar } from '../../components/bloom/index.jsx'
import styles from './Mandala.module.css'

// Was this practice checked today? (a check-in row for it, as Today counts)
export function practiceDone(checked, need, p) {
  return checked.some(e => e.need_id === need.id && (p.id && e.practice_id ? e.practice_id === p.id : e.practice_text === p.label))
}

/* The mandala (Bloom Scroll, phase 4): the person's needs around their own
   middle line. Eight needs in the ring, in the order they already have,
   clockwise from the top; the rest on the bench below. The middle is red and
   is only ever their words. A need opens its focus screen. */
export default function MandalaHome({ state, profileMenu, profileMenuRef }) {
  const navigate = useNavigate()
  const isDesktop = useIsDesktop()
  const [mandala, setMandala] = useState(() => readMandala(null))
  const [ready, setReady] = useState(true)
  const [historyOpen, setHistoryOpen] = useState(false)
  const today = todayKey()
  const checked = state.checkins?.[today] || []

  useEffect(() => {
    if (!state.userId) return
    let live = true
    loadMandala(state.userId).then(r => { if (live) { setMandala(readMandala(r.mandala)); setReady(r.ready) } })
    const onChanged = e => { if (e.detail?.mandala) setMandala(readMandala(e.detail.mandala)) }
    window.addEventListener('maslow:mandala-changed', onChanged)
    return () => { live = false; window.removeEventListener('maslow:mandala-changed', onChanged) }
  }, [state.userId])

  const groups = needsWithPractices(state)
  const { ring, bench } = ringAndBench(groups, mandala.bench)
  const cells = gridCells(ring)
  const doneOf = g => g.practices.filter(p => practiceDone(checked, g.need, p)).length

  const profileInitial = ((state.profile?.name || state.email || '?').trim()[0] || '?').toUpperCase()
  const account = (
    <button type="button" className={styles.account} onClick={() => profileMenuRef?.current?.open()} aria-label="your account and settings">{profileInitial}</button>
  )

  const grid = (
    <div className={styles.grid} role="list" aria-label="your mandala, clockwise from the top">
      {cells.map((c, i) => {
        if (c.kind === 'middle') {
          return (
            <div key={i} className={`${styles.cell} ${styles.middle}`} role="listitem">
              <Label className={styles.cellTop}>me</Label>
              <p className={mandala.middle ? styles.middleText : styles.middleEmpty}>{mandala.middle || 'to be written'}</p>
              <Label className={styles.cellFoot}>{mandala.middle_at ? `since ${shortDate(mandala.middle_at)}` : 'my middle'}</Label>
            </div>
          )
        }
        if (c.kind === 'empty') return <div key={i} className={`${styles.cell} ${styles.empty}`} aria-hidden="true" />
        const g = c.group
        const done = doneOf(g)
        return (
          <button
            key={i}
            type="button"
            role="listitem"
            className={`${styles.cell} ${styles.needCell}`}
            onClick={() => navigate(`/mandala/${g.need.id}`)}
            aria-label={`${c.position}. ${g.need.name}, ${ZONE_SHORT[g.mode] || g.mode}, ${done} of ${g.practices.length} today`}
          >
            <span className={styles.cellTop}><Label faint>{ZONE_SHORT[g.mode] || g.mode}</Label><Label faint>{c.position}</Label></span>
            <span className={styles.needName}>{g.need.name}</span>
            <span className={styles.cellFoot}>
              <TickBar done={done} total={g.practices.length} size="s" />
              <Label faint>{done} of {g.practices.length} today</Label>
            </span>
          </button>
        )
      })}
    </div>
  )

  const benchLine = bench.length > 0 && (
    <div className={styles.bench}>
      <Label faint as="div">on the bench · not right now</Label>
      <div className={styles.benchNames}>
        {bench.map(g => <button key={g.need.id} type="button" className={styles.benchNeed} onClick={() => navigate(`/mandala/${g.need.id}`)}>{g.need.name}</button>)}
      </div>
    </div>
  )

  const writeMiddle = (
    <button type="button" className={styles.red} onClick={() => navigate('/rewrite?topic=middle')}>
      {mandala.middle ? 'rewrite the middle →' : 'write the middle →'}
    </button>
  )
  // the middles before this one, newest first, with when each was set
  const history = mandala.history.length > 0 && (
    <div className={styles.history}>
      <button type="button" className={styles.historyToggle} aria-expanded={historyOpen} aria-controls="earlier-middles" onClick={() => setHistoryOpen(o => !o)}>
        earlier middles · {mandala.history.length} {historyOpen ? '▴' : '▾'}
      </button>
      {historyOpen && (
        <ol id="earlier-middles" className={styles.historyList}>
          {mandala.history.map((h, i) => (
            <li key={`${h.at}-${i}`}><Label faint>{h.at ? shortDate(h.at) : ''}</Label><span>{h.text}</span></li>
          ))}
        </ol>
      )}
    </div>
  )
  const notReady = !ready && <Label faint as="p" className={styles.notReady}>the middle can be saved once the app’s latest update is in place.</Label>
  const changeNeeds = <Link to="/canvas" className={styles.small}>change your needs →</Link>

  return (
    <div className={styles.root}>
      {cloneElement(profileMenu, { hideTrigger: true })}
      {isDesktop ? (
        <BloomDesk
          current="mandala"
          account={account}
          head={<Headline size={118} className={styles.deskHeadline}>what<br />i need</Headline>}
          foot={(
            <>
              <Label faint as="div" className={styles.reading}>reading the mandala · clockwise from the top</Label>
              {['exploration', 'appreciation', 'nourishment', 'survival'].map(mode => {
                const names = ring.filter(g => g.mode === mode).map(g => g.need.name)
                return names.length ? (
                  <div key={mode} className={styles.modeRow}><span>{ZONE_SHORT[mode]}</span><span className={styles.modeNames}>{names.join(', ')}</span></div>
                ) : null
              })}
              {benchLine}
              {history}
              {notReady}
              {writeMiddle}
              {changeNeeds}
            </>
          )}
        >
          <div className={styles.deskMain}>
            <div className={styles.deskTop}>
              <Label faint>my mandala · {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }).toLowerCase()}</Label>
            </div>
            {grid}
            <Label faint as="p" className={styles.hint}>tap a need to step inside it. filled ticks are what you’ve done today.</Label>
          </div>
        </BloomDesk>
      ) : (
        <div className={styles.phone}>
          <div className={styles.phoneTop}>
            <BloomMark />
            <span className={styles.phoneTopRight}><Label faint>my mandala</Label>{account}</span>
          </div>
          <Headline size={56} className={styles.phoneHeadline}>what i need</Headline>
          {grid}
          <Label faint as="p" className={styles.hint}>tap a need to step inside it.</Label>
          {benchLine}
          {history}
          {notReady}
          {writeMiddle}
          {changeNeeds}
        </div>
      )}
    </div>
  )
}
