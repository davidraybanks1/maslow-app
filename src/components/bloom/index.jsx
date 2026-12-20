import { useLayoutEffect, useRef } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import ImageWithOverlay from './ImageWithOverlay'
import { BLOOM_TABS, bloomTabFor, lensGlyph } from '../../lib/bloom'
import styles from './bloom.module.css'
import { markedWords } from './markedWords'
import { markSegments } from '../../lib/wordsStyle'
import { formatTime } from '../../lib/audio'
import { WaveBars } from './Wave'

// a note's marks on a tile
const MARKS = { underline: styles.markUnderline, marker: styles.markMarker, box: styles.markBox }
// words with the person's marks (lib/wordsStyle: [{ s, e, k, t }]), or
// plain; a mark whose words were edited since is skipped
export function markedText(text, marks) {
  if (!marks?.length) return text
  const segs = markSegments(text, marks)
  if (!segs.some(p => p.k)) return text
  return segs.map((p, i) => (p.k ? <span key={i} className={MARKS[p.k]} data-mark={p.k}>{p.t}</span> : p.t))
}
// a note's words with its marks (or plain), for a tile or a note opened in
// place: its own marks, or the parts an onboarding card came with
export function noteWords(text, parts, marks) {
  if (marks?.length) return markedText(text, marks)
  return parts?.length ? markedWords(parts, MARKS).words : text
}
// a note's field class, and a words tile's chosen background (lib/wordsStyle)
export const FIELD_CLASS = {
  white: styles.fieldWhite, pink: styles.fieldPink, blue: styles.fieldBlue,
  gold: styles.fieldGold, sage: styles.fieldSage, green: styles.fieldGreen, ink: styles.fieldInk,
}

// Sets the words in el at the largest whole px size in range [least, most] at
// which they fit its box without a word overflowing; at the least size if none
// does. onCut(true) then: as many lines as fit show (the tile fades them).
function useFitText(ref, range, onCut, deps) {
  const cutRef = useRef(null)
  const cb = useRef(onCut)
  cb.current = onCut
  const [lo, hi] = range || []
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !lo) return undefined
    const fit = () => {
      let ok = false
      for (let s = hi; s >= lo; s--) {
        el.style.fontSize = `${s}px`
        if (el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1) { ok = true; break }
      }
      if (!ok) el.style.fontSize = `${lo}px`
      if (cutRef.current !== !ok) { cutRef.current = !ok; cb.current?.(!ok) }
    }
    fit()
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null
    ro?.observe(el.parentElement)
    let live = true
    document.fonts?.ready?.then(() => { if (live) fit() })
    return () => { live = false; ro?.disconnect() }
  }, [lo, hi, ...deps])
}

/* The Bloom Scroll's shared pieces (design/bloom-scroll). Import this file by
   its full path (components/bloom/index.jsx): components/Bloom.jsx, the old
   orb shapes, has the same name on a case-insensitive disk. Paper, ink and one
   signal red that only ever marks what the person chose. No cards, no shadows,
   corners no rounder than 2px. */

/* ── Ellipsis ──────────────────────────────────────────────────────────────
   Every headline ends in it: three dots fading out. Decoration only, so a
   screen reader hears the word and not "dot dot dot". */
export function Ellipsis() {
  return (
    <span className={styles.ellipsis} aria-hidden="true">
      <span>.</span><span className={styles.dot2}>.</span><span className={styles.dot3}>.</span>
    </span>
  )
}

/* ── Headline ──────────────────────────────────────────────────────────────
   The giant lowercase word a screen is named by, ending in the ellipsis.
   size: 'phone' (64px) | 'desk' (150px), or a number of px. */
// kicker: a small label above the word, read as part of the heading
// ("welcome to" + "today" is read "welcome to today")
export function Headline({ children, as: Tag = 'h1', size = 'phone', kicker, className = '' }) {
  const px = typeof size === 'number' ? size : null
  return (
    <Tag
      className={`${styles.headline} ${px ? '' : styles[`headline_${size}`]} ${className}`}
      style={px ? { fontSize: px } : undefined}
    >
      {kicker && <><Label faint className={styles.kicker}>{kicker}</Label>{' '}</>}
      {children}<Ellipsis />
    </Tag>
  )
}

