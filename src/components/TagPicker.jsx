import { useState } from 'react'
import { BANDS, BAND_LABEL, FEELINGS } from '../lib/frequency'
import { MOOD_PIP_COLOR } from './FrequencyCard'
import styles from './TagPicker.module.css'

/* The "+ feeling / + need / + custom" words under an entry that is already
   written, each opening its choices in a row below. A feeling is a band first,
   then a word in it. Picking reports one patch and closes:
     { moodBand, moodFeeling } | { needId } | { customLabel }
   Used by the drafts' retro tagging and by the in-place entry editor (where a
   pick replaces the tag that is there). Only ever tags the entry: it never
   writes the day's mood check-ins. */
export default function TagPicker({ kinds = ['feeling', 'need', 'custom'], needs = [], customTags = [], onPick }) {
  const [open, setOpen] = useState(null) // 'feeling' | 'need' | 'custom' | null
  const [band, setBand] = useState(null)
  const shown = kinds.filter(k => (k === 'need' ? needs.length > 0 : k === 'custom' ? customTags.length > 0 : true))
  if (!shown.length) return null

  function toggle(kind) {
    setOpen(o => (o === kind ? null : kind))
    setBand(null)
  }
  function pick(patch) {
    setOpen(null)
    setBand(null)
    onPick(patch)
  }

  return (
    <div className={styles.picker}>
      <div className={styles.adds}>
        {shown.map(kind => (
          <button
            type="button"
            key={kind}
            className={`${styles.add}${open === kind ? ` ${styles.addOpen}` : ''}`}
            aria-expanded={open === kind}
            onClick={() => toggle(kind)}
          >+ {kind}</button>
        ))}
      </div>
      {open === 'need' && (
        <div className={styles.row} role="group" aria-label="need">
          {needs.map(n => (
            <button type="button" key={n.id} className={styles.option} onClick={() => pick({ needId: n.id })}>{n.name}</button>
          ))}
        </div>
      )}
      {open === 'custom' && (
        <div className={styles.row} role="group" aria-label="custom tag">
          {customTags.map(t => (
            <button type="button" key={t.id} className={styles.option} onClick={() => pick({ customLabel: t.label })}>{t.label}</button>
          ))}
        </div>
      )}
      {open === 'feeling' && (
        <>
          <div className={styles.row} role="group" aria-label="feeling">
            {BANDS.map(b => (
              <button type="button" key={b} className={`${styles.option}${b === band ? ` ${styles.optionOn}` : ''}`} aria-pressed={b === band} onClick={() => setBand(b)}>
                <span className={styles.dot} style={{ background: MOOD_PIP_COLOR[b] }} />{BAND_LABEL[b]}
              </button>
            ))}
          </div>
          {band && (
            <div className={styles.row} role="group" aria-label={`${BAND_LABEL[band]} feelings`}>
              {FEELINGS[band].map(f => (
                <button type="button" key={f} className={styles.option} onClick={() => pick({ moodBand: band, moodFeeling: f })}>{f}</button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
