import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { BANDS, BAND_LABEL, normalizeBand } from '../../lib/frequency'
import { timeLabel, rowClock, ON_TODAY_LINE_NOTE, readLineDraft, writeLineDraft } from '../../lib/dayLines'
import { thornsOn } from '../../lib/thorns'
import { readThornDraft, writeThornDraft } from '../../lib/thornDraft'
import ThornBox from '../thorns/ThornBox'
import ThornFlow from '../thorns/ThornFlow'
import thornStyles from '../thorns/Thorns.module.css'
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
   line being continued and saves with its id; its unfinished words are kept
   under that line, apart from the page's (phase 49b2). */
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
  // (first: this screen is where the app was opened, and only looks otherwise
  // because turning a thorn on or off rewrote its step in the history)
  const back = () => { if (location.key && location.key !== 'default' && !location.state?.first) navigate(-1); else navigate(forDay ? '/data' : '/today') }
  const { text, setText, tags, setTags, needs, slot, band, feeling, askMood, pickMood, saving, error, ready, save, keepDraft, past } = useLineWriter({
    state,
    logMood,
    continuing,
    forDay,
    onSaved: row => (forDay ? back() : navigate('/today', { state: { lineSaved: row.id } })),
  })

  /* (phase 52b) A thorn, for an account that has them: the box in the middle
     of the top bar turns this page to ink, and its first step
     (screens/thorns/ThornFlow) takes the screen. Not when adding to a line
     or writing for a day that has passed.
     The words typed come along, and tapping the box again takes them back.
     A thorn's draft has a place of its own (lib/thornDraft), never the
     page's: the words are moved, so they are never in both. When both
     already hold words of their own, each keeps its own and nothing moves. */
  const canThorn = thornsOn(state) && !continuing && !forDay
  const moved = useRef(false)
  function toThorn() {
    const d = readThornDraft(userId)
    if (d?.thought?.trim() || !text.trim()) return false
    if (!writeThornDraft(userId, { ...(d || {}), thought: text, need_id: tags.needId, custom: tags.custom, page: { onToday: tags.onToday, anchor: tags.anchor }, step: 1 })) return false
    writeLineDraft(userId, null)
    return true
  }
  const emptyPage = () => { setText(''); setTags({ onToday: false, anchor: false, needId: null, custom: null }) }
  const [thorn, setThorn] = useState(() => {
    if (!canThorn || !location.state?.thorn) return false
    // (opened this way from Today, with the field's words)
    moved.current = toThorn() || moved.current
    return true
  })
  useLayoutEffect(() => { if (moved.current) { moved.current = false; emptyPage() } }, [])
  const [fromInk, setFromInk] = useState(false)
  const mark = on => navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: { ...(location.state || {}), thorn: on, first: location.state?.first || location.key === 'default' } })
  function thornOn() {
    if (toThorn()) emptyPage()
    setThorn(true)
    mark(true)
  }
  function thornOff() {
    const d = readThornDraft(userId)
    if (d?.thought?.trim() && !text.trim()) {
      const { thought, need_id, custom, page, ...rest } = d
      const t = { onToday: !!page?.onToday, anchor: !!page?.anchor, needId: need_id || null, custom: custom || null }
      // the page first, so the words are never in neither
      writeLineDraft(userId, { text: thought, ...t })
      if (readLineDraft(userId)?.text === thought) {
        writeThornDraft(userId, rest)
        setText(thought); setTags(t)
      }
    }
    setThorn(false)
    setFromInk(true)
    mark(false)
  }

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
  const parentStamp = continuing && [rowClock(continuing), moodWord(continuing.mood_band, continuing.mood_feeling)].filter(Boolean).join(' · ')

  if (thorn) {
    return (
      <ThornFlow
        state={state}
        step={1}
        // (lineFirst: there is nothing before this screen to go back to)
        onStep={n => navigate('/thorn', { state: { step: n, via: 'line', lineFirst: !location.key || location.key === 'default' || !!location.state?.first } })}
        onLeave={back}
        onEnd={back}
        onOff={thornOff}
      />
    )
  }

  return (
    <div className={`${styles.screen}${fromInk ? ` ${thornStyles.fromInk}` : ''}`} onKeyDown={onKeyDown}>
      <div className={styles.top}>
        <button type="button" className={styles.close} onClick={close}>✕ close</button>
        {canThorn && <ThornBox onClick={thornOn} className={thornStyles.mid} />}
        <button type="button" className={styles.save} onClick={save} disabled={!ready}>{saving ? 'adding…' : 'add'}</button>
      </div>
      <div className={styles.body}>
        <Label faint as="div" className={styles.stamp} data-for-day={forDay || undefined}>{stamp}</Label>
        {continuing && (
          <div className={styles.parent}>
            <Label faint as="div">adding to · {parentStamp}</Label>
            <p className={styles.parentText}>{continuing.entry}</p>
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
          // (51e) no way to make a line a rose here: a draft that already
          // has it on keeps it, and the note under the tags says so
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
