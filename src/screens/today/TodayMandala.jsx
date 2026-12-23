import { useEffect, useRef } from 'react'
import { gridCells } from '../../lib/mandala'
import { extraPractices, countWord } from '../../lib/todayBloom'
import { modeWord } from '../../lib/constants'
import { Label } from '../../components/bloom/index.jsx'
import OverBody from '../../components/OverBody'
import { PracticeList } from './BloomNeeds'
import styles from './TodayMandala.module.css'

/* Today's practice area as the person's mandala (design boards 19, 20, 45):
   nine places by mode, reading like a page (exploration, joy, joy / function
   x3 / survival x3), a cell per need with a bar of its mode's number. The nine places are the whole mandala. Tapping a need opens its check-off view
   (NeedView): the same practice rows, panels and undo line as everywhere else
   (PracticeList and usePracticeActions). */

// One segment per required check (the mode's 1, 2 or 3), filled as they are
// checked; never one per practice, so a long list is not a long day.
function CellBar({ done, total }) {
  if (!total) return <span className={`${styles.bar} ${styles.barEmpty}`} aria-hidden="true" />
  return (
    <span className={styles.bar} aria-hidden="true">
      {Array.from({ length: total }, (_, i) => <i key={i} className={i < done ? styles.barOn : ''} />)}
    </span>
  )
}

// A screen reader's name for a need's cell: the bars say the progress to the
// eye only, so the name says it in words ("community, joy, 0 of 2 done
// today"), with "met" once it is, and any checks beyond the need's number.
export function cellLabel(group, { done, total, extra = 0, complete }) {
  return `${group.need.name}, ${modeWord(group.mode)}, ${done} of ${total} done today${complete ? ', met' : ''}${extra > 0 ? `, ${extra} more` : ''}`
}

// A need as a cell: mode word, name, and its bar (no count in figures, phase
// 38b: the bar shows it, the name says it). Met: inverted.
export function NeedCell({ group, progress, onOpen, size = 'm', current = false }) {
  const { done, total, complete } = progress
  return (
    <button
      type="button"
      className={`${styles.cell} ${styles.needCell} ${size === 's' ? styles.cellS : ''} ${complete ? styles.done : ''} ${current ? styles.current : ''}`}
      onClick={() => onOpen(group.need.id)}
      aria-current={current || undefined}
      aria-label={cellLabel(group, progress)}
    >
      <Label faint={!complete} className={styles.mode}>{modeWord(group.mode)}</Label>
      <span className={styles.name}>{group.need.name}</span>
      <CellBar done={done} total={total} />
    </button>
  )
}

//   ring          placeNeeds(...): the placed needs, at most nine
//   progressOf    group => needProgress(...)
//   labelledBy    the id of the heading that names the grid (Today's "needs"
//                 header); without it the grid is "your mandala"
export default function TodayMandala({ ring, progressOf, onOpenNeed, desk = false, labelledBy = null }) {
  const cells = gridCells(ring)
  return (
    <div className={`${styles.wrap} ${desk ? styles.desk : ''}`} data-tour="modes">
      <div className={styles.grid} role="list" {...(labelledBy ? { 'aria-labelledby': labelledBy } : { 'aria-label': 'your mandala' })}>
        {cells.map((c, i) => {
          if (c.kind === 'empty') return <div key={i} className={`${styles.cell} ${styles.empty}`} aria-hidden="true" />
          return (
            <div key={i} role="listitem" className={styles.item}>
              <NeedCell group={c.group} progress={progressOf(c.group)} onOpen={onOpenNeed} />
            </div>
          )
        })}
      </div>
    </div>
  )
}

// The small 3x3 for jumping to another need.
function MiniMap({ ring, currentId, progressOf, onPick }) {
  const cells = gridCells(ring)
  return (
    <div className={styles.mini} role="list" aria-label="jump to another need">
      {cells.map((c, i) => {
        if (c.kind === 'empty') return <i key={i} className={styles.miniEmpty} aria-hidden="true" />
        const g = c.group
        const p = progressOf(g)
        const here = g.need.id === currentId
        return (
          <button
            key={i}
            type="button"
            role="listitem"
            className={`${styles.miniCell} ${p.complete ? styles.miniDone : ''} ${here ? styles.miniHere : ''}`}
            aria-current={here || undefined}
            aria-label={`${g.need.name}, ${p.done} of ${p.total} needed today`}
            onClick={() => onPick(g.need.id)}
          />
        )
      })}
    </div>
  )
}

