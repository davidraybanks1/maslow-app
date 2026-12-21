import { BANDS, BAND_LABEL, FEELINGS } from '../../lib/frequency'
import { precedingSlots } from '../../lib/slots'
import { Chip, Label } from '../../components/bloom/index.jsx'
import styles from './TodayBloom.module.css'

/* The check-in as chips: the three moods (good, fine, bad), then that mood's
   four feeling words. It answers the current part of the day; an earlier part
   of the day can be answered or changed from the line under it. Saving is
   Today's own (onSettle -> logMood): only the layout is new. */
export default function BloomMood({ slot, pick, onPick, selections, feelings, onSettle, small = false }) {
  const target = pick || slot
  const band = selections[target] || null
  const feeling = feelings[target] || null
  const earlier = precedingSlots(slot)
  // only the current part of the day is ever marked; an earlier part with no
  // answer stays a dash, and opening one does not change the mark
  const unanswered = !selections[slot]
  return (
    <div className={styles.mood} data-tour="mood">
      {unanswered && (
        <>
          <i className={styles.moodBar} aria-hidden="true" data-testid="mood-bar" />
          <span className={styles.srOnly}>not answered yet for this part of the day</span>
        </>
      )}
      <Label faint as="div" className={styles.moodAsk} id="bloom-mood-ask">
        {target === slot ? 'how are you feeling right now?' : `how did ${target} feel?`}
      </Label>
      <div role="group" aria-labelledby="bloom-mood-ask">
        {BANDS.map(b => (
          <Chip key={b} small={small} on={band === b} onClick={() => onSettle(target, b, band === b ? feeling : null)}>{BAND_LABEL[b]}</Chip>
        ))}
      </div>
      {band && (
        <div role="group" aria-label={`${BAND_LABEL[band]}, in a word`}>
          {FEELINGS[band].map(f => (
            <Chip key={f} small on={feeling === f} onClick={() => onSettle(target, band, f)}>{f}</Chip>
          ))}
        </div>
      )}
      {earlier.length > 0 && (
        <div className={styles.moodEarlier}>
          {[...earlier, slot].map(s => {
            const b = selections[s]
            const word = feelings[s] || (b ? BAND_LABEL[b] : '—')
            return (
              <button
                key={s}
                type="button"
                className={`${styles.moodSlot} ${target === s ? styles.moodSlotOn : ''}`}
                aria-pressed={target === s}
                onClick={() => onPick(s === slot ? null : s)}
              >{s === slot ? 'now' : s} · {word}</button>
            )
          })}
        </div>
      )}
    </div>
  )
}
