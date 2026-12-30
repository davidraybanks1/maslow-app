import { useEffect, useRef, useState } from 'react'
import { shortDate } from '../../lib/bloom'
import { formatClock } from '../../lib/formatTime'
import { hasClock } from '../../lib/dayLines'
import { needName } from '../../lib/constants'
import { PALETTE, shownBg, onDark } from '../../lib/wordsStyle'
import { tileKind, tileText, tileMarks, anchorKindWord } from '../../lib/todayBloom'
import { isBloom } from '../../lib/threads'
import { loadRewriteFor } from '../../lib/store'
import { ANCHOR_WORD } from '../../lib/anchors'
import { answerLabel, dayOf } from '../../lib/lookBack'
import { Chip, ImageWithOverlay, markedText } from '../../components/bloom/index.jsx'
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
// any field or button of the editor.
const CONTROL = 'button, a, input, textarea, select, label, audio, video, [role="slider"], [role="button"], [role="radio"], [contenteditable], [tabindex]:not([tabindex="-1"])'
const TAP_MOVE = 10 // px: further than this between down and up is a drag
const TAP_MS = 500 // longer than this held is a long press
const STILL_MS = 250 // a touch this soon after the text scrolled is stopping the scroll

/* A clean tap on the card (phase 37b). The browser's click, checked against
   the touch that made it: not on a control, the finger did not travel (not
   at any point: out and back is a drag), it was not held, the text did not
   scroll under it or just before it, and no text is selected. A scroll the
   browser takes over cancels the pointer and sends no click at all. A click
   with no pointer before it (a screen reader's activation) counts.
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
               date and need, and "tap to close, and it counts as read"
               while it is unread this visit. Closing is what counts as
               read, however it closed: Today marks it when the card goes
               (useAnchors).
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
     mood      the editor offers its mood too (the twelve feelings, or none) */
/* On a desktop (phase 49c) what is opened shows on the right side, over the
   page for words, and the sidebar stays as it is:
   - a written line (an entry) opens there with room to write under it; that
     is App's own (lib/pageSide: openPane), so this card only hands it over
     and closes. From Threads, a tag's page, search and a day it is written
     back to (as WriteBack); a line on the wall is added to (as "add to
     this").
   - a bloom, and an anchor, is this card, drawn on the right in its own
     colour (styles.side): "back to your page ✕" and Escape close it; a
     click on it does not. */
export default function OpenCard(props) {
  const side = usePageSide()
  const { row, anchor = false, asLine = false, answers = null, onClose } = props
  const toPane = !!side && !!row && row.kind == null && !anchor
  const rowId = row?.id
  useEffect(() => {
    if (!toPane) return
    side.openPane({ kind: 'entry', mode: asLine ? 'adds' : 'answer', row, answers: answers || [] })
    onClose?.()
  }, [toPane, rowId])
  if (toPane) return null
  return <Card {...props} side={side} />
}

function Card({ row, onClose, side = null, desk = false, anchor = false, read = false, editable: mayEdit = false, asLine = false, userId, canvas, onToggle, id, answers = null, todayKey = null, onAnswer = null, mood = false }) {
  const editable = mayEdit && !anchor && !asLine // the bloom editor is never a line's
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false) // a link's "+ words from it" field is open
  const editingRef = useRef(false)
  editingRef.current = editing || adding
  // (on a desktop's right side it is the one thing open there: App knows)
  useSideCard(side ? row.id : null, onClose)
  // (while the editor is open it cancels itself first, as in place)
  const { headRef, drag, pull } = useSheet({ onClose, onEscape: () => { if (!editingRef.current) onClose() }, desk: desk || !!side, giveBack: !side })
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

  const kind = tileKind(row)
  const word = anchorKindWord(row)
  const bg = editing ? null : cardBg(row)
  const dark = bg && onDark(bg)
  const isLine = row.kind == null
  const text = isLine ? (row.entry || '').trim() : tileText(row)
  const date = shortDate(row.date_key || row.created_at)
  // the top label is the kind alone: the date is in the foot, once (40b)
  const head = anchor ? `${ANCHOR_WORD.replace(/s$/, '')} · ${word}` : word
  const foot = anchor
    ? [word, date, row.need_id ? needName(row.need_id) : ''].filter(Boolean).join(' · ')
    : [date, row.created_at && hasClock(row) ? formatClock(row.created_at) : '', row.need_id ? needName(row.need_id) : '', row.custom || ''].filter(Boolean).join(' · ')
  const style = {
    ...(bg ? { background: PALETTE.find(p => p.key === bg).hex } : {}),
    ...(drag ? { transform: `translateY(${drag}px)` } : {}),
  }
  // a photo at its own proportions (a square until they are known)
  const ratios = useImageRatios(kind === 'photo' ? [row] : [])
  const words = (kind === 'entry' || kind === 'quote' || isLine) && text
  const own = (row.entry || '').trim()
  const mayAnswer = !anchor && !!onAnswer
  const tools = !anchor && (asLine || editable || mayAnswer)
  // a tap closes it wherever the editor is not open (40b). A card that only
  // shows its foot band (the meta line, the "on today" chip, "edit") is not
  // in the middle of a change; the chip and "edit" are controls and keep
  // their own taps. Once the editor is showing, a stray touch must not lose
  // what is being changed: only "close ✕" and its own save or cancel leave.
  const bodyRef = useRef(null)
  // (nor while a link's "+ words from it" field is open: what is typed there
  // is not lost to a stray tap)
  const tap = useTapToClose({ on: !editing && !adding && !side, bodyRef, onClose })
  // (into <body>: inside the page's scroll container the bottom bar paints
  // over it on an iPhone; see OverBody. On a desktop: the right side.)
  return (
    <OverBody side={side ? 'page' : undefined}>
    <div
      className={`${styles.card} ${dark ? styles.dark : ''} ${editing ? styles.editing : side ? '' : styles.taps} ${side ? styles.side : ''}`}
      {...tap.handlers}
      style={style}
      id={id}
      role="dialog"
      aria-modal={side ? 'false' : 'true'}
      aria-labelledby="open-card-head"
      data-open-card={row.id}
      data-anchor-open={anchor ? row.id : undefined}
      data-open-line={asLine ? '' : undefined}
    >
      <div className={styles.top} {...(editing || adding ? {} : pull)}>
        <span ref={headRef} tabIndex={-1} id="open-card-head" className={styles.label}>{head}</span>
        <button type="button" className={styles.close} onClick={onClose}>{side ? 'back to your page ✕' : 'close ✕'}</button>
      </div>
      {editing ? (
        <div className={styles.body}>
          <KeptEdit row={row} canvas={canvas} userId={userId} onDone={() => setEditing(false)} withMood={mood} />
        </div>
      ) : (
        <>
          <div ref={bodyRef} className={styles.body} onScroll={tap.onBodyScroll}>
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
                <SoundOpen row={row} />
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
          <div className={`${styles.foot} ${tools ? styles.footTools : ''}`}>
            <span className={styles.label}>{foot}</span>
            {anchor && !read && <span className={styles.label}>{side ? 'go back to your page, and it counts as read' : 'tap to close, and it counts as read'}</span>}
            {asLine && <LineActions row={row} userId={userId} onToggle={onToggle} />}
            {mayAnswer && <button type="button" className={styles.see} onClick={onAnswer}>what do you see now?</button>}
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
          </div>
        </>
      )}
    </div>
    </OverBody>
  )
}
