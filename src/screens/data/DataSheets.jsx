import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { modeWord } from '../../lib/constants'
import { needDetail, dayDetail } from '../../lib/dataBloom'
import { useSheet } from '../today/useSheet'
import { Label } from '../../components/bloom/index.jsx'
import MoodMark from '../../components/bloom/MoodMark'
import SectionHead from '../today/SectionHead'
import sheet from '../today/AddSheet.module.css'
import styles from './DataBloom.module.css'

/* The Data screen's two sheets: an opened need and an opened day. Each is a
   bottom sheet over a dim on a phone (over the tab bar, clear of the safe
   area, scrolling when it is tall) and a centred panel on a desktop, as the
   add sheets are. Focus goes to the heading and back to what opened it;
   Escape, the dim, "close ×" and a swipe down on its top all close it. */
function Sheet({ id, kicker, title, onClose, desk, children }) {
  const { headRef, drag, pull } = useSheet({ onClose, desk })
  return createPortal(
    <div className={`${sheet.layer} ${desk ? sheet.layerDesk : ''}`}>
      <div className={sheet.dim} onClick={onClose} aria-hidden="true" data-dim="" />
      <div
        className={`${sheet.sheet} ${desk ? sheet.sheetDesk : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        data-sheet=""
        style={drag ? { transform: `translateY(${drag}px)`, transition: 'none' } : undefined}
      >
        <div className={sheet.pull} {...pull}>
          {!desk && <span className={sheet.grab} aria-hidden="true" />}
          <div className={styles.sheetTop}>
            <Label faint className={styles.lower}>{kicker}</Label>
            <button type="button" className={styles.sheetClose} onClick={onClose}>close ×</button>
          </div>
          <h2 id={id} ref={headRef} tabIndex={-1} className={styles.sheetTitle}>{title}</h2>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}

/* A need across the chosen period: how many days it was met, a strip of
   those days, then "what it was made of": one row per practice checked, on
   the same days, so the columns line up all the way down. Practices are ink:
   no red here. */
export function NeedSheet({ ctx, range, needId, onClose, desk = false }) {
  const d = needDetail(ctx, range, needId)
  if (!d) return null
  const name = d.row.need.name
  const cols = { gridTemplateColumns: `repeat(${range.keys.length}, minmax(0, 1fr))` }
  return (
    <Sheet id="data-need-title" kicker={modeWord(d.row.mode)} title={name} onClose={onClose} desk={desk}>
      <p className={styles.sheetLine}>{d.line}</p>
      <div className={`${styles.strip} ${styles.stripNeed}`} style={cols} aria-hidden="true">
        {d.row.cells.map(c => <i key={c.dateKey} className={styles[`bar_${c.state}`]} />)}
      </div>
      <div className={styles.stripEnds}>
        <Label faint className={styles.lower}>{d.from}</Label>
        <Label faint className={styles.lower}>{d.to}</Label>
      </div>
      <SectionHead id="data-need-made">what it was made of</SectionHead>
      {d.practices.length === 0 ? (
        <p className={styles.quiet}>nothing checked for {name} in {range.label}.</p>
      ) : (
        <div role="list" aria-labelledby="data-need-made">
          {d.practices.map(p => (
            <div key={p.key} role="listitem" className={styles.made}>
              <div className={styles.madeTop}>
                <span className={styles.madeName}>{p.label}</span>
                <Label className={styles.lower}>{p.days} {p.days === 1 ? 'day' : 'days'}</Label>
              </div>
              <div className={styles.strip} style={cols} aria-hidden="true">
                {p.cells.map(c => <i key={c.dateKey} className={c.off ? styles.bar_future : c.on ? styles.bar_met : styles.bar_none} />)}
              </div>
            </div>
          ))}
        </div>
      )}
      <Link to={`/mandala/${needId}`} className={styles.openNeed}><span>open {name}</span><span aria-hidden="true">→</span></Link>
    </Sheet>
  )
}

const BAND_SAYS = { good: 'good', mid: 'fine', bad: 'bad' }

/* A day, read only: each need that had something with the practices checked
   under it, then the check-ins in the day's order with the chart's own marks.
   No journal text here. */
export function DaySheet({ ctx, by, dk, onClose, desk = false }) {
  const d = dayDetail(ctx, by, dk)
  return (
    <Sheet id="data-day-title" kicker={d.line} title={d.title} onClose={onClose} desk={desk}>
      <SectionHead id="data-day-practices">practices</SectionHead>
      {d.needs.length === 0 ? (
        <p className={styles.quiet}>nothing checked that day.</p>
      ) : (
        <div role="list" aria-labelledby="data-day-practices">
          {d.needs.map(n => (
            <div key={n.need.id} role="listitem" className={styles.dayNeed}>
              <span className={styles.madeName}>{n.need.name}</span>
              <ul className={styles.dayPractices}>
                {n.practices.map((label, i) => <li key={i}>{label}</li>)}
              </ul>
            </div>
          ))}
        </div>
      )}
      <SectionHead id="data-day-checkins">check-ins</SectionHead>
      {d.checkins.length === 0 ? (
        <p className={styles.quiet}>no check-ins that day.</p>
      ) : (
        <div role="list" aria-labelledby="data-day-checkins">
          {d.checkins.map((c, i) => (
            <div key={i} role="listitem" className={styles.dayCheckin}>
              <Label faint className={styles.lower}>{c.slot || 'check-in'}</Label>
              <span className={styles.dayFeeling}>
                <MoodMark band={c.band} className={styles.mark} />
                {c.word}
                {c.feeling && <span className={styles.srOnly}>, {BAND_SAYS[c.band]}</span>}
              </span>
            </div>
          ))}
        </div>
      )}
    </Sheet>
  )
}
