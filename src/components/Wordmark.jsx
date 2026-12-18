import styles from './Wordmark.module.css'
import { APP_NAME, wordmarkLines } from '../lib/brand'

/* The wordmark (the bloom scroll.) as type: Bricolage Grotesque 800, tight, with a gold
   period. Sized by font-size (pass it or inherit it). Stands in for the old
   orb-pile mark wherever the brand is shown.

   The face is always drawn at its display cut (opsz 96, as the homepage's huge
   wordmark is), so the small marks are the same letters, not the looser
   small-size cut. That cut needs less negative tracking the smaller it is, or
   the letters touch: the tracking goes by the size the mark renders at.
     size  — a number in px: the tracking follows from it
     fit   — when the size comes from a CSS class instead: 'small' (40px and
             below), 'medium' (41–63px) or 'large' (64px and up, the default)
     lines — 1, 2 (the default) or 3: how many lines the name is set on */
const fitFor = px => (px <= 40 ? 'small' : px < 64 ? 'medium' : 'large')

export default function Wordmark({ size, fit, lines = 2, className = '' }) {
  const band = size ? fitFor(size) : fit || 'large'
  const rows = wordmarkLines(lines)
  return (
    <span className={`${styles.mark} ${styles[band]} ${className}`} style={size ? { fontSize: size } : undefined} role="img" aria-label={APP_NAME}>
      {rows.map((row, i) => (
        <span key={row} className={styles.line} aria-hidden="true">
          {row}{i === rows.length - 1 && <span className={styles.dot}>.</span>}
        </span>
      ))}
    </span>
  )
}
