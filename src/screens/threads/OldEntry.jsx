import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { needName } from '../../lib/constants'
import { oldEntry, answerGroups, agoLabel, answerLabel, shortDay, dayOf, dayOrdinal, daysIn, threadOf, threadPath, OLD_ENTRY_DAYS } from '../../lib/lookBack'
import MoodMark from '../../components/bloom/MoodMark'
import s from './LookBack.module.css'

// what an entry is filed under, in a word: its own tag, else its need
export const ownTag = row => row?.custom || (row?.need_id ? needName(row.need_id) : '')
// "aug 29 · kids"
export const dateAndTag = row => [shortDay(dayOf(row)), ownTag(row)].filter(Boolean).join(' · ')
// "calm · morning · kids": how it felt, the part of the day, its tag
export const feltWords = row => [row?.mood_feeling, row?.slot, ownTag(row)].filter(Boolean).join(' · ')

/* The row that says how an entry felt: the mood's mark, the feeling, the part
   of the day and its tag, and the date at the right. */
export function Felt({ row, date = true }) {
  return (
    <div className={s.under} data-felt="">
      <span className={`${s.mono} ${s.felt}`}><MoodMark band={row.mood_band} />{feltWords(row)}</span>
      {date && <span className={s.mono}>{shortDay(dayOf(row))}</span>}
    </div>
  )
}

/* An entry's answers, under it, oldest first: each with a rule at its left.
   One written today reads "you, today"; any other "you, 119 days later ·
   dec 26". */
export function Answers({ root, answers = [], todayKey, className = '' }) {
  return answers.map(a => (
    <div key={a.id} className={`${s.answer} ${className}`} data-answer={a.id}>
      <span className={s.mono}>{dayOf(a) === todayKey ? 'you, today' : answerLabel(root, a)}</span>
      <p className={s.answerText}>{a.entry}</p>
    </div>
  ))
}

/* Someone with nothing old enough yet: what this space is for, in the block's
   place. Their real day, in words, up to the thirtieth; after that, why
   nothing is here (only entries marked good or fine come back). */
function NothingYet({ days, desk }) {
  const early = days == null || days <= OLD_ENTRY_DAYS
  return (
    <section className={`${s.block} ${desk ? s.blockDesk : ''}`} aria-label="looking back" data-old-entry="none">
      <div className={s.blockTop}>
        {early && dayOrdinal(days) ? <span className={s.mono}>your {dayOrdinal(days)} day</span> : <span />}
      </div>
      <p className={s.say}>
        {early
          ? 'what you write now comes back to you here, once it’s had some time.'
          : 'entries you mark good or fine come back here after a month.'}
      </p>
      <div className={s.blockFoot}>
        <Link to="/line" className={s.ground}>write something</Link>
        {early && <span className={s.mono}>from day {OLD_ENTRY_DAYS}</span>}
      </div>
    </section>
  )
}

/* The old entry (phase 43b): one entry a day of the person's own, at least a
   month old and never one marked bad or with no mood (lookBack.oldEntry),
   on an ink block the full width of the screen. "another" swaps in the next.
   The words come first: how it felt shows only once it is opened ("read it
   all" on one longer than six lines, a tap on the words of one that fits),
   in a row under the block. "what do you see now?" asks the page to open
   the writing view (onWrite). One answered today stays here with its answer
   for the rest of the day.
     rows, loaded   everything the person has
     todayKey       today
     step, onStep   how far "another" has gone
     onWrite(row)   write back to it
     startKey       the day they began, for "your third day" */
export default function OldEntry({ rows, loaded, todayKey, step = 0, onStep, onWrite, startKey = null, desk = false }) {
  const { row, count, answered } = oldEntry(rows, todayKey, step)
  const [opened, setOpened] = useState(false) // a long one, shown whole
  const [felt, setFelt] = useState(false) // one that fits: how it felt, shown
  const [long, setLong] = useState(false)
  const textRef = useRef(null)
  const headRef = useRef(null)
  const moved = useRef(false)
  const id = row?.id

  // another entry: closed again, and focus on what says which one it is
  useEffect(() => {
    setOpened(false); setFelt(false)
    if (moved.current) { moved.current = false; headRef.current?.focus({ preventScroll: true }) }
  }, [id])

  // longer than six lines? (measured: the clamp cuts what does not fit)
  useLayoutEffect(() => {
    const el = textRef.current
    if (!el || opened || answered) return undefined
    const measure = () => setLong(el.scrollHeight > el.clientHeight + 1)
    measure()
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
    ro?.observe(el)
    let live = true
    document.fonts?.ready?.then(() => { if (live) measure() })
    return () => { live = false; ro?.disconnect() }
  }, [id, opened, answered, long])

  if (!loaded) return <section className={`${s.block} ${desk ? s.blockDesk : ''}`} aria-busy="true" aria-label="looking back"><div className={s.blockTop} /></section>
  if (!row) return <NothingYet days={daysIn(startKey, rows, todayKey)} desk={desk} />

  const text = String(row.entry || '').trim()
  const another = count > 1 && (
    <button type="button" className={s.monoBtn} onClick={() => { moved.current = true; onStep((step + 1) % count) }}>another →</button>
  )
  const top = (
    <div className={s.blockTop}>
      <span ref={headRef} tabIndex={-1} id="old-entry-head" className={s.mono}>{agoLabel(row, todayKey)}</span>
      {another}
    </div>
  )

  // answered today: the two together, and the way to the rest of its thread
  if (answered) {
    const answers = answerGroups(rows).under.get(row.id) || []
    const thread = threadOf(row)
    return (
      <>
        <section className={`${s.block} ${desk ? s.blockDesk : ''}`} aria-labelledby="old-entry-head" data-old-entry={row.id} data-answered="">
          {top}
          <p className={s.whole}>{text}</p>
          <Answers root={row} answers={answers} todayKey={todayKey} />
          <div className={s.blockFoot}>
            {thread ? <Link to={threadPath(thread.type, thread.key)} state={{ from: 'threads' }} className={s.thread}>see the whole thread</Link> : <span />}
            <span className={s.mono}>{dateAndTag(row)}</span>
          </div>
        </section>
        <p className={`${s.mono} ${s.also}`}>also on today, with your other entries.</p>
      </>
    )
  }

  const words = <p ref={textRef} className={opened ? s.whole : s.entry}>{text}</p>
  return (
    <>
      <section className={`${s.block} ${desk ? s.blockDesk : ''}`} aria-labelledby="old-entry-head" data-old-entry={row.id}>
        {top}
        {opened || long ? words : (
          <button type="button" className={s.entryBtn} aria-expanded={felt} aria-label={`${text}. ${felt ? 'hide' : 'show'} how it felt`} onClick={() => setFelt(v => !v)}>{words}</button>
        )}
        {long && !opened && <button type="button" className={s.readAll} aria-expanded="false" onClick={() => setOpened(true)}>read it all</button>}
        <div className={s.blockFoot}>
          <button type="button" className={s.ground} data-write-back="" onClick={() => onWrite(row)}>what do you see now?</button>
          {opened
            ? <button type="button" className={s.monoBtn} aria-expanded="true" onClick={() => setOpened(false)}>less</button>
            : <span className={s.mono}>{dateAndTag(row)}</span>}
        </div>
      </section>
      {(opened || felt) && <Felt row={row} />}
    </>
  )
}
