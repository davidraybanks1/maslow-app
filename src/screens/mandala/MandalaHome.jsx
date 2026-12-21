import { cloneElement, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { loadMandala } from '../../lib/store'
import { needsWithPractices, needTarget } from '../../lib/todayBloom'
import { readMandala, ringAndBench, gridCells } from '../../lib/mandala'
import { MODE_ORDER } from '../../lib/constants'
import { ZONE_SHORT } from '../Onboarding/flow/data'
import { useIsDesktop } from '../../lib/useIsDesktop'
import { BloomDesk, BloomMark, Headline, Label } from '../../components/bloom/index.jsx'
import styles from './Mandala.module.css'

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

/* The mandala (Bloom Scroll; design board 45): the person's nine needs, each
   in a place kept for its mode, passion in the centre. A cell says what the
   need asks for (its number a day) and how many practices it has, not today's
   progress; the rest wait on the bench below. A need opens its focus screen. */
export default function MandalaHome({ state, profileMenu, profileMenuRef }) {
  const navigate = useNavigate()
  const isDesktop = useIsDesktop()
  const [mandala, setMandala] = useState(() => readMandala(null))

  useEffect(() => {
    if (!state.userId) return
    let live = true
    loadMandala(state.userId).then(r => { if (live) setMandala(readMandala(r.mandala)) })
    const onChanged = e => { if (e.detail?.mandala) setMandala(readMandala(e.detail.mandala)) }
    window.addEventListener('maslow:mandala-changed', onChanged)
    return () => { live = false; window.removeEventListener('maslow:mandala-changed', onChanged) }
  }, [state.userId])

  const groups = needsWithPractices(state)
  const { ring, bench } = ringAndBench(groups, mandala.bench)
  const cells = gridCells(ring)

  const profileInitial = ((state.profile?.name || state.email || '?').trim()[0] || '?').toUpperCase()
  const account = (
    <button type="button" className={styles.account} onClick={() => profileMenuRef?.current?.open()} aria-label="your account and settings">{profileInitial}</button>
  )

  const grid = (
    <div className={styles.grid} role="list" aria-label="your mandala">
      {cells.map((c, i) => {
        if (c.kind === 'empty') return <div key={i} className={`${styles.cell} ${styles.empty}`} aria-hidden="true" />
        const g = c.group
        const word = ZONE_SHORT[g.mode] || g.mode
        const perDay = `${needTarget(g)} a day`
        const count = plural(g.practices.length, 'practice', 'practices')
        return (
          <button
            key={i}
            type="button"
            role="listitem"
            className={`${styles.cell} ${styles.needCell}`}
            onClick={() => navigate(`/mandala/${g.need.id}`)}
            aria-label={`${g.need.name}, ${word}, ${perDay}, ${count}`}
          >
            <span className={styles.cellTop}><Label faint>{word}</Label></span>
            <span className={styles.needName}>{g.need.name}</span>
            <span className={styles.cellFoot}>
              <Label>{perDay}</Label>
              <Label faint>{count}</Label>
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
              <Label faint as="div" className={styles.reading}>reading the mandala · by mode</Label>
              {MODE_ORDER.map(mode => {
                const names = ring.filter(g => g.mode === mode).map(g => g.need.name)
                return names.length ? (
                  <div key={mode} className={styles.modeRow}><span>{ZONE_SHORT[mode]}</span><span className={styles.modeNames}>{names.join(', ')}</span></div>
                ) : null
              })}
              {benchLine}
              {changeNeeds}
            </>
          )}
        >
          <div className={styles.deskMain}>
            <div className={styles.deskTop}>
              <Label faint>my mandala · {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }).toLowerCase()}</Label>
            </div>
            {grid}
            <Label faint as="p" className={styles.hint}>tap a need to step inside it.</Label>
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
          {changeNeeds}
        </div>
      )}
    </div>
  )
}
