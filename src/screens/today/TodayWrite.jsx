import { useEffect, useLayoutEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { thornsOn } from '../../lib/thorns'
import ThornBox from '../thorns/ThornBox'
import { BANDS, BAND_LABEL } from '../../lib/frequency'
import { ANCHOR_LINE_NOTE } from '../../lib/anchors'
import { ON_TODAY_LINE_NOTE } from '../../lib/dayLines'
import { Chip, Label } from '../../components/bloom/index.jsx'
import CaptureTags from '../write/CaptureTags'
import SectionHead from './SectionHead'
import { useLineWriter } from '../write/useLineWriter'
import styles from './TodayWrite.module.css'

// The nearest thing above el that scrolls (the page's own scroll container).
function scrollerOf(el) {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p
  }
  return null
}

// After an add: the new line is right under the write block. If its start is
// below the fold, scroll down only as far as shows it (the stamp and a few
// lines of it), and never so far that the block's header row leaves the top.
// Usually this is nothing at all: no jump down the page.
export function keepBoth(head, line) {
  const box = scrollerOf(head)
  if (!box || !line) return
  const px = v => parseFloat(v) || 0
  const view = box.getBoundingClientRect()
  const l = line.getBoundingClientRect()
  const h = head.getBoundingClientRect()
  const floor = view.bottom - px(getComputedStyle(line).scrollMarginBottom)
  const ceil = view.top + px(getComputedStyle(head).scrollMarginTop)
  const want = Math.min(l.bottom, l.top + 120) - floor
  const room = h.top - ceil
  const by = Math.min(want, room)
  if (by > 0) box.scrollBy({ top: by, behavior: 'smooth' })
}

/* Write, at the end of Today: a field to type a line into right there, first
   in Today's last section, over "your day" (phase 35), so nobody scrolls past
   what they wrote to write more. Lines only (no photo, link, sound or
   quote): the same line, draft, tags, mood and save as the write screen
   (/line, reached from the add cell), all from useLineWriter, so the words
   typed here are there when that opens, and the other way round.
   The button ("add"; "adding…" while it saves) is in the header row, not under the field: with the
   keyboard up, the label, the button and the field are all in view together,
   and anything under the field is behind the keys.
   The field is never focused on its own: opening Today must not raise the
   keyboard. After a save the field empties and loses focus (the keyboard
   goes down), and the new line is first in "your day", directly under this
   block; both stay in view (keepBoth). Nothing is suggested or filled in.
     desk  the desktop column: no keyboard to make room for */
export default function TodayWrite({ state, logMood, desk = false }) {
  const navigate = useNavigate()
  const fieldRef = useRef(null)
  const headRef = useRef(null)

  const { text, setText, tags, setTags, needs, band, askMood, pickMood, saving, error, ready, save, keepDraft, round } = useLineWriter({
    state,
    logMood,
    inPlace: true,
    onSaved: row => {
      fieldRef.current?.blur()
      // "your day" adds the row from the saved event; once it is drawn, see
      // that it and this block are both in view
      const show = () => {
        try { keepBoth(headRef.current, document.querySelector(`[data-line-id="${row.id}"]`)) } catch { /* gone */ }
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

  const add = <button type="button" className={styles.save} onClick={save} disabled={!ready}>{saving ? 'adding…' : 'add'}</button>

  return (
    <section className={styles.write} aria-labelledby="today-write-head" data-today-write="">
      <SectionHead
        ref={headRef}
        id="today-write-head"
        desk={desk}
        action={thornsOn(state) ? (
          // (phase 52b) for an account with thorns: the box, before "add".
          // It opens the write screen as a thorn, with this field's words.
          <span className={styles.actions}>
            <ThornBox onClick={() => { keepDraft(); navigate('/line', { state: { thorn: true } }) }} />
            {add}
          </span>
        ) : add}
      >
        write
      </SectionHead>
      <label className={styles.srOnly} htmlFor="today-write-field">write a line about your day</label>
      <textarea
        id="today-write-field"
        ref={fieldRef}
        className={styles.field}
        value={text}
        rows={3}
        maxLength={20000}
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
          // (51e) no way to make a line a rose here: a draft that already
          // has it on keeps it, and the note under the tags says so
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
    </section>
  )
}
