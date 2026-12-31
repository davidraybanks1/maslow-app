import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { shortDate } from '../../lib/bloom'
import GrewFrom from '../thorns/GrewFrom'
import { formatClock } from '../../lib/formatTime'
import { hasClock, firstWords } from '../../lib/dayLines'
import { needName } from '../../lib/constants'
import { PALETTE, shownBg, onDark } from '../../lib/wordsStyle'
import { tileKind, tileText, tileMarks, anchorKindWord } from '../../lib/todayBloom'
import { isBloom } from '../../lib/threads'
import { loadRewriteFor } from '../../lib/store'
import { ANCHOR_WORD } from '../../lib/anchors'
import { answerLabel, dayOf } from '../../lib/lookBack'
import { Chip, ImageWithOverlay, markedText, AnchorMark } from '../../components/bloom/index.jsx'
import { useImageRatios } from '../../lib/imageRatio'
import OverBody from '../../components/OverBody'
import SoundOpen from './SoundOpen'
import LinkView, { ReadIt } from './LinkView'
import { KeptEdit, LineActions } from './KeptOpen'
import { useSheet } from './useSheet'
import { usePageSide, useSideCard } from '../../lib/pageSide'
import styles from './OpenCard.module.css'

// The words' size by how many there are: large for a short line, smaller in
// steps so a page still fits (it scrolls past that).
export function openTypeStep(text) {
  const n = String(text || '').trim().length
  if (n <= 60) return 'xl'
  if (n <= 130) return 'l'
  if (n <= 240) return 'm'
  if (n <= 480) return 's'
  return 'xs'
}

// What does its own job on the card, so a tap on it never closes the card: a
// link, the player and the waveform, a chip, "add to this", "close ✕", and
// any field or button of the editor. A swipe does not start on one either.
const CONTROL = 'button, a, input, textarea, select, label, audio, video, [role="slider"], [role="button"], [role="radio"], [contenteditable], [tabindex]:not([tabindex="-1"])'
const TAP_MOVE = 10 // px: further than this between down and up is a drag
const TAP_MS = 500 // longer than this held is a long press
const STILL_MS = 250 // a touch this soon after the text scrolled is stopping the scroll

/* A clean tap on the card (phase 37b). The browser's click, checked against
   the touch that made it: not on a control, the finger did not travel (not
   at any point: out and back is a drag, and so is a swipe to the next one),
   it was not held, the text did not scroll under it or just before it, and
   no text is selected. A scroll the browser takes over cancels the pointer
   and sends no click at all. A click with no pointer before it (a screen
   reader's activation) counts.
     -> { handlers for the card, onBodyScroll for its scrolling body } */
function useTapToClose({ on, bodyRef, onClose }) {
  const down = useRef(null)
  const scrolledAt = useRef(0)
  const far = (e, d) => Math.hypot(e.clientX - d.x, e.clientY - d.y) > TAP_MOVE
  const handlers = {
    onPointerDown: e => { down.current = { x: e.clientX, y: e.clientY, t: Date.now(), top: bodyRef.current?.scrollTop || 0, moved: false, off: Date.now() - scrolledAt.current < STILL_MS } },
    onPointerMove: e => { const d = down.current; if (d && !d.moved && far(e, d)) d.moved = true },
    onPointerCancel: () => { if (down.current) down.current.off = true },
    onClick: e => {
      const d = down.current
      down.current = null
      if (!on || e.defaultPrevented || e.target.closest?.(CONTROL)) return
      if (d && (d.off || d.moved || far(e, d) || Date.now() - d.t > TAP_MS || (bodyRef.current?.scrollTop || 0) !== d.top)) return
      const sel = typeof window !== 'undefined' && window.getSelection?.()
      if (sel && !sel.isCollapsed && e.currentTarget.contains(sel.anchorNode)) return
      onClose()
    },
  }
  return { handlers, onBodyScroll: () => { scrolledAt.current = Date.now() } }
}

