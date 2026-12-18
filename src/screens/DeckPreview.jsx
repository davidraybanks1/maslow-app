import { SWIPE_DECK, DECK_VERSION, deckPlaceholders, isTextCard, cardText } from './Onboarding/flow/swipeDeck'
import TextCard from './Onboarding/flow/TextCard'
import { ImageWithOverlay, Label } from '../components/bloom/index.jsx'
import styles from './DeckPreview.module.css'

/* Dev only (/dev/deck, behind import.meta.env.DEV in App.jsx): the onboarding
   picture deck, every card drawn through the real ImageWithOverlay with a
   sample overlay in the Phase 5 format, to judge the photos with words on
   them. Nothing here ships. */

// Rough size of a line of text as a fraction of a 4:5 picture, so a mark can
// sit around it: the same per-style sizes ImageWithOverlay uses.
const EM = { headline: { s: 0.075, m: 0.1, l: 0.13 }, label: { s: 0.034, m: 0.044, l: 0.058 }, note: { s: 0.045, m: 0.06, l: 0.08 } }
const CHAR = { headline: 0.5, label: 0.66, note: 0.48 }
const LINE = { headline: 0.92, label: 1.25, note: 1.2 }
function around(t, pad = 0.015) {
  const em = EM[t.style][t.size]
  const room = 1 - t.x - 0.04
  const wide = t.text.length * em * CHAR[t.style] + (t.style === 'label' ? em * 1.4 : 0)
  const lines = Math.max(1, Math.ceil(wide / room))
  const w = Math.min(wide, room)
  const h = (lines * em * LINE[t.style] + (t.style === 'label' ? em : 0)) / 1.25 // height is a fraction of 1.25x the width
  return { x: Math.max(0, t.x - pad), y: Math.max(0, t.y - pad / 1.25), w: w + pad * 2, h: h + (pad * 2) / 1.25 }
}

// One sample line per photo, in the photos' order (text cards have none). mark: a mark drawn around the words.
const SAMPLES = [
  { text: 'no destination.', x: 0.07, y: 0.07 },
  { text: 'from scratch. slow on purpose.', x: 0.07, y: 0.7 },
  { text: 'everyone stayed for dessert.', x: 0.07, y: 0.07 },
  { text: 'one quiet hour.', x: 0.07, y: 0.84, size: 's', mark: 'underline' },
  { text: 'naps count.', x: 0.07, y: 0.08, color: 'ink' },
  { text: 'stood here ten minutes.', style: 'label', x: 0.07, y: 0.86, color: 'ink' },
  { text: 'one more round.', x: 0.07, y: 0.84, size: 's', mark: 'box' },
  { text: 'i did the hard part.', x: 0.07, y: 0.06, size: 's', mark: 'box' },
  { text: 'start small. start here.', style: 'label', x: 0.07, y: 0.08, color: 'ink' },
  { text: 'she remembered what i said in june.', style: 'note', x: 0.07, y: 0.78 },
  { text: 'slowly, then enough.', x: 0.07, y: 0.07, size: 's', mark: 'underline' },
  { text: 'didn’t want to. did it.', x: 0.07, y: 0.8 },
  { text: 'first thing. before the phone.', style: 'label', x: 0.07, y: 0.08, color: 'red' },
  { text: 'she knows my name.', style: 'note', x: 0.07, y: 0.86, color: 'ink' },
  { text: 'phone in the kitchen. lights out.', style: 'note', x: 0.07, y: 0.07 },
  { text: 'the light at five.', x: 0.07, y: 0.8, size: 's', mark: 'underline' },
  { text: 'thinking it over.', x: 0.07, y: 0.78 },
  { text: 'no reason. just fun.', x: 0.07, y: 0.82, size: 's' },
  { text: 'said yes.', x: 0.5, y: 0.8, mark: 'box' },
  { text: 'held.', x: 0.07, y: 0.82 },
  { text: 'made this with my hands.', style: 'label', x: 0.07, y: 0.86, color: 'red' },
  { text: 'my room. my way.', x: 0.36, y: 0.79, size: 's', mark: 'underline' },
  { text: 'they counted on me. i showed up.', style: 'label', x: 0.07, y: 0.86, color: 'ink' },
  { text: 'somewhere i’ve never been.', x: 0.07, y: 0.8, size: 's', mark: 'marker' },
]

function overlayFor(sample) {
  const t = { text: sample.text, style: sample.style || 'headline', size: sample.size || 'm', color: sample.color || 'white', x: sample.x, y: sample.y }
  const marks = []
  if (sample.mark) {
    const r = around(t)
    marks.push({ type: sample.mark, color: sample.mark === 'box' || sample.mark === 'underline' ? (t.color === 'ink' ? 'ink' : 'red') : 'red', rect: sample.mark === 'underline' ? { ...r, h: r.h - 0.005 } : r })
  }
  return { texts: [t], marks }
}

export default function DeckPreview() {
  const left = deckPlaceholders()
  const photos = SWIPE_DECK.filter(c => !isTextCard(c))
  const texts = SWIPE_DECK.length - photos.length
  return (
    <div className={styles.root}>
      <header className={styles.head}>
        <h1 className={styles.title}>onboarding deck</h1>
        <Label faint>dev only · {SWIPE_DECK.length} cards ({photos.length} photos, {texts} notes) · deck {DECK_VERSION} · {left.length ? `${left.length} placeholders` : 'no placeholders'} · sample overlays, not stored</Label>
      </header>
      <ol className={styles.grid}>
        {SWIPE_DECK.map((card, i) => {
          const text = isTextCard(card)
          const sample = text ? null : SAMPLES[photos.indexOf(card)]
          return (
            <li key={card.id} className={styles.card}>
              <div className={styles.pic}>
                {text
                  ? <TextCard card={card} />
                  : card.file && !card.placeholder
                  ? <ImageWithOverlay src={card.file} overlay={sample ? overlayFor(sample) : null} alt={card.caption} fit="cover" />
                  : <div className={styles.placeholder} style={{ background: card.placeholder }}><Label>placeholder</Label></div>}
              </div>
              <p className={`${styles.caption} ${text ? styles.lower : ''}`}>{text ? cardText(card) : card.caption}</p>
              <div className={styles.meta}>
                <Label faint>{i + 1} · {card.id} · {card.need}{text ? ` · ${card.field}` : ''}</Label>
                {card.credit && <a className={styles.credit} href={card.credit.url} target="_blank" rel="noreferrer">{card.credit.name}</a>}
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
