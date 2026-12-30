import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { addLine, todayKey } from '../../lib/store'
import { failedWords } from '../../lib/sync'
import { currentSlot } from '../../lib/slots'
import { allNeeds } from '../../lib/constants'
import { agoLabel, answerLabel, dayOf, shortDay } from '../../lib/lookBack'
import { forDayLine } from '../../lib/dayPage'
import { useEscapeLayer } from '../../lib/escape'
import { usePageSide } from '../../lib/pageSide'
import { useLineWriter } from '../write/useLineWriter'
import { moodWord } from '../write/LineWrite'
import { readBackDraft, writeBackDraft } from '../threads/useThreadsData'
import { ownTag } from '../threads/OldEntry'
import { KeptEdit } from '../today/KeptOpen'
import { PageTags } from './DeskPage'
import page from './DeskPage.module.css'
import s from './PagePane.module.css'

const MAX = 20000
const countWords = text => (text.trim() ? text.trim().split(/\s+/).length : 0)
// the entry's size by how long it is: large, then down in steps
const entryStep = text => {
  const n = String(text || '').trim().length
  return n <= 240 ? 'big' : n <= 600 ? 'mid' : n <= 1400 ? 'small' : 'least'
}
// "december 10"
const monthDay = dk => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dk || '')
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString('en-US', { month: 'long', day: 'numeric' }).toLowerCase() : ''
}

/* What opens on the right side of a desktop, over the page for words (phase
   49c). The page underneath stays as it is: its words, its tags and the place
   of its cursor. "back to your page ✕" at the top right, and Escape, return
   to it. Each thing written here has its own draft; none is the page's.

     an entry            its label line, the entry large, what already answers
                         it, a rule, and room to write under it ("add under
                         it"). Its edit and delete are here too.
                           answer  written back to it, as Threads does
                                   (WriteBack): the same draft per entry, the
                                   entry's own tag and need already on
                           adds    "add to this" from your day: the draft
                                   kept under that line (useLineWriter)
     a day that passed   that day's page: "for thursday, december 10", the
                         button "add to december 10", the draft kept for
                         that day.

   Nothing is suggested or filled in. */

// ── the writers ──

// written back to an entry: an ordinary line that continues it, with today's
// date and this part of the day, and no mood (the old one's is not today's)
function useBackWriter({ row, state, onSaved }) {
  const userId = state.userId
  const [text, setText] = useState(() => readBackDraft(userId, row.id))
  const [tags, setTags] = useState(() => ({ onToday: false, anchor: false, needId: row.need_id || null, custom: row.custom || null }))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [round, setRound] = useState(0)
  // kept as it is typed, at once: only what was typed here
  const typed = useRef(false)
  const change = v => { typed.current = true; setText(v) }
  useLayoutEffect(() => {
    if (!typed.current) return
    typed.current = false
    writeBackDraft(userId, row.id, text)
  }, [text, userId, row.id])
  const needs = allNeeds().filter(n => state.canvas?.[n.id])
  const ready = !!text.trim() && !saving
  async function save() {
    if (!ready || !userId) return
    setSaving(true); setError(null)
    const today = todayKey()
    const { data, error: e } = await addLine(userId, today, {
      entry: text.trim(),
      slot: currentSlot(),
      moodBand: null,
      moodFeeling: null,
      needId: tags.needId,
      custom: tags.custom,
      onToday: tags.onToday,
      anchor: tags.anchor,
      continuesId: row.id,
    })
    setSaving(false)
    if (e || !data) { setError(failedWords(e, 'couldn’t save that. try again.')); return }
    writeBackDraft(userId, row.id, '')
    setText('')
    setTags({ onToday: false, anchor: false, needId: row.need_id || null, custom: row.custom || null })
    setRound(r => r + 1)
    const entry = { ...data, date_key: data.date_key || today }
    window.dispatchEvent(new CustomEvent('maslow:entry-added', { detail: { entry, dateKey: today } }))
    onSaved?.(entry)
  }
  return { text, setText: change, tags, setTags, needs, ready, saving, error, save, round }
}

// the line writer, kept at once as it is typed (as the page does)
function useKeptLineWriter(options) {
  const w = useLineWriter({ ...options, inPlace: true })
  const first = useRef(true)
  useLayoutEffect(() => {
    if (first.current) { first.current = false; return }
    w.keepDraft()
  }, [w.text, w.tags.onToday, w.tags.anchor, w.tags.needId, w.tags.custom])
  return w
}

