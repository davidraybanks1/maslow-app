import { useState } from 'react'
import { useEscapeLayer } from '../../lib/escape'
import { thornsOn } from '../../lib/thorns'
import { readThornDraft } from '../../lib/thornDraft'
import ThornFlow, { STEPS } from './ThornFlow'
import ThornOpen from './ThornOpen'
import { useThorns } from './useThorns'
import { thornPane } from './thornWords'


/* Thorns on the right side of a desktop (phase 52e): the whole side turns
   to ink over the page for words, whose draft is underneath, untouched; the
   sidebar stays. The steps run in one 660px column, ⌘↵ is "next", and
   Escape and "back to your page ✕" leave with everything kept.
     pane   { kind: 'thorn', mode, id }
              new     the steps of a thorn being written, from the first (or
                      from where it was left)
              open    one kept, opened
              again   one kept, looked at again (the steps from the second)
              edit    one kept, its steps from the first
     side   the right side (to open the next thing there)
     onClose  back to the page */
export default function ThornPane({ pane, state, side, onClose }) {
  const mode = ['open', 'again', 'edit'].includes(pane.mode) ? pane.mode : 'new'
  const id = mode === 'new' ? null : pane.id || null
  const { thorns, loaded } = useThorns(state)
  const first = mode === 'again' ? 2 : 1
  const [step, setStep] = useState(() => {
    if (mode === 'open') return 1
    // one that was left part of the way is found where it was
    const kept = Number(readThornDraft(state.userId, id)?.step) || first
    return Math.min(STEPS, Math.max(first, kept))
  })
  // (the flow and the opened thorn take Escape themselves when the keys are
  // in them; this is for when they are somewhere else on the screen)
  useEscapeLayer(onClose, true)
  if (!thornsOn(state)) return null
  const open = thornId => side?.openPane(thornPane('open', thornId))

  if (mode === 'open') {
    return (
      <section aria-label="a thorn" data-page-pane="thorn" data-thorn-pane="open">
        <ThornOpen
          state={state}
          desk
          id={id}
          onBack={onClose}
          onAgain={t => side?.openPane(thornPane('again', t.id))}
          onEdit={t => side?.openPane(thornPane('edit', t.id))}
        />
      </section>
    )
  }
  const seed = id ? thorns.find(t => t.id === id) || null : null
  // (one that is not there: nothing to look at)
  if (id && !seed && !readThornDraft(state.userId, id)) {
    if (loaded) queueMicrotask(onClose)
    return null
  }
  return (
    <section aria-label="a thorn" data-page-pane="thorn" data-thorn-pane={mode}>
      <ThornFlow
        key={`${mode}-${id || 'new'}`}
        state={state}
        mode={mode}
        id={id}
        seed={seed}
        step={step}
        onStep={setStep}
        onLeave={onClose}
        onEnd={() => (id ? open(id) : onClose())}
        desk
      />
    </section>
  )
}