// The card's background: the tile's own colour (a line, a photo and a link
// on the ground).
function cardBg(row) {
  const kind = tileKind(row)
  if (row.kind == null || kind === 'photo' || kind === 'link') return null
  const key = shownBg(kind, row.tile_bg)
  return PALETTE.find(p => p.key === key) ? key : null
}

// The top line's words: the kind, and where this one is in its set
// ("quote · 3 of 14", "anchor · quote · 3 of 14"). short: the line would
// not fit beside "close ✕", so the kind goes before the count does.
function headWords({ row, anchor, nav, short }) {
  const word = anchorKindWord(row)
  // (nothing when it is the only one)
  const count = nav && nav.total > 1 ? `${nav.at + 1} of ${nav.total}` : ''
  return [anchor ? ANCHOR_WORD.replace(/s$/, '') : '', short && count ? '' : word, count].filter(Boolean).join(' · ')
}
// (measured: the label is one line, and takes the room there is)
function useShortHead(ref, full) {
  const [short, setShort] = useState(false)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || short) return
    if (el.scrollWidth > el.clientWidth + 1) setShort(true)
  }, [full, short])
  return short
}

/* Anything on a wall, opened (phase 37): full screen over the app and its
   bottom bar (drawn into <body>, phase 32b), on the tile's own colour. One
   card for an anchor and for an ordinary bloom or tagged line. On top, what
   it is and "close ✕"; the thing itself large (words and quotes with the
   person's marks, a photo whole with its words, a link (LinkView: the words
   kept from it, its title and site, and "read it" above the foot, always in
   view), a sound's waveform and player, a line whole); at the foot one or two mono
   lines. A tap anywhere on it but a control closes it (useTapToClose; not
   while the editor is open); so do "close ✕" (which stays for a
   keyboard and a screen reader), Escape and a swipe down on the top: all
   call onClose. Focus moves to the card's top on open and back to what
   opened it on close.
     row       the row (any kind; a line too)
     onClose   () => void
   An anchor (Today's day set):
     anchor    it is one: "anchor · quote" on top, and at the foot its kind,
               date and need, and "counts as read when you move on or close"
               while it is unread this visit. Leaving it is what counts as
               read, however it was left: Today marks it then (the wall's
               set, lib/openSet, and useAnchors).
     read      read this visit already (useAnchors' visitRead)
   A bloom or a tagged line (KeptForToday, a need's page):
     the kind on top; at the foot its date, time, need and tag,
     and its own "in my words" line when it has one.
     asLine    a written line tagged on today: under the meta, what a line
               can do (LineActions: "on today", the anchors chip, "add to
               this"), the same with edit mode on or off.
     editable  the wall's edit mode is on (or the wall has none): the foot
               also carries the bloom's "on today" chip and "edit", which
               turns the card into the scroll's own editor (KeptEdit), on the
               ground. Escape cancels the edit first, then closes.
     id        the element id for the card
     userId, canvas, onToggle  for the editor and the chips
   Threads (phase 43):
     answers   what the person wrote back to this later (rows that continue
               it, oldest first): each shows under it, a rule at its left,
               "you, 119 days later · dec 26" ("you, today" for today's)
     todayKey  today, for that
     onAnswer  "what do you see now?" in the foot: the screen opens its
               writing view for this entry
     mood      the editor offers its mood too (the twelve feelings, or none)
   One of a set (phase 50; OpenCards below gives these):
     nav       { at, total, go(dir), moved }: where it is in its set, for
               the top line ("quote · 3 of 14") and the two buttons,
               "previous bloom" and "next bloom" (on a phone they show only
               to a keyboard's focus; a screen reader always finds them);
               moved is how this one came to be shown
     swipe     the sideways swipe's own handlers, on a phone
     from      { moved, gone(id) }: the set, for a line on a desktop */
