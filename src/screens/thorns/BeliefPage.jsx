import { useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { NeedsSignal } from '../../components/bloom/SignalBar'
import { shortDate } from '../../lib/bloom'
import { localDateKey } from '../../lib/anchors'
import { BELIEF_MAX, FACT_MAX, doesntFit, newestFirst, thornCount, thornsOn, thornsUnder } from '../../lib/thorns'
import { removeBelief, saveBelief, saveThorn } from '../../lib/thornStore'
import ThreadsFrame from '../threads/ThreadsFrame'
import look from '../threads/LookBack.module.css'
import { BackToThorns } from './PatternsPage'
import { useThorns } from './useThorns'
import { THORNS_PATH, thornPane, thornPath, thornWhen } from './thornWords'
import { usePageSide } from '../../lib/pageSide'
import s from './ThornsPage.module.css'

const those = n => (n === 1 ? 'that one' : `those ${n}`)

/* A belief (phase 52d): /threads/thorns/belief/<id>. What the person said
   some of their thorns have in common, in their words, on ink; "under {n}
   thorns →" (which opens the list: every thorn, ticked when it is under
   this, so one can be added or taken out); then "what doesn't fit it":
   every line from "what doesn't fit it" of those thorns with its day,
   newest first, and "+ add one when you notice it", kept on the belief.

   The words can be edited and the belief deleted, which deletes no thorn.
   What makes a belief feel true is not collected here. A thorn is under
   one belief at most: ticking one that is under another moves it. */
export default function BeliefPage({ state, profileMenu, profileMenuRef }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const userId = state.userId
  const { on, thorns, beliefs, loaded, failed, retry } = useThorns(state)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(null) // the words while they are changed
  const [adding, setAdding] = useState(null) // a line while it is written
  const [asking, setAsking] = useState(false)
  const [gone, setGone] = useState(false)
  const [error, setError] = useState(null)
  const addRef = useRef(null)
  // (52e) on a desktop a thorn opens on the right side, and this page stays
  const side = usePageSide()

  if (!thornsOn(state) || !on) return <Navigate to="/threads" replace />
  if (gone) return null
  const belief = beliefs.find(b => b.id === id) || null
  if (!belief && loaded) return <Navigate to={THORNS_PATH} replace />
  const under = belief ? thornsUnder(belief.id, thorns) : []
  const lines = belief ? doesntFit(belief, thorns) : []
  const all = newestFirst(thorns)
  const said = r => { setError(r?.error ? 'couldn’t keep that on this phone. try again.' : null); return !r?.error }

  function saveWords() {
    const words = (editing || '').trim()
    if (!words) return
    if (words !== belief.words && !said(saveBelief(userId, { ...belief, words }))) return
    setEditing(null)
  }
  function addLine() {
    const text = (adding || '').trim()
    if (!text) { setAdding(null); return }
    if (!said(saveBelief(userId, { ...belief, noticed: [...belief.noticed, { text, date_key: localDateKey(new Date()) }] }))) return
    setAdding(null)
    requestAnimationFrame(() => addRef.current?.focus())
  }
  const toggle = t => said(saveThorn(userId, { ...t, belief_id: t.belief_id === belief.id ? null : belief.id }))
  function del() {
    setGone(true)
    removeBelief(userId, belief.id)
    if (location.key !== 'default') navigate(-1)
    else navigate(THORNS_PATH, { replace: true })
  }

  return (
    <ThreadsFrame state={state} profileMenu={profileMenu} profileMenuRef={profileMenuRef}>
      <div data-belief-page="">
        <div className={look.pageTop}><BackToThorns /></div>
        {failed && <NeedsSignal onRetry={retry} />}
        {!belief ? <p className={look.quiet}>loading…</p> : (
          <>
            <div className={s.belief} data-belief={belief.id}>
              <span className={s.mono}>what these have in common, you said</span>
              {editing == null ? <h1 className={s.beliefWords} data-belief-words="">{belief.words}</h1> : (
                <textarea
                  className={s.beliefField}
                  aria-label="what would you say they have in common?"
                  value={editing}
                  maxLength={BELIEF_MAX}
                  rows={Math.max(2, Math.ceil(editing.length / 18))}
                  autoFocus
                  onChange={e => setEditing(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); saveWords() } else if (e.key === 'Escape') { e.preventDefault(); setEditing(null) } }}
                  data-belief-field=""
                />
              )}
              <div className={s.links}>
                <button type="button" className={`${s.act} ${s.onInk}`} aria-expanded={open} aria-controls="belief-thorns" onClick={() => setOpen(!open)} data-belief-under="">under {thornCount(under.length)} {open ? '✕' : '→'}</button>
                {editing == null
                  ? <button type="button" className={`${s.act} ${s.onInk}`} onClick={() => setEditing(belief.words)} data-belief-edit="">edit</button>
                  : <button type="button" className={`${s.act} ${s.onInk}`} onClick={saveWords} disabled={!editing.trim()} data-belief-save="">save</button>}
              </div>
            </div>
            {error && <p className={look.error} role="alert">{error}</p>}
            {open && (
              <ul id="belief-thorns" className={s.list} aria-label="the thorns under it" data-belief-thorns="">
                {all.map(t => {
                  const mine = t.belief_id === belief.id
                  return (
                    <li key={t.id} className={s.item} data-belief-thorn={t.id}>
                      <button type="button" className={s.pick} role="checkbox" aria-checked={mine} onClick={() => toggle(t)}>
                        <span className={`${s.tick} ${mine ? s.tickOn : ''}`} aria-hidden="true" />
                        <span>
                          <span className={`${s.mono} ${s.faint}`}>{thornWhen(t)}</span>
                          <span className={s.pickText}>{t.thought}</span>
                        </span>
                      </button>
                      {mine && <Link to={thornPath(t.id)} className={s.act} onClick={side ? e => { e.preventDefault(); side.openPane(thornPane('open', t.id)) } : undefined}>open it →</Link>}
                    </li>
                  )
                })}
              </ul>
            )}
            <h2 className={s.fitHead}>what doesn’t fit it</h2>
            <p className={s.fitSub}>{under.length ? `everything you wrote against ${those(under.length)}, in one place.` : 'what you notice against it, in one place.'}</p>
            <ul className={s.list} data-belief-lines="">
              {lines.map(l => (
                <li key={`${l.from || 'own'}-${l.id}`} className={s.fitRow}>
                  <span>{l.text}</span>
                  <span className={s.mono}>{l.date_key ? shortDate(l.date_key) : ''}</span>
                </li>
              ))}
            </ul>
            {adding == null ? (
              <button type="button" className={s.act} style={{ textDecoration: 'none' }} onClick={() => setAdding('')} ref={addRef} data-belief-add="">+ add one when you notice it</button>
            ) : (
              <div>
                <textarea
                  className={s.field}
                  aria-label="something that doesn’t fit it"
                  value={adding}
                  maxLength={FACT_MAX}
                  rows={1}
                  autoFocus
                  onChange={e => setAdding(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addLine() } else if (e.key === 'Escape') { e.preventDefault(); setAdding(null) } }}
                  data-belief-line=""
                />
                <div className={s.links}>
                  <button type="button" className={s.act} onClick={() => setAdding(null)}>leave it</button>
                  <button type="button" className={s.act} onClick={addLine} disabled={!adding.trim()} data-belief-line-add="">add</button>
                </div>
              </div>
            )}
            <div className={s.links} style={{ marginTop: 18 }}>
              {asking ? (
                <div role="group" aria-label="delete this belief" data-belief-ask="" style={{ width: '100%' }}>
                  <p className={s.ask}>delete this belief? no thorn is deleted.</p>
                  <div className={s.links}>
                    <button type="button" className={s.act} onClick={() => setAsking(false)} autoFocus>keep it</button>
                    <button type="button" className={s.act} onClick={del} data-belief-delete-yes="">delete</button>
                  </div>
                </div>
              ) : <button type="button" className={s.act} onClick={() => setAsking(true)} data-belief-delete="">delete this belief</button>}
            </div>
          </>
        )}
      </div>
    </ThreadsFrame>
  )
}