// ── the view ──

function PaneView({ kind, rowId, label, onClose, above, ask, fieldLabel, addWord, w, userId, pane = null }) {
  const fieldRef = useRef(null)
  const { text, setText, tags, setTags } = w
  useEscapeLayer(onClose, true)
  // a line that is one of a set (Today's wall, phase 50): where it is in
  // the set, and the two buttons to the one before and the next
  const side = usePageSide()
  const nav = pane?.inSet && side?.nav?.total > 1 ? side.nav : null

  // the cursor is in it when it opens, at the end of what is there. (Not
  // when it was reached with an arrow key or a button: the arrows keep
  // working until a click in the field starts writing.)
  const quietAt = useRef(w.round)
  useEffect(() => {
    const el = fieldRef.current
    if (!el) return
    if (pane?.quiet && w.round === quietAt.current) return
    el.focus({ preventScroll: true })
    try { el.setSelectionRange(el.value.length, el.value.length) } catch { /* not a text field */ }
  }, [w.round])
  // the field is as tall as its words; the column scrolls
  useLayoutEffect(() => {
    const el = fieldRef.current
    if (!el) return
    el.style.height = 'auto'
    if (el.scrollHeight) el.style.height = `${el.scrollHeight}px`
  }, [text])

  function onKeyDown(e) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); w.save() }
  }
  // a click on the white under the words is a click on the field
  function onPaperDown(e) {
    if (e.target.closest('textarea, button, input, a, label, select, [role="group"], [data-pane-entry], [data-pane-answer]')) return
    const el = fieldRef.current
    if (!el) return
    e.preventDefault()
    el.focus({ preventScroll: true })
    try { el.setSelectionRange(el.value.length, el.value.length) } catch { /* not a text field */ }
  }

  const words = countWords(text)
  return (
    <section className={s.pane} aria-label={fieldLabel} data-page-pane={kind} data-pane-row={rowId || undefined} onKeyDown={onKeyDown}>
      <div className={page.top} data-pane-top="">
        <span className={page.stamp} data-pane-label="">{label}{nav ? ` · ${nav.at + 1} of ${nav.total}` : ''}</span>
        {nav && (
          <>
            <button type="button" className={`${s.step} ${s.stepFirst}`} onClick={() => nav.go(-1)} disabled={nav.at <= 0} aria-label="previous bloom" data-step="prev">←</button>
            <button type="button" className={s.step} onClick={() => nav.go(1)} disabled={nav.at >= nav.total - 1} aria-label="next bloom" data-step="next">→</button>
          </>
        )}
        <button type="button" className={`${page.word} ${nav ? s.back : ''}`} onClick={onClose} data-pane-back="">back to your page <span aria-hidden="true">✕</span></button>
      </div>
      <div className={page.scroll} onMouseDown={onPaperDown} data-pane-scroll="">
        <div className={`${page.column} ${s.column}`}>
          {above}
          {ask && <label htmlFor="page-pane-field" className={s.ask}>{ask}</label>}
          <textarea
            ref={fieldRef}
            id="page-pane-field"
            className={s.field}
            aria-label={ask ? undefined : fieldLabel}
            placeholder={ask ? undefined : 'start anywhere.'}
            rows={1}
            value={text}
            maxLength={MAX}
            spellCheck
            onChange={e => setText(e.target.value)}
          />
        </div>
      </div>
      <div className={page.foot} data-pane-foot="">
        <PageTags key={w.round} tags={tags} setTags={setTags} needs={w.needs} userId={userId} />
        <div className={page.room}>
          <span className={page.count} data-pane-count="">{words === 0 ? 'kept as you type' : `${words} ${words === 1 ? 'word' : 'words'}`}</span>
        </div>
        <button type="button" className={page.add} data-pane-add="" onClick={() => w.save()} disabled={!w.ready}>
          {w.saving ? 'adding…' : addWord} <kbd className={page.kbd}>⌘↵</kbd>
        </button>
        {w.error && <p className={page.error} role="alert">{w.error}</p>}
      </div>
    </section>
  )
}

// ── an entry, with room to write under it ──

