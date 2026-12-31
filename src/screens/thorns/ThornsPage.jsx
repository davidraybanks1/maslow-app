import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import Common, { ThornsMore, beliefPath } from './Common'
import { PATTERNS_PATH } from './PatternsPage'
import { Headline } from '../../components/bloom/index.jsx'
import { NeedsSignal } from '../../components/bloom/SignalBar'
import { PATTERNS_FROM, lookedAt, newestFirst, thornsOn, trueChange } from '../../lib/thorns'
import ThreadsFrame, { BackToThreads } from '../threads/ThreadsFrame'
import look from '../threads/LookBack.module.css'
import { ThornMark } from './ThornBox'
import { useThorns } from './useThorns'
import { habitWords, thornPane, thornPath, thornWhen } from './thornWords'
import { usePageSide } from '../../lib/pageSide'
import s from './ThornsPage.module.css'

// what the flow is told to look at one again (the address never says which)
export const againState = id => ({ mode: 'again', id, step: 2 })

/* One thorn in the list: the day and the part of the day, the thought (it
   opens the thorn), its habits, and at the right "8 → 5" (its first and last
   "how true", only when both are there) or "not looked at yet", with "look
   at it →" under the thought. */
export function ThornItem({ thorn }) {
  // (52e) on a desktop it opens on the right side, and this page stays
  const side = usePageSide()
  const toSide = mode => (side ? e => { e.preventDefault(); side.openPane(thornPane(mode, thorn.id)) } : undefined)
  const change = trueChange(thorn)
  const looked = lookedAt(thorn)
  const habits = habitWords(thorn)
  return (
    <li className={s.item} data-thorn={thorn.id}>
      <div className={s.itemTop}>
        <span className={`${s.mono} ${s.faint}`}>{thornWhen(thorn)}</span>
        {change
          ? <span className={s.mono} aria-label={`how true: ${change.before} then, ${change.after} after`} data-thorn-change="">{change.before} → {change.after}</span>
          : !looked && <span className={`${s.mono} ${s.faint}`}>not looked at yet</span>}
      </div>
      <Link to={thornPath(thorn.id)} className={s.open} onClick={toSide('open')} data-thorn-open="">{thorn.thought}</Link>
      {habits && <span className={`${s.mono} ${s.faint} ${s.habits}`}>{habits}</span>}
      {!looked && <Link to="/thorn" state={againState(thorn.id)} className={s.act} onClick={toSide('again')} data-thorn-look="">look at it →</Link>}
    </li>
  )
}

/* Thorns (phase 52c): /threads/thorns. "← threads", "thorns" and the mark,
   "{n}, only here. never on today.", then every one, newest first. Nothing
   here reminds anyone about one that is waiting, counts days, or says
   anything about what is written.

   Only for an account that has thorns switched on: anyone else is taken to
   Threads, and nothing is asked for. */
export default function ThornsPage({ state, profileMenu, profileMenuRef }) {
  const { on, thorns, beliefs, loaded, failed, retry } = useThorns(state)
  const navigate = useNavigate()
  // (52d) choosing some that have something in common
  const [picking, setPicking] = useState(false)
  if (!thornsOn(state) || !on) return <Navigate to="/threads" replace />
  const list = newestFirst(thorns)
  return (
    <ThreadsFrame state={state} profileMenu={profileMenu} profileMenuRef={profileMenuRef}>
      <div data-thorns-page="">
        <div className={look.pageTop}><BackToThreads /></div>
        <div className={s.nameRow}>
          <Headline plain size={56} className={look.pageName}>thorns</Headline>
          <ThornMark size={34} className={s.nameMark} />
        </div>
        {loaded && list.length > 0 && <p className={`${s.mono} ${s.faint} ${s.count}`} data-thorns-count="">{list.length}, only here. never on today.</p>}
        {failed && <NeedsSignal onRetry={retry} />}
        {!loaded ? <p className={look.quiet}>loading…</p> : list.length === 0 ? (
          failed ? null : <p className={look.quiet}>no thorns here.</p>
        ) : picking ? (
          <Common userId={state.userId} thorns={list} onDone={made => { setPicking(false); if (made) navigate(beliefPath(made.id)) }} />
        ) : (
          <>
          <ThornsMore patternsPath={PATTERNS_PATH} showPatterns={list.length >= PATTERNS_FROM} thorns={list} beliefs={beliefs} onPick={() => setPicking(true)} />
          <ul className={`${s.list} ${s.ruled}`} data-thorn-list="">
            {list.map(t => <ThornItem key={t.id} thorn={t} />)}
          </ul>
          </>
        )}
      </div>
    </ThreadsFrame>
  )
}
