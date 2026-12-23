import { shortDate } from '../../lib/bloom'
import { needName } from '../../lib/constants'
import { normalizeUrl } from '../../lib/capture'
import { PALETTE, shownBg, onDark } from '../../lib/wordsStyle'
import { tileKind, tileText, anchorKindWord } from '../../lib/todayBloom'
import { ANCHOR_WORD } from '../../lib/anchors'
import { ImageWithOverlay, markedText } from '../../components/bloom/index.jsx'
import { useImageRatios } from '../../lib/imageRatio'
import OverBody from '../../components/OverBody'
import SoundOpen from './SoundOpen'
import { useSheet } from './useSheet'
import styles from './AnchorOpen.module.css'

// The words' size by how many there are: large for a short line, smaller in
// steps so a page still fits (it scrolls past that).
export function anchorTypeStep(text) {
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

/* An anchor opened (board 52): full screen over the app and its bottom bar
   (drawn into <body>, phase 32b), on the tile's own
   colour. "anchor · quote" and "close ✕" on top; the thing itself large; at
   the foot its kind, date and need, and "close it and it counts as read"
   while it is unread this visit (one read earlier today shows it again on
   the next fresh open). Closing is what counts: the ✕, Escape and a
   swipe down call onClose (Today marks it read; the hardware back does the
   same through the route). Focus moves to the card's top on open and back
   to the tile on close.
     row      the anchor (any kind; a line too)
     read     read this visit already (useAnchors' visitRead)
     onClose  () => void */
export default function AnchorOpen({ row, read = false, onClose, desk = false }) {
  const { headRef, drag, pull } = useSheet({ onClose, desk })
  const kind = tileKind(row)
  const word = anchorKindWord(row)
  const bg = cardBg(row)
  const dark = bg && onDark(bg)
  const text = row.kind == null ? (row.entry || '').trim() : tileText(row)
  const href = kind === 'link' ? normalizeUrl(row.link_url) : null
  const foot = [word, shortDate(row.date_key || row.created_at), row.need_id ? needName(row.need_id) : ''].filter(Boolean).join(' · ')
  const style = {
    ...(bg ? { background: PALETTE.find(p => p.key === bg).hex } : {}),
    ...(drag ? { transform: `translateY(${drag}px)` } : {}),
  }
  // a photo at its own proportions (a square until they are known)
  const ratios = useImageRatios(kind === 'photo' ? [row] : [])
  const words = (kind === 'entry' || kind === 'quote' || row.kind == null) && text
  // (into <body>: inside the page's scroll container the bottom bar paints
  // over it on an iPhone; see OverBody)
  return (
    <OverBody>
    <div className={`${styles.card} ${dark ? styles.dark : ''}`} style={style} role="dialog" aria-modal="true" aria-labelledby="anchor-open-head" data-anchor-open={row.id}>
      <div className={styles.top} {...pull}>
        <span ref={headRef} tabIndex={-1} id="anchor-open-head" className={styles.label}>{`${ANCHOR_WORD.replace(/s$/, '')} · ${word}`}</span>
        <button type="button" className={styles.close} onClick={onClose}>close ✕</button>
      </div>
      <div className={styles.body}>
        {words && (
          <p className={`${styles.words} ${styles[`type_${anchorTypeStep(text)}`]}`}>
            {kind === 'quote' ? <>“{markedText(text, row.marks || undefined)}”</> : row.kind == null ? text : markedText(text, row.marks || undefined)}
          </p>
        )}
        {kind === 'quote' && row.link_title && <p className={styles.source}>{row.link_title}</p>}
        {kind === 'photo' && row.image_url && (
          <figure className={styles.photo}>
            <div className={styles.photoBox} style={{ aspectRatio: String(ratios[row.id] || 1) }}>
              <ImageWithOverlay src={row.image_url} overlay={row.overlay || undefined} fit="contain" alt={(row.entry || '').trim() || 'photo'} />
            </div>
            {(row.entry || '').trim() && <figcaption className={styles.caption}>{row.entry.trim()}</figcaption>}
          </figure>
        )}
        {kind === 'link' && (
          <>
            <p className={`${styles.words} ${styles[`type_${anchorTypeStep(row.link_title || row.link_url)}`]}`}>{row.link_title || row.link_url}</p>
            {href && <a className={styles.link} href={href} target="_blank" rel="noopener noreferrer">{row.link_url} ↗</a>}
          </>
        )}
        {kind === 'sound' && (
          <div className={styles.sound}>
            {(row.entry || '').trim() && <p className={`${styles.words} ${styles.type_m}`}>{row.entry.trim()}</p>}
            <SoundOpen row={row} />
          </div>
        )}
      </div>
      <div className={styles.foot}>
        <span className={styles.label}>{foot}</span>
        {!read && <span className={styles.label}>close it and it counts as read</span>}
      </div>
    </div>
    </OverBody>
  )
}
