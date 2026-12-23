import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { addLine, todayKey } from '../../lib/store'
import { currentSlot } from '../../lib/slots'
import { allNeeds } from '../../lib/constants'
import { BANDS, BAND_LABEL, moodForSlot, normalizeBand } from '../../lib/frequency'
import { readLineDraft, writeLineDraft, timeLabel } from '../../lib/dayLines'
import { Chip, Label } from '../../components/bloom/index.jsx'
import CaptureTags from './CaptureTags'
import { ANCHOR_LINE_NOTE } from '../../lib/anchors'
import styles from './LineWrite.module.css'

// the stamped mood's word: its feeling if it has one, else its band's
export const moodWord = (band, feeling) => feeling || (band ? BAND_LABEL[normalizeBand(band)] || band : '')

/* Write a line about your day (/line; design boards 47-49). Full screen: close
   and "save to today" at the top, the stamp (the time and the part of the
   day), then the field, the cursor already in it. Above the keyboard: the
   tags (on today off: a line already shows in your day) and, only when this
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
  const today = todayKey()
  const [slot] = useState(() => currentSlot())
  const [now] = useState(() => new Date().toISOString())

  // a draft waiting is restored (its text, tags and what it continues)
  // (opened to add to a line, a draft for another line is not this one)
  const continuing = location.state?.continues || null
  const [initial] = useState(() => {
    const d = readLineDraft(userId)
    return d && (!continuing || d.continuesId === continuing.id) ? d : null
  })
  const [text, setText] = useState(initial?.text || '')
  const [tags, setTags] = useState({ onToday: !!initial?.onToday, anchor: !!initial?.anchor, needId: initial?.needId || null, custom: initial?.custom || null })
  const continuesId = continuing?.id || initial?.continuesId || null
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  // the mood check shows only if this part of the day had none when the
  // screen opened; once picked it stays, so it can be changed
  const slotMood = moodForSlot(state.moods, slot, today)
  const [askMood] = useState(() => !slotMood)
  const band = slotMood ? normalizeBand(slotMood.mood) : null
  const feeling = slotMood?.feeling || null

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

  // kept as typed, about 400ms after the last key
  const draft = { text, ...tags, continuesId }
  const draftRef = useRef(draft)
  draftRef.current = draft
  useEffect(() => {
    const t = setTimeout(() => writeLineDraft(userId, { ...draftRef.current, at: initial?.at }), 400)
    return () => clearTimeout(t)
  }, [text, tags.onToday, tags.anchor, tags.needId, tags.custom, continuesId])

  const needs = allNeeds().filter(n => state.canvas?.[n.id])
  const ready = !!text.trim() && !saving

  function close() {
    // words typed stay as the draft; nothing typed, nothing kept
    writeLineDraft(userId, text.trim() ? { ...draft, at: initial?.at } : null)
    if (location.key && location.key !== 'default') navigate(-1)
    else navigate('/today')
  }

  async function save() {
    if (!ready || !userId) return
    setSaving(true); setError(null)
    const { data, error: err } = await addLine(userId, today, {
      entry: text.trim(),
      slot,
      moodBand: band,
      moodFeeling: feeling,
      needId: tags.needId,
      custom: tags.custom,
      onToday: tags.onToday,
      anchor: tags.anchor,
      continuesId,
    })
    setSaving(false)
    if (err || !data) { setError('couldn’t save that. try again.'); return }
    writeLineDraft(userId, null)
    window.dispatchEvent(new CustomEvent('maslow:entry-added', { detail: { entry: data, dateKey: today } }))
    navigate('/today', { state: { lineSaved: data.id } })
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') { e.preventDefault(); close() }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save() }
  }

  const stamp = [timeLabel(now), slot, moodWord(band, feeling)].filter(Boolean).join(' · ')
  const parentStamp = continuing && [timeLabel(continuing.created_at), moodWord(continuing.mood_band, continuing.mood_feeling)].filter(Boolean).join(' · ')

  return (
    <div className={styles.screen} onKeyDown={onKeyDown}>
      <div className={styles.top}>
        <button type="button" className={styles.close} onClick={close}>✕ close</button>
        <button type="button" className={styles.save} onClick={save} disabled={!ready}>{saving ? 'saving…' : 'save to today'}</button>
      </div>
      <div className={styles.body}>
        <Label faint as="div" className={styles.stamp}>{stamp}</Label>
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
        />
        {askMood && (
          <div className={styles.mood}>
            <Label faint as="div" id="line-mood-ask">how are you feeling right now? (optional)</Label>
            <div className={styles.moodChips} role="group" aria-labelledby="line-mood-ask">
              {BANDS.map(b => (
                <Chip key={b} small on={band === b} onClick={() => logMood?.(userId, slot, b, slotMood?.note || null, today, band === b ? feeling : null)}>{BAND_LABEL[b]}</Chip>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
