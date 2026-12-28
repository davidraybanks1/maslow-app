import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { addLine, todayKey } from '../../lib/store'
import { failedWords } from '../../lib/sync'
import { currentSlot } from '../../lib/slots'
import { needName } from '../../lib/constants'
import { agoLabel, shortDay } from '../../lib/lookBack'
import { useEscapeLayer } from '../../lib/escape'
import { useOwnTags, OwnTagPicker } from '../write/OwnTag'
import { readBackDraft, writeBackDraft } from './useThreadsData'
import s from './LookBack.module.css'

/* Writing back to an entry (phase 43b): "what do you see now?". The old
   entry stays above, whole, scrolled to its last lines; under it a
   ground-coloured field ("you, today" and the date), then the old entry's
   own tag and need, already on (a tap takes one off), "+ tag" for one of
   their own tags, and "add". The page shows nothing else meanwhile.

   The answer is an ordinary line (addLine) that continues the old entry:
   today's date, this part of the day, the old entry's tag and need unless
   taken off, and no mood (the old one's is not today's, and none is asked
   for here). Saved, it fires the usual maslow:entry-added, so Today's "your
   day" and every list here get it.

   The words are kept on this device as they are typed, one draft per entry,
   and are there again when the same entry is opened. "close ✕" and Escape
   leave with the draft kept. A save that fails keeps the words and says so.
   Nothing is suggested or filled in.
     row       the entry being answered
     userId
     onClose() leave without saving
     onSaved(answer)
     desk      the desktop column: no keyboard to make room for */
export default function WriteBack({ row, userId, onClose, onSaved, desk = false }) {
  const today = todayKey()
  const [text, setText] = useState(() => readBackDraft(userId, row.id))
  const [custom, setCustom] = useState(row.custom || null)
  const [needOn, setNeedOn] = useState(!!row.need_id)
  const [picking, setPicking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const own = useOwnTags(userId)
  const area = useRef(null)
  const old = useRef(null)
  const saved = useRef(false)
  const latest = useRef(text)
  latest.current = text

  useEscapeLayer(onClose, true)

  // the field takes the keyboard; the old entry shows its last lines
  useEffect(() => { area.current?.focus({ preventScroll: true }) }, [])
  // (also when the keyboard coming up, or the field growing, makes its box
  // shorter)
  useLayoutEffect(() => {
    const el = old.current
    if (!el) return undefined
    const end = () => { el.scrollTop = el.scrollHeight }
    end()
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(end) : null
    ro?.observe(el)
    return () => ro?.disconnect()
  }, [])
  // the field grows with its words, up to its most (then it scrolls)
  useLayoutEffect(() => {
    const el = area.current
    if (!el) return
    el.style.height = 'auto'
    if (el.scrollHeight) el.style.height = `${el.scrollHeight}px`
  }, [text])

  // kept as typed, about 400ms after the last key, and at once on leaving
  useEffect(() => {
    const t = setTimeout(() => { if (!saved.current) writeBackDraft(userId, row.id, latest.current) }, 400)
    return () => clearTimeout(t)
  }, [text, userId, row.id])
  useEffect(() => () => { if (!saved.current) writeBackDraft(userId, row.id, latest.current) }, [userId, row.id])

  const ready = !!text.trim() && !saving
  async function save() {
    if (!ready || !userId) return
    setSaving(true); setError(null)
    const { data, error: e } = await addLine(userId, today, {
      entry: text.trim(),
      slot: currentSlot(),
      moodBand: null,
      moodFeeling: null,
      needId: needOn ? row.need_id : null,
      custom,
      onToday: false,
      anchor: false,
      continuesId: row.id,
    })
    setSaving(false)
    if (e || !data) { setError(failedWords(e, 'couldn’t save that. try again.')); return }
    saved.current = true
    writeBackDraft(userId, row.id, '')
    const entry = { ...data, date_key: data.date_key || today }
    window.dispatchEvent(new CustomEvent('maslow:entry-added', { detail: { entry, dateKey: today } }))
    onSaved?.(entry)
  }

  // the old entry's own tag stays listed once taken off, so it can go back on
  const tagShown = custom || row.custom || null
  return (
    <section className={`${s.write} ${desk ? s.writeDesk : ''}`} aria-labelledby="write-back-head" data-write-back-view={row.id}>
      <div className={s.blockTop}>
        <span id="write-back-head" className={s.mono}>{agoLabel(row, today)}</span>
        <button type="button" className={s.monoBtn} onClick={onClose}>close ✕</button>
      </div>
      <p ref={old} className={s.writeOld} tabIndex={0} aria-label="what you wrote">{String(row.entry || '').trim()}</p>
      <div className={s.field}>
        <div className={s.fieldTop}>
          <label htmlFor="write-back-area" className={s.mono}>you, today</label>
          <span className={s.mono}>{shortDay(today)}</span>
        </div>
        <textarea
          id="write-back-area"
          ref={area}
          className={s.area}
          rows={3}
          value={text}
          onChange={e => setText(e.target.value)}
        />
      </div>
      {error && <p className={s.writeError} role="alert">{error}</p>}
      <div className={s.writeFoot}>
        <div className={s.writeTags} role="group" aria-label="tags">
          {tagShown && (
            <button type="button" className={s.tagBtn} aria-pressed={custom === tagShown} onClick={() => setCustom(custom === tagShown ? null : tagShown)}>{tagShown}</button>
          )}
          {row.need_id && (
            <button type="button" className={s.tagBtn} aria-pressed={needOn} onClick={() => setNeedOn(v => !v)}>{needName(row.need_id)}</button>
          )}
          <button type="button" className={s.tagBtn} aria-expanded={picking} onClick={() => setPicking(v => !v)}>+ tag</button>
        </div>
        <button type="button" className={s.ground} onClick={save} disabled={!ready}>add</button>
      </div>
      {picking && (
        <div className={s.picker}>
          <OwnTagPicker tags={own.tags} add={own.add} value={custom} onPick={label => { setCustom(label); setPicking(false) }} />
        </div>
      )}
    </section>
  )
}
