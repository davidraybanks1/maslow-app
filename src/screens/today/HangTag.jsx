import styles from './AddSheet.module.css'

/* The hanging "+" tag: an ink square with a punched hole, on a short string
   from the top bar, tilted a little. It is the one thing on Today that never
   moves, so adding is always one tap away. Ink, not red: red stays for the
   person's own today dots, the middle and marks. */
export default function HangTag({ onClick, expanded = false, desk = false }) {
  return (
    <div className={`${styles.hang} ${desk ? styles.hangDesk : ''}`}>
      <span className={styles.string} aria-hidden="true" />
      <button
        type="button"
        className={styles.tag}
        onClick={onClick}
        aria-label="add to your scroll"
        aria-haspopup="dialog"
        aria-expanded={expanded}
      >
        <span className={styles.plus} aria-hidden="true">+</span>
        <span className={styles.add} aria-hidden="true">add</span>
      </button>
    </div>
  )
}
