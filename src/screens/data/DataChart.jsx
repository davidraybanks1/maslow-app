import { useRef } from 'react'
import { dayCount, dayCheckins, daySpoken, dayRow, fullerLine, sharedTotal, ownDays, FULL_SHARE } from '../../lib/dataBloom'
import { BAND_LABEL } from '../../lib/frequency'
import { Label } from '../../components/bloom/index.jsx'
import MoodMark from '../../components/bloom/MoodMark'
import styles from './DataBloom.module.css'

const LETTERS = ['m', 't', 'w', 't', 'f', 's', 's']
const UP = 96 // px: the height of a day with every practice done
const MARK = 17 // px: one check-in's mark and the space under it
const SLOP = 8 // px: a finger that moves less than this has tapped
const TICK_GAP = 5 // px: between the chosen day's tick and its line
// "check-ins" never breaks at its hyphen on a narrow phone
const keepWhole = text => text.split(/(check-ins)/).map((part, i) => (part === 'check-ins' ? <span key={i} className={styles.whole}>{part}</span> : part))

/* "practices and moods": one column per day, mirrored around a small gap.
   Up, one ink line, as tall as the day's practices out of the total. Down,
   one short mark per check-in, good nearest the middle. The marks are too
   thin to tap, so the whole chart is one surface: a tap or a sideways drag
   picks the nearest day (up and down still scrolls the page), and the arrow
   keys move a day at a time. Red here is a good check-in, nothing else.
     ctx, by     dataContext(...), moodsByDay(...)
     range       buildRange(...)
     headline    { text, footnote, split } (monthHeadline | weekHeadline)
     chosen      the chosen day's key
     onChoose    dk => void
     onOpenDay   dk => void, or nothing while the day cannot be opened
     line        draw the fuller-days line (month only) */
