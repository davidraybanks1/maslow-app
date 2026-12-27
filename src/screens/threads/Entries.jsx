import { useLayoutEffect, useRef, useState } from 'react'
import { PALETTE, shownBg, onDark } from '../../lib/wordsStyle'
import { tileKind, tileText } from '../../lib/todayBloom'
import { shortDay, dayOf } from '../../lib/lookBack'
import MoodMark from '../../components/bloom/MoodMark'
import { Answers, ownTag } from './OldEntry'
import { BloomTile } from './ThreeBlooms'
import s from './LookBack.module.css'

/* Some text with parts of it marked: ranges are [{ start, end }] in the
   text's own characters, in order, none overlapping (lookBack.matchRanges,
   or wordRanges below). */
export function Marked({ text, ranges = [], className = '' }) {
  const src = String(text || '')
  if (!ranges.length) return src
  const out = []
  let at = 0
  ranges.forEach((r, i) => {
    if (r.start > at) out.push(src.slice(at, r.start))
    out.push(<mark key={i} className={className}>{src.slice(r.start, r.end)}</mark>)
    at = r.end
  })
  if (at < src.length) out.push(src.slice(at))
  return out
}

// Where some whole words are in a text (any case): [{ start, end }].
export function wordRanges(text, words = []) {
  const want = new Set(words.map(w => String(w).toLowerCase()))
  if (!want.size) return []
  const out = []
  for (const m of String(text || '').matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu)) {
    if (want.has(m[0].toLowerCase())) out.push({ start: m.index, end: m.index + m[0].length })
  }
  return out
}

/* One entry in a list (by day, a tag's page, search, the entries with no
   tag): its words whole, with their line breaks, then a row with its mood's
   mark, feeling, part of the day and tag, and under that what the person
   wrote back to it later. A tap on the words opens the full-screen card.
     clamp     cut at eight lines, ending in "read it all" (by day)
     ranges    parts of the words to mark (search: ink behind them; a tag's
               page: underlined), and the class for the mark
     date      the date in the row too (a list that is not by day)
     tag       its tag in the row (off on that tag's own page)
     big       18px (a tag's page); otherwise 17px */
export function EntryItem({ row, answers = [], todayKey, onOpen, clamp = false, ranges = [], markClass = s.hit, date = false, tag = true, big = false }) {
  const text = String(row.entry || '').trim()
  const ref = useRef(null)
  const [long, setLong] = useState(false)
  const [opened, setOpened] = useState(false)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !clamp || opened) return undefined
    const measure = () => setLong(el.scrollHeight > el.clientHeight + 1)
    measure()
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
    ro?.observe(el)
    return () => ro?.disconnect()
  }, [clamp, opened, text])
  const meta = [row.mood_feeling, row.slot, tag ? ownTag(row) : '', date ? shortDay(dayOf(row)) : ''].filter(Boolean).join(' · ')
  return (
    <div className={s.item} data-entry={row.id}>
      <button type="button" className={s.itemBtn} onClick={() => onOpen(row)}>
        <span ref={ref} className={`${s.itemText} ${big ? s.itemBig : ''} ${clamp && !opened ? s.clamp8 : ''}`}>
          <Marked text={text} ranges={ranges} className={markClass} />
        </span>
      </button>
      {clamp && long && !opened && <button type="button" className={s.readAll} aria-expanded="false" onClick={() => setOpened(true)}>read it all</button>}
      <div className={s.itemMeta}>
        <MoodMark band={row.mood_band} className={s.itemMark} />
        <span className={s.mono}>{meta}</span>
      </div>
      {answers.length > 0 && <Answers root={row} answers={answers} todayKey={todayKey} className={s.answerQuiet} />}
    </div>
  )
}

/* A bloom in a list, small: the tile the wall draws, in a square. */
export function SmallBloom({ row, onOpen }) {
  return <div className={s.smallBloom} data-small-bloom={row.id}><BloomTile row={row} onOpen={onOpen} shape="S" className={s.smallTile} /></div>
}

/* A bloom that search found: its words on its own colour with the matched
   word marked (the mark is the reverse on a dark one), or, for a picture, a
   link or a sound, the small tile with its words beside it. */
export function FoundBloom({ row, ranges = [], onOpen }) {
  const kind = tileKind(row)
  const text = tileText(row)
  if ((kind === 'entry' || kind === 'quote' || kind === 'note') && text) {
    const key = shownBg(kind, row.tile_bg)
    const bg = PALETTE.find(p => p.key === key)
    const dark = !!bg && onDark(key)
    return (
      <button
        type="button"
        className={`${s.foundBloom} ${dark ? s.foundDark : ''}`}
        style={bg ? { background: bg.hex } : undefined}
        onClick={() => onOpen(row)}
        data-found-bloom={row.id}
      >
        {kind === 'quote' ? '“' : ''}<Marked text={text} ranges={ranges} className={dark ? s.hitDark : s.hit} />{kind === 'quote' ? '”' : ''}
      </button>
    )
  }
  return (
    <div className={s.foundPic} data-found-bloom={row.id}>
      <SmallBloom row={row} onOpen={onOpen} />
      {text && <button type="button" className={s.itemBtn} onClick={() => onOpen(row)}><span className={s.itemText}><Marked text={text} ranges={ranges} className={s.hit} /></span></button>}
    </div>
  )
}
