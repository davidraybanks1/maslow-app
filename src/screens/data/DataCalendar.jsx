import { useRef } from 'react'
import { monthCalendar, daySpoken, dayRow, dayHasAnything, ownDays } from '../../lib/dataBloom'
import { BAND_LABEL } from '../../lib/frequency'
import { Label } from '../../components/bloom/index.jsx'
import MoodMark from '../../components/bloom/MoodMark'
import styles from './DataBloom.module.css'

const LETTERS = ['m', 't', 'w', 't', 'f', 's', 's']
const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
// "check-ins" never breaks at its hyphen on a narrow phone (as the chart's)
const keepWhole = text => text.split(/(check-ins)/).map((part, i) => (part === 'check-ins' ? <span key={i} className={styles.whole}>{part}</span> : part))

/* "practices and moods" as a calendar (phase 46): the same month as the
   chart, drawn as weeks, Monday to Sunday. Each day has its number, a thin
   bar for the share of that day's practices done (out of that day's own
   total, as the chart's line) and a mark per check-in, good first. Today has
   a 1px outline; the chosen day is inverted. A day before the person started
   is blank and a day to come is faint: neither is a button.

   A day with nothing is a day with nothing: no colour, no mark and no word
   for it, and nothing here asks for one to be filled in.

   Each of the person's days is a button that says what the chart says for
   it. A tap opens the day. One of them is in the tab order (the chosen day);
   the arrow keys move by day and by week, Home and End to the ends.
     ctx, by     dataContext(...), moodsByDay(...)
     range       buildRange('month', ...)
     headline    { text } (the chart's own)
     chosen      the chosen day's key
     onChoose    dk => void
     onOpenDay   dk => void, or nothing while a day cannot be opened */
export default function DataCalendar({ ctx, by, range, headline, chosen, onChoose, onOpenDay }) {
  const ref = useRef(null)
  const weeks = monthCalendar(ctx, by, range.keys)
  const open = ownDays(ctx, range.keys)
  const at = open.indexOf(chosen)

  const move = to => {
    const dk = open[Math.max(0, Math.min(open.length - 1, to))]
    if (!dk) return
    onChoose(dk)
    // (the button is there already: only which one is chosen changes)
    ref.current?.querySelector(`[data-day="${dk}"]`)?.focus({ preventScroll: true })
  }
  const onKeyDown = e => {
    if (!open.length) return
    // from the day the focus is on (a tap can leave it on another day than
    // the chosen one), else from the chosen day
    const focused = open.indexOf(e.target?.closest?.('[data-day]')?.getAttribute('data-day'))
    const from = focused >= 0 ? focused : Math.max(0, at)
    const to = { ArrowLeft: from - 1, ArrowRight: from + 1, ArrowUp: from - 7, ArrowDown: from + 7, Home: 0, End: open.length - 1 }[e.key]
    if (to == null) return
    e.preventDefault()
    // a week up or down that would leave the month stays where it is
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && (to < 0 || to > open.length - 1)) return
    move(to)
  }

  const row = chosen ? dayRow(ctx, by, chosen) : null
  const nothing = chosen ? !dayHasAnything(ctx, by, chosen) : false
  const RowTag = onOpenDay ? 'button' : 'div'

  return (
    <>
      <h3 className={styles.say}>{keepWhole(headline.text)}</h3>
      <div ref={ref} className={styles.cal} role="group" aria-label={`${range.label}, day by day`} onKeyDown={onKeyDown} data-calendar="">
        {LETTERS.map((l, i) => (
          <Label key={`l${i}`} faint className={`${styles.lower} ${styles.calLetter}`}><span aria-hidden="true">{l}</span><span className={styles.srOnly}>{WEEKDAYS[i]}</span></Label>
        ))}
        {weeks.flat().map((c, i) => {
          if (!c || c.before) return <span key={c ? c.dk : `x${i}`} className={styles.calBlank} data-before={c ? '' : undefined} aria-hidden="true" />
          if (c.future) return <span key={c.dk} className={`${styles.calDay} ${styles.calToCome}`} aria-hidden="true" data-to-come={c.dk}><span className={styles.calNum}>{c.day}</span></span>
          const on = c.dk === chosen
          const Tag = onOpenDay ? 'button' : 'div'
          return (
            <Tag
              key={c.dk}
              {...(onOpenDay ? { type: 'button', onClick: () => { onChoose(c.dk); onOpenDay(c.dk) }, 'aria-haspopup': 'dialog', tabIndex: on || (at < 0 && c.dk === open[open.length - 1]) ? 0 : -1 } : {})}
              className={`${styles.calDay} ${on ? styles.calOn : ''} ${c.today ? styles.calToday : ''}`}
              aria-label={daySpoken(ctx, by, c.dk)}
              aria-current={c.today ? 'date' : undefined}
              data-day={c.dk}
              data-on={on ? '' : undefined}
            >
              <span className={styles.calNum} aria-hidden="true">{c.day}</span>
              {/* the share of that day's practices done; a day that asked
                  for nothing has no bar */}
              <i className={styles.calBar} aria-hidden="true" data-share={c.total ? Math.round(c.share * 100) : undefined}>
                {c.total > 0 && <i style={{ width: `${c.share * 100}%` }} />}
              </i>
              <span className={styles.calMarks} aria-hidden="true">
                {c.marks.map((b, k) => <MoodMark key={k} band={b} className={styles.calMark} />)}
              </span>
            </Tag>
          )
        })}
      </div>
      <div className={styles.calKey} aria-hidden="true">
        <Label className={styles.lower}><i className={styles.calKeyBar} />practices</Label>
        {['good', 'mid', 'bad'].map(b => <Label key={b} className={styles.lower}><MoodMark band={b} className={styles.calMark} />{BAND_LABEL[b]}</Label>)}
      </div>
      {row && (
        <RowTag
          {...(onOpenDay ? { type: 'button', onClick: () => onOpenDay(chosen), 'aria-haspopup': 'dialog' } : {})}
          className={styles.dayRow}
          data-day-row=""
        >
          <span className={styles.dayText}>
            <span className={styles.dayTitle}>{row.title}</span>
            <Label className={styles.lower}>{nothing ? 'nothing here yet.' : row.line}</Label>
          </span>
          {onOpenDay && <span aria-hidden="true">→</span>}
        </RowTag>
      )}
    </>
  )
}
