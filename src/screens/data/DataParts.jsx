import { Label } from '../../components/bloom/index.jsx'
import styles from './DataBloom.module.css'

/* A number in the screen's one style: 46px over a 4px line that fills to the
   percent. Ink for practices; red only where it counts good check-ins. */
export function Stat({ value, red = false, children, was = null }) {
  return (
    <div className={styles.stat}>
      <span className={styles.statNum}>{value}%</span>
      <i className={styles.statBar} aria-hidden="true"><i className={red ? styles.statRed : ''} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></i>
      <span className={styles.statLabel}>{children}</span>
      {was != null && <Label faint className={styles.lower}>was {was}%</Label>}
    </div>
  )
}

/* "your nine": three by three, in Today's order. Each tile is the need's
   name, its days as 9px squares seven across (ink met, outlined partway, a
   faint dot for not that day, blank for a day still to come or a day before
   the person started), and "met n".
   A month lines up under Monday to Sunday. No mode word, no colour, no count
   out of a total. An empty place stays empty.
     grid     needGrid(ctx, range.keys): nine places, a row or null
     range    buildRange(...)
     onOpen   needId => void, or nothing while a need cannot be opened */
export function Nine({ grid, range, onOpen, desk = false }) {
  const lead = range.period === 'month' ? (new Date(`${range.keys[0]}T12:00:00`).getDay() + 6) % 7 : 0
  return (
    <>
      <div className={`${styles.nine} ${desk ? styles.nineDesk : ''}`} role="list" aria-label={`your nine, ${range.label}`}>
        {grid.map((row, i) => {
          if (!row) return <div key={i} className={`${styles.tile} ${styles.tileEmpty}`} aria-hidden="true" />
          const Tag = onOpen ? 'button' : 'div'
          const spoken = `${row.need.name}, met ${row.met} ${row.met === 1 ? 'day' : 'days'}${row.target > 1 ? `, partway ${row.part}` : ''}, ${range.label}`
          return (
            <div key={row.need.id} role="listitem" className={styles.tileItem}>
              <Tag
                {...(onOpen ? { type: 'button', onClick: () => onOpen(row.need.id), 'aria-haspopup': 'dialog' } : { role: 'group' })}
                className={styles.tile}
                aria-label={spoken}
                data-need={row.need.id}
              >
                {/* a long name (a need of the person's own, up to 24 characters) goes smaller and onto two lines */}
                <span className={`${styles.tileName} ${row.need.name.length > 12 ? styles.tileNameLong : ''}`}>{row.need.name}</span>
                <span className={styles.squares} aria-hidden="true">
                  {Array.from({ length: lead }, (_, k) => <i key={`lead-${k}`} />)}
                  {row.cells.map(c => <i key={c.dateKey} className={styles[`sq_${c.state}`]} />)}
                </span>
                <Label className={`${styles.lower} ${styles.tileMet}`}>met {row.met}</Label>
              </Tag>
            </div>
          )
        })}
      </div>
      <div className={styles.nineKey} aria-hidden="true">
        <Label className={styles.lower}><i className={styles.sq_met} />met</Label>
        <Label className={styles.lower}><i className={styles.sq_part} />partway</Label>
        <Label className={styles.lower}><i className={styles.sq_none} />not that day</Label>
      </div>
    </>
  )
}

/* "week over week" / "month over month": the days so far against the same
   number of days at the start of the period before. Two numbers, then up to
   five needs: a hairline track from 0 to the days compared, an open dot for
   before, a filled dot for now. The change is ink in both directions.
     cmp      compare(...): { now, before, days }
     moved    movers(...)
     range    buildRange(...) */
export function Compare({ cmp, moved, range }) {
  const n = cmp.days
  const at = v => `${n ? (v / n) * 100 : 0}%`
  return (
    <>
      <div className={styles.stats}>
        <Stat value={cmp.now.pct} was={cmp.before ? cmp.before.pct : null}>of practices done</Stat>
        <Stat value={cmp.now.goodPct} red was={cmp.before ? cmp.before.goodPct : null}>of check-ins were good</Stat>
      </div>
      {!cmp.before ? (
        <p className={styles.quiet}>nothing to compare with yet.</p>
      ) : (
        <>
          <div className={styles.moves} role="list" aria-label="days met, now and before">
            {moved.map(m => (
              <div key={m.need.id} role="listitem" className={styles.move} aria-label={`${m.need.name}, met ${m.now} of ${n} days, ${m.was} before`}>
                <span className={styles.moveName} aria-hidden="true">{m.need.name}</span>
                <span className={styles.track} aria-hidden="true">
                  <i className={styles.trackJoin} style={{ left: at(Math.min(m.was, m.now)), width: at(Math.abs(m.delta)) }} />
                  <i className={styles.dotWas} style={{ left: at(m.was) }} />
                  <i className={styles.dotNow} style={{ left: at(m.now) }} />
                </span>
                <span className={styles.moveDelta} aria-hidden="true">{m.delta > 0 ? `+${m.delta}` : `−${Math.abs(m.delta)}`}</span>
              </div>
            ))}
          </div>
          <Label faint as="p" className={`${styles.lower} ${styles.foot}`}>
            {moved.length ? `days met, 0 to ${n}. open dot is ${range.before}.` : `no need moved against ${range.before}.`}
          </Label>
        </>
      )}
    </>
  )
}
