import { useEffect, useRef, useState } from 'react'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { needName } from '../../lib/constants'
import { habitName, thornsOn } from '../../lib/thorns'
import { removeThorn } from '../../lib/thornStore'
import { writeThornDraft } from '../../lib/thornDraft'
import { ThornMark } from './ThornBox'
import TrueBoxes, { trueWords } from './TrueBoxes'
import { useThorns } from './useThorns'
import { THORNS_PATH, thornWhen } from './thornWords'
import { againState } from './ThornsPage'
import f from './Thorns.module.css'
import s from './ThornsPage.module.css'

// one "how true" answer, as it was given
function True({ label, value, id }) {
  if (value == null) return null
  return (
    <div className={s.part}>
      <div className={s.trueRow}>
        <span className={f.label} id={`${id}-label`}>{label}</span>
        <span className={f.mono}>{trueWords(value)}</span>
      </div>
      <TrueBoxes value={value} label={label} id={id} readOnly />
    </div>
  )
}
const Facts = ({ name, list }) => (list.length ? (
  <div className={s.part}>
    <h2 className={f.listHead}>{name}</h2>
    <ul className={s.facts} aria-label={name}>{list.map(x => <li key={x.id}><span aria-hidden="true">–</span><span>{x.text}</span></li>)}</ul>
  </div>
) : null)

/* One thorn, opened (phase 52c): /threads/thorns/<id>, in ink. Everything it
   holds, in the order of the steps, and only what was answered: the thought,
   what was going on, how it felt, how true it felt, the two lists, its
   habits, the fairer words, how true those feel, and the thorn after. Then
   "look at it again" (the steps, filled in, from the second), "edit" and
   "delete", which asks first and leaves its rose where it is.

   Nothing is said about any of it. There is no next or last thorn here.
     desk   it is on the right side of a desktop (52e) */
export default function ThornOpen({ state, desk = false, id: given = null, onBack = null, onAgain = null, onEdit = null }) {
  const params = useParams()
  const id = given || params.id
  const navigate = useNavigate()
  const location = useLocation()
  const { on, thorns, loaded } = useThorns(state)
  const [asking, setAsking] = useState(false)
  const [gone, setGone] = useState(false)
  const headRef = useRef(null)
  const delRef = useRef(null)
  const thorn = thorns.find(t => t.id === id) || null
  useEffect(() => { headRef.current?.focus({ preventScroll: true }) }, [!!thorn])
  // the bar at the top of a phone is ink while this is open
  useEffect(() => {
    if (desk || !thorn) return undefined
    const meta = document.querySelector('meta[name="theme-color"]')
    if (!meta) return undefined
    const was = meta.getAttribute('content')
    meta.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bloom-ink-0').trim() || was)
    return () => meta.setAttribute('content', was)
  }, [desk, !!thorn])

  if (!thornsOn(state) || !on) return <Navigate to="/threads" replace />
  const back = () => {
    if (onBack) return onBack()
    if (location.key !== 'default') navigate(-1)
    else navigate(THORNS_PATH, { replace: true })
    return undefined
  }
  if (gone) return null
  // (on a desktop one that is not there closes the side: the page is under it)
  if (!thorn && loaded && onBack) { queueMicrotask(onBack); return null }
  if (!thorn) return loaded ? <Navigate to={THORNS_PATH} replace /> : <div className={`${f.screen} ${desk ? f.desk : ''}`} data-thorn-opened="" />

  const again = () => (onAgain ? onAgain(thorn) : navigate('/thorn', { state: againState(thorn.id) }))
  const edit = () => (onEdit ? onEdit(thorn) : navigate('/thorn', { state: { mode: 'edit', id: thorn.id, step: 1 } }))
  function del() {
    setGone(true)
    removeThorn(state.userId, thorn.id)
    writeThornDraft(state.userId, null, thorn.id)
    back()
  }
  const onKeyDown = e => {
    if (e.key !== 'Escape' || e.defaultPrevented) return
    e.preventDefault()
    if (asking) setAsking(false)
    else back()
  }
  const filed = [thorn.need_id ? needName(thorn.need_id) : '', thorn.custom || ''].filter(Boolean).join(' · ')

  return (
    <div className={`${f.screen} ${desk ? f.desk : ''}`} data-thorn-opened={thorn.id} onKeyDown={onKeyDown}>
      <div className={f.top}>
        {/* on a desktop the way back is at the right, where it is in the
            steps, and the mark at the left */}
        {desk && <ThornMark size={22} />}
        <button type="button" className={f.plain} onClick={back} data-thorn-back="">{desk ? 'back to your page ✕' : '← thorns'}</button>
        {!desk && <ThornMark size={22} />}
      </div>
      <div className={f.scroll}>
        <div className={s.part}>
          <span className={f.label}>{[thornWhen(thorn), filed].filter(Boolean).join(' · ')}</span>
          <h1 className={s.thought} tabIndex={-1} ref={headRef} data-thorn-words="">{thorn.thought}</h1>
        </div>
        {thorn.situation && (
          <div className={s.part}>
            <span className={f.label}>what was going on</span>
            <p className={s.words}>{thorn.situation}</p>
          </div>
        )}
        {thorn.feelings.length > 0 && (
          <div className={s.part}>
            <span className={f.label}>how it felt</span>
            <ul className={s.feels} aria-label="how it felt">{thorn.feelings.map(x => <li key={x}>{x}</li>)}</ul>
          </div>
        )}
        <True label="how true it felt then" value={thorn.true_before} id="thorn-open-before" />
        <Facts name="what makes it feel true" list={thorn.facts_for} />
        <Facts name="what doesn’t fit it" list={thorn.facts_other} />
        {thorn.habits.length > 0 && (
          <div className={s.part}>
            <h2 className={f.listHead}>its habits</h2>
            <ul className={s.facts} aria-label="its habits">{thorn.habits.map(k => <li key={k}><span aria-hidden="true">–</span><span>{habitName(k)}</span></li>)}</ul>
          </div>
        )}
        {thorn.fairer && (
          <div className={s.part}>
            <span className={f.label}>a fairer way to say it{thorn.rose_id ? ' · kept as a rose' : ''}</span>
            <p className={s.fair}>{thorn.fairer}</p>
          </div>
        )}
        <True label="how true the fairer words feel" value={thorn.fairer_true} id="thorn-open-fairer" />
        <True label="and the thorn, after" value={thorn.true_after} id="thorn-open-after" />
      </div>
      <div className={f.foot}>
        {asking ? (
          <div role="group" aria-label="delete this thorn" data-thorn-ask="">
            <p className={s.ask}>delete this thorn?{thorn.rose_id ? ' its rose stays where it is.' : ''}</p>
            <div className={s.two}>
              <button type="button" className={f.big} onClick={del} data-thorn-delete-yes=""><span>delete</span></button>
              <button type="button" className={f.second} onClick={() => { setAsking(false); requestAnimationFrame(() => delRef.current?.focus()) }} autoFocus><span>keep it</span></button>
            </div>
          </div>
        ) : (
          <>
            <div className={s.footActs}>
              <button type="button" className={f.link} onClick={edit} data-thorn-edit="">edit</button>
              <button type="button" className={f.link} onClick={() => setAsking(true)} ref={delRef} data-thorn-delete="">delete</button>
            </div>
            <button type="button" className={f.big} onClick={again} data-thorn-again=""><span>look at it again</span><span aria-hidden="true">→</span></button>
          </>
        )}
      </div>
    </div>
  )
}