/* On a desktop (phase 49c) what is opened shows on the right side, over the
   page for words, and the sidebar stays as it is:
   - a written line (an entry) opens there with room to write under it; that
     is App's own (lib/pageSide: openPane), so this card only hands it over
     and closes. From Threads, a tag's page, search and a day it is written
     back to (as WriteBack); a line on the wall is added to (as "add to
     this"). A line that is one of a set (Today's wall) stays the set's: the
     pane is told so, and tells the set when it goes.
   - a bloom, and an anchor, is this card, drawn on the right in its own
     colour (styles.side): "back to your page ✕" and Escape close it; a
     click on it does not. */
export default function OpenCard(props) {
  const side = usePageSide()
  const { row, anchor = false, asLine = false, answers = null, onClose, from = null } = props
  const toPane = !!side && !!row && row.kind == null && !anchor
  const rowId = row?.id
  useEffect(() => {
    if (!toPane) return
    const spec = { kind: 'entry', mode: asLine ? 'adds' : 'answer', row, answers: answers || [] }
    if (from) {
      // (reached with an arrow, its field does not take the cursor, so the
      // arrows keep working)
      side.openPane({ ...spec, inSet: true, quiet: !!from.moved, onGone: () => from.gone(row.id) })
      return
    }
    side.openPane(spec)
    onClose?.()
  }, [toPane, rowId])
  if (toPane) return null
  return <Card {...props} side={side} />
}

function Card({ row, onClose, side = null, desk = false, anchor = false, read = false, editable: mayEdit = false, asLine = false, userId, canvas, onToggle, id, answers = null, todayKey = null, onAnswer = null, mood = false, nav = null, swipe = null }) {
  const editable = mayEdit && !anchor && !asLine // the bloom editor is never a line's
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false) // a link's "+ words from it" field is open
  const editingRef = useRef(false)
  editingRef.current = editing || adding
  // (on a desktop's right side it is the one thing open there: App knows)
  useSideCard(side ? row.id : null, onClose)
  // (while the editor is open it cancels itself first, as in place. Reached
  // with an arrow key while the focus is somewhere in the sidebar, the card
  // leaves the focus where it is.)
  const { headRef, drag, pull } = useSheet({
    onClose,
    onEscape: () => { if (!editingRef.current) onClose() },
    desk: desk || !!side,
    giveBack: !side,
    take: () => !(side && nav?.moved === 'key' && document.activeElement && document.activeElement !== document.body),
  })
  const editRef = useRef(null)
  const was = useRef(false)
  // edit mode turned off while the editor is open: back to the card as saved
  useEffect(() => { if (!editable) setEditing(false) }, [editable])
  // back from the editor: focus on "edit" again
  useEffect(() => {
    if (was.current && !editing && editable) editRef.current?.focus({ preventScroll: true })
    was.current = editing
  }, [editing, editable])
  // the person's own line from a rewrite that pinned this (never an anchor's)
  const [mine, setMine] = useState(null)
  useEffect(() => {
    if (anchor || !userId) return undefined
    let live = true
    loadRewriteFor(userId, row.id).then(r => { if (live) setMine(r?.one_line || null) })
    return () => { live = false }
  }, [anchor, userId, row.id])
  // reached with one of the two buttons: the focus is on that button again
  // (on the other one at an end), so it can be pressed again
  const prevRef = useRef(null)
  const nextRef = useRef(null)
  useEffect(() => {
    const how = nav?.moved
    if (how !== 'prev' && how !== 'next') return
    const order = how === 'next' ? [nextRef, prevRef] : [prevRef, nextRef]
    order.map(r => r.current).find(el => el && !el.disabled)?.focus({ preventScroll: true })
  }, [])

  const kind = tileKind(row)
  const short = useShortHead(headRef, headWords({ row, anchor, nav }))
  // a photo at its own proportions (a square until they are known)
  const ratios = useImageRatios(kind === 'photo' ? [row] : [])
  const mayAnswer = !anchor && !!onAnswer
  // a tap closes it wherever the editor is not open (40b). A card that only
  // shows its foot band (the meta line, the "on today" chip, "edit") is not
  // in the middle of a change; the chip and "edit" are controls and keep
  // their own taps. Once the editor is showing, a stray touch must not lose
  // what is being changed: only "close ✕" and its own save or cancel leave.
  const bodyRef = useRef(null)
  // (nor while a link's "+ words from it" field is open: what is typed there
  // is not lost to a stray tap)
  const busy = editing || adding
  const tap = useTapToClose({ on: !busy && !side, bodyRef, onClose })
  // (nor does a swipe start then: no words are lost to one)
  const handlers = {
    ...tap.handlers,
    onPointerDown: e => { tap.handlers.onPointerDown(e); if (!busy) swipe?.down(e) },
  }
  // from the top line a drag down pulls the card to close; one that turns
  // out to be sideways is the swipe's, and the pull lets go
  const top = busy ? {} : {
    ...pull,
    onPointerMove: e => { if (swipe?.sideways()) pull.onPointerCancel(e); else pull.onPointerMove(e) },
  }
  return (
    <Face
      row={row} side={side} anchor={anchor} read={read} editable={editable} asLine={asLine} userId={userId} canvas={canvas} onToggle={onToggle}
      id={id} answers={answers} todayKey={todayKey} onAnswer={mayAnswer ? onAnswer : null} mood={mood} nav={nav} short={short}
      editing={editing} setEditing={setEditing} busy={busy} setAdding={setAdding} mine={mine} ratios={ratios} drag={drag}
      headRef={headRef} bodyRef={bodyRef} editRef={editRef} prevRef={prevRef} nextRef={nextRef}
      handlers={handlers} top={top} onBodyScroll={tap.onBodyScroll} onClose={onClose}
    />
  )
}

