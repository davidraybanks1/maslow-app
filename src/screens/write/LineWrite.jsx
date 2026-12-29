import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { BANDS, BAND_LABEL, normalizeBand } from '../../lib/frequency'
import { timeLabel, ON_TODAY_LINE_NOTE } from '../../lib/dayLines'
import { Chip, Label } from '../../components/bloom/index.jsx'
import CaptureTags from './CaptureTags'
import { useLineWriter } from './useLineWriter'
import { ANCHOR_LINE_NOTE } from '../../lib/anchors'
import { forDayLine } from '../../lib/dayPage'
import styles from './LineWrite.module.css'

// the stamped mood's word: its feeling if it has one, else its band's
export const moodWord = (band, feeling) => feeling || (band ? BAND_LABEL[normalizeBand(band)] || band : '')

/* Write a line about your day (/line; design boards 47-49). Full screen: close
   and "add" at the top ("adding…" while it saves; the button never names today: the
   line goes into your day, and onto the wall only if it is tagged on today),
   the stamp (the time and the part of the
   day), then the field, the cursor already in it. Above the keyboard: the
   tags (on today off: a line already shows in your day; on, it is a tile
   on the wall too, and a note under the tags says so) and, only when this
   part of the day has no mood yet, the mood check, which answers Today's
   too. Nothing is suggested or filled in.
   The words are kept on this device as they are typed (readLineDraft), so
   closing, a crash or a call loses nothing; saving clears them. "add to
   this": location.state.continues = { id, entry, created_at } shows the
   line being continued and saves with its id. */
export default function LineWrite({ state, logMood }) {
  const navigate = useNavigate()
  const location = useLocation()
  const userId = state.userId
  const [now] = useState(() => new Date().toISOString())

  // the words, tags, draft, mood and save are useLineWriter's, shared with
  // the section at the end of Today; after a save this screen goes to Today
  const continuing = location.state?.continues || null
  // (phase 46) opened from a day on Data ("+ add an entry"): the entry is
  // that day's, the top says so, and saving goes back to that day
  const forDay = /^\d{4}-\d{2}-\d{2}$/.test(location.state?.forDay || '') ? location.state.forDay : null
  const back = () => { if (location.key && location.key !== 'default') navigate(-1); else navigate(forDay ? '/data' : '/today') }
  const { text, setText, tags, setTags, needs, continuesId, slot, band, feeling, askMood, pickMood, saving, error, ready, save, keepDraft, past } = useLineWriter({
    state,
    logMood,
    continuing,
    forDay,
    onSaved: row => (forDay ? back() : navigate('/today', { state: { lineSaved: row.id } })),
  })

  const fieldRef = useRef(null)
  useLayoutEffect(() => {
    const el = fieldRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [text])
  useEffect(() => {
    const el = fieldRef.current
    el?.focus({ preventScroll: true })
    const end = el?.value.length || 0
    try { el?.setSelectionRange(end, end) } catch { /* not a text field */ }
  }, [])

  function close() {
    // words typed stay as the draft; nothing typed, nothing kept
    keepDraft()
    back()
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') { e.preventDefault(); close() }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save() }
  }

  // (a day that has passed has no time, part of the day or mood of its own
  // here: only whose day it is)
  const stamp = past ? forDayLine(forDay) : [forDay ? forDayLine(forDay) : '', timeLabel(now), slot, moodWord(band, feeling)].filter(Boolean).join(' · ')
  const parentStamp = continuing && [timeLabel(continuing.created_at), moodWord(continuing.mood_band, continuing.mood_feeling)].filter(Boolean).join(' · ')

  return (
    <div className={styles.screen} onKeyDown={onKeyDown}>
      <div className={styles.top}>
        <button type="button" className={styles.close} onClick={close}>✕ close</button>
        <button type="button" className={styles.save} onClick={save} disabled={!ready}>{saving ? 'adding…' : 'add'}</button>
      </div>
      <div className={styles.body}>
        <Label faint as="div" className={styles.stamp} data-for-day={forDay || undefined}>{stamp}</Label>
        {continuing ? (
          <div className={styles.parent}>
            <Label faint as="div">adding to · {parentStamp}</Label>
            <p className={styles.parentText}>{continuing.entry}</p>
          </div>
        ) : continuesId && (
          // a restored draft that adds to a line: its words aren't kept in the draft
          <div className={styles.parent}>
            <Label faint as="div">adding to an earlier line</Label>
          </div>
        )}
        <label className={styles.srOnly} htmlFor="line-field">write a line about your day</label>
        <textarea
          id="line-field"
          ref={fieldRef}
          className={styles.field}
          value={text}
          rows={1}
          autoFocus
          maxLength={20000}
          onChange={e => setText(e.target.value)}
        />
        {error && <p className={styles.error} role="alert">{error}</p>}
      </div>
      <div className={styles.panel}>
        <CaptureTags
          label="tags (optional)"
          onToday={tags.onToday}
          needId={tags.needId}
          custom={tags.custom}
          needs={needs}
          userId={userId}
          set={p => setTags(t => ({ ...t, ...p }))}
          withAnchor
          anchor={tags.anchor}
          anchorNote={ANCHOR_LINE_NOTE}
          todayNote={ON_TODAY_LINE_NOTE}
        />
        {askMood && (
          <div className={styles.mood}>
            <Label faint as="div" id="line-mood-ask">how are you feeling right now? (optional)</Label>
            <div className={styles.moodChips} role="group" aria-labelledby="line-mood-ask">
              {BANDS.map(b => (
                <Chip key={b} small on={band === b} onClick={() => pickMood(b)}>{BAND_LABEL[b]}</Chip>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
