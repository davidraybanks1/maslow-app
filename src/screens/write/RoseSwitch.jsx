import { AnchorMark } from '../../components/bloom/index.jsx'
import styles from './RoseSwitch.module.css'

/* "make it a rose" (phase 51e): the row above a bloom's tags, on every
   capture screen and in its editor. A rose is a line or a bloom the person
   asked to read again each day; this is where a bloom becomes one. The whole
   row is the switch (a real one: role="switch"), so it is never under 44px
   to touch.
     on        whether it is a rose
     onChange  (next) => void
   Off: a hairline box. On: red, with ink words, an ink rose and an ink
   switch (ink on this red, never white: small white words on it are too
   faint). */
export default function RoseSwitch({ on = false, onChange, className = '' }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={!!on}
      className={`${styles.row} ${on ? styles.on : ''} ${className}`}
      onClick={() => onChange?.(!on)}
      data-rose-switch=""
    >
      <AnchorMark size={30} className={styles.mark} />
      <span className={styles.words}>
        <span className={styles.title}>make it a rose</span>
        <span className={styles.sub}>to read again each day</span>
      </span>
      <span className={styles.track} aria-hidden="true"><span className={styles.knob} /></span>
    </button>
  )
}