/* The one beside it while a swipe is under way (phase 50): whole and in its
   own colour, and nothing more than a picture of itself. It is inert, plays
   and loads no sound, asks for no "in my words" line, takes no focus and no
   key. When the swipe lands it is taken away and the card itself is drawn
   in its place, at its own top. */
function Beside({ place, row, anchor = false, read = false, editable: mayEdit = false, asLine = false, userId, canvas, onToggle, answers = null, todayKey = null, onAnswer = null, mood = false, nav = null }) {
  const editable = mayEdit && !anchor && !asLine
  const headRef = useRef(null)
  const short = useShortHead(headRef, headWords({ row, anchor, nav }))
  const ratios = useImageRatios(tileKind(row) === 'photo' ? [row] : [])
  return (
    <Face
      beside={place}
      row={row} side={null} anchor={anchor} read={read} editable={editable} asLine={asLine} userId={userId} canvas={canvas} onToggle={onToggle}
      answers={answers} todayKey={todayKey} onAnswer={!anchor && onAnswer ? onAnswer : null} mood={mood} nav={nav} short={short}
      editing={false} busy={false} mine={null} ratios={ratios} drag={0}
      headRef={headRef}
    />
  )
}

const nothing = () => {}

// The card as it is drawn: for the one that is open (Card) and, while a
// swipe is under way, for the one beside it (Beside).
function Face({ beside = 0, row, side, anchor, read, editable, asLine, userId, canvas, onToggle, id, answers, todayKey, onAnswer, mood, nav, short, editing, setEditing = nothing, busy, setAdding, mine, ratios, drag, headRef, bodyRef, editRef, prevRef, nextRef, handlers = {}, top = {}, onBodyScroll, onClose = nothing }) {
  const kind = tileKind(row)
  const word = anchorKindWord(row)
  const bg = editing ? null : cardBg(row)
  const dark = bg && onDark(bg)
  const isLine = row.kind == null
  const text = isLine ? (row.entry || '').trim() : tileText(row)
  const date = shortDate(row.date_key || row.created_at)
  // the top label is the kind alone: the date is in the foot, once (40b)
  const head = headWords({ row, anchor, nav, short })
  // (a rose's foot: its date and need; its kind is on the top line)
  const foot = anchor
    ? [date, row.need_id ? needName(row.need_id) : ''].filter(Boolean).join(' · ')
    : [date, row.created_at && hasClock(row) ? formatClock(row.created_at) : '', row.need_id ? needName(row.need_id) : '', row.custom || ''].filter(Boolean).join(' · ')
  const style = {
    // (--rose-surface: what a drawn rose on this card is filled with, its colour)
    ...(bg ? { background: PALETTE.find(p => p.key === bg).hex, '--rose-surface': PALETTE.find(p => p.key === bg).hex } : {}),
    ...(drag ? { transform: `translateY(${drag}px)` } : {}),
    // (beside: a whole card's width to the left or the right, until the
    // swipe places it)
    ...(beside ? { transform: `translateX(${beside * 100}%)` } : {}),
  }
  const words = (kind === 'entry' || kind === 'quote' || isLine) && text
  const own = (row.entry || '').trim()
  const tools = !anchor && (asLine || editable || !!onAnswer)
  // one that was moved to is simply there: only a card opened from its tile rises
  const still = !!beside || !!nav?.moved
  // (into <body>: inside the page's scroll container the bottom bar paints
  // over it on an iPhone; see OverBody. On a desktop: the right side.)
  return (
    <OverBody side={side ? 'page' : undefined}>
    <div
      className={`${styles.card} ${dark ? styles.dark : ''} ${editing ? styles.editing : side ? '' : styles.taps} ${side ? styles.side : ''} ${still ? styles.still : ''}`}
      {...handlers}
      style={style}
      id={beside ? undefined : id}
      {...(beside
        ? { 'data-open-beside': beside, 'aria-hidden': 'true', inert: '' }
        : { role: 'dialog', 'aria-modal': side ? 'false' : 'true', 'aria-labelledby': 'open-card-head', 'data-open-card': row.id })}
      data-anchor-open={anchor && !beside ? row.id : undefined}
      data-open-line={asLine ? '' : undefined}
      data-editing={busy ? '' : undefined}
    >
      <div className={styles.top} {...top}>
        <span ref={headRef} tabIndex={-1} id={beside ? undefined : 'open-card-head'} className={`${styles.label} ${styles.head} ${nav?.moved === 'key' ? styles.headQuiet : ''}`} data-card-head="">{head}</span>
        {nav && nav.total > 1 && !editing && (
          <>
            <button ref={prevRef} type="button" className={`${styles.step} ${styles.stepFirst}`} onClick={() => nav.go(-1)} disabled={nav.at <= 0} aria-label="previous bloom" data-step="prev">←</button>
            <button ref={nextRef} type="button" className={styles.step} onClick={() => nav.go(1)} disabled={nav.at >= nav.total - 1} aria-label="next bloom" data-step="next">→</button>
          </>
        )}
        <button type="button" className={styles.close} onClick={onClose}>{side ? 'back to your page ✕' : 'close ✕'}</button>
      </div>
      {editing ? (
        <div className={styles.body}>
          <KeptEdit row={row} canvas={canvas} userId={userId} onDone={() => setEditing(false)} withMood={mood} />
        </div>
      ) : (
        <>
          <div ref={bodyRef} className={styles.body} onScroll={onBodyScroll} data-card-body="">
            {kind === 'entry' && !isLine && row.quoted_text && <blockquote className={styles.quoted}>{row.quoted_text}</blockquote>}
            {words && (
              <p className={`${styles.words} ${styles[`type_${openTypeStep(text)}`]}`}>
                {kind === 'quote' ? <>“{markedText(text, tileMarks(row))}”</> : isLine ? text : markedText(text, tileMarks(row))}
              </p>
            )}
            {kind === 'quote' && own && row.quoted_text && row.quoted_text !== own && <blockquote className={styles.quoted}>{row.quoted_text}</blockquote>}
            {kind === 'quote' && row.link_title && <p className={styles.source}>{row.link_title}</p>}
            {kind === 'photo' && row.image_url && (
              <figure className={styles.photo}>
                <div className={styles.photoBox} style={{ aspectRatio: String(ratios[row.id] || 1) }}>
                  <ImageWithOverlay src={row.image_url} overlay={row.overlay || undefined} fit="contain" alt={own || 'photo'} />
                </div>
                {own && <figcaption className={styles.caption}>{own}</figcaption>}
              </figure>
            )}
            {kind === 'link' && <LinkView row={row} canAdd={editable} onAdding={setAdding} />}
            {kind === 'sound' && (
              <div className={styles.sound}>
                {own && <p className={`${styles.words} ${styles.type_m}`}>{own}</p>}
                <SoundOpen row={row} still={!!beside} />
              </div>
            )}
            {!anchor && (answers || []).map(a => (
              <div key={a.id} className={styles.answer} data-answer={a.id}>
                <span className={styles.label}>{todayKey && dayOf(a) === todayKey ? 'you, today' : answerLabel(row, a)}</span>
                <p className={styles.answerText}>{a.entry}</p>
              </div>
            ))}
            {mine && (
              <div className={styles.mine}>
                <span className={styles.label}>in my words</span>
                <p className={styles.mineLine}>{mine}</p>
              </div>
            )}
          </div>
          {/* under the scrolling words, so it is in view however long they are */}
          {kind === 'link' && <ReadIt row={row} className={`${styles.read} ${tools ? styles.readTools : ''}`} />}
          {/* a rose: its foot is the card's own colour, with no line above it
              (the red foot is the wall's, not this one's): its date and need
              at the left, the note under them while it is unread, and the
              drawn rose at the right, a line in the colour of the card's
              words, filled with the card's colour. No taller than any foot. */}
          {anchor && (
            <div className={`${styles.foot} ${styles.footRose}`} data-rose-open-foot="">
              <span className={styles.footWords}>
                <span className={styles.label}>{foot}</span>
                {!read && <span className={styles.label} data-read-note="">counts as read when you move on or close</span>}
                {/* (phase 52c) one a fairer thought was kept as: only in the
                    card that is open, and only where thorns are on */}
                {beside === 0 && <GrewFrom roseId={row.id} className={styles.label} />}
              </span>
              <AnchorMark size={28} className={styles.footMark} />
            </div>
          )}
          {!anchor && <div className={`${styles.foot} ${tools ? styles.footTools : ''}`}>
            <span className={styles.label}>{foot}</span>
            {asLine && <LineActions row={row} userId={userId} onToggle={onToggle} />}
            {onAnswer && <button type="button" className={styles.see} onClick={onAnswer}>what do you see now?</button>}
            {editable && (
              <div className={styles.tools}>
                {isBloom(row) && onToggle ? (
                  <div className={styles.chips} role="group" aria-label="today">
                    {/* on: it takes it off today; off: it puts it on. Only
                        on_today changes; its need stays as it is */}
                    <Chip small on={!!row.on_today} onClick={() => onToggle(row)} aria-label={row.on_today ? 'take off today' : 'put on today'}>
                      on today
                    </Chip>
                  </div>
                ) : <span />}
                <button ref={editRef} type="button" className={styles.edit} onClick={() => setEditing(true)}>edit</button>
              </div>
            )}
          </div>}
        </>
      )}
    </div>
    </OverBody>
  )
}

