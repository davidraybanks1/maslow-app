import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { FEELINGS } from '../../lib/frequency'
import { allNeeds } from '../../lib/constants'
import { failedWords } from '../../lib/sync'
import { newId } from '../../lib/outbox'
import { useEscapeLayer } from '../../lib/escape'
import { HABITS, questionAt, nextQuestion, howTrue } from '../../lib/thorns'
import { heavy } from '../../lib/heavier'
import { AnchorMark } from '../../components/bloom/index.jsx'
import CaptureTags from '../write/CaptureTags'
import ThornBox, { ThornMark } from './ThornBox'
import TrueBoxes, { trueWords } from './TrueBoxes'
import Heavier from './Heavier'
import { useThornDraft, keepThorn } from './useThornDraft'
import s from './Thorns.module.css'

export const STEPS = 5
export const KEPT_SAID = 'kept in threads, under thorns.'
const saidKey = userId => `bloom.thornKeptSaid.${userId}`
// the app's own feelings, from fine and bad
const FELT = [...FEELINGS.mid, ...FEELINGS.bad]
const STEP_NAME = { 1: 'what’s the thought?', 2: 'what was going on?', 3: 'what do you actually know?', 4: 'does it have a habit?', 5: 'what’s a fairer way to say it?' }

// "kept in threads, under thorns.": said once, the first time, and never again
function sayKeptOnce(userId) {
  try {
    if (localStorage.getItem(saidKey(userId))) return
    localStorage.setItem(saidKey(userId), '1')
    window.dispatchEvent(new CustomEvent('maslow:notice', { detail: { message: KEPT_SAID } }))
  } catch { /* nowhere to note it: it is not said */ }
}

// a field that grows with its words
function Grow({ value, onChange, className, minRows = 1, fieldRef, ...rest }) {
  const own = useRef(null)
  const ref = fieldRef || own
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [value, ref])
  return <textarea ref={ref} className={className} rows={minRows} value={value} onChange={e => onChange(e.target.value)} {...rest} />
}

/* One of the third step's two lists. Return adds a line; an empty line goes
   (when it is left, or with backspace). Nothing is suggested. */
function Facts({ name, list, onChange }) {
  const blank = useRef(newId())
  const rows = list.length ? list : [{ id: blank.current, text: '' }]
  const fields = useRef(new Map())
  const focusNext = useRef(null)
  useLayoutEffect(() => {
    if (!focusNext.current) return
    const el = fields.current.get(focusNext.current)
    focusNext.current = null
    el?.focus({ preventScroll: false })
  })
  const put = next => onChange(next)
  const setText = (id, text) => put(rows.map(r => (r.id === id ? { ...r, text } : r)))
  function addAfter(i) {
    const id = newId()
    focusNext.current = id
    put([...rows.slice(0, i + 1), { id, text: '' }, ...rows.slice(i + 1)])
  }
  function drop(i, focusBefore) {
    if (rows.length <= 1) { if (list.length) put([]); return }
    if (focusBefore) focusNext.current = rows[Math.max(0, i - 1)].id
    put(rows.filter((_, k) => k !== i))
  }
  function onKeyDown(e, i) {
    if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      if (rows[i].text.trim()) addAfter(i)
    } else if (e.key === 'Backspace' && !rows[i].text && rows.length > 1) {
      e.preventDefault()
      drop(i, true)
    }
  }
  const last = rows[rows.length - 1]
  return (
    <div className={s.list} data-facts={name}>
      <h2 className={s.listHead}>{name}</h2>
      {rows.map((r, i) => (
        <div key={r.id} className={s.factRow}>
          <span className={s.factDash} aria-hidden="true">–</span>
          <Grow
            className={s.fact}
            value={r.text}
            onChange={v => setText(r.id, v.replace(/\n/g, ' '))}
            fieldRef={{ get current() { return fields.current.get(r.id) || null }, set current(el) { if (el) fields.current.set(r.id, el); else fields.current.delete(r.id) } }}
            aria-label={`${name}, line ${i + 1}`}
            maxLength={500}
            enterKeyHint="next"
            onKeyDown={e => onKeyDown(e, i)}
            onBlur={() => { if (!r.text.trim() && rows.length > 1) drop(i, false) }}
          />
        </div>
      ))}
      <button type="button" className={s.way} onClick={() => { if (last.text.trim()) addAfter(rows.length - 1); else fields.current.get(last.id)?.focus() }}>+ add another</button>
    </div>
  )
}

