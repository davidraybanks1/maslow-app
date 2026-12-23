import { useEffect, useLayoutEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { BANDS, BAND_LABEL } from '../../lib/frequency'
import { ANCHOR_LINE_NOTE } from '../../lib/anchors'
import { ON_TODAY_LINE_NOTE } from '../../lib/dayLines'
import { Chip, Label } from '../../components/bloom/index.jsx'
import CaptureTags from '../write/CaptureTags'
import { useLineWriter } from '../write/useLineWriter'
import styles from './TodayWrite.module.css'

/* Write, at the end of Today: a field to type a line into right there, under
   "your day". Lines only (no photo, link, sound or quote): the same line,
   draft, tags, mood and save as the write screen (/line), all from
   useLineWriter, so the words typed here are there when "open full screen"
   opens it, and the other way round.
   The button ("add"; "adding…" while it saves) is in the header row, not under the field: with the
   keyboard up, the label, the button and the field are all in view together,
   and anything under the field is behind the keys.
   The field is never focused on its own: opening Today must not raise the
   keyboard. After a save the field empties and loses focus (the keyboard
   goes down), and the new line, now in "your day" just above, is brought
   into view. Nothing is suggested or filled in.
     desk  the desktop column: no keyboard to make room for */
export default function TodayWrite({ state, logMood, desk = false }) {
  const fieldRef = useRef(null)
  const headRef = useRef(null)

  const { text, setText, tags, setTags, needs, band, askMood, pickMood, saving, error, ready, save, keepDraft, round } = useLineWriter({
    state,
    logMood,
    inPlace: true,
    onSaved: row => {
      fieldRef.current?.blur()
      // "your day" adds the row from the saved event; once it is drawn, bring
      // it into view (its scroll margins keep it clear of the top bar and the
      // bottom bar)
      const show = () => {
        try { document.querySelector(`[data-line-id="${row.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }) } catch { /* gone */ }
      }
      requestAnimationFrame(() => requestAnimationFrame(show))
    },
  })

  // the field grows with its words
  useLayoutEffect(() => {
    const el = fieldRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 3}px` // + its two 1.5px borders
  }, [text])

  // The keyboard comes up over ~250-400ms: bring the header row to just under
  // the pinned top bar (its scroll margin), which leaves the field above the
  // keys. A few passes, as the keyboard's timing is not known.
  const passes = useRef([])
  const stopPasses = () => { passes.current.forEach(clearTimeout); passes.current = [] }
  useEffect(() => stopPasses, [])
  function onFocus() {
    if (desk) return
    stopPasses()
    passes.current = [120, 340, 620].map(ms => setTimeout(() => {
      if (document.activeElement !== fieldRef.current) return
      try { headRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) } catch { /* gone */ }
    }, ms))
  }

  function onKeyDown(e) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save() }
  }

  return (
    <section className={`${styles.write} ${desk ? styles.desk : ''}`} aria-labelledby="today-write-head" data-today-write="">
      <div ref={headRef} className={styles.head}>
        <Label as="h2" id="today-write-head" className={styles.title}>write</Label>
        <button type="button" className={styles.save} onClick={save} disabled={!ready}>{saving ? 'adding…' : 'add'}</button>
      </div>
      <label className={styles.srOnly} htmlFor="today-write-field">write a line about your day</label>
      <textarea
        id="today-write-field"
        ref={fieldRef}
        className={styles.field}
        value={text}
        rows={3}
        maxLength={20000}
        placeholder="a line about your day"
        onChange={e => setText(e.target.value)}
        onFocus={onFocus}
        // leaving the field keeps the words at once (the write screen reads
        // the draft as it opens, before this section is gone)
        onBlur={() => { stopPasses(); keepDraft() }}
        onKeyDown={onKeyDown}
      />
      {error && <p className={styles.error} role="alert">{error}</p>}
      <div className={styles.tags}>
        <CaptureTags
          key={round}
          label="tags (optional)"
          onToday={tags.onToday}
          needId={tags.needId}
          custom={tags.custom}
          needs={needs}
          userId={state.userId}
          set={p => setTags(t => ({ ...t, ...p }))}
          withAnchor
          anchor={tags.anchor}
          anchorNote={ANCHOR_LINE_NOTE}
          todayNote={ON_TODAY_LINE_NOTE}
        />
      </div>
      {askMood && (
        <div className={styles.mood}>
          <Label faint as="div" id="today-write-mood-ask">how are you feeling right now? (optional)</Label>
          <div className={styles.moodChips} role="group" aria-labelledby="today-write-mood-ask">
            {BANDS.map(b => (
              <Chip key={b} small on={band === b} onClick={() => pickMood(b)}>{BAND_LABEL[b]}</Chip>
            ))}
          </div>
        </div>
      )}
      <Link to="/line" className={styles.full} onClick={keepDraft}>open full screen</Link>
    </section>
  )
}
