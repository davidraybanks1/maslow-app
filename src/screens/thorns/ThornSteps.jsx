import { useRef } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { thornsOn } from '../../lib/thorns'
import { readThornDraft } from '../../lib/thornDraft'
import ThornFlow, { STEPS } from './ThornFlow'
import { useThorns } from './useThorns'

/* /thorn on a phone (phase 52b): the steps of a thorn after the first, and
   one already kept being looked at again or edited. The address never says
   which thorn or which step: that is in the history's own state
   ({ step, id, mode, via }), which a reload keeps.

   It is one step in the history however far through it the person is, so
   the phone's back leaves it (with everything kept); the bars at the top go
   back a step.
     via: 'line'   come to from the write screen's first step: leaving goes
                   back past that too, to the page it was opened from */
export default function ThornSteps({ state }) {
  const navigate = useNavigate()
  const location = useLocation()
  const st = location.state || {}
  const mode = st.mode === 'again' || st.mode === 'edit' ? st.mode : 'new'
  const id = mode === 'new' ? null : st.id || null
  const { on, thorns, loaded } = useThorns(state)
  const over = useRef(false)

  if (!thornsOn(state) || !on) return <Navigate to="/today" replace />
  if (over.current) return null
  const first = mode === 'edit' ? 1 : 2
  const step = Math.min(STEPS, Math.max(first, Number(st.step) || first))
  const leave = () => {
    over.current = true
    if (st.via === 'line' && !st.lineFirst) navigate(-2)
    else if (st.via !== 'line' && location.key !== 'default' && !st.first) navigate(-1)
    else navigate(mode === 'new' ? '/today' : '/threads/thorns', { replace: true })
  }
  const onStep = n => navigate('/thorn', { replace: true, state: { ...st, step: n, first: st.first || location.key === 'default' } })

  let seed = null
  if (mode !== 'new') {
    if (!id) return <Navigate to="/threads/thorns" replace />
    seed = thorns.find(t => t.id === id) || null
    // (its own draft is enough to go on with while the list loads)
    if (!seed && !readThornDraft(state.userId, id)) return loaded ? <Navigate to="/threads/thorns" replace /> : null
  } else if (!readThornDraft(state.userId)?.thought?.trim()) {
    // nothing to go on with: the first step
    return <Navigate to="/line" replace state={{ thorn: true }} />
  }

  return (
    <ThornFlow
      key={`${mode}-${id || 'new'}`}
      state={state}
      mode={mode}
      id={id}
      seed={seed}
      step={step}
      onStep={onStep}
      onLeave={leave}
      onEnd={leave}
    />
  )
}
