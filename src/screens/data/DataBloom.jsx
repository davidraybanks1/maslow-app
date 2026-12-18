import { cloneElement, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { needName, MODE_ORDER } from '../../lib/constants'
import { BAND_LABEL } from '../../lib/frequency'
import { buildLadder } from '../../lib/ladder'
import { buildInsights, NOTE } from '../../lib/insights'
import { buildRange, needGrid, dayFeelings, movers, leanNote, checkedDays } from '../../lib/dataBloom'
import { loadMandala } from '../../lib/store'
import { readMandala } from '../../lib/mandala'
import { useIsDesktop } from '../../lib/useIsDesktop'
import { ZONE_SHORT } from '../Onboarding/flow/data'
import { BloomDesk, BloomMark, Headline, Label } from '../../components/bloom/index.jsx'
import { fitHeadline } from '../mandala/MandalaFocus'
import styles from './DataBloom.module.css'

const WEEK_LETTERS = ['m', 't', 'w', 't', 'f', 's', 's']
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`

/* Data, "what's working" (Bloom Scroll, phase 6). Four parts: one
   observation at a time; the week (or month), every need by day, and how each
   day felt; what changed against the period before; and all the numbers.
   Every line describes the person's own counts. Nothing grades them, and
   nothing is said from too few days. Self-care, not medical care. */
export default function DataBloom({ state, profileMenu, profileMenuRef }) {
  const isDesktop = useIsDesktop()
  const [period, setPeriodRaw] = useState('week')
  const [offset, setOffset] = useState(0)
  const [obsIdx, setObsIdx] = useState(0)
  const [numbersOpen, setNumbersOpen] = useState(false)
  const [middle, setMiddle] = useState('')
  const setPeriod = p => { setPeriodRaw(p); setOffset(0) }

  const canvas = state?.canvas ?? {}
  const checkins = state?.checkins ?? {}
  const moods = state?.moods ?? []
  const practicesDB = state?.practicesDB ?? []

  useEffect(() => {
    if (!state?.userId) return
    let live = true
    loadMandala(state.userId).then(r => { if (live) setMiddle(readMandala(r.mandala).middle) })
    return () => { live = false }
  }, [state?.userId])

  const range = useMemo(() => buildRange(period, offset), [period, offset])
  const grid = useMemo(() => needGrid({ canvas, checkins, keys: range.keys, todayKey: range.todayKey }), [canvas, checkins, range])
  const feels = useMemo(() => dayFeelings(moods, range.keys), [moods, range])
  const moved = useMemo(() => movers({ canvas, checkins, elapsed: range.elapsed, prevKeys: range.prevKeys }), [canvas, checkins, range])
  const lean = useMemo(() => leanNote({ canvas, practicesDB, checkins, todayKey: range.todayKey }), [canvas, practicesDB, checkins, range.todayKey])
  const insights = useMemo(() => {
    const ladder = buildLadder({ canvas, checkins, moods, practicesDB, modeOrder: MODE_ORDER })
    return buildInsights({ ladder, moods, checkins, canvas, needName, words: { good: BAND_LABEL.good, mid: BAND_LABEL.mid } }).slice(0, 3)
  }, [canvas, checkins, moods, practicesDB])

  const hasCanvas = Object.keys(canvas).some(k => canvas[k])
  const firstWeek = checkedDays(checkins) < 7
  const earliest = useMemo(() => [...Object.keys(checkins).filter(dk => (checkins[dk] || []).length), ...moods.map(m => m.date_key)].sort()[0] || null, [checkins, moods])
  const canGoBack = !!earliest && earliest < range.keys[0]
  const unit = period === 'month' ? 'month' : 'week'
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }).toLowerCase()
  const obs = insights.length ? insights[obsIdx % insights.length] : null

  const profileInitial = ((state?.profile?.name || state?.email || '?').trim()[0] || '?').toUpperCase()
  const account = <button type="button" className={styles.account} onClick={() => profileMenuRef?.current?.open()} aria-label="your account and settings">{profileInitial}</button>

  // ── the window: week or month, and stepping back ──
  const windowControls = (
    <div className={styles.window}>
      <div className={styles.toggle} role="group" aria-label="window">
        {['week', 'month'].map(p => <button key={p} type="button" aria-pressed={period === p} className={period === p ? styles.toggleOn : ''} onClick={() => setPeriod(p)}>{p}</button>)}
      </div>
      <div className={styles.stepper}>
        <button type="button" onClick={() => setOffset(o => o + 1)} disabled={!canGoBack} aria-label={`previous ${unit}`}>← earlier</button>
        <Label>{range.label}</Label>
        <button type="button" onClick={() => setOffset(o => Math.max(0, o - 1))} disabled={offset === 0} aria-label={`next ${unit}`}>later →</button>
      </div>
    </div>
  )

  // ── 1. one observation ──
  const observation = (
    <section className={styles.obs} aria-labelledby="obs-head">
      <div className={styles.sectionHead}>
        <Label as="h2" id="obs-head" className={styles.h2}>one observation</Label>
        {insights.length > 1 && (
          <button type="button" className={styles.next} onClick={() => setObsIdx(i => (i + 1) % insights.length)} aria-label={`observation ${(obsIdx % insights.length) + 1} of ${insights.length}, show the next`}>
            {(obsIdx % insights.length) + 1} of {insights.length} →
          </button>
        )}
      </div>
      {obs ? (
        <div aria-live="polite">
          {obs.stat && <p className={styles.stat}>{obs.stat}</p>}
          <p className={styles.obsText}>{obs.rest || obs.text}</p>
          <Label faint as="p" className={styles.basis}>{obs.basis ? `${obs.basis} · ` : ''}{NOTE}</Label>
        </div>
      ) : (
        <p className={styles.quiet}>not enough days yet to say anything. after two weeks of check-ins, patterns can start to show here.</p>
      )}
    </section>
  )

  // ── 2. the week (or month): every need by day, and how each day felt ──
  const month = period === 'month'
  const cols = { gridTemplateColumns: `minmax(84px, 1.4fr) repeat(${range.keys.length}, minmax(0, 1fr)) 44px` }
  const feltCounts = feels.reduce((acc, f) => { if (f.band) acc[f.band] = (acc[f.band] || 0) + 1; return acc }, {})
  const yourWeek = (
    <section className={styles.block} aria-labelledby="week-head">
      <div className={styles.sectionHead}>
        <Label as="h2" id="week-head" className={styles.h2}>your {unit} · filled = you did something for that need</Label>
        <Label faint>{range.label}</Label>
      </div>
      <div className={`${styles.grid} ${month ? styles.gridMonth : ''}`} role="table" aria-label={`each need by day, ${range.label}`}>
        <div className={styles.gridRow} style={cols} role="row">
          <Label faint role="columnheader">need</Label>
          {range.keys.map((dk, i) => (
            <Label key={dk} faint role="columnheader" className={styles.dayHead} aria-label={dk}>
              {month ? (Number(dk.slice(8)) % 7 === 1 ? Number(dk.slice(8)) : '') : WEEK_LETTERS[i]}
            </Label>
          ))}
          <Label faint role="columnheader" className={styles.countHead}>days</Label>
        </div>
        {grid.map(row => (
          <div key={row.need.id} className={styles.gridRow} style={cols} role="row">
            <span className={styles.needCell} role="rowheader">
              <span className={styles.needName}>{row.need.name}</span>
              {!month && <Label faint className={styles.needMode}>{ZONE_SHORT[row.mode] || row.mode}</Label>}
            </span>
            {row.cells.map(c => (
              <span key={c.dateKey} role="cell" className={styles.sqCell}>
                <i className={`${styles.sq} ${c.state === 'done' ? styles.sqOn : c.state === 'future' ? styles.sqFuture : ''}`} aria-label={`${c.dateKey}: ${c.state === 'done' ? 'did something' : c.state === 'future' ? 'still to come' : 'not this day'}`} />
              </span>
            ))}
            <Label role="cell" className={styles.count}>{row.done}/{row.sofar}</Label>
          </div>
        ))}
        {!month ? (
          <div className={`${styles.gridRow} ${styles.feltRow}`} style={cols} role="row">
            <Label faint role="rowheader">how it felt</Label>
            {feels.map(f => <span key={f.dateKey} role="cell" className={styles.felt}>{f.word || '·'}</span>)}
            <span role="cell" />
          </div>
        ) : (
          <Label faint as="p" className={styles.feltLine}>
            how it felt: {Object.keys(feltCounts).length
              ? ['good', 'mid', 'bad'].filter(b => feltCounts[b]).map(b => `${count(feltCounts[b], 'day', 'days')} ${BAND_LABEL[b]}`).join(', ')
              : 'no check-ins this month'} (each day as its last check-in)
          </Label>
        )}
      </div>
    </section>
  )

  // ── 3. what changed ──
  const changed = (
    <section className={styles.block} aria-labelledby="changed-head">
      <div className={styles.sectionHead}>
        <Label as="h2" id="changed-head" className={styles.h2}>what changed · vs the {unit} before</Label>
        <Label faint>days met · was → now</Label>
      </div>
      {moved.length === 0 ? (
        <p className={styles.quiet}>no need moved against the same days of the {unit} before.</p>
      ) : moved.map(m => (
        <div key={m.need.id} className={styles.mover}>
          <span className={styles.moverName}>{m.need.name}</span>
          <Label>{m.was} → {count(m.now, 'day', 'days')}</Label>
          <Label className={styles.moverDelta}>{m.delta > 0 ? `↑ +${m.delta}` : `↓ −${Math.abs(m.delta)}`}</Label>
        </div>
      ))}
      {lean && (
        <div className={styles.lean}>
          <p>{lean.need.name} leans on {lean.used} of its {lean.of} practices: every check-in for it in the last 30 days came from {lean.used === 1 ? 'that one' : 'those two'}.</p>
          <Link to={`/mandala/${lean.need.id}`} className={styles.leanLink}>see {lean.need.name} →</Link>
        </div>
      )}
    </section>
  )

  // ── 4. all the numbers ──
  const numbers = (
    <section className={styles.block}>
      <button type="button" className={styles.fold} aria-expanded={numbersOpen} onClick={() => setNumbersOpen(o => !o)}>all the numbers {numbersOpen ? '▴' : '▾'}</button>
      {numbersOpen && (
        <div className={styles.numbers}>
          <Label faint as="p" className={styles.numbersNote}>every need, plainly: days you did something for it, out of the days so far.</Label>
          <div className={`${styles.numRow} ${styles.numHead}`}>
            <Label faint>need</Label><Label faint>this {unit}</Label><Label faint>the {unit} before</Label>
          </div>
          {grid.map(row => {
            const before = range.prevKeys.filter(dk => (checkins[dk] || []).some(e => e.need_id === row.need.id)).length
            return (
              <div key={row.need.id} className={styles.numRow}>
                <span>{row.need.name}</span>
                <span>{row.done} of {row.sofar}</span>
                <span>{before} of {range.prevKeys.length}</span>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )

  const topLine = <Label faint as="p" className={styles.topLine}>your data, {today} · self-care, not medical care</Label>
  const firstWeekNote = (
    <section className={styles.block}>
      <p className={styles.firstWeek}>After about a week, you’ll see your data start to tell a story.</p>
      <Label faint as="p">{count(checkedDays(checkins), 'day', 'days')} so far · self-care, not medical care</Label>
    </section>
  )

  const body = !hasCanvas
    ? <p className={styles.quiet}>set up your needs to see your data.</p>
    : firstWeek
      ? <>{firstWeekNote}{yourWeek}</>
      : <>{observation}{yourWeek}{changed}{numbers}</>

  return (
    <div className={styles.root}>
      {profileMenu && cloneElement(profileMenu, { hideTrigger: true })}
      {isDesktop ? (
        <BloomDesk
          current="data"
          account={account}
          head={<Headline size={fitHeadline('working', 428, 118)} className={styles.deskHeadline}>what’s<br />working</Headline>}
          foot={(
            <>
              {middle && (
                <div className={styles.middle}>
                  <Label faint as="div">my middle</Label>
                  <p>{middle}</p>
                </div>
              )}
              {windowControls}
              <Label faint as="p" className={styles.sideNote}>numbers describe a pattern. they don’t grade you.</Label>
            </>
          )}
        >
          <div className={styles.main}>
            {topLine}
            {body}
          </div>
        </BloomDesk>
      ) : (
        <div className={styles.phone}>
          <div className={styles.phoneTop}><BloomMark /><span className={styles.phoneTopRight}><Label faint>{range.label}</Label>{account}</span></div>
          <Headline size={56} className={styles.phoneHeadline}>what’s<br />working</Headline>
          {topLine}
          {windowControls}
          {body}
        </div>
      )}
    </div>
  )
}
