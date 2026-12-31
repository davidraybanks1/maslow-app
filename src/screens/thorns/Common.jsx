import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { BELIEF_MAX, BELIEF_MIN_THORNS, thornCount, thornsUnder } from '../../lib/thorns'
import { saveBelief, saveThorn } from '../../lib/thornStore'
import { thornWhen } from './thornWords'
import s from './ThornsPage.module.css'

export const beliefPath = id => `/threads/thorns/belief/${encodeURIComponent(id)}`

/* "these have something in common" (phase 52d): the person ticks two or
   more of their thorns and answers "what would you say they have in
   common?", in their own words. That makes a belief, and those thorns are
   put under it (a thorn is under one belief at most: one that was under
   another is moved). Nothing is suggested, and nothing is ticked to begin
   with.
     thorns          newest first
     onDone(belief)  it was made (the belief), or left (null) */
export default function Common({ userId, thorns, onDone }) {
  const [picked, setPicked] = useState([])
  const [words, setWords] = useState('')
  const [error, setError] = useState(null)
  const headRef = useRef(null)
  useEffect(() => { headRef.current?.focus({ preventScroll: true }) }, [])
  const toggle = id => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]))
  const ready = picked.length >= BELIEF_MIN_THORNS && !!words.trim()
  function keep() {
    if (!ready) return
    const made = saveBelief(userId, { words })
    if (made.error || !made.data) { setError('couldn’t keep that on this phone. try again.'); return }
    for (const t of thorns) if (picked.includes(t.id)) saveThorn(userId, { ...t, belief_id: made.data.id })
    onDone(made.data)
  }
  return (
    <div data-common="" onKeyDown={e => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); onDone(null) } }}>
      <div className={s.links}>
        <p className={`${s.mono} ${s.faint}`} tabIndex={-1} ref={headRef} style={{ margin: 0, alignSelf: 'center', outline: 'none' }} aria-live="polite" data-common-count="">tick two or more. {picked.length} ticked.</p>
        <button type="button" className={s.act} onClick={() => onDone(null)} data-common-leave="">leave it ✕</button>
      </div>
      <ul className={`${s.list} ${s.ruled}`} aria-label="your thorns">
        {thorns.map(t => {
          const on = picked.includes(t.id)
          return (
            <li key={t.id} className={s.item} data-common-thorn={t.id}>
              <button type="button" className={s.pick} role="checkbox" aria-checked={on} onClick={() => toggle(t.id)}>
                <span className={`${s.tick} ${on ? s.tickOn : ''}`} aria-hidden="true" />
                <span>
                  <span className={`${s.mono} ${s.faint}`}>{thornWhen(t)}</span>
                  <span className={s.pickText}>{t.thought}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      <div className={s.common}>
        <label className={s.fitHead} htmlFor="common-words" style={{ display: 'block', margin: 0 }}>what would you say they have in common?</label>
        <textarea
          id="common-words"
          className={s.field}
          value={words}
          maxLength={BELIEF_MAX}
          rows={Math.max(1, Math.ceil(words.length / 34))}
          onChange={e => setWords(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); keep() } }}
          data-common-words=""
        />
        {error && <p className={s.ask} role="alert">{error}</p>}
        <button type="button" className={s.wide} disabled={!ready} onClick={keep} data-common-keep=""><span>keep it</span><span aria-hidden="true">→</span></button>
      </div>
    </div>
  )
}

/* What the thorns page offers above its list (phase 52d): "what keeps
   coming up →" from the fifth thorn, "these have something in common" once
   there are two, and the beliefs there are, each with how many thorns it is
   over. */
export function ThornsMore({ patternsPath, showPatterns, thorns, beliefs, onPick }) {
  const can = thorns.length >= BELIEF_MIN_THORNS
  if (!showPatterns && !can && !beliefs.length) return null
  return (
    <div data-thorns-more="">
      {(showPatterns || can) && (
        <div className={s.links} style={{ margin: '-8px 0 6px' }}>
          {showPatterns && <Link to={patternsPath} className={s.act} data-patterns-link="">what keeps coming up →</Link>}
          {can && <button type="button" className={s.act} onClick={onPick} data-common-open="">these have something in common</button>}
        </div>
      )}
      {beliefs.length > 0 && (
        <ul className={`${s.list} ${s.ruled}`} aria-label="what you said some have in common" data-beliefs="">
          {beliefs.map(b => (
            <li key={b.id}>
              <Link to={beliefPath(b.id)} className={s.beliefRow} data-belief-row={b.id}>
                <span>{b.words}</span>
                <span className={s.mono}>under {thornCount(thornsUnder(b.id, thorns).length)} →</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