/* ── Label ─────────────────────────────────────────────────────────────────
   The DM Mono caps that name a section, a date, a count. */
export function Label({ children, as: Tag = 'span', faint = false, className = '', ...rest }) {
  return <Tag className={`${styles.label} ${faint ? styles.faint : ''} ${className}`} {...rest}>{children}</Tag>
}

/* ── Segments ──────────────────────────────────────────────────────────────
   Progress as one segment per thing to do, the done ones filled. Read aloud
   as "4 of 22 practices checked today" (or the label given). */
export function Segments({ done, total, label }) {
  if (!total) return null
  const text = label || `${done} of ${total}`
  return (
    <div
      className={styles.segments}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
      aria-valuetext={text}
      aria-label={text}
    >
      {Array.from({ length: total }, (_, i) => <i key={i} className={i < done ? styles.segOn : ''} />)}
    </div>
  )
}

/* ── TickBar ───────────────────────────────────────────────────────────────
   A need's small progress: a tick per practice, filled when checked today.
   The count beside it carries the meaning, so the ticks are hidden from
   screen readers. */
export function TickBar({ done, total, size = 'm' }) {
  return (
    <span className={styles.ticks} aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <i key={i} className={`${styles.tick} ${size === 's' ? styles.tickS : ''} ${i < done ? styles.tickOn : ''}`} />
      ))}
    </span>
  )
}

/* A single tick, as a practice's own state. */
export function Tick({ on }) {
  return <i className={`${styles.tick} ${on ? styles.tickOn : ''}`} aria-hidden="true" />
}

/* ── LensGlyph ─────────────────────────────────────────────────────────────
   ○ calm, △ confident, □ curious. */
export function LensGlyph({ lens, label = false }) {
  const g = lensGlyph(lens)
  if (!g) return null
  return label
    ? <span className={styles.lens}>{g} {lens}</span>
    : <span className={styles.lens} role="img" aria-label={lens}>{g}</span>
}

/* ── Ruled ─────────────────────────────────────────────────────────────────
   A row under a hairline (or, strong, under the 1.5px ink rule that opens a
   section). Renders a button when it has an onClick. */
export function Ruled({ children, strong = false, onClick, className = '', ...rest }) {
  const cls = `${styles.ruled} ${strong ? styles.ruledStrong : ''} ${onClick ? styles.ruledBtn : ''} ${className}`
  return onClick
    ? <button type="button" className={cls} onClick={onClick} {...rest}>{children}</button>
    : <div className={cls} {...rest}>{children}</div>
}

/* ── Tile ──────────────────────────────────────────────────────────────────
   One captured thing in a grid: a photo, an entry, a link or a quote (and a
   note to self, as plain text). The red dot is the person's own "today" tag:
   a button that takes it off (or puts it back). onToday undefined: no dot.
     kind     'photo' | 'entry' | 'link' | 'quote' | 'note' | 'sound'
     peaks, ms  a sound's waveform (0..100 each) and length: the face is its
              length (small, top left), the waveform, and its line if it has
              one (text, heavy, bottom left); never a play button
     meta     the mono line at the foot ("oct 2"), after the lens or kind
   On the scroll grid (Today's kept for today):
     fit      'small' (one cell: smaller type) | 'row' (one row, wider: two
              lines) | 'long' (a long entry: its
              first lines, a fade and "+ read more"; whole: it all fits, so
              neither)
     narrow   one column wide: the foot is the lens glyph and the date
     edgeL, edgeR  the tile runs off that side of the screen: its words and
              marks sit further in
     dark     a quote set white on ink
     expanded, controls  a tile that opens in place: aria-expanded and the
              id of what it opens
     bare     only the content on the face: no date, lens, kind or "read
              more" label and no shade on a photo; a photo keeps the words and
              marks the person put on it, a link its own line. label names the
              tile for a screen reader instead.
     field, parts  a bare note is a text treatment: bold type on its field
              (a palette key: lib/wordsStyle), with the person's own marks
              when its words come as parts
     marks    the person's marks on the words ([{ s, e, k, t }], offsets
              into text; lib/wordsStyle)
     bg       an entry's or quote's chosen background (a palette key; white
              words on green and ink). undefined: the tile as it always was
     fitType  [least, most] px: the words take the largest size that fits
              the tile (a note, a short entry, a quote on the wall)
     onCut, cut  onCut(bool): the words don't all fit even at the least size;
              cut: show them faded at the foot (the wall opens the rest)
     className, style  the grid's own placement */
