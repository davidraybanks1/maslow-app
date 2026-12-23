import { useState } from 'react'
import { STRETCH_WORDS } from '../lib/practiceTypes'
import PracticeIcon from './PracticeIcon'
import Sheet from './Sheet'
import sp from './Sheet.module.css'
import styles from './StretchSheet.module.css'

// "How far did you stretch?" A 0–10 slider that starts unset, so saving always
// means the person chose a number rather than accepted a default.
export default function StretchSheet({ practice, initialLevel = null, onSave, onClose }) {
  const [level, setLevel] = useState(initialLevel)
  const pct = level === null ? 0 : level * 10
  return (
    <Sheet variant="flush" kicker="stretch" label="How far did you stretch" onClose={onClose}>
      <div className={styles.top}>
        <span className={styles.glyph}><PracticeIcon kind="stretch" size={24} flat color="var(--bloom-ink)" /></span>
        <h2 className={`${sp.head} ${styles.head}`}>how far did you stretch?</h2>
      </div>
      <p className={styles.sub}>{practice.label}. how uncomfortable did you let yourself get?</p>
      <div className={styles.readout} aria-live="polite">
        <span className={styles.big}>{level === null ? '—' : level}</span>
        <span className={styles.word}>{level === null ? 'slide to choose' : STRETCH_WORDS[level]}</span>
      </div>
      <input
        type="range"
        id="stretch-level"
        className={`${styles.range} ${level === null ? styles.untouched : ''}`}
        min={0}
        max={10}
        step={1}
        value={level === null ? 5 : level}
        aria-label="how far you stretched, 0 to 10"
        style={{ '--pct': `${pct}%` }}
        onChange={e => setLevel(Number(e.target.value))}
        // a tap exactly on the middle never fires change, so catch the touch too
        onPointerUp={e => setLevel(Number(e.currentTarget.value))}
      />
      <div className={styles.ends}><span>barely</span><span>as far as I could go</span></div>
      <button type="button" className={`${sp.solid} ${styles.save}`} disabled={level === null} onClick={() => onSave(level)}>save</button>
      <button type="button" className={sp.plain} onClick={onClose}>not now</button>
    </Sheet>
  )
}
