import { tileSpan, topSpan } from '../../lib/threads'
import styles from './Threads.module.css'

/* A tag as a tile as wide as its word (threads, board 43): 64px tall, its
   count (or its type and count) small at the top left, the word below.
     on      picked: solid ink
     off     picking it as well would leave nothing: faded, not tappable
     dashed  "all 12", "+ new", "nothing yet": a dashed border
     today   blooms' "on today" filter: the deep green
   Without onClick it is not a button (a need with nothing yet). */
export function TagTile({ name, top, on = false, off = false, dashed = false, today = false, span, onClick, label, small = false }) {
  const cls = [styles.tile, on ? styles.tileOn : '', off ? styles.tileOff : '', dashed ? styles.tileDashed : '', today ? styles.tileToday : ''].join(' ')
  // as wide as its word, or as its small line ("need · 5") if that is wider
  const style = { gridColumn: `span ${span || Math.max(tileSpan(name), topSpan(top))}` }
  const body = (
    <>
      <span className={styles.tileTop}>{top}</span>
      <b className={`${styles.tileName} ${small ? styles.tileNameSmall : ''}`}>{name}</b>
    </>
  )
  if (!onClick) return <div className={cls} style={style} aria-label={label}>{body}</div>
  return (
    <button
      type="button"
      className={cls}
      style={style}
      onClick={off ? undefined : onClick}
      disabled={off}
      aria-pressed={dashed ? undefined : on}
      aria-label={label}
    >{body}</button>
  )
}

export function TileGrid({ children, label }) {
  return <div className={styles.tiles} role="group" aria-label={label}>{children}</div>
}