export { default as ImageWithOverlay } from './ImageWithOverlay'

export function Tile({ kind = 'entry', bg, marks, text, peaks, ms, imageUrl, overlay, lens, meta, onToday, onToggleToday, onOpen, todayLabel, fit, narrow = false, edgeL = false, edgeR = false, dark = false, expanded, controls, bare = false, label, field, parts, whole = false, fitType, onCut, cut = false, className = '', style }) {
  const textRef = useRef(null)
  useFitText(textRef, fitType, onCut, [text, parts, marks?.length ? JSON.stringify(marks) : null])
  const word = lens || (kind === 'quote' ? 'quote' : kind === 'note' ? 'note to self' : kind === 'link' ? 'link' : kind === 'sound' ? 'sound' : '')
  const foot = narrow && meta
    ? [lensGlyph(lens), meta].filter(Boolean).join(' ') // one column: the glyph and the date
    : [lensGlyph(lens) ? `${lensGlyph(lens)} ${word}` : word, meta].filter(Boolean).join(' · ')
  const onImage = kind === 'photo' && imageUrl
  const long = fit === 'long'
  const type = bare && kind === 'note' // a note as type on its own field
  const fieldCls = type && FIELD_CLASS[field]
  // words on the background the person chose (null: the tile as it always was)
  // (a sound is on ink unless the person chose another)
  const bgCls = !type && ((kind === 'entry' || kind === 'quote') ? FIELD_CLASS[bg] : kind === 'sound' ? (FIELD_CLASS[bg] || FIELD_CLASS.ink) : null)
  const cls = [
    styles.tile, onImage && styles.tilePhoto, kind === 'link' && styles.tileLink, kind === 'sound' && styles.tileSound,
    fit === 'small' && styles.tileSmall, fit === 'row' && styles.tileRow, long && styles.tileLong, edgeL && styles.tileEdgeL, edgeR && styles.tileEdgeR,
    dark && kind === 'quote' && styles.tileDark, bare && styles.tileBare,
    type && styles.tileNote, type && String(text || '').trim().length <= 24 && styles.tileNoteShort, fieldCls, bgCls && styles.tileBg, bgCls, fitType && styles.tileFit, cut && styles.tileCut, className,
  ].filter(Boolean).join(' ')
  const body = (
    <>
      {/* the picture with its text and marks, cropped to the tile */}
      {onImage && <ImageWithOverlay src={imageUrl} overlay={overlay} fit="cover" className={styles.tileImg} />}
      {kind === 'link' && <span className={styles.tileArrow} aria-hidden="true">↗</span>}
      {kind === 'sound' && (
        <>
          <span className={styles.soundTime}>{formatTime((ms || 0) / 1000)}</span>
          <WaveBars peaks={peaks} fit height={null} className={styles.soundWave} />
          {text && <span className={styles.soundLine}>{text}</span>}
        </>
      )}
      {long && !bare && <span className={styles.tileFoot}>{foot}</span>}
      {type && text
        ? <p ref={textRef} className={styles.tileText}>{noteWords(text, parts, marks)}</p>
        : (kind === 'entry' || kind === 'note') && text && <p ref={long ? undefined : textRef} className={styles.tileText}>{markedText(text, marks)}</p>}
      {kind === 'quote' && text && <p ref={textRef} className={`${styles.tileText} ${styles.tileQuote}`}>“{markedText(text, marks)}”</p>}
      {cut && !long && <span className={styles.tileFade} aria-hidden="true" />}
      {/* a link is named by the person's own line, after its lens glyph */}
      {long ? (whole ? null : (
        <>
          <span className={styles.tileFade} aria-hidden="true" />
          <span className={styles.tileMore}><b aria-hidden="true">+</b> read more</span>
        </>
      )) : bare ? (
        kind === 'link' && text ? <span className={styles.tileLine}>{text}</span> : null
      ) : (
        <span className={styles.tileFoot}>{kind === 'link' && text ? [lensGlyph(lens), text].filter(Boolean).join(' ') : foot}</span>
      )}
    </>
  )
  return (
    <div className={cls} style={style}>
      {onOpen
        ? <button type="button" className={styles.tileOpen} onClick={onOpen} aria-expanded={expanded} aria-controls={controls} aria-label={bare ? label : undefined}>{body}</button>
        : <div className={styles.tileOpen}>{body}</div>}
      {onToday !== undefined && (
        <button
          type="button"
          className={styles.dotBtn}
          aria-pressed={!!onToday}
          aria-label={todayLabel || (onToday ? 'take this off today' : 'keep this for today')}
          onClick={onToggleToday}
        >
          <span className={`${styles.dot} ${onToday ? '' : styles.dotOff}`} />
        </button>
      )}
    </div>
  )
}

