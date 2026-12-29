import { cloneElement, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { needName, MODE_ORDER } from '../../lib/constants'
import { BAND_LABEL } from '../../lib/frequency'
import { buildLadder } from '../../lib/ladder'
import { buildInsights, checkinDays, MIN_DAYS } from '../../lib/insights'
import {
  buildRange, dataContext, moodsByDay, needGrid, movers, compare, monthHeadline, weekHeadline,
  checkedDays, firstCheckedDay, latestDayWithAnything, longDay, nineCounts, noticedCards, ownDays, NO_CHECKINS, monthsBack, weeksBack,
} from '../../lib/dataBloom'
import { readBegan, keepBegan } from '../../lib/began'
import DataCalendar from './DataCalendar'
import { useIsDesktop } from '../../lib/useIsDesktop'
import { BloomDesk, BloomMark, Headline, Label } from '../../components/bloom/index.jsx'
import SectionHead from '../today/SectionHead'
import { fitHeadline } from '../mandala/MandalaFocus'
import DataChart from './DataChart'
import { Nine, Compare, Stat } from './DataParts'
import { NeedSheet } from './DataSheets'
import DayPage from './DayPage'
import { Feeling, Noticed, FirstWeeks } from './DataMore'
import styles from './DataBloom.module.css'
import SignalBar from '../../components/bloom/SignalBar'

/* Data, "what's doing" (Bloom Scroll, phase 39). Thin and quiet: hairlines,
   5px lines, 9px squares, no boxes round numbers.
   The top: the title, how many days are kept, and one switch (week or month,
   and stepping back). The switch changes the chart, the nine and the
   comparison, and nothing below them: "by feeling" and "noticed" use all the
   person's days and say so. Until there are 14 days with a check-in, only
   the top, the chart and the nine are here, and a block that says so.
   Every line describes the person's own days. Nothing says or implies that a
   practice changes a mood, gives advice or grades. Red marks a good check-in
   and the line under a percent that counts them; nothing else here is red.
   Self-care, not medical care. */
// Where the page and anything inside it that scrolls stand, and putting them
// back there: for the way back from writing an entry for a day.
const scrollers = root => [root?.closest?.('[data-scroll]'), ...(root ? root.querySelectorAll('*') : [])].filter(Boolean)
const readScroll = root => scrollers(root).map((el, i) => [i, el.scrollTop]).filter(([, top]) => top > 0)
const putScroll = (root, tops = []) => { const els = scrollers(root); for (const [i, top] of tops) if (els[i]) els[i].scrollTop = top }

export default function DataBloom({ state, profileMenu, profileMenuRef, checkIn, clearPracticeCheckins, logMood, clearMood }) {
  const isDesktop = useIsDesktop()
  const location = useLocation()
  const navigate = useNavigate()
  const rootRef = useRef(null)
  // Back from writing an entry for a day (phase 46): the screen as it was
  // left, with that day open again. It was left on this page's own place in
  // the history, so nothing but the way back finds it.
  const left = useRef(location.state?.dataVisit || null).current
  const [period, setPeriodRaw] = useState(left?.period === 'week' ? 'week' : 'month')
  const [offset, setOffset] = useState(left?.offset || 0)
  const [picked, setPicked] = useState(left?.picked || null) // { at: the range it was picked in, dk }
  const [open, setOpen] = useState(left?.day ? { day: left.day } : null) // { need: id } | { day: dk }: what is open
  // "practices and moods" drawn as the chart or as a calendar (phase 46). It
  // opens on the chart; the calendar is always a month.
  const [view, setView] = useState(left?.view === 'calendar' ? 'calendar' : 'chart')
  useLayoutEffect(() => { if (left?.scroll) putScroll(rootRef.current, left.scroll) }, [left])
  useEffect(() => { if (left) navigate(location.pathname, { replace: true, state: null }) }, []) // once, on the way back
  // switching returns to the current period; "week" is the chart's
  const setPeriod = p => { setPeriodRaw(p); setOffset(0); if (p === 'week') setView('chart') }

  const userId = state?.userId
  const canvas = state?.canvas
  const checkins = state?.checkins
  const moods = state?.moods
  const practicesDB = state?.practicesDB
  const practices = state?.practices

  const range = useMemo(() => buildRange(period, offset), [period, offset])
  // when the person and each need started is never later than was known on
  // this device (lib/began.js): what is found is kept, and is the floor
  const ctx = useMemo(() => {
    const data = { canvas, checkins, practicesDB, practices, moods }
    const floor = keepBegan(userId, dataContext(data, range.todayKey, readBegan(userId)).known)
    return dataContext(data, range.todayKey, floor)
  }, [userId, canvas, checkins, practicesDB, practices, moods, range.todayKey])
  const by = useMemo(() => moodsByDay(moods), [moods])
  const grid = useMemo(() => needGrid(ctx, range.keys), [ctx, range])
  const moved = useMemo(() => movers(ctx, range), [ctx, range])
  const cmp = useMemo(() => compare(ctx, by, range), [ctx, by, range])
  // the first two weeks: fewer than 14 days with a check-in
  const feltDays = useMemo(() => checkinDays(moods), [moods])
  const early = feltDays < MIN_DAYS
  const headline = useMemo(
    () => (early ? { text: NO_CHECKINS, footnote: null, split: null } : (range.period === 'month' ? monthHeadline : weekHeadline)(ctx, by, range)),
    [early, ctx, by, range],
  )
  // "noticed": all the person's days, whatever the switch says
  const cards = useMemo(() => {
    if (early) return []
    const ladder = buildLadder({ canvas: canvas || {}, checkins: checkins || {}, moods: moods || [], practicesDB: practicesDB || [], modeOrder: MODE_ORDER })
    return noticedCards(buildInsights({
      ladder, moods: moods || [], checkins: checkins || {}, canvas: canvas || {}, needName,
      words: { good: BAND_LABEL.good, mid: BAND_LABEL.mid }, counts: nineCounts(ctx),
    }))
  }, [early, canvas, checkins, moods, practicesDB, ctx])

  const hasCanvas = ctx.groups.length > 0
  const kept = checkedDays(checkins)
  const first = firstCheckedDay(checkins)
  // no stepping back past the person's first day
  const canGoBack = ctx.start < range.keys[0]
  const rangeKey = `${period}:${offset}`
  // the chosen day: the one picked in this period, or the latest with anything
  const chosen = picked?.at === rangeKey && ownDays(ctx, range.keys).includes(picked.dk) ? picked.dk : latestDayWithAnything(ctx, by, range)
  const choose = dk => setPicked({ at: rangeKey, dk })
  // The calendar is always a month: chosen in the week view, it moves to
  // that week's month (the chosen day's), with the same day chosen.
  const showView = v => {
    if (v === 'calendar' && period !== 'month') {
      const dk = chosen || range.elapsed[range.elapsed.length - 1] || range.keys[0]
      const back = monthsBack(range.todayKey, dk)
      setPeriodRaw('month')
      setOffset(back)
      if (chosen) setPicked({ at: `month:${back}`, dk: chosen })
    }
    setView(v)
  }
  const calendar = view === 'calendar' && period === 'month'

  // ── a day, opened (phase 46) ──
  // Closing leaves the screen as it was, with that day chosen: after the
  // page's arrows that may be another week or month, and the switch follows.
  const closeDay = () => {
    const dk = open?.day
    setOpen(null)
    if (!dk) return
    const back = period === 'month' ? monthsBack(range.todayKey, dk) : weeksBack(range.todayKey, dk)
    setOffset(back)
    setPicked({ at: `${period}:${back}`, dk })
  }
  // "+ add an entry": the write screen for that day, and this screen kept
  // for the way back
  const writeFor = dk => {
    navigate(location.pathname, { replace: true, state: { dataVisit: { period, offset, view, picked, day: dk, scroll: readScroll(rootRef.current) } } })
    navigate('/line', { state: { forDay: dk } })
  }

  const unit = range.period
  const nowLabel = new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).toLowerCase().replace(/,/g, ' ·')
  const profileInitial = ((state?.profile?.name || state?.email || '?').trim()[0] || '?').toUpperCase()
  const account = <button type="button" className={styles.account} onClick={() => profileMenuRef?.current?.open()} aria-label="your account and settings">{profileInitial}</button>

  const keptLine = (
    <Label faint as="p" className={styles.kept}>
      {kept ? `${kept} ${kept === 1 ? 'day' : 'days'} kept since ${longDay(first)}` : 'no days kept yet'}
    </Label>
  )

  // ── the switch: week or month, and stepping back and forward ──
  const switchRow = (
    <div className={styles.switch}>
      <div className={styles.periods} role="group" aria-label="show a week or a month">
        {['week', 'month'].map(p => (
          <button key={p} type="button" className={styles.period} aria-pressed={period === p} onClick={() => setPeriod(p)}>
            <span className={`${styles.chip} ${period === p ? styles.chipOn : ''}`}>{p}</span>
          </button>
        ))}
      </div>
      <div className={styles.stepper}>
        <button type="button" className={styles.step} onClick={() => setOffset(o => o + 1)} disabled={!canGoBack} aria-label={`the ${unit} before`}>←</button>
        <Label className={styles.lower} aria-live="polite" data-range-label="">{range.label}</Label>
        <button type="button" className={styles.step} onClick={() => setOffset(o => Math.max(0, o - 1))} disabled={offset === 0} aria-label={`the ${unit} after`}>→</button>
      </div>
    </div>
  )

  // ── "practices and moods" ──
  const chart = (
    <section aria-labelledby="data-chart-head">
      <SectionHead
        id="data-chart-head"
        desk={isDesktop}
        flush={isDesktop}
        action={(
          <div className={styles.views} role="group" aria-label="show the chart or the calendar">
            {['chart', 'calendar'].map(v => (
              <button key={v} type="button" className={styles.view} aria-pressed={(v === 'calendar') === calendar} onClick={() => showView(v)} data-view={v}><span>{v}</span></button>
            ))}
          </div>
        )}
      >practices and moods</SectionHead>
      {calendar
        ? <DataCalendar ctx={ctx} by={by} range={range} headline={headline} chosen={chosen} onChoose={choose} onOpenDay={dk => setOpen({ day: dk })} />
        : <DataChart ctx={ctx} by={by} range={range} headline={headline} chosen={chosen} onChoose={choose} onOpenDay={dk => setOpen({ day: dk })} line={!early} />}
      {headline.split && (
        <div className={styles.stats}>
          <Stat value={headline.split.hi.pct} red>{headline.split.mixed ? 'of check-ins were good on days you did 60% or more' : `of check-ins were good on days with ${headline.split.full} or more`}</Stat>
          <Stat value={headline.split.lo.pct} red>{headline.split.mixed ? 'of check-ins were good on days you did less' : 'of check-ins were good on days with fewer'}</Stat>
        </div>
      )}
      {headline.footnote && <Label faint as="p" className={`${styles.lower} ${styles.foot}`}>{headline.footnote}</Label>}
    </section>
  )

  // ── "your nine" ──
  const nine = (
    <section aria-labelledby="data-nine-head">
      <SectionHead id="data-nine-head" desk={isDesktop} action={<Label faint className={styles.lower}>{range.label}</Label>}>your nine</SectionHead>
      <Nine grid={grid} range={range} desk={isDesktop} onOpen={id => setOpen({ need: id })} />
    </section>
  )

  // ── "week over week" / "month over month" ──
  const over = (
    <section aria-labelledby="data-over-head">
      <SectionHead id="data-over-head" desk={isDesktop} action={<Label faint className={styles.lower}>{range.against}</Label>}>{unit} over {unit}</SectionHead>
      <Compare cmp={cmp} moved={moved} range={range} />
    </section>
  )

  const last = <Label faint as="p" className={`${styles.lower} ${styles.last}`}>self-care, not medical care</Label>

  // Until there are 14 days with a check-in: the top, the chart and the nine,
  // then the block that says when the rest opens.
  const body = (
    <>
      {!hasCanvas ? <p className={styles.quiet}>set up your needs to see your days here.</p> : early ? <>{chart}{nine}</> : (
        <>
          {chart}
          <div className={isDesktop ? styles.pair : undefined}>
            {nine}
            {over}
          </div>
          <Feeling ctx={ctx} by={by} desk={isDesktop} />
          <Noticed cards={cards} desk={isDesktop} />
        </>
      )}
      {early && <FirstWeeks days={feltDays} desk={isDesktop} />}
    </>
  )

  return (
    <div className={styles.root} ref={rootRef}>
      {profileMenu && cloneElement(profileMenu, { hideTrigger: true })}
      {open?.need && <NeedSheet ctx={ctx} range={range} needId={open.need} desk={isDesktop} onClose={() => setOpen(null)} />}
      {open?.day && (
        <DayPage
          state={state}
          ctx={ctx}
          dk={open.day}
          desk={isDesktop}
          onDay={dk => setOpen({ day: dk })}
          onClose={closeDay}
          onWrite={writeFor}
          actions={{ checkIn, clearPracticeCheckins, logMood, clearMood }}
        />
      )}
      {isDesktop ? (
        <BloomDesk
          current="data"
          account={account}
          head={(
            <>
              <Headline size={fitHeadline('doing', 428, 118)} className={styles.deskHeadline}>what’s<br />doing</Headline>
              {keptLine}
            </>
          )}
          foot={switchRow}
        >
          <div className={styles.main}>
            <Label faint as="p" className={styles.deskDate}>{nowLabel}</Label>
            {body}
            {last}
          </div>
        </BloomDesk>
      ) : (
        <div className={styles.phone}>
          <div className={styles.phoneTop}><BloomMark /><span className={styles.phoneTopRight}><Label faint>{nowLabel}</Label>{account}</span></div>
          <SignalBar />
          <Headline size={56} className={styles.phoneHeadline}>what’s<br />doing</Headline>
          {keptLine}
          {switchRow}
          {body}
          {last}
        </div>
      )}
    </div>
  )
}