// ── a set ──

const SLIDE_MS = 220
const EASE = 'cubic-bezier(.22, .8, .3, 1)' // ease-out
const LOCK = 10 // px: the drag is one thing or the other after this
const EDGE = 20 // px at the left: Safari's own back swipe
const GIVE = 0.25 // at the first and the last it gives this much of the drag
const FLICK = 0.45 // px a millisecond: this fast is a flick, however short
const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/* The sideways swipe between the cards of a set, on a phone.
   The card follows the finger, and the next one comes in beside it. Let go
   past a quarter of the width, or with a quick flick, and it goes;
   otherwise it settles back. Left for the next, right for the one before;
   at the first and the last it gives a little and comes back. With reduced
   motion nothing slides: the next one is simply there.
   It locks to one direction after about 10px: more sideways than down is a
   swipe, anything else is the words scrolling or the top line's pull. It
   never closes the card. It does not start on a control or the waveform,
   with text selected, or in the first 20px at the left edge.
   A swipe that starts before the one before it has settled is not lost and
   never skips one: the slide under way lands at once, and the new swipe
   starts on the card it brought.
     -> { beside (the neighbours are drawn), handlers: { down, sideways } } */
function useSwipe({ on, set }) {
  const [beside, setBeside] = useState(false)
  const g = useRef(null) // the drag: { id, x, y, lock, dx, px, pt, v }
  const run = useRef(null) // the slide under way: { dir, timer }
  const live = useRef(null)
  live.current = { on, set }
  const off = useRef(null) // takes the window's listeners away

  const els = () => [
    [document.querySelector('[data-open-card]'), 0],
    [document.querySelector('[data-open-beside="-1"]'), -1],
    [document.querySelector('[data-open-beside="1"]'), 1],
  ].filter(([el]) => el)
  const place = (dx, ms) => {
    const all = els()
    const w = all[0]?.[0].offsetWidth || window.innerWidth
    for (const [el, at] of all) {
      el.style.transition = ms ? `transform ${ms}ms ${EASE}` : 'none'
      el.style.transform = `translateX(${Math.round(dx + at * w)}px)`
    }
  }
  const tidy = () => {
    const el = document.querySelector('[data-open-card]')
    if (el) { el.style.transition = ''; el.style.transform = ''; el.style.userSelect = '' }
  }
  // the slide lands: the one it brought is the one shown
  const land = () => {
    const r = run.current
    if (!r) return
    clearTimeout(r.timer)
    run.current = null
    tidy()
    flushSync(() => {
      if (r.dir) live.current.set.move(r.dir, 'swipe')
      setBeside(false)
    })
  }
  const end = () => { off.current?.(); off.current = null; g.current = null }
  const letGo = cancelled => {
    const s = g.current
    end()
    if (!s || s.lock !== 'x') return
    const { set } = live.current
    const el = document.querySelector('[data-open-card]')
    const w = el?.offsetWidth || window.innerWidth
    const dir = s.raw < 0 ? 1 : -1
    const can = dir > 0 ? set.nextId : set.prevId
    const flick = Math.abs(s.v) > FLICK && Math.sign(s.v) === Math.sign(s.raw) && Math.abs(s.raw) > LOCK * 2
    const go = !cancelled && !!can && (Math.abs(s.raw) > w / 4 || flick)
    if (reducedMotion()) { run.current = { dir: go ? dir : 0, timer: setTimeout(land, 0) }; return }
    place(go ? -dir * w : 0, SLIDE_MS)
    run.current = { dir: go ? dir : 0, timer: setTimeout(land, SLIDE_MS + 20) }
  }
  const onMove = e => {
    const s = g.current
    if (!s || e.pointerId !== s.id) return
    const dx = e.clientX - s.x
    const dy = e.clientY - s.y
    if (!s.lock) {
      if (Math.hypot(dx, dy) < LOCK) return
      s.lock = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
      if (s.lock === 'y') { end(); return }
      // (a mouse would select the words it is dragged over)
      try { window.getSelection?.()?.removeAllRanges() } catch { /* none */ }
      const el = document.querySelector('[data-open-card]')
      if (el) el.style.userSelect = 'none'
      if (!reducedMotion()) flushSync(() => setBeside(true))
    }
    const now = e.timeStamp || Date.now()
    if (now > s.pt) { s.v = 0.6 * ((e.clientX - s.px) / (now - s.pt)) + 0.4 * s.v; s.px = e.clientX; s.pt = now }
    const { set } = live.current
    s.raw = dx
    s.dx = (dx < 0 ? set.nextId : set.prevId) ? dx : dx * GIVE
    if (!reducedMotion()) place(s.dx, 0)
  }
  const onUp = e => { if (g.current && e.pointerId === g.current.id) letGo(false) }
  const onCancel = e => { if (g.current && e.pointerId === g.current.id) letGo(true) }

  const down = e => {
    if (!live.current.on) return
    // a slide still under way lands now, so this swipe is the next one's
    land()
    if (g.current) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (e.clientX < EDGE) return
    if (e.target.closest?.(CONTROL)) return
    const sel = window.getSelection?.()
    if (sel && !sel.isCollapsed) return
    g.current = { id: e.pointerId, x: e.clientX, y: e.clientY, lock: null, dx: 0, raw: 0, px: e.clientX, pt: e.timeStamp || Date.now(), v: 0 }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    off.current = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
    }
  }
  // the neighbours are placed by the drag as soon as they are drawn
  useLayoutEffect(() => { if (beside && g.current?.lock === 'x') place(g.current.dx, 0) }, [beside])
  // the card went (closed, or the window became a desktop's): nothing is left over
  useEffect(() => () => { end(); if (run.current) { clearTimeout(run.current.timer); run.current = null } }, [])
  useEffect(() => {
    if (on) return
    end()
    if (run.current) { clearTimeout(run.current.timer); run.current = null }
    tidy()
    setBeside(false)
  }, [on])
  return { beside: beside && on, handlers: { down, sideways: () => g.current?.lock === 'x' } }
}

