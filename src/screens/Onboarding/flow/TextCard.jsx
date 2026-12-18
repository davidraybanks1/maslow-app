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
  ;(card.parts || []).forEach((p, i) => {
    if (typeof p === 'string') words.push(<span key={i}>{p}</span>)
    else if (p.chip) chips.push(<span key={i} className={`${styles.chip} ${p.chip === 'ink' ? styles.chipInk : styles.chipRed}`}>{p.t}</span>)
    else words.push(<span key={i} className={styles[p.mark] || ''}>{p.t}</span>)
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
