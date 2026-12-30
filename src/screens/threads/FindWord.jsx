import { useMemo, useState } from 'react'
import { isBloom } from '../../lib/threads'
import { tileText } from '../../lib/todayBloom'
import { searchRows, foundLine, matchRanges, dayOf, shortDay } from '../../lib/lookBack'
import { useEscapeLayer } from '../../lib/escape'
import { EntryItem, FoundBloom } from './Entries'
import s from './LookBack.module.css'

const AT_A_TIME = 20

/* "find a word" (phase 43c): the field. The page moves it to just under the
   top bar when it is focused and shows what it finds in place of everything
   else, so the keyboard never covers the results. The ✕ and Escape clear it
   and put the page back. What is typed stays in this field: it is never
   sent, logged or put in the address (the search is lookBack.searchRows,
   over the rows already on the device).
     active   the page is showing results
     onStart  the field was focused or typed in
     onClear  ✕ or Escape */
export function FindField({ value, onChange, active, onStart, onClear, inputRef, desk = false }) {
  useEscapeLayer(onClear, active)
  return (
    <div className={`${s.find} ${active ? s.findOn : ''} ${desk ? s.findDesk : ''}`} role="search" data-find="">
      <input
        ref={inputRef}
        className={s.findInput}
        type="text"
        inputMode="search"
        enterKeyHint="search"
        aria-label="find a word"
        placeholder="find a word"
        autoCapitalize="none"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
        value={value}
        onFocus={onStart}
        onChange={e => { onStart(); onChange(e.target.value) }}
      />
      {active && <button type="button" className={s.findClear} onClick={onClear} aria-label="clear the search">✕</button>}
    </div>
  )
}

/* What the search found: "9 entries, 1 bloom", newest first, the matched
   word marked with ink behind it (the reverse on a dark bloom). Twenty, then
   "show more". Nothing typed: nothing shown. Nothing found: it says so, in
   the person's own word. */
export function FindResults({ rows, query, needName, under, todayKey, onOpen }) {
  const found = useMemo(() => searchRows(rows, query, { needName }), [rows, query, needName])
  const [shown, setShown] = useState({ query, n: AT_A_TIME })
  const n = shown.query === query ? shown.n : AT_A_TIME
  const asked = query.trim()
  if (!asked) return null
  if (!found.length) return <p className={s.quiet} role="status" data-find-none="">nothing with “{asked}”.</p>
  // a bloom opens as one of the blooms found (phase 50)
  const bloomIds = found.filter(isBloom).map(r => r.id)
  return (
    <div data-find-results="">
      <div className={s.foundHead}>
        <span className={s.mono} role="status">{foundLine(found)}</span>
        <span className={`${s.mono} ${s.faint}`}>newest first</span>
      </div>
      {found.slice(0, n).map(r => {
        const dk = dayOf(r) || ''
        const bloom = isBloom(r)
        return (
          <div key={r.id} className={s.foundRow} data-found={r.id}>
            <div className={s.dayDate}>
              {bloom
                ? <span className={s.mono}>a bloom</span>
                : <><span className={s.dayNum}>{Number(dk.slice(8)) || ''}</span><span className={s.mono}>{shortDay(dk).split(' ')[0]}{dk.slice(0, 4) !== String(todayKey).slice(0, 4) ? ` ${dk.slice(0, 4)}` : ''}</span></>}
            </div>
            <div className={s.dayBody}>
              {bloom
                ? <FoundBloom row={r} ranges={matchRanges(tileText(r), query)} onOpen={row => onOpen(row, bloomIds)} />
                : <EntryItem row={r} answers={under.get(r.id)} todayKey={todayKey} onOpen={onOpen} ranges={matchRanges(String(r.entry || '').trim(), query)} />}
            </div>
          </div>
        )
      })}
      {found.length > n && <button type="button" className={s.more} onClick={() => setShown({ query, n: n + AT_A_TIME })}>show more</button>}
    </div>
  )
}
