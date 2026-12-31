import { useMemo } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Headline } from '../../components/bloom/index.jsx'
import { NeedsSignal } from '../../components/bloom/SignalBar'
import { PATTERNS_END, afterWords, patterns, thornCount, thornsOn, whenWords } from '../../lib/thorns'
import ThreadsFrame from '../threads/ThreadsFrame'
import look from '../threads/LookBack.module.css'
import { useThorns } from './useThorns'
import { THORNS_PATH } from './thornWords'
import s from './ThornsPage.module.css'

export const PATTERNS_PATH = `${THORNS_PATH}/patterns`

// "november 3"
const longDay = key => {
  const [y, m, d] = String(key || '').split('-').map(Number)
  if (!y || !m || !d) return ''
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'long', day: 'numeric' }).toLowerCase()
}

/* "← thorns": a step back when there is one, so the page is as it was left */
export function BackToThorns() {
  const location = useLocation()
  const navigate = useNavigate()
  return <Link to={THORNS_PATH} className={look.backLink} onClick={e => { if (location.key !== 'default') { e.preventDefault(); navigate(-1) } }}>← thorns</Link>
}

/* What keeps coming up (phase 52d): /threads/thorns/patterns, from the
   fifth thorn. Counts of what the person marked, in three parts, each only
   when it has something to say: the habits (a row for each that was marked,
   most first, a block for each time, and the number), when, and after a
   second look. It closes with "a pattern, not a cause."

   Nothing is read from anyone's words, nothing is explained and nothing is
   advised (lib/thorns patterns is all of it). */
export default function PatternsPage({ state, profileMenu, profileMenuRef }) {
  const { on, thorns, loaded, failed, retry } = useThorns(state)
  const p = useMemo(() => patterns(thorns), [thorns])
  if (!thornsOn(state) || !on) return <Navigate to="/threads" replace />
  if (loaded && !p.show) return <Navigate to={THORNS_PATH} replace />
  const when = whenWords(p)
  const after = afterWords(p)
  return (
    <ThreadsFrame state={state} profileMenu={profileMenu} profileMenuRef={profileMenuRef}>
      <div data-patterns-page="">
        <div className={look.pageTop}><BackToThorns /></div>
        <Headline plain size={40} className={look.pageName}>what keeps coming up</Headline>
        {failed && <NeedsSignal onRetry={retry} />}
        {!loaded ? <p className={look.quiet}>loading…</p> : (
          <>
            <p className={`${s.mono} ${s.faint} ${s.count}`} data-patterns-from="">from {thornCount(p.count)}{p.since ? ` since ${longDay(p.since)}` : ''}</p>
            <div className={s.ruled}>
            {p.habits.length > 0 && (
              <section className={s.sect} aria-labelledby="patterns-habits" data-patterns-habits="">
                <h2 id="patterns-habits" className={`${s.mono} ${s.faint} ${s.sectName}`}>habits</h2>
                <ul className={s.habitRows}>
                  {p.habits.map(h => (
                    <li key={h.key} className={s.habitRow} data-habit-count={h.key} aria-label={`${h.name}, ${h.count}`}>
                      <span aria-hidden="true">{h.name}</span>
                      <span className={s.blocks} aria-hidden="true">{Array.from({ length: h.count }, (_, i) => <span key={i} className={s.block} />)}</span>
                      <span className={s.mono} aria-hidden="true">{h.count}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {when && (
              <section className={s.sect} aria-labelledby="patterns-when" data-patterns-when="">
                <h2 id="patterns-when" className={`${s.mono} ${s.faint} ${s.sectName}`}>when</h2>
                <p className={s.say}>{when}</p>
              </section>
            )}
            {after && (
              <section className={s.sect} aria-labelledby="patterns-after" data-patterns-after="">
                <h2 id="patterns-after" className={`${s.mono} ${s.faint} ${s.sectName}`}>after a second look</h2>
                <p className={s.say}>{after}</p>
              </section>
            )}
            </div>
            <span className={`${s.mono} ${s.faint} ${s.end}`} data-patterns-end="">{PATTERNS_END}</span>
          </>
        )}
      </div>
    </ThreadsFrame>
  )
}
