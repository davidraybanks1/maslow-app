import { useRef } from 'react'
import { dayCount, dayCheckins, daySpoken, dayRow, fullLine } from '../../lib/dataBloom'
import { BAND_LABEL } from '../../lib/frequency'
import { Label } from '../../components/bloom/index.jsx'
import styles from './DataBloom.module.css'

const LETTERS = ['m', 't', 'w', 't', 'f', 's', 's']
const UP = 96 // px: the height of a day with every practice done
const MARK = 17 // px: one check-in's mark and the space under it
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
  const dragging = useRef(false)
  const days = range.keys.map(dk => ({ dk, count: dayCount(ctx, dk), rows: dayCheckins(by, dk) }))
  const open = range.elapsed
  const at = Math.max(0, open.indexOf(chosen))
  const full = month && line ? fullLine(ctx.total) : null
  const deepest = Math.max(3, ...days.map(d => d.rows.length))
  const top = month ? 14 : 20 // room above the lines: the tick, or the number

  const pick = clientX => {
    const r = ref.current?.getBoundingClientRect()
    if (!r?.width || !open.length) return
    const i = Math.floor(((clientX - r.left) / r.width) * days.length)
    onChoose(open[Math.max(0, Math.min(open.length - 1, i))])
  }
  const onPointerDown = e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    dragging.current = true
    if (e.pointerType === 'mouse') e.currentTarget.setPointerCapture?.(e.pointerId)
    pick(e.clientX)
  }
  const onPointerMove = e => { if (dragging.current) pick(e.clientX) }
  const stop = () => { dragging.current = false }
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
          ? full != null && <Label faint className={styles.lower}><i className={styles.dashes} aria-hidden="true" /> {full} practices</Label>
          : ctx.total > 0 && <Label faint className={styles.lower}>of {ctx.total}</Label>}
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
        onPointerUp={stop}
        onPointerCancel={stop}
        onKeyDown={onKeyDown}
        data-chart=""
      >
        {days.map(({ dk, count, rows }) => (
          <div key={dk} className={styles.col} data-day={dk} data-on={dk === chosen ? '' : undefined}>
            <div className={styles.up} style={{ height: top + UP }}>
              {month && dk === chosen && <i className={styles.tick} />}
              {!month && !count.future && <span className={styles.num}>{count.done}</span>}
              {count.future
                ? <i className={styles.toCome} />
                : <i className={styles.line} style={{ height: count.done && count.total ? Math.max(2, Math.round((count.done / count.total) * UP)) : 1 }} />}
            </div>
            <div className={styles.down} style={{ height: deepest * MARK }}>
              {rows.map((c, i) => <i key={i} className={`${styles.mark} ${styles[`mark_${c.band}`]}`} />)}
            </div>
          </div>
        ))}
        {full != null && <i className={styles.fullLine} style={{ top: top + UP - Math.round((full / ctx.total) * UP) }} />}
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
          {['good', 'mid', 'bad'].map(b => <Label key={b} className={styles.lower}><i className={`${styles.mark} ${styles[`mark_${b}`]}`} />{BAND_LABEL[b]}</Label>)}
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