/* A thorn, written and looked at (phase 52b): one flow in ink, with no
   bottom bar.
     1  what's the thought?            (the only answer that is needed)
     2  what was going on? how did it feel? how true does it feel right now?
     3  what do you actually know?     two lists; the question can be asked
                                       three other ways
     4  does it have a habit?
     5  what's a fairer way to say it? how true does this feel? and the
        thorn, now? keep it as a rose. done.
   Four small bars at the top show steps two to five; one that has been
   passed goes back to it. "close ✕" keeps everything, as does leaving any
   other way: every change is on the device at once (useThornDraft).
   "heavier than a thorn?" is at the bottom right of every step.

   The app never judges, labels or answers the thought: the person picks,
   and nothing is suggested or made from their words.

     state      the app's
     mode       'new'    the one being written
                'again'  one already kept, looked at again: the first "how
                         true" is kept as it was, the last is replaced
                'edit'   one already kept, changed
     id, seed   the kept thorn (again, edit)
     step, onStep(n)   which step shows; the caller keeps it (the history on
                       a phone, the pane on a desktop)
     onLeave()  close, Escape
     onEnd(what, thorn)  it was kept: 'kept' (for later) | 'done'
     onOff()    step one, on a phone: the box was tapped again
     desk       the right side of a desktop */
