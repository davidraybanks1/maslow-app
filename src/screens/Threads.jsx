import { cloneElement, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { allNeeds, needName } from '../lib/constants'
import { monthsOf, monthName, scrollDays, dayLabel } from '../lib/scroll'
import { loadScroll, loadCustomTags, setJournalOnToday, todayKey } from '../lib/store'
import { ANCHOR_WORD, isAnchor, pickAnchors } from '../lib/anchors'
import { withOnToday } from '../lib/todayBloom'
import { useIsDesktop } from '../lib/useIsDesktop'
import {
  isBloom, openingMode, rememberedMode, rememberMode, MODE_COLOUR, MODE_LABEL,
  TYPES, TYPE_NAME, NO_PICKS, picksLabel, tagIndex, filterRows, togglePick, isPicked, pickCount, wouldEmpty, distinctDays,
  tagsInUse, withOwnTag,
} from '../lib/threads'
import { BloomDesk, BloomMark, Chip, Headline, Label } from '../components/bloom/index.jsx'
import SignedImg from '../components/SignedImg'
import ManageTags from '../components/ManageTags'
import KeptForToday from './today/KeptForToday'
import { TagTile, TileGrid } from './threads/TagTiles'
import ReadBack from './threads/ReadBack'
import styles from './scroll/Scroll.module.css'
import t from './threads/Threads.module.css'
import todayStyles from './Today.module.css'

const SUB = 'the conversations you’ve been having with yourself.'
const PAGE = 40
const things = n => `${n} ${n === 1 ? 'thing' : 'things'}`
const blooms = n => `${n} ${n === 1 ? 'bloom' : 'blooms'}`
const anchorsLine = (n, m) => `${n} ${n === 1 ? 'anchor' : 'anchors'} · ${m} show${m === 1 ? 's' : ''} in today’s review`
const noAnchors = 'no anchors here. tag a line or a bloom an anchor and it shows here.'
// ?filter=anchors (the profile's anchors tile) opens on the anchors chip
const askedAnchors = search => new URLSearchParams(search).get('filter') === ANCHOR_WORD

/* Threads (phase 15, was the scroll): everything the person captured, in two
   modes named by a colour edge and one tab, with a link to the other: shown
   as "everything" (value 'full') and "blooms" (value 'inspo', kept so a
   remembered mode and ?mode=inspo still work).
   Full (it opens here): their moods, needs and own tags as tiles as wide as
   their word, with all-time counts. Picking is AND across the three, OR
   within one; a tile that would leave nothing fades. "show n things" folds
   the picker into the picks, and the wall below shows what carries them,
   newest first, 40 at a time. With nothing picked the wall is everything, a
   month at a time, by day, ending "that's all of {month}." Only theirs, and
   finite. Tapping a tile opens it in place (KeptOpen: its words, need,
   today, edit, delete). */
export default function Threads({ state, profileMenu, profileMenuRef }) {
  const isDesktop = useIsDesktop()
  const location = useLocation()
  const navigate = useNavigate()
  const [mode, setMode] = useState(() => openingMode(location.search, rememberedMode()))
  // ?mode=inspo (Today's "more by need →") opens blooms, also when already here
  useEffect(() => {
    const asked = new URLSearchParams(location.search).get('mode')
    if (asked === 'inspo' || asked === 'full') setMode(asked)
  }, [location.search])
  useEffect(() => { rememberMode(mode) }, [mode])
  // the anchors chip: only rows tagged an anchor, under whatever else is picked
  const [anchorsOnly, setAnchorsOnly] = useState(() => askedAnchors(location.search))
  useEffect(() => { if (askedAnchors(location.search)) setAnchorsOnly(true) }, [location.search])
  function switchMode() {
    const next = mode === 'full' ? 'inspo' : 'full'
    setMode(next); setOpenId(null)
    // the address says the mode only when asked for; switching drops it
    if (location.search) navigate('/threads', { replace: true })
  }

  const [rows, setRows] = useState([])
  const [loaded, setLoaded] = useState(false)
  const [customTags, setCustomTags] = useState([])
  const [tagsOpen, setTagsOpen] = useState(false)
  const [month, setMonth] = useState(null)
  const [picks, setPicks] = useState(NO_PICKS)
  const [folded, setFolded] = useState(false)
  const [allOpen, setAllOpen] = useState({}) // type -> its every tag shown
  const [limit, setLimit] = useState(PAGE)
  const [openId, setOpenId] = useState(null)
  const [image, setImage] = useState(null)
  const [reading, setReading] = useState(null) // { ids, label }: read it back
  const [inspoPick, setInspoPick] = useState(null) // blooms: 'today' | a need id | null
  const [bloomTag, setBloomTag] = useState(null) // blooms: one of your own tags, or null
  const [error, setError] = useState(null)
  const top = useRef(null)

  useEffect(() => {
    if (!state.userId) return
    let live = true
    loadScroll(state.userId).then(({ rows: r }) => { if (live) { setRows(r); setLoaded(true) } })
    loadCustomTags(state.userId).then(list => { if (live) setCustomTags(list.map(x => x.label)) })
    return () => { live = false }
  }, [state.userId])

  // something written, edited or deleted elsewhere lands here too
  useEffect(() => {
    const onAdded = e => { const { entry, dateKey } = e.detail || {}; if (entry) setRows(p => (p.some(x => x.id === entry.id) ? p : [{ ...entry, date_key: entry.date_key || dateKey }, ...p])) }
    const onUpdated = e => { const row = e.detail?.entry; if (row) setRows(p => p.map(x => (x.id === row.id ? { ...x, ...row } : x))) }
    const onDeleted = e => { const id = e.detail?.id; if (id) setRows(p => p.filter(x => x.id !== id)) }
    window.addEventListener('maslow:entry-added', onAdded)
    window.addEventListener('maslow:entry-updated', onUpdated)
    window.addEventListener('maslow:entry-deleted', onDeleted)
    return () => {
      window.removeEventListener('maslow:entry-added', onAdded)
      window.removeEventListener('maslow:entry-updated', onUpdated)
      window.removeEventListener('maslow:entry-deleted', onDeleted)
    }
  }, [])

  // the "on today" chip on an opened card: on or off today; its need stays
  async function toggleToday(row) {
    const next = !row.on_today
    setError(null)
    setRows(p => withOnToday(p, row.id, next))
    const { error: e } = await setJournalOnToday(row.id, next)
    if (e) {
      setRows(p => p.map(x => (x.id === row.id ? row : x)))
      setError('couldn’t change that. try again.')
      return
    }
    window.dispatchEvent(new CustomEvent('maslow:entry-updated', { detail: { entry: { ...row, on_today: next } } }))
  }

  // the anchors chip narrows everything below it, as a need chip does
  const anchorRows = useMemo(() => rows.filter(isAnchor), [rows])
  const shownRows = anchorsOnly ? anchorRows : rows
  const inReview = useMemo(() => pickAnchors(anchorRows, todayKey()).length, [anchorRows])

  const index = useMemo(() => tagIndex(shownRows, { needs: allNeeds(), customTags }), [shownRows, customTags])
  const nameOf = (type, key) => (type === 'need' ? needName(key) : key)
  const picked = pickCount(picks) > 0
  const result = useMemo(() => filterRows(shownRows, picks), [shownRows, picks])

  const months = useMemo(() => monthsOf(shownRows), [shownRows])
  const current = month && months.includes(month) ? month : months[0] || null
  const days = scrollDays(shownRows, { month: current })
  const monthCount = days.reduce((n, d) => n + d.rows.length, 0)
  const older = months[months.indexOf(current) + 1] || null
  const newer = months.indexOf(current) > 0 ? months[months.indexOf(current) - 1] : null
  const name = monthName(current)

  function pick(type, key) {
    setPicks(p => togglePick(p, type, key))
    setLimit(PAGE); setOpenId(null)
  }
  function fold() {
    setFolded(true); setOpenId(null)
    requestAnimationFrame(() => top.current?.scrollIntoView?.({ block: 'start' }))
  }
  // read it back: the result as it is now, one at a time
  function readBack(list, label) {
    setOpenId(null)
    setReading({ ids: list.map(r => r.id), label })
    window.scrollTo?.(0, 0)
  }
  function stopReading() { setReading(null) }

  function clear() { setPicks(NO_PICKS); setFolded(false); setLimit(PAGE); setOpenId(null) }

  const profileInitial = ((state.profile?.name || state.email || '?').trim()[0] || '?').toUpperCase()
  const account = (
    <button type="button" className={styles.account} onClick={() => profileMenuRef?.current?.open()} aria-label="your account and settings">
      {profileInitial}
    </button>
  )

  const other = mode === 'full' ? 'inspo' : 'full'
  const modeBar = (
    <div className={`${t.modeBar} ${isDesktop ? t.modeBarDesk : ''}`}>
      <div className={t.modeRule} style={{ background: MODE_COLOUR[mode] }} aria-hidden="true" />
      <div className={t.modeRow}>
        <span className={t.modeTab} style={{ background: MODE_COLOUR[mode] }} aria-live="polite">{MODE_LABEL[mode]}</span>
        <button type="button" className={t.modeSwitch} onClick={switchMode}>switch to {MODE_LABEL[other]}</button>
      </div>
    </div>
  )

  // a wall of things: Today's own, with nothing on the faces; a tap opens
  // one in place (one at a time, across every wall on the page)
  const wall = (list, key) => (
    <KeptForToday
      key={key}
      rows={list}
      onlyToday={false}
      bare
      scroll
      desk={isDesktop}
      userId={state.userId}
      canvas={state.canvas}
      onToggle={toggleToday}
      onImage={setImage}
      openId={openId}
      onOpenId={setOpenId}
    />
  )

  // ── full: the picker ──
  const section = type => {
    const list = index[type]
    const used = list.filter(x => x.count > 0 || isPicked(picks, type, x.key))
    const shown = allOpen[type] ? list : used
    const hidden = list.length - used.length
    return (
      <div key={type} className={t.section}>
        <Label faint as="h2" className={t.sectionHead}>{TYPE_NAME[type]}</Label>
        <TileGrid label={TYPE_NAME[type]}>
          {shown.map(x => {
            const nm = x.name || nameOf(type, x.key)
            const on = isPicked(picks, type, x.key)
            const off = wouldEmpty(shownRows, picks, type, x.key)
            return (
              <TagTile
                key={x.key}
                name={nm}
                top={x.count}
                on={on}
                off={off}
                onClick={() => pick(type, x.key)}
                label={`${nm}, ${things(x.count)}${off ? ', nothing with your other picks' : ''}`}
              />
            )
          })}
          {hidden > 0 && (
            <TagTile
              dashed
              name={allOpen[type] ? 'fewer' : `all ${list.length}`}
              top=""
              span={2}
              onClick={() => setAllOpen(a => ({ ...a, [type]: !a[type] }))}
              label={allOpen[type] ? `only the ${TYPE_NAME[type]} you’ve used` : `all ${list.length} ${TYPE_NAME[type]}`}
            />
          )}
          {type === 'tag' && <TagTile dashed name="+ new" top="" span={1} onClick={() => setTagsOpen(true)} label="add a tag of your own" />}
        </TileGrid>
      </div>
    )
  }

  const pickedTiles = (
    <div className={t.section}>
      <TileGrid label="your picks">
        {TYPES.flatMap(type => picks[type].map(key => {
          const nm = nameOf(type, key)
          const n = index[type].find(x => x.key === key)?.count || 0
          return <TagTile key={`${type}-${key}`} name={nm} top={`${type} · ${n}`} on onClick={() => pick(type, key)} label={`${nm}, ${type}, ${things(n)}: take it away`} />
        }))}
        <TagTile dashed name="add" small top="+ tag" span={1} onClick={() => setFolded(false)} label="add a tag" />
      </TileGrid>
      <div className={t.resultLine}>
        <Label faint>{things(result.length)}</Label>
        <span>
          <button type="button" className={t.link} onClick={() => setFolded(false)}>change</button>
          <Label faint aria-hidden="true"> · </Label>
          <button type="button" className={t.link} onClick={clear}>clear</button>
        </span>
      </div>
    </div>
  )

  const early = loaded && distinctDays(rows) < 7 && (
    <div className={t.card}>
      <p className={t.cardHead}>threads begin to form after about a week.</p>
      <p className={t.cardText}>as you keep things and tag them with a mood, a need or a word of your own, they gather here by tag. only what you chose.</p>
    </div>
  )

  const full = (
    <>
      {early}
      {picked && folded ? pickedTiles : TYPES.map(section)}
      {picked && !folded && (
        <div className={t.showBar}>
          <button type="button" className={t.showBtn} onClick={fold}>
            <span>show {things(result.length)}</span><span aria-hidden="true">→</span>
          </button>
        </div>
      )}
      <div ref={top} className={t.wallTop}>
        {error && <p className={styles.error} role="alert">{error}</p>}
        {!loaded ? (
          <p className={styles.quiet}>loading…</p>
        ) : shownRows.length === 0 ? (
          <p className={styles.quiet}>{anchorsOnly ? noAnchors : 'nothing here yet. what you write, and what you keep, lands here.'}</p>
        ) : picked ? (
          <>
            <div className={t.wallHead}>
              <button type="button" className={t.solid} onClick={() => readBack(result, picksLabel(picks, nameOf))}>read it back · {result.length}</button>
              <Label faint>newest first</Label>
            </div>
            {wall(result.slice(0, limit), 'picked')}
            {result.length > limit && (
              <button type="button" className={t.more} onClick={() => setLimit(n => n + PAGE)}>show more</button>
            )}
            {result.length <= limit && <p className={`${styles.endLine} ${t.end}`}>{`that’s all ${result.length}.`}</p>}
          </>
        ) : (
          <>
            {monthCount > 0 && (
              <div className={t.wallHead}>
                <button type="button" className={t.solid} onClick={() => readBack(days.flatMap(d => d.rows), name)}>read it back · {monthCount}</button>
                <Label faint>{name}, newest first</Label>
              </div>
            )}
            {days.map(d => (
              <section key={d.dateKey} className={styles.day} aria-label={dayLabel(d.dateKey)}>
                <div className={styles.dayHead}>
                  <Label faint>{dayLabel(d.dateKey)}</Label>
                  <Label faint>{things(d.rows.length)}</Label>
                </div>
                {wall(d.rows, d.dateKey)}
              </section>
            ))}
            {current && (
              <div className={styles.end}>
                <p className={styles.endLine}>that’s all of {name}.</p>
                <span className={styles.endNav}>
                  <Label faint>{things(monthCount)} · only yours</Label>
                  {newer && <button type="button" className={styles.monthBtn} onClick={() => { setMonth(newer); setOpenId(null) }}>← {monthName(newer)}</button>}
                  {older && <button type="button" className={styles.monthBtn} onClick={() => { setMonth(older); setOpenId(null) }}>{monthName(older)} →</button>}
                </span>
              </div>
            )}
          </>
        )}
      </div>
    </>
  )

  // ── blooms: everything the capture flow made, by the needs on their
  // mandala (as the old drafts page did: the canvas's needs that are set).
  // A bloom with a need is under that need whether or not it is also on
  // today; "on today" lists those on today. The tiles look the same
  // wherever they appear: no today mark on them.
  // (the mode's stored value is still 'inspo', and inspoPick its pick)
  const mandala = allNeeds().filter(n => state.canvas?.[n.id])
  const bloomRows = filterRows(shownRows.filter(isBloom))
  const onTodayRows = bloomRows.filter(r => r.on_today)
  const forNeed = id => bloomRows.filter(r => r.need_id === id)
  const byNeedRows = inspoPick === 'today' ? onTodayRows : inspoPick ? forNeed(inspoPick) : bloomRows
  // your own tags, only those on a bloom, most used first; picking one
  // narrows the wall after the need. No tags in use: no row.
  const bloomTags = tagsInUse(bloomRows)
  const tagPick = bloomTags.some(x => x.label === bloomTag) ? bloomTag : null
  const pickedRows = withOwnTag(byNeedRows, tagPick)
  const pickedName = [
    inspoPick ? (inspoPick === 'today' ? 'on today' : needName(inspoPick)) : (tagPick ? '' : anchorsOnly ? ANCHOR_WORD : 'all blooms'),
    tagPick || '',
  ].filter(Boolean).join(' · ')
  const tagRow = bloomTags.length > 0 && (
    <div className={t.section}>
      <Label faint as="h2" className={t.sectionHead} id="blooms-your-tags">your tags</Label>
      <div className={t.chipRow} role="group" aria-labelledby="blooms-your-tags">
        {bloomTags.map(x => (
          <Chip key={x.label} small on={tagPick === x.label} onClick={() => { setBloomTag(tagPick === x.label ? null : x.label); setOpenId(null) }}>{x.label}</Chip>
        ))}
      </div>
    </div>
  )
  // the needs with something first, most first; then those with nothing yet
  const needTiles = (empty = false) => mandala
    .map((n, i) => ({ n, i, c: empty ? 0 : forNeed(n.id).length }))
    .sort((a, b) => b.c - a.c || a.i - b.i)
    .map(({ n, c }) => {
    return c > 0
      ? <TagTile key={n.id} name={n.name} top={c} onClick={() => { setInspoPick(n.id); setOpenId(null) }} label={`${n.name}, ${blooms(c)}`} />
      : <TagTile key={n.id} name={n.name} top="nothing yet" dashed label={`${n.name}, nothing yet`} />
    })
  const bloomsView = !loaded ? (
    <p className={styles.quiet}>loading…</p>
  ) : anchorsOnly && bloomRows.length === 0 ? (
    <p className={styles.quiet}>{noAnchors}</p>
  ) : bloomRows.length === 0 ? (
    <>
      <div className={t.card}>
        <p className={t.cardHead}>no blooms yet.</p>
        <p className={t.cardText}>a photo, words, a quote, a link or a sound you add gathers here. give it a need and it’s under that need too. only things you chose.</p>
      </div>
      <div className={t.section}>
        <Label faint as="h2" className={t.sectionHead}>your mandala</Label>
        <TileGrid label="your mandala">{needTiles(true)}</TileGrid>
      </div>
    </>
  ) : (
    <>
      {inspoPick ? (
        <div className={t.section}>
          <TileGrid label="your pick">
            {inspoPick === 'today'
              ? <TagTile name="on today" top={`today · ${onTodayRows.length}`} on onClick={() => { setInspoPick(null); setOpenId(null) }} label={`on today, ${blooms(onTodayRows.length)}: show every need`} />
              : <TagTile name={needName(inspoPick)} top={`need · ${byNeedRows.length}`} on onClick={() => { setInspoPick(null); setOpenId(null) }} label={`${needName(inspoPick)}, ${blooms(byNeedRows.length)}: show every need`} />}
            <TagTile dashed name="another need" small top="change" span={2} onClick={() => { setInspoPick(null); setOpenId(null) }} label="another need" />
          </TileGrid>
        </div>
      ) : (
        <div className={t.section}>
          <div className={t.sectionRow}>
            <Label faint as="h2" className={t.sectionHead}>your mandala</Label>
            <Label faint>{blooms(bloomRows.length)}</Label>
          </div>
          <TileGrid label="your mandala">
            <TagTile name="on today" top={onTodayRows.length} today span={2} onClick={() => { setInspoPick('today'); setOpenId(null) }} label={`on today, ${blooms(onTodayRows.length)}`} />
            {needTiles()}
          </TileGrid>
        </div>
      )}
      {tagRow}
      <div className={t.wallTop}>
        {error && <p className={styles.error} role="alert">{error}</p>}
        <div className={t.wallHead}>
          <Label faint>{pickedName} · {blooms(pickedRows.length)}</Label>
        </div>
        {pickedRows.length ? wall(pickedRows, `blooms-${inspoPick || 'all'}-${tagPick || ''}`) : <p className={styles.quiet}>nothing here now.</p>}
      </div>
    </>
  )

  const read = reading && (
    <ReadBack ids={reading.ids} rows={rows} label={reading.label} state={state} tags={customTags} onStop={stopReading} />
  )

  // all, or only anchors: the first filter, above the rest
  const showAnchors = on => { setAnchorsOnly(on); setLimit(PAGE); setOpenId(null) }
  const anchorChips = (
    <div className={t.section}>
      <div className={t.chipRow} role="group" aria-label="show">
        <Chip small on={!anchorsOnly} onClick={() => showAnchors(false)}>all</Chip>
        <Chip small on={anchorsOnly} onClick={() => showAnchors(!anchorsOnly)} data-anchors-chip>{ANCHOR_WORD}</Chip>
      </div>
      {anchorsOnly && loaded && <Label faint as="p" className={t.anchorsLine} data-anchors-line>{anchorsLine(anchorRows.length, inReview)}</Label>}
    </div>
  )

  const body = read || (
    <>
      {anchorChips}
      {mode === 'full' ? full : bloomsView}
      <Link to="/log" className={styles.oldLink}>the old drafts page, with the calendar</Link>
    </>
  )

  return (
    <div className={`${styles.scroll} ${t.threads}`}>
      {cloneElement(profileMenu, { hideTrigger: true })}
      {isDesktop ? (
        <BloomDesk
          current="threads"
          account={account}
          head={(
            <>
              <Headline size={104} className={styles.deskHeadline}>threads</Headline>
              <p className={t.sub}>{SUB}</p>
            </>
          )}
        >
          {!reading && modeBar}
          {body}
        </BloomDesk>
      ) : (
        <div className={styles.phone}>
          <div className={styles.phoneTop}>
            <BloomMark />
            <span className={styles.phoneTopRight}>{account}</span>
          </div>
          {!reading && (
            <>
              {modeBar}
              <Headline size={56} className={styles.phoneHeadline}>threads</Headline>
              <p className={t.sub}>{SUB}</p>
            </>
          )}
          {body}
        </div>
      )}
      {tagsOpen && (
        <ManageTags
          userId={state.userId}
          onClose={list => { setTagsOpen(false); if (Array.isArray(list)) setCustomTags(list.map(x => x.label)) }}
        />
      )}
      {image && (
        <div className={todayStyles.lightboxOverlay} onClick={() => setImage(null)}>
          <button type="button" className={todayStyles.lightboxClose} onClick={() => setImage(null)} aria-label="close">×</button>
          <SignedImg src={image} alt="" className={todayStyles.lightboxImage} onClick={e => e.stopPropagation()} />
        </div>
      )}
    </div>
  )
}