/* ── Chip ──────────────────────────────────────────────────────────────────
   A choice: outlined, filled ink when chosen. */
export function Chip({ on = false, small = false, children, ...rest }) {
  return (
    <button type="button" className={`${styles.chip} ${small ? styles.chipS : ''} ${on ? styles.chipOn : ''}`} aria-pressed={on} {...rest}>
      {children}
    </button>
  )
}

/* The small outlined mono action at the end of a row: "start", "done". */
export function Go({ children, ...rest }) {
  return <button type="button" className={styles.go} {...rest}>{children}</button>
}

/* ── Wordmark ──────────────────────────────────────────────────────────── */
export function BloomMark({ size = 19 }) {
  return <span className={styles.mark} style={{ fontSize: size }}>bloom scroll</span>
}

/* ── Phone shell ───────────────────────────────────────────────────────────
   Four places along the bottom (today, scroll, mandala, data). Phone only. */
export function BloomTabBar() {
  const { pathname } = useLocation()
  const current = bloomTabFor(pathname)
  return (
    <nav className={styles.tabBar} aria-label="Primary" data-tour="nav">
      {BLOOM_TABS.map(t => (
        <NavLink
          key={t.key}
          to={t.to}
          className={`${styles.tab} ${current === t.key ? styles.tabOn : ''}`}
          aria-current={current === t.key ? 'page' : undefined}
        >{t.label}</NavLink>
      ))}
    </nav>
  )
}

/* The floating "+ write", above the tab bar. Phone only. */
export function BloomWriteButton({ onClick }) {
  return <button type="button" className={styles.write} onClick={onClick}>+ write</button>
}

/* ── Desktop shell ─────────────────────────────────────────────────────────
   A 520px side panel (the wordmark and the four places, the screen's giant
   headline, its actions at the foot) beside a ruled main area. */
export function BloomDesk({ current, account, head, foot, children }) {
  return (
    <div className={styles.desk}>
      <aside className={styles.side}>
        <div>
          <div className={styles.sideTop}>
            <BloomMark size={22} />
            <nav aria-label="Main" className={styles.deskNav}>
              {BLOOM_TABS.map(t => (
                <NavLink
                  key={t.key}
                  to={t.to}
                  className={`${styles.deskNavItem} ${current === t.key ? styles.deskNavOn : ''}`}
                  aria-current={current === t.key ? 'page' : undefined}
                >{t.label}</NavLink>
              ))}
              {account}
            </nav>
          </div>
          {head}
        </div>
        <div>{foot}</div>
      </aside>
      <main className={styles.deskMain}>{children}</main>
    </div>
  )
}