function EntryAbove({ row, answers, today, state, editing, setEditing }) {
  if (editing) {
    return (
      <div className={s.edit} data-pane-edit="">
        <KeptEdit row={row} canvas={state.canvas} userId={state.userId} onDone={() => setEditing(false)} withMood />
      </div>
    )
  }
  const text = String(row.entry || '').trim()
  return (
    <>
      <p className={`${s.entry} ${s[entryStep(text)]}`} data-pane-entry="">{text}</p>
      {answers.map(a => (
        <div key={a.id} className={s.answer} data-pane-answer={a.id}>
          <span className={s.mono}>{dayOf(a) === today ? 'you, today' : answerLabel(row, a)}</span>
          <p className={s.answerText}>{String(a.entry || '').trim()}</p>
        </div>
      ))}
      <button type="button" className={s.editBtn} onClick={() => setEditing(true)} data-pane-edit-open="">edit</button>
      <hr className={s.rule} />
    </>
  )
}

function useEntry(pane, onClose) {
  const [row, setRow] = useState(pane.row)
  const [answers, setAnswers] = useState(() => pane.answers || [])
  const [editing, setEditing] = useState(false)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const id = pane.row.id
    // its words or tags were changed (here, or anywhere): show them
    const onUpdated = e => { const r = e.detail?.entry; if (r?.id === id) setRow(p => ({ ...p, ...r })) }
    // it was deleted: there is nothing to write under
    const onDeleted = e => {
      if (e.detail?.id === id) close.current?.()
      else setAnswers(p => p.filter(a => a.id !== e.detail?.id))
    }
    // something was added under it (here, or in the sidebar)
    const onAdded = e => { const r = e.detail?.entry; if (r?.continues_id === id) setAnswers(p => (p.some(a => a.id === r.id) ? p : [...p, r])) }
    window.addEventListener('maslow:entry-updated', onUpdated)
    window.addEventListener('maslow:entry-deleted', onDeleted)
    window.addEventListener('maslow:entry-added', onAdded)
    return () => {
      window.removeEventListener('maslow:entry-updated', onUpdated)
      window.removeEventListener('maslow:entry-deleted', onDeleted)
      window.removeEventListener('maslow:entry-added', onAdded)
    }
  }, [pane.row.id])
  return { row, answers, editing, setEditing }
}

// "you, 81 days ago · oct 9 · fine · kids"
const entryLabel = (row, today) => [agoLabel(row, today), shortDay(dayOf(row)), moodWord(row.mood_band, row.mood_feeling), ownTag(row)].filter(Boolean).join(' · ')

function AnswerPane({ pane, state, onClose }) {
  const today = todayKey()
  const e = useEntry(pane, onClose)
  const w = useBackWriter({ row: e.row, state })
  return (
    <PaneView
      kind="entry"
      rowId={e.row.id}
      label={entryLabel(e.row, today)}
      onClose={onClose}
      above={<EntryAbove row={e.row} answers={e.answers} today={today} state={state} editing={e.editing} setEditing={e.setEditing} />}
      ask="what do you see now?"
      fieldLabel="write under this entry"
      addWord="add under it"
      w={w}
      userId={state.userId}
    />
  )
}

function AddsPane({ pane, state, logMood, onClose }) {
  const today = todayKey()
  const e = useEntry(pane, onClose)
  const w = useKeptLineWriter({ state, logMood, continuing: pane.row })
  return (
    <PaneView
      kind="entry"
      rowId={e.row.id}
      label={entryLabel(e.row, today)}
      onClose={onClose}
      above={<EntryAbove row={e.row} answers={e.answers} today={today} state={state} editing={e.editing} setEditing={e.setEditing} />}
      ask="add to this"
      fieldLabel="add to this line"
      addWord="add under it"
      w={w}
      userId={state.userId}
      pane={pane}
    />
  )
}

// ── a day that has passed ──

function DayPane({ pane, state, logMood, onClose }) {
  const w = useKeptLineWriter({ state, logMood, forDay: pane.forDay })
  return (
    <PaneView
      kind="day"
      label={forDayLine(pane.forDay)}
      onClose={onClose}
      fieldLabel={`write ${forDayLine(pane.forDay)}`}
      addWord={`add to ${monthDay(pane.forDay)}`}
      w={w}
      userId={state.userId}
    />
  )
}

export default function PagePane({ pane, state, logMood, onClose }) {
  if (pane.kind === 'day') return <DayPane key={pane.forDay} pane={pane} state={state} logMood={logMood} onClose={onClose} />
  if (pane.kind === 'entry' && pane.mode === 'adds') return <AddsPane key={`adds-${pane.row.id}`} pane={pane} state={state} logMood={logMood} onClose={onClose} />
  if (pane.kind === 'entry') return <AnswerPane key={`answer-${pane.row.id}`} pane={pane} state={state} onClose={onClose} />
  return null
}