/* One need's check-off, in place: the desktop column, or the phone's sheet.
     group         the need ({ need, mode, practices })
     ring          the placed needs, in order: for ‹ and ›, and the small map
     practices     usePracticeActions(...)
     onStep(id)    show another need
     onBack        back to the whole mandala (desktop) / close (phone)
     onAddIdea     open the add-practice sheet for this need (absent when full) */
export function NeedView({ group, ring, practices, progressOf, lastDoneMap, onStep, onBack, onEditPractice, onAddIdea, onOpenFocus, sheet = false }) {
  const order = ring
  const ids = order.map(g => g.need.id)
  const at = ids.indexOf(group.need.id)
  const next = order[(at + 1) % order.length]
  const prev = order[(at - 1 + order.length) % order.length]
  const p = progressOf(group)
  const name = group.need.name
  const headRef = useRef(null)
  // checks past the need's number, by when each was first checked
  const extras = extraPractices(group, (need, pr) => {
    const st = practices.statusOf(need, pr)
    return { done: !!st.done, at: st.firstAt || null }
  }, p.total)

  // Focus the need's name whenever it changes, so a screen reader hears it.
  useEffect(() => { headRef.current?.focus({ preventScroll: !sheet }) }, [group.need.id, sheet])

  // The sheet closes with Escape, as a dialog does.
  useEffect(() => {
    if (!sheet) return undefined
    const onKey = e => { if (e.key === 'Escape' && !e.defaultPrevented) onBack() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sheet, onBack])

  const body = (
    <>
      <div className={styles.viewHead}>
        <Label faint as="div">{modeWord(group.mode)}</Label>
        <h2 ref={headRef} tabIndex={-1} className={styles.viewName}>{name}</h2>
        <div className={styles.viewCount}>
          <CellBar done={p.done} total={p.total} />
        </div>
        <p className={styles.viewNeeded}>{p.done} of {p.total} needed today</p>
      </div>
      <div className={styles.viewList}>
        <PracticeList group={group} practices={practices} lastDoneMap={lastDoneMap} onEditPractice={onEditPractice} label={`${name} practices`} extras={extras} />
      </div>
      {p.complete && (
        <p className={styles.viewMet}>{countWord(p.total)} {p.total === 1 ? 'check meets' : 'checks meet'} {name} for the day. more checks are fine; they show in your data, they just do not change the count.</p>
      )}
      {onAddIdea && <button type="button" className={styles.idea} onClick={onAddIdea}>+ an idea for {name}</button>}
      <div className={styles.viewMap}>
        <Label faint as="div">jump to</Label>
        <MiniMap ring={ring} currentId={group.need.id} progressOf={progressOf} onPick={onStep} />
      </div>
      <button type="button" className={styles.openRow} onClick={onOpenFocus}>
        <span>open {name}</span><span aria-hidden="true">→</span>
      </button>
    </>
  )

  if (!sheet) {
    return (
      <section className={styles.view} aria-label={`${name}: practices`}>
        <div className={styles.viewTop}>
          <button type="button" className={styles.textBtn} onClick={onBack}>‹ your mandala</button>
          {order.length > 1 && <button type="button" className={styles.textBtn} onClick={() => onStep(next.need.id)}>next: {next.need.name} ›</button>}
        </div>
        {body}
      </section>
    )
  }

  return (
    <OverBody>
    <div className={styles.scrim} onClick={onBack}>
      <div className={styles.sheet} role="dialog" aria-modal="true" aria-label={`${name}: practices`} onClick={e => e.stopPropagation()}>
        <div className={styles.viewTop}>
          <Label faint>your mandala</Label>
          <button type="button" className={styles.textBtn} onClick={onBack}>close</button>
        </div>
        {body}
        {order.length > 1 && (
          <div className={styles.sheetSteps}>
            <button type="button" className={styles.textBtn} onClick={() => onStep(prev.need.id)} aria-label={`previous: ${prev.need.name}`}>‹ {prev.need.name}</button>
            <button type="button" className={styles.textBtn} onClick={() => onStep(next.need.id)} aria-label={`next: ${next.need.name}`}>{next.need.name} ›</button>
          </div>
        )}
      </div>
    </div>
    </OverBody>
  )
}
