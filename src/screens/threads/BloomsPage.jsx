import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { updateScrollItem } from '../../lib/store'
import { isBloom } from '../../lib/threads'
import { gridCells, placeNeeds } from '../../lib/mandala'
import { needsWithPractices, tileKind } from '../../lib/todayBloom'
import { threadPath } from '../../lib/lookBack'
import { useIsDesktop } from '../../lib/useIsDesktop'
import { Chip, Headline, Label } from '../../components/bloom/index.jsx'
import SectionHead from '../today/SectionHead'
import KeptForToday from '../today/KeptForToday'
import { useThreadsData } from './useThreadsData'
import ThreadsFrame, { BackToThreads } from './ThreadsFrame'
import { BloomTile } from './ThreeBlooms'
import s from './LookBack.module.css'
import { NeedsSignal } from '../../components/bloom/SignalBar'
import { failedWords } from '../../lib/sync'

// Tiles made of words. On a need's tile their words start at the top and end
// above the need's label, cut with an ellipsis when they are long; a photo
// (and a sound's wave) fills the tile as it is.
const WORDY = ['entry', 'quote', 'link', 'note']
const newestFirst =(a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''))
export const bloomsCount = n => `${n} ${n === 1 ? 'bloom' : 'blooms'}`
export const noNeedLine = n => (n === 1 ? '1 bloom has no need yet' : `${n} blooms have no need yet`)
// a need can be asked for by the add flow (AddFlow listens)
const addFor = needId => window.dispatchEvent(new CustomEvent('maslow:open-add', { detail: { needId } }))

/* The blooms with no need, one at a time: the bloom, the person's needs as
   chips, "leave it", and on to the next. Choosing a need saves it there and
   then. The list is the one there was when this opened, so a bloom that has
   just been given a need does not shift the ones after it. */