export default function ThornFlow({ state, mode = 'new', id = null, seed = null, step = 1, onStep, onLeave, onEnd, onOff, desk = false }) {
  const userId = state.userId
  const [draft, set, clear] = useThornDraft(userId, id, seed)
  const [heavier, setHeavier] = useState(null) // null | { ask: null | 'next' | 'keep' }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const thought = typeof draft.thought === 'string' ? draft.thought : ''
  const ready = !!thought.trim() && !busy
  const needs = allNeeds().filter(n => state.canvas?.[n.id])
  const again = mode === 'again'

  const head = useRef(null)
  const field = useRef(null)
  // each step begins at its top, with its question read out; the first has
  // the cursor in the thought (inside the tap that opened it, so a phone's
  // keyboard comes up)
  const first = useRef(true)
  useLayoutEffect(() => {
    if (heavier) return
    if (step === 1) {
      const el = field.current
      el?.focus({ preventScroll: true })
      try { el?.setSelectionRange(el.value.length, el.value.length) } catch { /* not a text field */ }
    } else if (!first.current || !desk) head.current?.focus({ preventScroll: true })
    first.current = false
  }, [step, !!heavier])

  // a phone's status bar: light words on the ink while this is open (where
  // the browser takes its colour from the page), dark again on leaving
  useEffect(() => {
    if (desk) return undefined
    const meta = document.querySelector('meta[name="theme-color"]')
    const was = meta?.getAttribute('content')
    const inkColour = getComputedStyle(document.documentElement).getPropertyValue('--bloom-ink-0').trim()
    if (meta && inkColour) meta.setAttribute('content', inkColour)
    return () => { if (meta && was != null) meta.setAttribute('content', was) }
  }, [desk])

  const go = n => { setError(null); set({ step: n }); onStep?.(n) }
  async function finish(done) {
    if (busy || !thought.trim()) return
    setBusy(true); setError(null)
    const { data, error: e } = await keepThorn(userId, draft, { done })
    setBusy(false)
    if (e || !data) { setError(failedWords(e, 'couldn’t keep that. try again.')); return }
    clear()
    if (!done && mode === 'new') sayKeptOnce(userId)
    onEnd?.(done ? 'done' : 'kept', data)
  }
  function next() {
    if (!ready) return
    if (step === 1) {
      // some thoughts should not be picked apart: looked for here, in
      // memory, and nothing about it is kept (lib/heavier)
      if (mode === 'new' && heavy(thought)) { setHeavier({ ask: 'next' }); return }
      go(2)
    } else if (step < STEPS) go(step + 1)
    else finish(mode !== 'edit')
  }
  function later() {
    if (!ready) return
    if (step === 1 && heavy(thought)) { setHeavier({ ask: 'keep' }); return }
    finish(false)
  }
  useEscapeLayer(() => { if (heavier && !heavier.ask) setHeavier(null); else onLeave?.() }, true)
  function onKeyDown(e) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !heavier) { e.preventDefault(); next() }
  }

  const toggle = (name, value) => set(d => {
    const list = Array.isArray(d[name]) ? d[name] : []
    return { [name]: list.includes(value) ? list.filter(v => v !== value) : [...list, value] }
  })
  const feelings = Array.isArray(draft.feelings) ? draft.feelings : []
  const habits = Array.isArray(draft.habits) ? draft.habits : []
  const before = howTrue(draft.true_before)
  // (looked at again: the first answer is the one it had then)
  const beforeFixed = again && howTrue(seed?.true_before) != null
  const fairer = typeof draft.fairer === 'string' ? draft.fairer : ''

  const card = (
    <div className={s.card} data-thorn-card="">
      <span className={s.label}>the thorn</span>
      <ThornMark size={20} className={s.cardMark} />
      <p className={s.cardText}>{thought}</p>
    </div>
  )
  const closeWord = desk ? 'back to your page ✕' : 'close ✕'

  if (heavier) {
    return (
      <div className={`${s.screen} ${desk ? s.desk : ''}`} data-thorn-flow="" data-step={step} onKeyDown={onKeyDown}>
        <div className={s.top}>
          <span />
          <button type="button" className={s.plain} onClick={onLeave}>{closeWord}</button>
        </div>
        <Heavier
          desk={desk}
          ask={!!heavier.ask}
          onBack={() => setHeavier(null)}
          onStop={() => { setHeavier(null); finish(false) }}
          onGoOn={() => { const what = heavier.ask; setHeavier(null); if (what === 'keep') finish(false); else go(2) }}
        />
      </div>
    )
  }

  return (
    <div className={`${s.screen} ${desk ? s.desk : ''}`} data-thorn-flow="" data-step={step} data-thorn-mode={mode} onKeyDown={onKeyDown}>
      <div className={s.top}>
        {step === 1 ? (
          desk ? <span /> : <button type="button" className={s.plain} onClick={onLeave}>✕ close</button>
        ) : (
          <ol className={s.bars} aria-label={`step ${step} of ${STEPS}`}>
            {[2, 3, 4, 5].map(n => (
              <li key={n}>
                <button type="button" className={`${s.bar} ${n <= step ? s.barOn : ''}`} disabled={n >= step} aria-current={n === step ? 'step' : undefined} aria-label={n < step ? `back to step ${n}: ${STEP_NAME[n]}` : `step ${n} of ${STEPS}`} onClick={() => go(n)} data-bar={n} />
              </li>
            ))}
          </ol>
        )}
        {step === 1 && !desk && onOff && <ThornBox on onClick={onOff} className={s.mid} />}
        {step === 1 && !desk
          ? <button type="button" className={s.next} onClick={next} disabled={!ready} data-thorn-next="">next →</button>
          : <button type="button" className={s.plain} onClick={onLeave}>{closeWord}</button>}
      </div>

      <div className={s.scroll} data-thorn-scroll="">
        {step === 1 && (
          <>
            <h1 className={s.head} id="thorn-head" tabIndex={-1} ref={head}>{STEP_NAME[1]}</h1>
            <Grow
              fieldRef={field}
              className={s.thought}
              value={thought}
              onChange={v => set({ thought: v })}
              aria-labelledby="thorn-head"
              placeholder="the way you hear it in your head."
              maxLength={5000}
              data-thorn-thought=""
            />
          </>
        )}

        {step === 2 && (
          <>
            {card}
            <h1 className={s.head} id="thorn-head" tabIndex={-1} ref={head}>{STEP_NAME[2]}</h1>
            <Grow className={s.line} value={draft.situation || ''} onChange={v => set({ situation: v })} aria-labelledby="thorn-head" maxLength={2000} data-thorn-situation="" />
            <div className={s.labelRow}><span className={s.label} id="thorn-felt">how did it feel?</span></div>
            <div className={s.chips} role="group" aria-labelledby="thorn-felt">
              {FELT.map(f => (
                <button key={f} type="button" className={s.feel} aria-pressed={feelings.includes(f)} onClick={() => toggle('feelings', f)}>{f}</button>
              ))}
            </div>
            <div className={s.labelRow}>
              <span className={s.label}>{beforeFixed ? 'how true it felt then' : 'how true does it feel right now?'}</span>
              <span className={s.mono} aria-hidden="true">{trueWords(before)}</span>
            </div>
            <TrueBoxes value={before} onChange={v => set({ true_before: v })} label={beforeFixed ? 'how true it felt then' : 'how true does it feel right now?'} readOnly={beforeFixed} id="thorn-true-before" />
          </>
        )}

        {step === 3 && (
          <>
            {card}
            <h1 className={s.head} tabIndex={-1} ref={head} aria-live="polite" data-thorn-question={draft.question || 0}>{questionAt(draft.question)}</h1>
            {!(draft.question > 0) && <p className={s.sub}>things a camera could have seen. not feelings, not guesses.</p>}
            <Facts name="what makes it feel true" list={Array.isArray(draft.facts_for) ? draft.facts_for : []} onChange={v => set({ facts_for: v })} />
            <Facts name="what doesn’t fit it" list={Array.isArray(draft.facts_other) ? draft.facts_other : []} onChange={v => set({ facts_other: v })} />
          </>
        )}

        {step === 4 && (
          <>
            <h1 className={s.head} tabIndex={-1} ref={head}>{STEP_NAME[4]}</h1>
            <p className={s.sub}>common ways a mind bends a thought. everyone does them. pick any that fit, or none.</p>
            <ul className={s.rows}>
              {HABITS.map(h => {
                const on = habits.includes(h.key)
                return (
                  <li key={h.key}>
                    <button type="button" role="checkbox" aria-checked={on} className={`${s.row} ${on ? s.rowOn : ''}`} onClick={() => toggle('habits', h.key)} data-habit={h.key}>
                      <span className={s.rowWords}>
                        <span className={s.rowName}>{h.name}</span>
                        <span className={s.rowLine}>{h.line}</span>
                      </span>
                      <span className={s.tick} aria-hidden="true" />
                    </button>
                  </li>
                )
              })}
            </ul>
          </>
        )}

        {step === 5 && (
          <>
            <h1 className={s.head} id="thorn-head" tabIndex={-1} ref={head}>{STEP_NAME[5]}</h1>
            <p className={s.sub}>it doesn’t have to be positive. it has to be true.</p>
            <Grow className={s.fairer} value={fairer} onChange={v => set({ fairer: v })} aria-labelledby="thorn-head" maxLength={2000} data-thorn-fairer="" />
            <div className={s.labelRow}>
              <span className={s.label}>how true does this feel?</span>
              <span className={s.mono} aria-hidden="true">{trueWords(howTrue(draft.fairer_true))}</span>
            </div>
            <TrueBoxes value={howTrue(draft.fairer_true)} onChange={v => set({ fairer_true: v })} label="how true does this feel?" id="thorn-true-fairer" />
            {before != null && (
              <div className={s.again}>
                <p className={s.quote}>“{thought}”</p>
                <div className={s.labelRow} style={{ marginTop: 14 }}>
                  <span className={s.label}>and the thorn, now? it was {before}</span>
                  <span className={s.mono} aria-hidden="true">{trueWords(howTrue(draft.true_after))}</span>
                </div>
                <TrueBoxes value={howTrue(draft.true_after)} onChange={v => set({ true_after: v })} label={`and the thorn, now? it was ${before}`} id="thorn-true-after" />
              </div>
            )}
            {/* off to begin with, and only once there are words. One that
                already has its rose keeps that one. */}
            {!!fairer.trim() && !draft.rose_id && (
              <button type="button" role="switch" aria-checked={!!draft.rose} className={`${s.rose} ${draft.rose ? s.roseOn : ''}`} onClick={() => set({ rose: !draft.rose })} data-thorn-rose="">
                <AnchorMark size={30} />
                <span className={s.roseWords}>
                  <span className={s.roseTitle}>keep it as a rose</span>
                  <span className={s.roseSub}>to read again each day</span>
                </span>
                <span className={s.track} aria-hidden="true"><span className={s.knob} /></span>
              </button>
            )}
          </>
        )}
        {error && <p className={s.error} role="alert">{error}</p>}
      </div>

      <div className={s.foot}>
        <div className={s.footLinks}>
          {(step === 1 || step === 2) && mode === 'new' && <button type="button" className={s.link} onClick={later} disabled={!ready} data-thorn-later="">keep it for later</button>}
          {step === 3 && <button type="button" className={s.plain} onClick={() => set({ question: nextQuestion(draft.question) })} data-thorn-ask="">ask it another way ↻</button>}
          {step === 4 && <button type="button" className={s.link} onClick={() => { set({ habits: [] }); go(5) }} data-thorn-none="">none of these</button>}
          <button type="button" className={s.heavierLink} onClick={() => setHeavier({ ask: null })} data-thorn-heavier="">heavier than a thorn?</button>
        </div>
        {step === 1 && (
          <div className={s.tags}>
            <CaptureTags label="tags (optional)" noToday needId={draft.need_id || null} custom={draft.custom || null} needs={needs} userId={userId} set={p => set({ ...('needId' in p ? { need_id: p.needId } : {}), ...('custom' in p ? { custom: p.custom } : {}) })} />
          </div>
        )}
        {(step > 1 || desk) && (
          <button type="button" className={s.big} onClick={next} disabled={!ready} data-thorn-next="">
            <span>{step < STEPS ? 'next' : busy ? 'keeping…' : mode === 'edit' ? 'save' : 'done'}</span>
            {step < STEPS && <span aria-hidden="true">→</span>}
          </button>
        )}
      </div>
    </div>
  )
}
