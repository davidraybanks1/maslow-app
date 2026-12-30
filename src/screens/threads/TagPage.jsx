import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { todayKey } from '../../lib/store'
import { allNeeds, needName } from '../../lib/constants'
import { isBloom, filterRows, NO_PICKS } from '../../lib/threads'
import { isAnchor, pickAnchors, ANCHOR_WORD } from '../../lib/anchors'
import {
  isEntry, rowsOf, tagUse, TAG_GROUPS, monthColumns, markSize, BAND_ORDER, BAND_WORD, partsOfDay, wordsUsedAgain, hasWord,
  threadEntries, gapWords, gapBack, answerGroups, shortDay, dayOf,
} from '../../lib/lookBack'
import { Chip, Headline, Label, AnchorMark } from '../../components/bloom/index.jsx'
import MoodMark from '../../components/bloom/MoodMark'
import KeptForToday from '../today/KeptForToday'
import OpenCard from '../today/OpenCard'
import { useThreadsData } from './useThreadsData'
import ThreadsFrame, { BackToThreads } from './ThreadsFrame'
import WriteBack from './WriteBack'
import { Answers } from './OldEntry'
import { Marked, wordRanges } from './Entries'
import s from './LookBack.module.css'
import { NeedsSignal } from '../../components/bloom/SignalBar'
import { usePageSide } from '../../lib/pageSide'