// What a move says to a screen reader, once: the kind, the place and the
// first words.
function moveWords(row, anchor, at, total) {
  const kind = [anchor ? ANCHOR_WORD.replace(/s$/, '') : '', anchorKindWord(row)].filter(Boolean).join(', ')
  const text = row.kind == null ? row.entry : tileText(row) || row.entry
  return [kind, `${at + 1} of ${total}`, firstWords(text, 8)].filter(Boolean).join(', ')
}

/* The card that is open, as one of the set it was opened from (phase 50;
   lib/openSet). On a phone a swipe goes to the next and the one before,
   and at most three cards are drawn: this one, and its two neighbours
   while a swipe is under way. On a desktop the arrow keys and the two
   buttons in the top line do it, and the next one replaces this one at
   once. A move is said once, politely.
     set    useOpenSet's
     card   (row, id) => the props for that row's OpenCard (anchor, read,
            editable, asLine, …), or null to draw nothing for it */
export function OpenCards({ set, card }) {
  const side = usePageSide()
  const many = set.total > 1
  const swipe = useSwipe({ on: !side && !!set.id && many, set })
  const row = set.row
  const prev = set.prevId ? set.rowOf(set.prevId) : null
  const next = set.nextId ? set.rowOf(set.nextId) : null
  // a neighbour's photo is loaded ahead
  useImageRatios([prev, next].filter(r => r && tileKind(r) === 'photo'))
  const props = row ? card(row, set.id) : null
  const [said, setSaid] = useState('')
  useEffect(() => {
    if (!row || !set.moved || !props) return
    setSaid(moveWords(row, !!props.anchor, set.at, set.total))
  }, [set.n])
  if (!row || !props) return null
  const nav = { at: set.at, total: set.total, go: dir => set.move(dir, dir > 0 ? 'next' : 'prev'), moved: set.moved }
  const beside = (r, id, place) => {
    const p = r && card(r, id)
    return p ? <Beside key={id} place={place} {...p} row={r} nav={{ at: set.at + place, total: set.total, go: () => {}, moved: 'swipe' }} /> : null
  }
  return (
    <>
      <OpenCard
        key={set.id}
        {...props}
        row={row}
        onClose={set.close}
        nav={nav}
        swipe={!side && many ? swipe.handlers : null}
        from={set.alone ? null : { moved: set.moved, gone: set.gone }}
      />
      {swipe.beside && beside(prev, set.prevId, -1)}
      {swipe.beside && beside(next, set.nextId, 1)}
      <OverBody side={side ? 'page' : undefined}>
        {/* (under the cards while one slides: a touch that lands beside the
            card is the next swipe's, never the screen's underneath) */}
        {swipe.beside && <div className={styles.shield} onPointerDown={swipe.handlers.down} data-swipe-shield="" />}
        <p className={styles.said} aria-live="polite" data-open-said="">{said}</p>
      </OverBody>
    </>
  )
}
