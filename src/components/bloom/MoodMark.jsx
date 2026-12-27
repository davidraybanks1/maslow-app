import { normalizeBand } from '../../lib/frequency'
import styles from './MoodMark.module.css'

/* One mood, as a mark (Data's, phase 39; shared with Threads in phase 43):
   red for good, grey for fine, hollow for bad, and a small faint dot when no
   mood was given. This is the only place the marks are drawn, so the two
   screens cannot drift apart. Red means a good check-in here and nothing
   else (design/bloom-scroll/README.md).
     band       'good' | 'mid' ('fine' reads as mid) | 'bad' | anything else: none
     className  the caller's own size, when it is not 5 by 15 */
export default function MoodMark({ band, className = '', ...rest }) {
  const b = normalizeBand(band)
  const kind = b === 'good' || b === 'mid' || b === 'bad' ? b : 'none'
  return <i className={`${styles.mark} ${styles[`mark_${kind}`]} ${className}`} data-mood={kind} aria-hidden="true" {...rest} />
}
