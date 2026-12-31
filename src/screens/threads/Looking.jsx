import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { isAnchor, ANCHOR_WORD } from '../../lib/anchors'
import { tagOf } from '../../lib/threads'
import {
  isEntry, byDay, monthsWith, monthGrid, daysDown, monthEntries, monthTitle, weekdayOf, longDay,
  TAG_GROUPS, tagUse, mostActive, lastMonths, dayOf, threadPath, firstLine, activeLine,
} from '../../lib/lookBack'
import { Chip } from '../../components/bloom/index.jsx'
import MoodMark from '../../components/bloom/MoodMark'
import { EntryItem, SmallBloom } from './Entries'
import s from './LookBack.module.css'

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`
const LETTERS = ['m', 't', 'w', 't', 'f', 's', 's']
const DAYS_AT_A_TIME = 10
const LIST_AT_A_TIME = 20
// where the anchors are listed (a tag's page of its own kind)
export const ANCHORS_PATH = `/threads/tag/anchor/${ANCHOR_WORD}`
const FROM = { from: 'threads' }

/* Five small bars: a tag's count in each of the last five months, oldest
   first, as tall as its share of that tag's fullest month. A month with
   nothing is a faint stub. Decoration: the total beside it is the number. */
export function Bars({ months = [] }) {
  const most = Math.max(1, ...months)
  return (
    <span className={s.bars} aria-hidden="true">
      {months.map((n, i) => <i key={i} className={n ? s.bar : s.barNone} style={n ? { height: Math.max(3, Math.round((n / most) * 18)) } : undefined} />)}
    </span>
  )
}

/* By day: the month as a calendar, Monday first, a small mark under a day's
   number for each entry written on it (a day with only blooms has its number
   at full strength and no mark; an empty day is faint). The chosen day is
   inverted; it starts on the latest day with something. Under the calendar,
   that day and the days before it in the month: the date at the left, each
   entry whole, the day's blooms as small tiles. Ten days, then "show more".
     keep   the page's memory for this visit ({ month, day, days }) */
function ByDay({ rows, under, todayKey, onOpen, keep }) {
  const days = useMemo(() => byDay(rows), [rows])
  const months = useMemo(() => monthsWith(days), [days])
  const [monthState, setMonthState] = useState(keep.month || null)
  const month = months.includes(monthState) ? monthState : months[0] || null
  const inMonth = month ? daysDown(days, month) : []
  const [dayState, setDayState] = useState(keep.day || null)
  const day = inMonth.some(d => d.key === dayState) ? dayState : inMonth[0]?.key || null
  const [shown, setShownState] = useState(keep.days || DAYS_AT_A_TIME)
  const setMonth = m => { keep.month = m; keep.day = null; keep.days = DAYS_AT_A_TIME; setMonthState(m); setDayState(null); setShownState(DAYS_AT_A_TIME) }
  const setDay = d => { keep.day = d; keep.days = DAYS_AT_A_TIME; setDayState(d); setShownState(DAYS_AT_A_TIME) }
  const setShown = n => { keep.days = n; setShownState(n) }
  if (!month) return <p className={s.quiet}>nothing here yet. what you write, and what you keep, lands here.</p>

  const at = months.indexOf(month)
  const older = months[at + 1] || null
  const newer = at > 0 ? months[at - 1] : null
  const list = daysDown(days, month, day)
  // a bloom opens as one of the blooms in this list, across its days (phase 50)
  const bloomIds = list.flatMap(d => d.blooms.map(r => r.id))
  return (
    <div data-by-day="">
      <div className={s.monthRow}>
        <span className={s.monthNav}>
          <button type="button" className={s.step} onClick={() => setMonth(older)} disabled={!older} aria-label="the month before">←</button>
          <span className={s.mono} aria-live="polite" data-month={month}>{monthTitle(month, todayKey)}</span>
          <button type="button" className={s.step} onClick={() => setMonth(newer)} disabled={!newer} aria-label="the month after">→</button>
        </span>
        <span className={s.mono}>{count(monthEntries(days, month), 'entry', 'entries')}</span>
      </div>
      <div className={s.cal} role="group" aria-label={monthTitle(month, todayKey)}>
        {LETTERS.map((l, i) => <span key={`l${i}`} className={`${s.mono} ${s.calLetter}`} aria-hidden="true">{l}</span>)}
        {monthGrid(days, month).flat().map((c, i) => {
          if (!c) return <span key={`x${i}`} />
          const has = c.entries.length + c.blooms.length > 0
          if (!has) return <span key={c.key} className={`${s.calDay} ${s.calEmpty}`} aria-hidden="true"><span className={s.calNum}>{c.day}</span></span>
          const says = [longDay(c.key), c.entries.length ? count(c.entries.length, 'entry', 'entries') : null, c.blooms.length ? count(c.blooms.length, 'bloom', 'blooms') : null].filter(Boolean).join(', ')
          return (
            <button key={c.key} type="button" className={`${s.calDay} ${c.key === day ? s.calOn : ''}`} aria-pressed={c.key === day} aria-label={says} data-day={c.key} onClick={() => setDay(c.key)}>
              <span className={s.calNum}>{c.day}</span>
              <span className={s.calMarks}>{c.entries.map(r => <MoodMark key={r.id} band={r.mood_band} className={s.calMark} />)}</span>
            </button>
          )
        })}
      </div>
      <div className={s.dayList}>
        {list.slice(0, shown).map(d => (
          <section key={d.key} className={s.dayRow} aria-label={longDay(d.key)} data-day-row={d.key}>
            <div className={s.dayDate}>
              <span className={s.dayNum}>{Number(d.key.slice(8))}</span>
              <span className={s.mono}>{weekdayOf(d.key)}</span>
            </div>
            <div className={s.dayBody}>
              {d.entries.map(r => <EntryItem key={r.id} row={r} answers={under.get(r.id)} todayKey={todayKey} onOpen={onOpen} clamp />)}
              {d.blooms.length > 0 && <div className={s.smallRow}>{d.blooms.map(r => <SmallBloom key={r.id} row={r} onOpen={row => onOpen(row, bloomIds)} />)}</div>}
            </div>
          </section>
        ))}
      </div>
      {list.length > shown && <button type="button" className={s.more} onClick={() => setShown(shown + DAYS_AT_A_TIME)}>show more</button>}
    </div>
  )
}

/* By tag: three chips (your tags, feelings, needs) and a row per tag in use:
   its name, five bars for the last five months, its total. A row goes to
   that tag's page. Under "your tags", "anchors" is a row like the others
   when there are any. The last row counts the entries with no tag of any
   kind and opens them as a list, here.
     keep   { group, loose, looseShown } */
function ByTag({ rows, use, under, todayKey, onOpen, keep }) {
  const [group, setGroupState] = useState(keep.group || 'tag')
  const [loose, setLooseState] = useState(!!keep.loose)
  const [shown, setShownState] = useState(keep.looseShown || LIST_AT_A_TIME)
  const setGroup = g => { keep.group = g; setGroupState(g) }
  const setLoose = v => { keep.loose = v; setLooseState(v) }
  const setShown = n => { keep.looseShown = n; setShownState(n) }
  const anchors = useMemo(() => rows.filter(isAnchor), [rows])
  const months = lastMonths(todayKey)
  const list = [
    ...use[group],
    ...(group === 'tag' && anchors.length ? [{ type: 'anchor', key: ANCHOR_WORD, name: ANCHOR_WORD, total: anchors.length, months: months.map(mk => anchors.filter(r => (dayOf(r) || '').slice(0, 7) === mk).length) }] : []),
  ]
  const untagged = useMemo(() => (loose ? rows.filter(r => isEntry(r) && TAG_GROUPS.every(([type]) => !tagOf(r, type))).sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''))) : []), [rows, loose])
  return (
    <div data-by-tag="">
      <div className={s.groupChips} role="group" aria-label="which tags">
        {TAG_GROUPS.map(([type, name]) => <Chip key={type} small on={group === type} onClick={() => setGroup(type)}>{name}</Chip>)}
      </div>
      {list.length === 0 && <p className={s.quiet}>{group === 'tag' ? 'no tags of your own yet.' : group === 'mood' ? 'no feelings on anything yet.' : 'nothing has a need yet.'}</p>}
      <ul className={s.tagList}>
        {list.map(x => (
          <li key={`${x.type}-${x.key}`}>
            <Link to={x.type === 'anchor' ? ANCHORS_PATH : threadPath(x.type, x.key)} state={FROM} className={s.tagRow} aria-label={`${x.name}, ${x.total}`} data-tag-row={`${x.type}:${x.key}`}>
              <span className={s.tagName}>{x.name}</span>
              <Bars months={x.months} />
              <span className={`${s.mono} ${s.tagTotal}`}>{x.total}</span>
            </Link>
          </li>
        ))}
      </ul>
      {use.untagged > 0 && (
        <>
          <button type="button" className={s.looseRow} aria-expanded={loose} aria-controls="threads-no-tag" onClick={() => setLoose(!loose)}>
            <span className={s.mono}>{count(use.untagged, 'entry', 'entries')} with no tag</span>
            <span className={s.mono} aria-hidden="true">{loose ? 'close ✕' : '→'}</span>
          </button>
          {loose && (
            <div id="threads-no-tag" className={s.looseList}>
              {untagged.slice(0, shown).map(r => <EntryItem key={r.id} row={r} answers={under.get(r.id)} todayKey={todayKey} onOpen={onOpen} date tag={false} />)}
              {untagged.length > shown && <button type="button" className={s.more} onClick={() => setShown(shown + LIST_AT_A_TIME)}>show more</button>}
            </div>
          )}
        </>
      )}
    </div>
  )
}

/* Most active: up to six of the person's tags and needs, by how much has
   been filed under each lately (lookBack.mostActive). Per thread: its name,
   bars and total; the first line of its newest row, cut to one line; and
   "4 in the last 30 days, last one yesterday". A row goes to its page. */
function MostActive({ threads, todayKey }) {
  return (
    <ul className={s.tagList} data-most-active="">
      {threads.map(t => (
        <li key={`${t.type}-${t.key}`}>
          <Link to={threadPath(t.type, t.key)} state={FROM} className={s.activeRow} data-tag-row={`${t.type}:${t.key}`}>
            <span className={s.tagRowTop}>
              <span className={s.tagName}>{t.name}</span>
              <Bars months={t.months} />
              <span className={`${s.mono} ${s.tagTotal}`}>{t.total}</span>
            </span>
            <span className={s.activeLine}>{firstLine(t.newest)}</span>
            <span className={`${s.mono} ${s.activeCount}`}>{activeLine(t, todayKey)}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

/* Three ways to look (phase 43c), under an ink rule with no header: "by
   day", "by tag" and "most active". Each is a real button that opens its
   part in place, its right side turning to "close ✕"; one is open at a
   time and the others stay where they are, above and below. "most active"
   is left out when nothing qualifies.
     open, onOpenRow   which row is open ('day' | 'tag' | 'active' | null):
                       the page keeps it, so it is still open on coming back
     keep              the page's memory for this visit (see ByDay, ByTag)
     onOpen(row, ids)  open a thing's card; ids, for a bloom, is the set it is
                       one of (the blooms in the list it is in) */
export default function Looking({ rows, needs, under, todayKey, open, onOpenRow, onOpen, keep, thorns = 0 }) {
  const use = useMemo(() => tagUse(rows, { needs, todayKey }), [rows, needs, todayKey])
  const threads = useMemo(() => mostActive(rows, { needs, todayKey }), [rows, needs, todayKey])
  const entries = useMemo(() => rows.filter(isEntry).length, [rows])
  const tags = use.tag.length + use.mood.length + use.need.length
  const parts = [
    { key: 'day', name: 'by day', says: count(entries, 'entry', 'entries'), body: () => <ByDay rows={rows} under={under} todayKey={todayKey} onOpen={onOpen} keep={keep} /> },
    { key: 'tag', name: 'by tag', says: count(tags, 'tag', 'tags'), body: () => <ByTag rows={rows} use={use} under={under} todayKey={todayKey} onOpen={onOpen} keep={keep} /> },
    ...(threads.length ? [{ key: 'active', name: 'most active', says: count(threads.length, 'thread', 'threads'), body: () => <MostActive threads={threads} todayKey={todayKey} /> }] : []),
  ]
  return (
    <div className={s.looking} data-looking="">
      {parts.map(p => {
        const on = open === p.key
        return (
          <div key={p.key} className={on ? s.partOn : s.part} data-part={p.key}>
            <button type="button" className={s.partBtn} aria-expanded={on} aria-controls={`threads-${p.key}`} onClick={() => onOpenRow(on ? null : p.key)}>
              <span className={s.partName}>{p.name}</span>
              <span className={s.mono}>{on ? 'close ✕' : `${p.says} →`}</span>
            </button>
            {on && <div id={`threads-${p.key}`} className={s.partBody}>{p.body()}</div>}
          </div>
        )
      })}
      {/* (phase 52c) thorns: a page of its own, not a list in place. No row
          until there is one, and never for an account without them. */}
      {thorns > 0 && (
        <div className={s.part} data-part="thorns">
          <Link to="/threads/thorns" state={FROM} className={s.partBtn} style={{ textDecoration: 'none' }}>
            <span className={s.partName}>thorns</span>
            <span className={s.mono}>{thorns} →</span>
          </Link>
        </div>
      )}
    </div>
  )
}
