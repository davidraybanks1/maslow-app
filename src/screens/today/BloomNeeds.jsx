import { useState } from 'react'
import { isSplit, isTally } from '../../lib/practiceTypes'
import { practiceKey } from '../../lib/usePracticeActions'
import { formatClock } from '../../lib/formatTime'
import { ZONE_BY_KEY } from '../Onboarding/flow/data'
import { PracticePanel } from '../../components/PracticeRow'
import { BloomChecklistPanel, BloomRitualPanel } from './BloomPanels'
import { TickBar, Tick, Go, Label } from '../../components/bloom/index.jsx'
import styles from './TodayBloom.module.css'

// "i need it to function": the sorter's own words for a mode, as a label
const modePhrase = mode => (ZONE_BY_KEY[mode]?.label || '').replace(/[.。]$/, '').toLowerCase()

const relative = days => (days == null ? '' : days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days}d ago`)

// The small line under a practice: what kind it is, and where it stands today.
function metaFor(practice, st, lastDays) {
  const { kind, cfg } = st
  if (kind === 'timed') return `timed · ${cfg.minutes} min`
  if (kind === 'checklist') return `checklist · ${st.ticked} of ${st.required}`
  if (kind === 'ritual') return `ritual · ${cfg.steps.length} ${cfg.steps.length === 1 ? 'step' : 'steps'}`
  if (kind === 'stretch') return `stretch · ${cfg.cadence}`
  if (kind === 'boundary') return `window${st.phase === 'ended' && !st.done ? ' · kept it?' : ''}`
  if (isTally(practice)) return `tally · ${st.tally || 0} of ${cfg.target}`
  const last = !st.done && lastDays != null ? relative(lastDays) : ''
  return ['check', last && `last ${last}`].filter(Boolean).join(' · ')
}

// Does one tap finish this practice for the day (so it can be undone)?
function completesOnTap(practice, st) {
  if (st.done) return false
  if (st.kind === 'boundary') return st.phase === 'ended'
  if (st.kind === 'stretch') return false
  if (st.kind === 'timed') return st.cfg.timer !== 'on'
  if (isTally(practice)) return (st.tally || 0) + 1 >= st.cfg.target
  return true // check, ritual, a checklist marked done
}

/* The needs as ruled rows, each with a tick per practice. One opens at a time:
   its practices list under it, and a practice that has more to it (a list, a
   ritual, a timer...) opens its panel directly under its own row. Every action
   is the existing one (usePracticeActions): only the layout is new. */
export default function BloomNeeds({ groups, practices, lastDoneMap, openNeedId, onOpenNeed, onEditPractice, showFirst = 4, desk = false }) {
  const [showAll, setShowAll] = useState(false)
  const statusOf = (need, p) => practices.statusOf(need, p)
  const doneCount = g => g.practices.filter(p => statusOf(g.need, p).done).length
  // the open need always shows, even when it sits past the first few
  const cut = showAll || groups.length <= showFirst + 1 ? groups.length : showFirst
  const visible = groups.filter((g, i) => i < cut || g.need.id === openNeedId)
  const rest = groups.filter(g => !visible.includes(g))

  return (
    <div className={styles.needs} data-tour="modes">
      {visible.map(g => {
        const open = g.need.id === openNeedId
        const done = doneCount(g)
        const total = g.practices.length
        const listId = `bloom-need-${g.need.id}`
        return (
          <section key={g.need.id} className={`${styles.need} ${open ? styles.needOpen : ''}`}>
            <button
              type="button"
              className={styles.needRow}
              aria-expanded={open}
              aria-controls={listId}
              onClick={() => onOpenNeed(open ? null : g.need.id)}
            >
              <span className={styles.needTitle}>
                {open && <Label faint className={styles.needMode}>{modePhrase(g.mode)}</Label>}
                <span className={open ? styles.needNameOpen : styles.needName}>{g.need.name}</span>
              </span>
              <span className={styles.needCount}>
                <TickBar done={done} total={total} />
                <Label faint>{total ? `${done} of ${total}` : 'none yet'}</Label>
              </span>
            </button>
            {open && (
              <PracticeList id={listId} group={g} practices={practices} lastDoneMap={lastDoneMap} onEditPractice={onEditPractice} />
            )}
          </section>
        )
      })}
      {rest.length > 0 && (
        <button type="button" className={styles.more} onClick={() => setShowAll(true)}>
          <span>
            <b>{rest.length} more {desk ? '' : 'needs'}</b>{desk && <span className={styles.moreNames}> {rest.map(g => g.need.name).join(' · ')}</span>}
          </span>
          <Label>{desk ? 'show →' : '↓'}</Label>
        </button>
      )}
    </div>
  )
}

/* One need's practices as ruled rows: a tick, the name and its kind, the
   action at the end (start / done / +1 / log / open), and an open practice's
   panel directly under its own row. Used on Today (under an open need) and on
   a need's focus screen. */
// extras: indexes (in g.practices) of checks past the need's number; each
// gets a small "extra" tag. Nothing is locked: every row stays tappable.
export function PracticeList({ id, group: g, practices, lastDoneMap, onEditPractice, label, extras }) {
  const statusOf = (need, p) => practices.statusOf(need, p)
  return (
    <div id={id} className={styles.practiceList} role="group" aria-label={label || `${g.need.name} practices`}>
      {g.practices.length === 0 && <p className={styles.quiet}>no practices here yet.</p>}
      {g.practices.map((p, pi) => {
        const key = practiceKey(g.need, p)
        const extra = !!extras?.has(pi)
        const st = statusOf(g.need, p)
        const split = isSplit(p)
        const panelOpen = split && !!practices.expanded[key]
        const doneAt = st.done && st.entry?.completed_at ? formatClock(st.entry.completed_at).toLowerCase() : ''
        const tap = () => {
          const finishing = completesOnTap(p, st)
          practices.tap(g.need, g.mode, p)
          if (finishing) practices.offerUndo?.(g.need, p)
        }
        let action = null
        if (st.done) action = <Label faint className={styles.doneAt}>{`done${st.count > 1 ? ` ×${st.count}` : ''}${doneAt ? ` ${doneAt}` : ''}`}</Label>
        else if (st.kind === 'timed' && st.cfg.timer === 'on') action = <Go onClick={() => practices.beginTimer(g.need, g.mode, p)} aria-label={`start ${p.label}`}>start</Go>
        else if (st.kind === 'stretch') action = <Go onClick={() => practices.openStretch(g.need, g.mode, p)} aria-label={`log ${p.label}`}>log</Go>
        else if (st.kind === 'checklist') action = <Go onClick={() => practices.toggleExpanded(key)} aria-expanded={panelOpen} aria-label={`${panelOpen ? 'close' : 'open'} ${p.label}`}>{panelOpen ? 'close ↑' : 'open ↓'}</Go>
        else if (st.kind === 'boundary') action = st.phase === 'ended' ? <Go onClick={tap} aria-label={`kept ${p.label}`}>kept it</Go> : null
        else if (isTally(p)) action = <Go onClick={tap} aria-label={`one more ${p.label}`}>+1</Go>
        else action = <Go onClick={tap} aria-label={`${p.label} done`}>done</Go>
        return (
          <div key={key} className={styles.practice}>
            <div className={styles.practiceRow}>
              <button
                type="button"
                className={styles.tickBtn}
                aria-pressed={!!st.done}
                aria-label={`${p.label}, ${st.done ? 'done today' : 'not done yet'}`}
                onClick={tap}
                disabled={st.kind === 'boundary' && !st.done && st.phase !== 'ended'}
              ><Tick on={st.done} /></button>
              {split ? (
                <button
                  type="button"
                  className={styles.practiceText}
                  aria-expanded={panelOpen}
                  onClick={() => practices.toggleExpanded(key)}
                >
                  <span className={styles.practiceLabel}>{p.label}</span>
                  <Label faint className={styles.practiceMeta}>{metaFor(p, st, lastDoneMap.get(key) ?? null)}{extra ? ' · extra' : ''}</Label>
                </button>
              ) : (
                <div className={styles.practiceText}>
                  <span className={styles.practiceLabel}>{p.label}</span>
                  <Label faint className={styles.practiceMeta}>{metaFor(p, st, lastDoneMap.get(key) ?? null)}{extra ? ' · extra' : ''}</Label>
                </div>
              )}
              <span className={styles.practiceAction}>{action}</span>
            </div>
            {panelOpen && (
              <div className={styles.panel}>
                {st.kind === 'checklist' ? (
                  <BloomChecklistPanel
                    st={st}
                    onToggleItem={i => practices.toggleItem(g.need, g.mode, p, i)}
                    onAddItem={text => practices.addItem(g.need, g.mode, p, text)}
                    onEdit={p.id ? () => onEditPractice(g.need, p) : undefined}
                  />
                ) : st.kind === 'ritual' ? (
                  <BloomRitualPanel cfg={st.cfg} onEdit={p.id ? () => onEditPractice(g.need, p) : undefined} />
                ) : (
                  <PracticePanel
                    st={st}
                    mode={g.mode}
                    onEdit={p.id ? () => onEditPractice(g.need, p) : undefined}
                    onBegin={() => practices.beginTimer(g.need, g.mode, p)}
                    onStretch={() => practices.openStretch(g.need, g.mode, p)}
                    onToggleItem={i => practices.toggleItem(g.need, g.mode, p, i)}
                    onAddItem={text => practices.addItem(g.need, g.mode, p, text)}
                  />
                )}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
