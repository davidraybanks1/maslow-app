import { useEffect, useRef, useState } from 'react'
import { shortDate } from '../../lib/bloom'
import { formatClock } from '../../lib/formatTime'
import { needName } from '../../lib/constants'
import { normalizeUrl } from '../../lib/capture'
import { PALETTE, shownBg, onDark } from '../../lib/wordsStyle'
import { tileKind, tileText, tileMarks, anchorKindWord } from '../../lib/todayBloom'
import { isBloom } from '../../lib/threads'
import { loadRewriteFor } from '../../lib/store'
import { ANCHOR_WORD } from '../../lib/anchors'
import { Chip, ImageWithOverlay, markedText } from '../../components/bloom/index.jsx'
import { useImageRatios } from '../../lib/imageRatio'
import OverBody from '../../components/OverBody'
import SoundOpen from './SoundOpen'
import { KeptEdit, LineActions } from './KeptOpen'
import { useSheet } from './useSheet'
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
   person's marks, a photo whole with its words, a link's title and address,
   a sound's waveform and player, a line whole); at the foot one or two mono
   lines. "close ✕", Escape and a swipe down on the top call onClose. Focus
   moves to the card's top on open and back to what opened it on close.
     row       the row (any kind; a line too)
     onClose   () => void
   An anchor (Today's day set):
     anchor    it is one: "anchor · quote" on top, and at the foot its kind,
               date and need, and the line about reading while it is unread
               this visit. Closing is what counts as read: Today marks it
               when the card goes (useAnchors).
     read      read this visit already (useAnchors' visitRead)
   A bloom or a tagged line (KeptForToday, a need's page):
     the kind and its date on top; at the foot its date, time, need and tag,
     and its own "in my words" line when it has one.
     asLine    a written line tagged on today: under the meta, what a line
               can do (LineActions: "on today", the anchors chip, "add to
               this"), the same with edit mode on or off.
     editable  the wall's edit mode is on (or the wall has none): the foot
               also carries the bloom's "on today" chip and "edit", which
               turns the card into the scroll's own editor (KeptEdit), on the
               ground. Escape cancels the edit first, then closes.
     id        the element id for the card
     userId, canvas, onToggle  for the editor and the chips */
export default function OpenCard({ row, onClose, desk = false, anchor = false, read = false, editable: mayEdit = false, asLine = false, userId, canvas, onToggle, id }) {
  const editable = mayEdit && !anchor && !asLine // the bloom editor is never a line's
  const [editing, setEditing] = useState(false)
  const editingRef = useRef(false)
  editingRef.current = editing
  // (while the editor is open it cancels itself first, as in place)
  const { headRef, drag, pull } = useSheet({ onClose, onEscape: () => { if (!editingRef.current) onClose() }, desk })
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
  const href = kind === 'link' ? normalizeUrl(row.link_url) : null
  const date = shortDate(row.date_key || row.created_at)
  const head = anchor ? `${ANCHOR_WORD.replace(/s$/, '')} · ${word}` : [word, date].filter(Boolean).join(' · ')
  const foot = anchor
    ? [word, date, row.need_id ? needName(row.need_id) : ''].filter(Boolean).join(' · ')
    : [date, row.created_at ? formatClock(row.created_at) : '', row.need_id ? needName(row.need_id) : '', row.custom || ''].filter(Boolean).join(' · ')
  const style = {
    ...(bg ? { background: PALETTE.find(p => p.key === bg).hex } : {}),
    ...(drag ? { transform: `translateY(${drag}px)` } : {}),
  }
  // a photo at its own proportions (a square until they are known)
  const ratios = useImageRatios(kind === 'photo' ? [row] : [])
  const words = (kind === 'entry' || kind === 'quote' || isLine) && text
  const own = (row.entry || '').trim()
  const tools = !anchor && (asLine || (editable && isBloom(row) && onToggle) || editable)
  // (into <body>: inside the page's scroll container the bottom bar paints
  // over it on an iPhone; see OverBody)
  return (
    <OverBody>
    <div
      className={`${styles.card} ${dark ? styles.dark : ''} ${editing ? styles.editing : ''}`}
      style={style}
      id={id}
      role="dialog"
      aria-modal="true"
      aria-labelledby="open-card-head"
      data-open-card={row.id}
      data-anchor-open={anchor ? row.id : undefined}
      data-open-line={asLine ? '' : undefined}
    >
      <div className={styles.top} {...(editing ? {} : pull)}>
        <span ref={headRef} tabIndex={-1} id="open-card-head" className={styles.label}>{head}</span>
        <button type="button" className={styles.close} onClick={onClose}>close ✕</button>
      </div>
      {editing ? (
        <div className={styles.body}>
          <KeptEdit row={row} canvas={canvas} userId={userId} onDone={() => setEditing(false)} />
        </div>
      ) : (
        <>
          <div className={styles.body}>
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
            {kind === 'link' && (
              <>
                <p className={`${styles.words} ${styles[`type_${openTypeStep(row.link_title || row.link_url)}`]}`}>{row.link_title || row.link_url}</p>
                {href && <a className={styles.link} href={href} target="_blank" rel="noopener noreferrer">{row.link_url} ↗</a>}
                {own && own !== (row.link_title || '').trim() && <p className={styles.caption}>{own}</p>}
              </>
            )}
            {kind === 'sound' && (
              <div className={styles.sound}>
                {own && <p className={`${styles.words} ${styles.type_m}`}>{own}</p>}
                <SoundOpen row={row} />
              </div>
            )}
            {mine && (
              <div className={styles.mine}>
                <span className={styles.label}>in my words</span>
                <p className={styles.mineLine}>{mine}</p>
              </div>
            )}
          </div>
          <div className={`${styles.foot} ${tools ? styles.footTools : ''}`}>
            <span className={styles.label}>{foot}</span>
            {anchor && !read && <span className={styles.label}>close it and it counts as read</span>}
            {asLine && <LineActions row={row} userId={userId} onToggle={onToggle} />}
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
