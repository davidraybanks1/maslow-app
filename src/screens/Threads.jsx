import { cloneElement, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useNavigationType } from 'react-router-dom'
import { todayKey } from '../lib/store'
import { allNeeds, needName } from '../lib/constants'
import { isBloom } from '../lib/threads'
import { tileKind } from '../lib/todayBloom'
import { threeBlooms, answerGroups, isEntry } from '../lib/lookBack'
import { BloomMark, Headline, Label } from '../components/bloom/index.jsx'
import { OpenCards } from './today/OpenCard'
import { useOpenSet } from '../lib/openSet'
import { playRow } from './today/SoundOpen'
import * as player from '../lib/soundPlayer'
import { useThreadsData, threadsVisit, readLastBlooms, writeLastBlooms } from './threads/useThreadsData'
import OldEntry from './threads/OldEntry'
import WriteBack from './threads/WriteBack'
import ThreeBlooms from './threads/ThreeBlooms'
import Looking from './threads/Looking'
import { FindField, FindResults } from './threads/FindWord'
import s from './threads/LookBack.module.css'
import SignalBar, { NeedsSignal } from '../components/bloom/SignalBar'
import { usePageSide } from '../lib/pageSide'
import { useThorns } from './thorns/useThorns'

// the page's scroll container (.content in App)
const scroller = () => (typeof document === 'undefined' ? null : document.querySelector('[data-scroll]'))

/* Threads (phase 43): a place to look back. People come for two things: to
   reread what they wrote with some distance, and to look at their blooms.
   From the top: today's date in the top bar, "threads", one old entry of
   their own on an ink block (OldEntry) that can be written back to
   (WriteBack, which takes the page over while it is open), then three of
   their blooms (ThreeBlooms).

   The page counts and quotes the person. It never explains them: no causes,
   no advice, no praise, nothing suggested or written for them.

   Coming back from a tag's page or all blooms (a step back in history) finds
   the page as it was: the same entry, the same three blooms, the same
   place. Coming any other way starts a new visit, with three other blooms.
   A card opens over the page, so nothing under it changes. */