export default function DataChart({ ctx, by, range, headline, chosen, onChoose, onOpenDay, line = true }) {
  const month = range.period === 'month'
  const ref = useRef(null)
  const touch = useRef(null) // a mouse: 'drag'. a finger: { x, y, mode: null | 'side' }
  const days = range.keys.map(dk => ({ dk, count: dayCount(ctx, dk), rows: dayCheckins(by, dk) }))
  // the days that can be chosen: the person's own, from their first day to today
  const open = ownDays(ctx, range.keys)
  const lead = Math.max(0, range.keys.indexOf(open[0]))
  const at = Math.max(0, open.indexOf(chosen))
  // the fuller-days line: a number of practices when every day asked for the
  // same, 60% when the totals differ (a need began part way through)
  const full = month && line ? fullerLine(ctx, range.keys) : null
  // the week's "of 13": only when all its days asked for the same
  const weekTotal = month ? null : sharedTotal(ctx, range.keys)
  const deepest = Math.max(3, ...days.map(d => d.rows.length))
  const top = month ? 14 : 20 // room above the lines: the tick, or the number

  const pick = clientX => {
    const r = ref.current?.getBoundingClientRect()
    if (!r?.width || !open.length) return
    const i = Math.floor(((clientX - r.left) / r.width) * days.length)
    onChoose(open[Math.max(0, Math.min(open.length - 1, i - lead))])
  }
  // A mouse picks as it goes down and as it drags. A finger may only be on
  // its way past: it picks when it lifts having barely moved (a tap), or once
  // it is clearly going sideways. Up or down is the page scrolling, and picks
  // nothing (the browser takes the touch and sends pointercancel).
  const onPointerDown = e => {
    if (e.pointerType === 'mouse') {
      if (e.button !== 0) return
      touch.current = 'drag'
      e.currentTarget.setPointerCapture?.(e.pointerId)
      pick(e.clientX)
      return
    }
    touch.current = { x: e.clientX, y: e.clientY, mode: null }
  }
  const onPointerMove = e => {
    const t = touch.current
    if (!t) return
    if (t === 'drag' || t.mode === 'side') { pick(e.clientX); return }
    const dx = Math.abs(e.clientX - t.x)
    const dy = Math.abs(e.clientY - t.y)
    if (dx < SLOP && dy < SLOP) return
    if (dx > dy) { t.mode = 'side'; pick(e.clientX) } else touch.current = null
  }
  const onPointerUp = e => {
    const t = touch.current
    touch.current = null
    if (t && t !== 'drag' && t.mode == null) pick(e.clientX)
  }
  const stop = () => { touch.current = null }
  const onKeyDown = e => {
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: open.length - 1 }[e.key]
    if (to == null) return
    e.preventDefault()
    onChoose(open[Math.max(0, Math.min(open.length - 1, to))])
  }

  const row = chosen ? dayRow(ctx, by, chosen) : null
  const cols = { gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }
  const RowTag = onOpenDay ? 'button' : 'div'

  return (
    <>
      <h3 className={styles.say}>{keepWhole(headline.text)}</h3>
      <div className={styles.chartTop}>
        <Label faint className={styles.lower}>up: practices done</Label>
        {month
          ? full != null && <Label faint className={styles.lower}><i className={styles.dashes} aria-hidden="true" /> {full.mixed ? '60%' : `${full.full} practices`}</Label>
          : weekTotal != null && <Label faint className={styles.lower}>of {weekTotal}</Label>}
      </div>
      <div
        ref={ref}
        className={`${styles.chart} ${month ? styles.chartMonth : styles.chartWeek}`}
        style={cols}
        role="slider"
        tabIndex={0}
        aria-label="the chosen day"
        aria-valuemin={0}
        aria-valuemax={Math.max(0, open.length - 1)}
        aria-valuenow={at}
        aria-valuetext={chosen ? daySpoken(ctx, by, chosen) : 'no day yet'}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={stop}
        onKeyDown={onKeyDown}
        data-chart=""
      >
        {days.map(({ dk, count, rows }) => {
          // a day before the person started draws nothing at all
          const own = !count.future && !count.before
          // as tall as the day's done out of that day's own total; a past
          // day that asked for nothing draws nothing up
          const blank = own && count.total === 0 && dk < ctx.todayKey
          const tall = count.done && count.total ? Math.max(2, Math.round((count.done / count.total) * UP)) : blank ? 0 : 1
          return (
            <div key={dk} className={styles.col} data-day={dk} data-on={dk === chosen ? '' : undefined} data-before={count.before ? '' : undefined}>
              <div className={styles.up} style={{ height: top + UP }}>
                {/* the tick runs from the top down to just above the day's line */}
                {month && own && dk === chosen && <i className={styles.tick} style={{ height: Math.max(2, top + UP - tall - TICK_GAP) }} aria-hidden="true" />}
                {!month && own && !blank && <span className={styles.num}>{count.done}</span>}
                {count.future && <i className={styles.toCome} />}
                {own && !blank && <i className={styles.line} style={{ height: tall }} />}
              </div>
              <div className={styles.down} style={{ height: deepest * MARK }}>
                {own && rows.map((c, i) => <MoodMark key={i} band={c.band} className={styles.mark} />)}
              </div>
            </div>
          )
        })}
        {full != null && <i className={styles.fullLine} style={{ top: top + UP - Math.round((full.mixed ? FULL_SHARE : full.full / full.total) * UP) }} />}
      </div>
      <div className={`${styles.axis} ${month ? styles.axisMonth : styles.axisWeek}`} style={cols} aria-hidden="true">
        {days.map(({ dk }, i) => {
          const d = Number(dk.slice(8))
          if (!month) return <span key={dk} className={`${styles.axisDay} ${dk === chosen ? styles.axisOn : ''}`}>{LETTERS[i]} {d}</span>
          const shown = d === 1 || d === 8 || d === 15 || d === 22 || i === days.length - 1
          return <span key={dk} className={`${styles.axisNum} ${i === 0 ? styles.axisFirst : i === days.length - 1 ? styles.axisLast : ''}`}>{shown ? d : ''}</span>
        })}
      </div>
      <div className={styles.chartKey}>
        <Label faint className={styles.lower}>down: check-ins</Label>
        <span className={styles.key} aria-hidden="true">
          {['good', 'mid', 'bad'].map(b => <Label key={b} className={styles.lower}><MoodMark band={b} className={styles.mark} />{BAND_LABEL[b]}</Label>)}
        </span>
      </div>
      {row && (
        <RowTag
          {...(onOpenDay ? { type: 'button', onClick: () => onOpenDay(chosen), 'aria-haspopup': 'dialog' } : {})}
          className={styles.dayRow}
          data-day-row=""
        >
          <span className={styles.dayText}>
            <span className={styles.dayTitle}>{row.title}</span>
            <Label className={styles.lower}>{row.line}</Label>
          </span>
          {onOpenDay && <span aria-hidden="true">→</span>}
        </RowTag>
      )}
    </>
  )
}
