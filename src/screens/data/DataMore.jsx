import { useMemo, useRef, useState } from 'react'
import { BANDS, BAND_LABEL, FEELINGS } from '../../lib/frequency'
import { byFeeling, feelingDays, openingFeeling, shortDay, NOTE } from '../../lib/dataBloom'
import { MIN_DAYS } from '../../lib/insights'
import { Chip, Label } from '../../components/bloom/index.jsx'
import SectionHead from '../today/SectionHead'
import styles from './DataBloom.module.css'

/* "by feeling": over all the person's days, whatever the switch says. Pick a
   mood, then one of its four feelings; the ink block lists up to three
   practices that were there on a larger share of that feeling's days than of
   the other days, each with both counts and how sure it is. Days side by
   side: nothing here says a practice brought a feeling on. */
export function Feeling({ ctx, by, desk = false }) {
  const days = useMemo(() => feelingDays(by), [by])
  // it opens on the good feeling with the most days that has something to show
  const [picked, setPicked] = useState(null)
  const feeling = picked || openingFeeling(ctx, by, FEELINGS.good, days)
  const band = BANDS.find(b => FEELINGS[b].includes(feeling)) || 'good'
  const res = useMemo(() => byFeeling(ctx, by, feeling, days), [ctx, by, feeling, days])
  return (
    <section aria-labelledby="data-feeling-head">
      <SectionHead id="data-feeling-head" desk={desk} action={days.since && <Label faint className={styles.lower}>all days since {shortDay(days.since)}</Label>}>by feeling</SectionHead>
      <h3 className={styles.say}>when you felt</h3>
      <div role="group" aria-label="a mood">
        {BANDS.map(b => <Chip key={b} on={band === b} onClick={() => setPicked(openingFeeling(ctx, by, FEELINGS[b], days))}>{BAND_LABEL[b]}</Chip>)}
      </div>
      <div role="group" aria-label={`${BAND_LABEL[band]}, in a word`}>
        {FEELINGS[band].map(f => <Chip key={f} small on={feeling === f} onClick={() => setPicked(f)}>{f}</Chip>)}
      </div>
      <div className={`${styles.inkBlock} ${desk ? styles.inkBlockDesk : ''}`} aria-live="polite" data-feeling={feeling}>
        {res.state === 'short' ? (
          <p className={styles.inkSay}>
            {res.short === 'feeling' ? `not enough ${feeling} days yet. you have ${res.n}.` : `not enough other days yet. you have ${res.others}.`}
          </p>
        ) : res.state === 'none' ? (
          <p className={styles.inkSay}>nothing stood out on your {feeling} days.</p>
        ) : (
          <>
            <p className={styles.inkSay}>these were there more than usual on your {res.n} {feeling} days.</p>
            <div role="list" aria-label={`practices on ${feeling} days`}>
              {res.rows.map(r => (
                <div key={r.key} role="listitem" className={styles.there}>
                  <div className={styles.thereTop}>
                    <span className={styles.thereName}>{r.label}</span>
                    <Label className={styles.lower}>{r.clear ? 'clear so far' : 'could be chance'}</Label>
                  </div>
                  <div className={styles.thereRow}>
                    <span className={styles.thereBar}>
                      <Label className={styles.lower}>{feeling} days, {r.on} of {r.n}</Label>
                      <i aria-hidden="true"><i style={{ width: `${r.pctOn}%` }} /></i>
                    </span>
                    <span className={styles.therePct}>{r.pctOn}%</span>
                  </div>
                  <div className={`${styles.thereRow} ${styles.thereOther}`}>
                    <span className={styles.thereBar}>
                      <Label className={styles.lower}>other days, {r.off} of {r.others}</Label>
                      <i aria-hidden="true"><i style={{ width: `${r.pctOff}%` }} /></i>
                    </span>
                    <span className={styles.therePct}>{r.pctOff}%</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
        <Label as="p" className={`${styles.lower} ${styles.inkFoot}`}>{NOTE}</Label>
      </div>
    </section>
  )
}

/* "noticed": up to five cards from buildInsights, in a row that swipes
   sideways and snaps, the next card peeking in at the right. Ink and
   outlined, taking turns; no red. The row can be focused and moved with the
   arrow keys, each card is a list item a screen reader reads in order, and a
   desktop has buttons.
     cards   noticedCards(...): { id, kind, stat, rest, basis } */
export function Noticed({ cards, desk = false }) {
  const ref = useRef(null)
  const move = dir => {
    const row = ref.current
    const card = row?.firstElementChild
    if (!card) return
    const step = card.getBoundingClientRect().width + 8
    row.scrollBy({ left: dir * step, behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }
  const onKeyDown = e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    move(e.key === 'ArrowRight' ? 1 : -1)
  }
  if (!cards.length) return null
  return (
    <section aria-labelledby="data-noticed-head">
      <SectionHead
        id="data-noticed-head"
        desk={desk}
        action={(
          <span className={styles.noticedRight}>
            <Label faint className={styles.lower}>all your days</Label>
            {desk && cards.length > 1 && (
              <>
                <button type="button" className={styles.step} onClick={() => move(-1)} aria-label="the card before">←</button>
                <button type="button" className={styles.step} onClick={() => move(1)} aria-label="the next card">→</button>
              </>
            )}
          </span>
        )}
      >noticed</SectionHead>
      <div
        ref={ref}
        className={`${styles.cards} ${desk ? styles.cardsDesk : ''}`}
        role="list"
        tabIndex={0}
        aria-label={`noticed, ${cards.length} ${cards.length === 1 ? 'card' : 'cards'}. the arrow keys move along the row`}
        onKeyDown={onKeyDown}
        data-cards=""
      >
        {cards.map((c, i) => (
          <div key={c.id} role="listitem" className={`${styles.card} ${i % 2 === 0 ? styles.cardInk : ''}`} data-card={c.id}>
            <span className={styles.cardStat}>{c.stat}</span>
            <span className={styles.cardRest}>{c.rest}</span>
            {c.kind === 'finding' && <Label className={`${styles.lower} ${styles.cardBasis}`}>{c.basis} {NOTE}</Label>}
            <Label className={`${styles.lower} ${styles.cardCount}`}>{i + 1} of {cards.length}</Label>
          </div>
        ))}
      </div>
    </section>
  )
}

/* The first two weeks: until there are 14 days with a check-in the screen is
   the top, the chart and the nine, then this. A count of days, in any order:
   no run to keep, and a missed day takes nothing away. */
export function FirstWeeks({ days, desk = false }) {
  const n = Math.min(days, MIN_DAYS)
  return (
    <section className={`${styles.inkBlock} ${styles.firstWeeks} ${desk ? styles.inkBlockDesk : ''}`} aria-labelledby="data-first-head">
      <h2 id="data-first-head" className={styles.firstSay}>patterns open<br />at {MIN_DAYS} days.</h2>
      <div className={styles.firstBar} aria-hidden="true">
        {Array.from({ length: MIN_DAYS }, (_, i) => <i key={i} className={i < n ? styles.firstOn : ''} />)}
      </div>
      <Label as="p" className={`${styles.lower} ${styles.firstNote}`}>{n} of {MIN_DAYS}, in any order. a missed day takes nothing away.</Label>
    </section>
  )
}