export default function Threads({ state, profileMenu, profileMenuRef }) {
  const navType = useNavigationType()
  const userId = state.userId
  const today = todayKey()
  const { rows, loaded, error, toggleToday, failed, retry } = useThreadsData(userId)
  // (phase 52c: how many thorns, for their row; nothing is asked for an
  // account without them)
  const thornsHere = useThorns(state).thorns.length

  // a new visit forgets the last one's place
  const [visit] = useState(() => {
    const v = threadsVisit(userId)
    if (navType !== 'POP') for (const k of Object.keys(v)) delete v[k]
    return v
  })
  const [step, setStepState] = useState(() => visit.step || 0)
  const setStep = n => { visit.step = n; setStepState(n) }
  const [writing, setWriting] = useState(null) // the id of the entry being written back to
  // (phase 49c) on a desktop an entry is written back to on the right side,
  // and this page stays as it is (lib/pageSide). The window going wide with
  // the writing view open moves it there too.
  const side = usePageSide()
  const writeOnSide = row => side.openPane({ kind: 'entry', mode: 'answer', row, answers: answerGroups(rows).under.get(row.id) || [] })
  useLayoutEffect(() => {
    if (!side || !writing) return
    const row = rows.find(r => r.id === writing)
    if (row) writeOnSide(row)
    setWriting(null)
  }, [!!side, writing])

  // where the page is, kept while it is the page that shows (not the
  // writing view), and put back on coming back
  const writingRef = useRef(false)
  useLayoutEffect(() => {
    const el = scroller()
    if (!el) return undefined
    if (visit.scroll) el.scrollTop = visit.scroll
    const onScroll = () => { if (!writingRef.current) visit.scroll = el.scrollTop }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  }, [visit])

  // three blooms for this visit: picked once the rows are here, and again
  // only if one of them has gone or there are now more to show
  const [threeIds, setThreeIds] = useState(() => visit.blooms || null)
  useEffect(() => {
    if (!loaded) return
    const pool = rows.filter(isBloom)
    const have = (threeIds || []).filter(id => pool.some(r => r.id === id))
    if (threeIds && have.length >= Math.min(3, pool.length)) return
    const pick = threeBlooms(rows, readLastBlooms(userId)).map(r => r.id)
    visit.blooms = pick
    writeLastBlooms(userId, pick)
    setThreeIds(pick)
  }, [loaded, rows])
  const three = (threeIds || []).map(id => rows.find(r => r.id === id)).filter(r => r && isBloom(r))

  // the writing view takes the page: it starts at the top, and leaving it
  // puts the page back where it was, with focus on what opened it
  const writeRow = writing ? rows.find(r => r.id === writing) : null
  const wasWriting = useRef(false)
  useLayoutEffect(() => {
    const el = scroller()
    if (writeRow) { if (el) el.scrollTop = 0 }
    else if (wasWriting.current) {
      if (el) el.scrollTop = visit.scroll || 0
      document.querySelector('[data-write-back]')?.focus({ preventScroll: true })
    }
    wasWriting.current = !!writeRow
  }, [!!writeRow])
  function wroteBack() {
    // the entry and its answer are first in the block now
    setStep(0)
    visit.scroll = 0
    setWriting(null)
  }

  // which of the three rows is open: kept for the visit
  const [openPart, setOpenPartState] = useState(() => visit.open || null)
  const setOpenPart = p => { visit.open = p; setOpenPartState(p) }
  const needs = allNeeds()

  // find a word: focusing the field puts it under the top bar with what it
  // finds in place of the page; clearing puts the page back where it was.
  // What is typed lives here only, never in the address.
  const [finding, setFinding] = useState(false)
  const [query, setQuery] = useState('')
  const findRef = useRef(null)
  const startFinding = () => { if (!finding) setFinding(true) }
  function stopFinding() {
    setFinding(false); setQuery('')
    findRef.current?.blur()
  }
  const wasFinding = useRef(false)
  useLayoutEffect(() => {
    const el = scroller()
    if (finding) { if (el) el.scrollTop = 0 }
    else if (wasFinding.current && el) el.scrollTop = visit.scroll || 0
    wasFinding.current = finding
  }, [finding])

  // (the place is not noted while something else has the page)
  writingRef.current = !!writing || finding

  const { under } = answerGroups(rows)
  // the card that is open. A bloom is one of a set (phase 50): the three,
  // the blooms of the "by day" list it is in, or the blooms found; the next
  // and the one before are a swipe away, or an arrow key on a desktop. A
  // written entry opens alone. An anchor here is a bloom like any other:
  // opening it, or going past it, does not count as read.
  const card = useOpenSet({ rowOf: id => rows.find(r => r.id === id) || null })
  function open(row, ids = null) {
    // a sound starts in the tap that opens it; anything else stops one playing
    if (tileKind(row) === 'sound') playRow(row)
    else player.stop()
    card.openAt(row.id, isBloom(row) ? ids : null)
  }
  const closeCard = card.close
  useEffect(() => () => player.stop(), [])

  const profileInitial = ((state.profile?.name || state.email || '?').trim()[0] || '?').toUpperCase()
  const account = (
    <button type="button" className={s.account} onClick={() => profileMenuRef?.current?.open()} aria-label="your account and settings">
      {profileInitial}
    </button>
  )
  const nowLabel = new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).toLowerCase().replace(/,/g, ' ·')

  const field = !writeRow && (
    <FindField key="find" value={query} onChange={setQuery} active={finding} onStart={startFinding} onClear={stopFinding} inputRef={findRef} />
  )
  const results = finding && !writeRow && (
    <FindResults key="found" rows={rows} query={query} needName={needName} under={under} todayKey={today} onOpen={open} />
  )
  const body = writeRow ? (
    <WriteBack row={writeRow} userId={userId} onClose={() => setWriting(null)} onSaved={wroteBack} />
  ) : finding ? null : failed ? (
    // (phase 45b) it could not be loaded: say that, never that there is
    // nothing; what waits to be sent on this phone still shows
    <>
      <NeedsSignal onRetry={retry} />
      {rows.length > 0 && <Looking rows={rows} needs={needs} under={under} todayKey={today} open={openPart} onOpenRow={setOpenPart} onOpen={open} keep={visit} thorns={thornsHere} />}
    </>
  ) : (
    <>
      <OldEntry
        rows={rows}
        loaded={loaded}
        todayKey={today}
        step={step}
        onStep={setStep}
        onWrite={row => (side ? writeOnSide(row) : setWriting(row.id))}
        startKey={state.onboardedAt}
      />
      {error && <p className={s.error} role="alert">{error}</p>}
      <ThreeBlooms blooms={three} loaded={loaded && threeIds != null} onOpen={row => open(row, three.map(r => r.id))} />
      {loaded && <Looking rows={rows} needs={needs} under={under} todayKey={today} open={openPart} onOpenRow={setOpenPart} onOpen={open} keep={visit} thorns={thornsHere} />}
    </>
  )

  return (
    <div className={s.root} data-threads="">
      {cloneElement(profileMenu, { hideTrigger: true })}
      <div className={s.phone}>
        <div className={s.phoneTop}>
          <BloomMark />
          <span className={s.phoneTopRight}><Label faint>{nowLabel}</Label>{account}</span>
        </div>
        <SignalBar />
        {/* (the slots keep their order, so the field is the same element
            when the page above it goes: it keeps its focus and the keyboard) */}
        {!writeRow && !finding && <Headline size={56} className={s.phoneHeadline}>threads</Headline>}
        {body}
        {field}
        {results}
      </div>
      <OpenCards
        set={card}
        card={(row, id) => ({
          editable: true,
          mood: true,
          userId,
          canvas: state.canvas,
          onToggle: toggleToday,
          answers: under.get(id),
          todayKey: today,
          onAnswer: isEntry(row) ? () => { closeCard(); setWriting(id) } : undefined,
        })}
      />
    </div>
  )
}
