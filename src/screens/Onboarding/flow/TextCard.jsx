import { NEED_BY_ID } from './data'
import { cardText } from './swipeDeck'
import styles from './TextCard.module.css'

/* A note to self as a card in the onboarding deck (kind: 'text'): a small
   "note to self" label, the words in the headline face with their marks, and
   the need it points to. Text, not an image: none of the photo overlay model.
     thumb   the follow-up's small square: just the field and the words
     quiet   hide the small label (the swipe stamp sits where it is) */
export function lengthOf(card) {
  const n = cardText(card).length
  return n <= 40 ? 'short' : n <= 70 ? 'medium' : 'long'
}

export default function TextCard({ card, thumb = false, quiet = false, className = '' }) {
  const field = ['white', 'pink', 'blue'].includes(card.field) ? card.field : 'white'
  const words = []
  const chips = []
  // A space is never lost beside a marked phrase: the mark covers only the
  // words, and the spaces around it are plain text, added where the manifest
  // runs two parts together.
  let prevEnd = ''
  ;(card.parts || []).forEach((p, i) => {
    if (p && typeof p === 'object' && p.chip) {
      chips.push(<span key={i} className={`${styles.chip} ${p.chip === 'ink' ? styles.chipInk : styles.chipRed}`}>{String(p.t).trim()}</span>)
      return
    }
    const raw = typeof p === 'string' ? p : String(p?.t ?? '')
    const t = raw.trim()
    if (!t) { if (raw) words.push(' '); prevEnd = raw ? ' ' : prevEnd; return }
    if (words.length && !/\s$/.test(prevEnd) && !/^\s/.test(raw) && !/^[.,;:!?…’]/.test(t)) words.push(' ')
    else if (/^\s/.test(raw) && words.length) words.push(' ')
    words.push(typeof p === 'string' ? <span key={i}>{t}</span> : <span key={i} className={styles[p.mark] || ''}>{t}</span>)
    if (/\s$/.test(raw)) words.push(' ')
    prevEnd = raw
  })
  return (
    <div className={`${styles.card} ${styles[field]} ${thumb ? styles.thumb : ''} ${className}`} role="img" aria-label={`note to self: ${cardText(card).toLowerCase()}`}>
      <span className={styles.label} aria-hidden="true" style={quiet ? { visibility: 'hidden' } : undefined}>note to self</span>
      <div className={`${styles.text} ${styles[lengthOf(card)]}`} aria-hidden="true">
        {words}
        {chips}
      </div>
      <span className={styles.need} aria-hidden="true">{NEED_BY_ID[card.need]?.name || card.need}</span>
    </div>
  )
}
