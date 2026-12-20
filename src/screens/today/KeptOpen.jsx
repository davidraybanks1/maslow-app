import { useEffect, useRef, useState } from 'react'
import { LENSES, lensGlyph, shortDate } from '../../lib/bloom'
import { formatClock } from '../../lib/formatTime'
import { loadRewriteFor, updateScrollItem } from '../../lib/store'
import { Chip, Label, noteWords } from '../../components/bloom/index.jsx'
import styles from './TodayBloom.module.css'

/* A long entry opened in place on the scroll grid: its date, time and lens
   at the top (the only place they show), the whole entry, the
   person's own "in my words" line if a rewrite pinned it, its lens and its
   "today" dot, and "fold ↑". Not a page and not a dialog: the grid moves down
   to make room, and fold (or tapping another tile) puts it back.
     id        the element id the tile's aria-controls names
     onToggle  (row) => void, the today dot, as on the tile
     onFold    () => void */
export default function KeptOpen({ row, id, userId, onToggle, onFold }) {
  const [line, setLine] = useState(null)
  const [lens, setLens] = useState(row.lens || null)
  const [error, setError] = useState(null)
  const foldRef = useRef(null)

  useEffect(() => { foldRef.current?.focus({ preventScroll: true }) }, [])
  useEffect(() => {
    let live = true
    loadRewriteFor(userId, row.id).then(r => { if (live) setLine(r?.one_line || null) })
    return () => { live = false }
  }, [userId, row.id])

  // the lens is the person's own: tap one to set it, tap it again to clear it
  async function pick(key) {
    const prev = lens
    const next = lens === key ? null : key
    setLens(next); setError(null)
    const { error: e } = await updateScrollItem(row.id, { lens: next })
    if (e) { setLens(prev); setError('couldn’t save that. try again.'); return }
    window.dispatchEvent(new CustomEvent('maslow:entry-updated', { detail: { entry: { ...row, lens: next } } }))
  }

  // the date, time and lens: shown here only, never on the tile
  const when = [
    shortDate(row.date_key || row.created_at),
    row.created_at ? formatClock(row.created_at) : '',
    lens ? `${lensGlyph(lens)} ${lens}` : '',
  ].filter(Boolean).join(' · ')
  return (
    <div className={styles.open} id={id} role="region" aria-label="the whole entry">
      <div className={styles.openHead}>
        <Label faint as="span">{when}</Label>
        <button ref={foldRef} type="button" className={styles.fold} aria-expanded="true" aria-controls={id} onClick={onFold}>fold ↑</button>
      </div>
      <p className={styles.openText}>{(row.entry || '').trim()}</p>
      {line && (
        <div className={styles.mine}>
          <Label faint as="span">in my words</Label>
          <p className={styles.mineLine}>{line}</p>
        </div>
      )}
      <div className={styles.openChips} role="group" aria-label="lens and today">
        {LENSES.map(l => (
          <Chip key={l.key} small on={lens === l.key} onClick={() => pick(l.key)}>{l.glyph} {l.key}</Chip>
        ))}
        <Chip small on={!!row.on_today} onClick={() => onToggle(row)} aria-label={row.on_today ? 'take this off today' : 'keep this for today'}>
          <span className={styles.openDot} aria-hidden="true">●</span> today
        </Chip>
      </div>
      {error && <p className={styles.keptError} role="alert">{error}</p>}
    </div>
  )
}

/* A note to self opened in place on the scroll grid (one whose words didn't
   all fit its tile): the whole note in large type on its own field, with the
   person's own marks, and "fold ↑". Nothing else: a note has no date or lens.
     field  'white' | 'pink' | 'blue', as on its tile */
export function NoteOpen({ card, field, id, onFold }) {
  const foldRef = useRef(null)
  useEffect(() => { foldRef.current?.focus({ preventScroll: true }) }, [])
  return (
    <div className={`${styles.open} ${styles.noteOpen} ${{ pink: styles.noteOpenPink, blue: styles.noteOpenBlue }[field] || ''}`} id={id} role="region" aria-label="the whole note">
      <div className={styles.openHead}>
        <span />
        <button ref={foldRef} type="button" className={styles.fold} aria-expanded="true" aria-controls={id} onClick={onFold}>fold ↑</button>
      </div>
      <p className={styles.noteOpenText}>{noteWords(card.text || '', card.parts)}</p>
    </div>
  )
}