function GiveNeeds({ list, needs, onDone }) {
  const [at, setAt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const row = list[at]
  if (!row) return null
  const next = () => { setError(null); if (at + 1 >= list.length) onDone(); else setAt(at + 1) }
  async function give(needId) {
    if (busy) return
    setBusy(true)
    setError(null)
    const { error: e } = await updateScrollItem(row.id, { needId })
    setBusy(false)
    if (e) { setError(failedWords(e, 'couldn’t save that. try again.')); return }
    window.dispatchEvent(new CustomEvent('maslow:entry-updated', { detail: { entry: { ...row, need_id: needId } } }))
    next()
  }
  return (
    <div className={s.give} data-give-need={row.id}>
      <div className={s.giveTop}>
        <Label faint as="span" aria-live="polite">{at + 1} of {list.length}</Label>
        <button type="button" className={s.monoBtn} onClick={onDone}>close ✕</button>
      </div>
      <BloomTile row={row} shape="W" className={s.giveBloom} />
      <div className={s.giveChips} role="group" aria-label="its need">
        {needs.map(n => <Chip key={n.id} small disabled={busy} onClick={() => give(n.id)}>{n.name}</Chip>)}
      </div>
      {error && <p className={s.error} role="alert">{error}</p>}
      <div className={s.giveFoot}>
        <button type="button" className={s.monoBtn} onClick={next}>leave it</button>
        <button type="button" className={s.monoBtn} onClick={next}>{at + 1 >= list.length ? 'done' : 'next →'}</button>
      </div>
    </div>
  )
}

/* All blooms (phase 43d): /threads/blooms. "← threads", "blooms" and how
   many. The person's nine needs, three by three in Today's order, each with
   its newest bloom, its name and its count; a tile opens that need's page.
   A need with no bloom is a dashed tile, "no bloom yet", and opens the add
   flow with that need chosen. Then "{n} blooms have no need yet →", which
   goes through them one at a time; then "newest": every bloom on the wall. */
export default function BloomsPage({ state, profileMenu, profileMenuRef }) {
  const userId = state.userId
  const isDesktop = useIsDesktop()
  const { rows, loaded, error, toggleToday, failed, retry } = useThreadsData(userId)
  const blooms = useMemo(() => rows.filter(isBloom).sort(newestFirst), [rows])
  const groups = useMemo(() => needsWithPractices(state), [state.canvas, state.practicesDB, state.practices])
  const cells = gridCells(placeNeeds(groups)).filter(c => c.kind === 'need')
  const byNeed = useMemo(() => {
    const map = new Map()
    for (const r of blooms) if (r.need_id) map.set(r.need_id, [...(map.get(r.need_id) || []), r])
    return map
  }, [blooms])
  const loose = blooms.filter(r => !r.need_id)
  const [giving, setGiving] = useState(null) // the blooms being gone through
  const needs = groups.map(g => g.need)

  const side = <Headline plain size={88} className={s.deskHeadline}>blooms</Headline>
  return (
    <ThreadsFrame state={state} profileMenu={profileMenu} profileMenuRef={profileMenuRef} side={side}>
      <div data-blooms-page="">
        <div className={s.pageTop}><BackToThreads /></div>
        {!isDesktop && <Headline plain size={56} className={s.pageName}>blooms</Headline>}
        {loaded && <Label faint as="p" className={s.pageCount} data-blooms-count="">{blooms.length}, by need</Label>}
        {error && <p className={s.error} role="alert">{error}</p>}
        {failed && <NeedsSignal onRetry={retry} />}
        {!loaded ? <p className={s.quiet}>loading…</p> : (
          <>
            {cells.length > 0 && (
              <div className={`${s.nine} ${isDesktop ? s.nineDesk : ''}`} data-nine="">
                {cells.map(c => {
                  const need = c.group.need
                  const list = byNeed.get(need.id) || []
                  if (!list.length) return (
                    <button key={need.id} type="button" className={`${s.needCell} ${s.needNone}`} data-need-cell={need.id} aria-label={`${need.name}, no bloom yet. add one`} onClick={() => addFor(need.id)}>
                      <span className={s.mono}>no bloom yet</span>
                      <span className={s.needName}>{need.name}</span>
                    </button>
                  )
                  return (
                    <Link key={need.id} to={threadPath('need', need.id)} state={{ from: 'blooms' }} className={s.needCell} data-need-cell={need.id} aria-label={`${need.name}, ${bloomsCount(list.length)}`}>
                      {WORDY.includes(tileKind(list[0]))
                        ? <BloomTile row={list[0]} fitted={false} className={`${s.needTile} ${s.needWords}`} />
                        : <BloomTile row={list[0]} shape="S" className={s.needTile} />}
                      <span className={s.needName}>{need.name} <span>{list.length}</span></span>
                    </Link>
                  )
                })}
              </div>
            )}
            {loose.length > 0 && !giving && (
              <button type="button" className={s.noNeed} data-no-need="" onClick={() => setGiving(loose)}>
                <span className={s.noNeedText}>{noNeedLine(loose.length)}<span className={s.mono}>give each one a need, or leave it</span></span>
                <span aria-hidden="true">→</span>
              </button>
            )}
            {giving && <GiveNeeds list={giving} needs={needs} onDone={() => setGiving(null)} />}
            {blooms.length === 0 ? (
              // (phase 45b) never "no blooms yet" when they could not be loaded
              failed ? null : <p className={s.quiet}>no blooms yet. what you keep lands here.</p>
            ) : (
              <section className={s.newest} aria-labelledby="blooms-newest" data-newest="">
                <SectionHead id="blooms-newest" desk={isDesktop}>newest</SectionHead>
                <KeptForToday rows={blooms} onlyToday={false} bare scroll desk={isDesktop} userId={userId} canvas={state.canvas} onToggle={toggleToday} mood />
              </section>
            )}
          </>
        )}
      </div>
    </ThreadsFrame>
  )
}