const AT_A_TIME = 20
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`
export const anchorsLine = (n, m) => `${count(n, 'rose', 'roses')} · ${m} show${m === 1 ? 's' : ''} in today’s review`
const TYPES = ['tag', 'mood', 'need', 'anchor']

/* The months: one column per month over the last five, a mark for each
   entry, good at the bottom, then fine, bad and not said. When the fullest
   month would be taller than about 120px every mark is made shorter by the
   same amount (lookBack.markSize); none is ever cut off. */
function Months({ cols }) {
  const { height, gap } = markSize(cols.most)
  const says = cols.months.map(m => `${m.label} ${m.marks.length}`).join(', ')
  return (
    <div className={s.cols} role="img" aria-label={`entries in the last five months: ${says}`} data-months="">
      {cols.months.map(m => (
        <div key={m.key} className={s.col} data-month-col={m.key}>
          <div className={s.colMarks} style={{ gap }}>
            {m.marks.map((b, i) => (b === 'none'
              ? <span key={i} className={s.colNone} style={{ height }} data-col-mark="none"><MoodMark band={null} style={{ height: Math.min(3, height) }} /></span>
              : <MoodMark key={i} band={b} className={s.colMark} style={{ height }} data-col-mark={b} />))}
          </div>
          <span className={s.mono} aria-hidden="true">{m.label}</span>
        </div>
      ))}
    </div>
  )
}

/* A tag's page (phase 43d): /threads/tag/:type/:key, where type is tag (one
   of the person's own), mood (a feeling), need, or anchor (the anchors).
   "← threads", "+ another tag", the name at 56px, then:
   1. the last five months, a mark per entry, and the key with its counts
      (left out on a feeling's page, where every mark is alike);
   2. "written", the parts of the day; "words you used again", up to four
      words with how many entries have each: a tap keeps only those entries,
      a second tap undoes it, and the words are underlined in the entries;
   3. its blooms as a wall, when it has any, then "what you wrote";
   4. the entries, from the start (or newest): each with its mark, date and
      feeling, the gap to the next in a short line, and what was written
      back to it under it. An answer is not listed again at its own date.
      Twenty, then "show more";
   5. "+ another tag" narrows to what carries both (threads.filterRows);
      only tags that leave something are offered, and each can be taken off.
   An entry opens the full-screen card, with edit and "what do you see
   now?". The page counts and quotes; it explains nothing. */
export default function TagPage({ state, profileMenu, profileMenuRef }) {
  const params = useParams()
  const type = TYPES.includes(params.type) ? params.type : 'tag'
  const key = params.key || ''
  const userId = state.userId
  const today = todayKey()
  const { rows, loaded, error, toggleToday, failed, retry } = useThreadsData(userId)
  const needs = allNeeds()

  const [extras, setExtras] = useState([]) // tags added with "+ another tag": [{ type, key }]
  const [adding, setAdding] = useState(false)
  const [word, setWord] = useState(null) // one of the words used again: only the entries with it
  const [order, setOrder] = useState('start')
  const [shown, setShown] = useState(AT_A_TIME)
  const [openId, setOpenId] = useState(null)
  const [writing, setWriting] = useState(null)
  // another tag's page: everything starts over
  useEffect(() => { setExtras([]); setAdding(false); setWord(null); setOrder('start'); setShown(AT_A_TIME); setOpenId(null); setWriting(null) }, [type, key])

  const base = useMemo(() => (type === 'anchor' ? rows.filter(isAnchor) : rowsOf(rows, type, key)), [rows, type, key])
  const own = useMemo(() => {
    if (!extras.length) return base
    const picks = { ...NO_PICKS }
    for (const x of extras) picks[x.type] = [x.key]
    return filterRows(base, picks)
  }, [base, extras])
  // what could still be added: tags on these rows, of a kind not already picked
  const used = new Set([type, ...extras.map(x => x.type)])
  const use = useMemo(() => tagUse(own, { needs, todayKey: today }), [own, needs, today])
  const offer = TAG_GROUPS.filter(([t]) => !used.has(t)).map(([t, label]) => ({ type: t, label, list: use[t] })).filter(g => g.list.length)

  const name = type === 'need' ? needName(key) : type === 'anchor' ? ANCHOR_WORD : key
  const nameOf = x => (x.type === 'need' ? needName(x.key) : x.key)
  const entryRows = useMemo(() => own.filter(isEntry), [own])
  const cols = useMemo(() => monthColumns(own, today), [own, today])
  const parts = partsOfDay(own)
  const again = useMemo(() => wordsUsedAgain(entryRows), [entryRows])
  const againWords = again.map(w => w.word)
  const picked = again.some(w => w.word === word) ? word : null
  const blooms = useMemo(() => own.filter(isBloom).sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''))), [own])
  const thread = useMemo(() => {
    const list = threadEntries(rows, own).filter(x => !picked || hasWord(x.row.entry, picked))
    return order === 'newest' ? [...list].reverse() : list
  }, [rows, own, picked, order])
  const { under } = useMemo(() => answerGroups(rows), [rows])
  const inReview = type === 'anchor' ? pickAnchors(base, today).length : 0

  const openRow = openId ? rows.find(r => r.id === openId) : null
  const writeRow = writing ? rows.find(r => r.id === writing) : null
  // the writing view starts at the top of the page
  useLayoutEffect(() => { if (writeRow) { const el = document.querySelector('[data-scroll]'); if (el) el.scrollTop = 0 } }, [!!writeRow])
  // Coming back from writing ("add" or "close ✕"): to the entry, in view just
  // under the top bar, with focus on it and its new answer under it. Past
  // the first twenty, enough is shown to include it. The order, the picked
  // word and any added tags are as they were.
  const [back, setBack] = useState(null)
  const leaveWriting = () => { setBack(writing); setWriting(null) }
  // (phase 49c) on a desktop an entry is written back to on the right side
  // (OpenCard hands it over). The window going wide with the writing view
  // open moves it there too.
  const side = usePageSide()
  useLayoutEffect(() => {
    if (!side || !writing) return
    const row = rows.find(r => r.id === writing)
    if (row) side.openPane({ kind: 'entry', mode: 'answer', row, answers: under.get(row.id) || [] })
    setWriting(null)
  }, [!!side, writing])
  useLayoutEffect(() => {
    if (!back || writeRow) return
    const at = thread.findIndex(x => x.row.id === back)
    if (at < 0) { setBack(null); return }
    if (at >= shown) { setShown(Math.ceil((at + 1) / AT_A_TIME) * AT_A_TIME); return } // and again once they are drawn
    const el = [...document.querySelectorAll('[data-thread] [data-entry]')].find(e => e.dataset.entry === back)
    const scroller = document.querySelector('[data-scroll]')
    if (el && scroller) {
      const bar = [...document.querySelectorAll('[data-top-bar]')].find(b => b.getBoundingClientRect().height > 0)
      const under = bar ? bar.getBoundingClientRect().bottom : scroller.getBoundingClientRect().top
      scroller.scrollTop += el.getBoundingClientRect().top - under - 12
      el.querySelector('button')?.focus({ preventScroll: true })
    }
    setBack(null)
  }, [back, shown, !!writeRow, thread])

  const year = dk => (dk && dk.slice(0, 4) !== today.slice(0, 4) ? ` ${dk.slice(0, 4)}` : '')

  // its blooms as a wall. A need's page opens on them (people open a need to
  // get ideas for meeting it): name, blooms, then the months and the rest.
  // On an own tag, a feeling or the anchors the months come first.
  const wallFirst = type === 'need'
  const wall = blooms.length > 0 && (
    <section className={`${s.pageWall} ${wallFirst ? s.pageWallFirst : ''}`} aria-label="blooms" data-tag-blooms="">
      <KeptForToday rows={blooms} onlyToday={false} bare scroll userId={userId} canvas={state.canvas} onToggle={toggleToday} mood />
    </section>
  )

  if (writeRow) {
    return (
      <ThreadsFrame state={state} profileMenu={profileMenu} profileMenuRef={profileMenuRef}>
        <WriteBack row={writeRow} userId={userId} onClose={leaveWriting} onSaved={leaveWriting} />
      </ThreadsFrame>
    )
  }

  return (
    <ThreadsFrame state={state} profileMenu={profileMenu} profileMenuRef={profileMenuRef}>
      <div data-tag-page={`${type}:${key}`}>
        <div className={s.pageTop}>
          <BackToThreads />
          {offer.length > 0 && <button type="button" className={s.monoBtn} aria-expanded={adding} aria-controls="tag-page-add" onClick={() => setAdding(v => !v)}>+ another tag</button>}
        </div>
        {/* (51c) the roses' own page shows their mark beside its name */}
        <Headline plain size={56} className={s.pageName}>{name}{type === 'anchor' && <AnchorMark size={34} className={s.roseMark} />}</Headline>
        {extras.length > 0 && (
          <div className={s.extras} role="group" aria-label="also tagged">
            {extras.map(x => (
              <button key={`${x.type}-${x.key}`} type="button" className={s.extra} aria-label={`take off ${nameOf(x)}`} onClick={() => { setExtras(list => list.filter(y => y !== x)); setShown(AT_A_TIME) }}>
                + {nameOf(x)} <span aria-hidden="true">✕</span>
              </button>
            ))}
          </div>
        )}
        {adding && offer.length > 0 && (
          <div id="tag-page-add" className={s.addTags}>
            {offer.map(g => (
              <div key={g.type} className={s.addGroup}>
                <Label faint as="div" id={`tag-page-add-${g.type}`}>{g.label}</Label>
                <div role="group" aria-labelledby={`tag-page-add-${g.type}`}>
                  {g.list.map(x => <Chip key={x.key} small onClick={() => { setExtras(list => [...list, { type: x.type, key: x.key }]); setAdding(false); setWord(null); setShown(AT_A_TIME) }}>{x.name} {x.total}</Chip>)}
                </div>
              </div>
            ))}
          </div>
        )}
        {type === 'anchor' && loaded && <Label faint as="p" className={s.anchorsLine} data-anchors-line="">{anchorsLine(base.length, inReview)}</Label>}
        {error && <p className={s.error} role="alert">{error}</p>}
        {failed && <NeedsSignal onRetry={retry} />}

        {!loaded ? (
          <p className={s.quiet}>loading…</p>
        ) : own.length === 0 && failed ? null : own.length === 0 ? (
          <p className={s.quiet} data-nothing="">{type === 'anchor' ? 'no roses here. make a line or a bloom a rose and it shows here.' : 'nothing here now.'}</p>
        ) : (
          <>
            {wallFirst && wall}
            {entryRows.length > 0 && (
              <>
                <Months cols={cols} />
                {type !== 'mood' && (
                  <div className={s.key} data-key="">
                    {BAND_ORDER.map(b => <span key={b} className={`${s.mono} ${s.keyItem}`}><MoodMark band={b === 'none' ? null : b} className={b === 'none' ? '' : s.itemMark} />{BAND_WORD[b]} {cols.counts[b]}</span>)}
                  </div>
                )}
                {parts && (
                  <div className={s.fact} data-written="">
                    <span className={`${s.mono} ${s.factName}`}>written</span>
                    <span className={s.factValue}>{parts}</span>
                  </div>
                )}
                {again.length > 0 && (
                  <div className={s.fact} data-again="">
                    <span className={`${s.mono} ${s.factName}`} id="tag-page-again">words you used again</span>
                    <span className={s.factValue} role="group" aria-labelledby="tag-page-again">
                      {again.map(w => (
                        <button key={w.word} type="button" className={s.againBtn} aria-pressed={picked === w.word} onClick={() => { setWord(picked === w.word ? null : w.word); setShown(AT_A_TIME) }}>
                          <span className={s.again}>{w.word}</span> <span className={`${s.mono} ${s.faint}`}>{w.count}</span>
                        </button>
                      ))}
                    </span>
                  </div>
                )}
              </>
            )}

            {!wallFirst && wall}

            {entryRows.length > 0 && (
              <section aria-labelledby="tag-page-wrote" data-thread="">
                <div className={s.orderRow}>
                  <Label as="h2" id="tag-page-wrote" className={s.orderName}>{blooms.length > 0 ? 'what you wrote' : 'entries'}</Label>
                  <span role="group" aria-label="order" className={s.orderBtns}>
                    <button type="button" className={s.orderBtn} aria-pressed={order === 'start'} onClick={() => setOrder('start')}>from the start</button>
                    <button type="button" className={s.orderBtn} aria-pressed={order === 'newest'} onClick={() => setOrder('newest')}>newest</button>
                  </span>
                </div>
                {thread.length === 0 && <p className={s.quiet}>nothing here now.</p>}
                {thread.slice(0, shown).map((x, i, list) => {
                  const next = list[i + 1]
                  const text = String(x.row.entry || '').trim()
                  const dk = dayOf(x.row)
                  const meta = [`${shortDay(dk)}${year(dk)}`, type === 'mood' ? '' : x.row.mood_feeling].filter(Boolean).join(' · ')
                  const gap = next ? (order === 'newest' ? gapBack(next.row, x.row) : gapWords(x.row, next.row)) : ''
                  return (
                    <div key={x.row.id}>
                      <div className={s.threadItem} data-entry={x.row.id}>
                        <div className={s.threadMeta}><MoodMark band={x.row.mood_band} className={s.itemMark} /><span className={s.mono}>{meta}</span></div>
                        <button type="button" className={s.itemBtn} onClick={() => setOpenId(x.row.id)}>
                          <span className={`${s.itemText} ${s.itemBig}`}><Marked text={text} ranges={wordRanges(text, againWords)} className={s.again} /></span>
                        </button>
                        {x.answers.length > 0 && <Answers root={x.row} answers={x.answers} todayKey={today} className={s.answerQuiet} />}
                      </div>
                      {gap && <div className={`${s.mono} ${s.gap}`} data-gap="">{gap}</div>}
                    </div>
                  )
                })}
                {thread.length > shown && <button type="button" className={s.more} onClick={() => setShown(n => n + AT_A_TIME)}>show more</button>}
              </section>
            )}
          </>
        )}
      </div>
      {openRow && (
        <OpenCard
          row={openRow}
          editable
          mood
          userId={userId}
          canvas={state.canvas}
          onToggle={toggleToday}
          onClose={() => setOpenId(null)}
          answers={under.get(openRow.id)}
          todayKey={today}
          onAnswer={isEntry(openRow) ? () => { setOpenId(null); setWriting(openRow.id) } : undefined}
        />
      )}
    </ThreadsFrame>
  )
}
