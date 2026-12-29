import { useLayoutEffect, useRef } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import ImageWithOverlay from './ImageWithOverlay'
import { BLOOM_TABS, bloomTabFor } from '../../lib/bloom'
import styles from './bloom.module.css'
import { markedWords } from './markedWords'
import { markSegments } from '../../lib/wordsStyle'
import { formatTime } from '../../lib/audio'
import { WaveBars } from './Wave'
import SignalBar from './SignalBar'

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

/* A link's face (phase 47; whole lines since 45c): the tile has its shape's
   height, whatever is on it. The words kept from the page are set as a
   quote, at the largest size in the range for the tile's width at which
   they all fit above the title and the site; if they don't fit at the
   least, as many whole lines as there is room for show and the last ends in
   an ellipsis (never a line cut through). The title under them has one line
   (two when there is room to spare). With no words the title leads, in the
   whole lines that fit. When there is no room for even one line, the title
   goes first, then the site; the arrow always stays. */
const LINK_TYPE = [[300, [16, 24]], [150, [14, 18]], [0, [13, 15]]] // [least width, [least, most] px]
function useLinkFit(ref, on, deps) {
  useLayoutEffect(() => {
    const box = ref.current
    if (!box || !on) return undefined
    const part = name => box.querySelector(`[data-link-${name}]`)
    const fit = () => {
      const words = part('words'), title = part('title'), site = part('site'), foot = part('foot')
      const H = box.clientHeight
      // (nothing is laid out: leave it whole)
      if (!(H > 0) || !foot) return
      const px = (el, prop) => parseFloat(getComputedStyle(el)[prop]) || 0
      const gap = px(box, 'rowGap')
      const show = (el, yes) => { if (el) el.style.display = yes ? '' : 'none' }
      const whole = el => { el.style.webkitLineClamp = 'unset'; return el.scrollHeight }
      const lines = (el, room) => Math.floor((room + 1) / px(el, 'lineHeight'))
      show(title, true); show(site, true)
      const under = () => foot.offsetHeight + gap
      if (words) {
        const [lo, hi] = LINK_TYPE.find(([w]) => box.clientWidth >= w)[1]
        const titleLine = title ? px(title, 'lineHeight') : 0
        if (title) title.style.webkitLineClamp = '1'
        let room = H - under() - (title ? titleLine + gap : 0)
        let fits = false
        for (let s = hi; s >= lo; s--) {
          words.style.fontSize = `${s}px`
          if (whole(words) <= room + 1) { fits = true; break }
        }
        if (fits) {
          // room to spare: a title that needs two lines gets them
          if (title && room - words.scrollHeight >= titleLine) title.style.webkitLineClamp = '2'
          return
        }
        let n = lines(words, room)
        if (n < 1 && title) { show(title, false); room = H - under(); n = lines(words, room) }
        if (n < 1 && site) { show(site, false); room = H - under(); n = lines(words, room) }
        words.style.webkitLineClamp = String(Math.max(1, n))
        return
      }
      if (!title) return
      const n = lines(title, H - under())
      if (n < 1) show(title, false) // the site leads
      else title.style.webkitLineClamp = String(n)
    }
    fit()
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null
    ro?.observe(box)
    let live = true
    document.fonts?.ready?.then(() => { if (live) fit() })
    return () => { live = false; ro?.disconnect() }
  }, [on, ...deps])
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
// plain: the words alone, without the three dots (a tag's page, all blooms)
export function Headline({ children, as: Tag = 'h1', size = 'phone', kicker, className = '', plain = false }) {
  const px = typeof size === 'number' ? size : null
  return (
    <Tag
      className={`${styles.headline} ${px ? '' : styles[`headline_${size}`]} ${className}`}
      style={px ? { fontSize: px } : undefined}
    >
      {kicker && <><Label faint className={styles.kicker}>{kicker}</Label>{' '}</>}
      {children}{!plain && <Ellipsis />}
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
     meta     the mono line at the foot ("oct 2"), after the kind
     link     a link's face, { words, title, site } (lib/todayBloom
              linkFace): the words kept from the page lead, in quote marks;
              under them its title; then the site, small, and the arrow at
              the bottom right. No words: the title leads. Neither: the site
   On the scroll grid (Today's kept for today):
     fit      'small' (one cell: smaller type) | 'row' (one row, wider: two
              lines) | 'long' (a long entry: its
              first lines, a fade and "+ read more"; whole: it all fits, so
              neither)
     narrow   one column wide: the foot is the date alone
     edgeL, edgeR  the tile runs off that side of the screen: its words and
              marks sit further in
     dark     a quote set white on ink
     expanded, controls  a tile that opens in place: aria-expanded and the
              id of what it opens
     bare     only the content on the face: no date, kind or "read
              more" label and no shade on a photo; a photo keeps the words and
              marks the person put on it. label names the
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

/* ── AnchorMark ────────────────────────────────────────────────────────────
   The anchor's bloom mark (board 52's "BloomMark"; that name is the
   wordmark's, below): four circles round a small centre dot, in the colour
   it sits in (currentColor: ink on a light tile, light on ink).
     variant  'hollow' (stroke only: an anchor not read yet) | 'filled' (read)
     size     px */
export function AnchorMark({ variant = 'hollow', size = 18, className = '' }) {
  const filled = variant === 'filled'
  const petal = { r: 4.6, fill: filled ? 'currentColor' : 'none', stroke: 'currentColor', strokeWidth: filled ? 0 : 1.4 }
  return (
    <svg className={`${styles.bloomMark} ${className}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false" data-bloom-mark={variant}>
      <circle cx="12" cy="6.4" {...petal} />
      <circle cx="17.6" cy="12" {...petal} />
      <circle cx="12" cy="17.6" {...petal} />
      <circle cx="6.4" cy="12" {...petal} />
      <circle cx="12" cy="12" r="1.7" fill="currentColor" />
    </svg>
  )
}

export function Tile({ kind = 'entry', bg, marks, text, link, peaks, ms, imageUrl, overlay, meta, onToday, onToggleToday, onOpen, todayLabel, fit, narrow = false, edgeL = false, edgeR = false, dark = false, expanded, controls, bare = false, label, field, parts, whole = false, fitType, onCut, cut = false, anchor, className = '', style }) {
  const textRef = useRef(null)
  useFitText(textRef, fitType, onCut, [text, parts, marks?.length ? JSON.stringify(marks) : null])
  // a link's face: the words kept from it, its title, its site (47)
  const face = kind === 'link' ? (link || { words: '', title: text || '', site: '' }) : null
  const linkRef = useRef(null)
  useLinkFit(linkRef, !!face, [face?.words, face?.title, face?.site])
  const word = kind === 'quote' ? 'quote' : kind === 'note' ? 'note to self' : kind === 'link' ? 'link' : kind === 'sound' ? 'sound' : ''
  const foot = narrow && meta
    ? meta // one column: the date alone
    : [word, meta].filter(Boolean).join(' · ')
  const onImage = kind === 'photo' && imageUrl
  const long = fit === 'long'
  const type = bare && kind === 'note' // a note as type on its own field
  const fieldCls = type && FIELD_CLASS[field]
  // words on the background the person chose (null: the tile as it always was)
  // (a sound is on ink unless the person chose another)
  const bgCls = !type && ((kind === 'entry' || kind === 'quote') ? FIELD_CLASS[bg] : kind === 'sound' ? (FIELD_CLASS[bg] || FIELD_CLASS.ink) : null)
  const cls = [
    styles.tile, onImage && !anchor?.read && styles.tilePhoto, kind === 'link' && styles.tileLink, kind === 'sound' && styles.tileSound,
    fit === 'small' && styles.tileSmall, fit === 'row' && styles.tileRow, long && styles.tileLong, edgeL && styles.tileEdgeL, edgeR && styles.tileEdgeR,
    dark && kind === 'quote' && styles.tileDark, bare && styles.tileBare,
    type && styles.tileNote, type && String(text || '').trim().length <= 24 && styles.tileNoteShort, fieldCls, bgCls && styles.tileBg, bgCls, fitType && styles.tileFit, cut && styles.tileCut,
    anchor && styles.tileAnchor, anchor && narrow && styles.tileAnchorNarrow, anchor?.line && styles.tileLineAnchor, anchor?.read && styles.tileAnchorRead, className,
  ].filter(Boolean).join(' ')
  // an anchor read this visit: its background and its kind, the content gone,
  // a filled mark at the foot
  const body = anchor?.read ? (
    <>
      <span className={styles.anchorKind}>{anchor.kind}</span>
      <AnchorMark variant="filled" size={30} className={styles.anchorMarkRead} />
    </>
  ) : (
    <>
      {/* the picture with its text and marks, cropped to the tile */}
      {onImage && <ImageWithOverlay src={imageUrl} overlay={overlay} fit="cover" className={styles.tileImg} />}
      {face && (
        <span ref={linkRef} className={styles.linkFace} data-link-face={face.words ? 'words' : face.title ? 'title' : 'site'}>
          {face.words && <span className={styles.linkWords} data-link-words="">“{face.words}”</span>}
          {face.title && <span className={`${styles.linkTitle} ${face.words ? '' : styles.linkLead}`} data-link-title="">{face.title}</span>}
          <span className={styles.linkFoot} data-link-foot="">
            {face.site && <span className={`${styles.linkSite} ${face.words || face.title ? '' : styles.linkSiteLead}`} data-link-site="">{face.site}</span>}
            <span className={styles.tileArrow} aria-hidden="true">↗</span>
          </span>
        </span>
      )}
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
      {long ? (whole ? null : (
        <>
          <span className={styles.tileFade} aria-hidden="true" />
          <span className={styles.tileMore}><b aria-hidden="true">+</b> read more</span>
        </>
      )) : bare || face ? null : (
        <span className={styles.tileFoot}>{foot}</span>
      )}
      {/* an anchor not read yet: a hollow mark in the corner */}
      {anchor && <AnchorMark variant="hollow" size={18} className={styles.anchorMark} />}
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
          aria-label={todayLabel || (onToday ? 'take off today' : 'put on today')}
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

/* "add": asks first, write or bloom (App owns the chooser). Any screen opens
   it the same way. */
export function openAdd() {
  window.dispatchEvent(new CustomEvent('maslow:open-add'))
}

/* ── Phone shell ───────────────────────────────────────────────────────────
   Along the bottom (phase 48): the places (BLOOM_TABS) as three words,
   centred on the phone's width; the one you are on is bold and underlined
   (each word keeps the room its bold self needs, so choosing one moves
   nothing). Then add: a round ink plus at the right, its middle on the
   bar's top rule, inside a ring of the ground colour. It is part of the
   bar, so it goes when the bar goes and is covered by whatever covers the
   bar. Phone only. */
export function BloomTabBar() {
  const { pathname } = useLocation()
  const current = bloomTabFor(pathname)
  return (
    <nav className={styles.tabBar} aria-label="Primary" data-tour="nav">
      <div className={styles.tabs}>
        {BLOOM_TABS.map(t => (
          <NavLink
            key={t.key}
            to={t.to}
            className={`${styles.tab} ${current === t.key ? styles.tabOn : ''}`}
            aria-current={current === t.key ? 'page' : undefined}
          ><span className={styles.tabWord} data-word={t.label}>{t.label}</span></NavLink>
        ))}
      </div>
      <button type="button" className={styles.addPlus} aria-label="add" aria-haspopup="dialog" data-add-plus="" onClick={e => {
        // (Safari does not focus a button it is tapped on: the sheet gives
        // focus back to whatever had it, so the plus takes it first)
        e.currentTarget.focus({ preventScroll: true })
        openAdd()
      }}>
        <svg width="23" height="23" viewBox="0 0 23 23" aria-hidden="true" focusable="false">
          <path d="M11.5 0V23M0 11.5H23" fill="none" stroke="currentColor" strokeWidth="2.4" />
        </svg>
      </button>
    </nav>
  )
}

/* ── Desktop shell ─────────────────────────────────────────────────────────
   A 520px side panel (the wordmark, "+ add" and the places, the screen's
   giant headline, its actions at the foot) beside a ruled main area. */
const SIGNAL_SCREENS = ['today', 'threads', 'data']
export function BloomDesk({ current, account, head, foot, children }) {
  return (
    <div className={styles.desk}>
      <aside className={styles.side}>
        <div>
          <div className={styles.sideTop}>
            <BloomMark size={22} />
            <nav aria-label="Main" className={styles.deskNav}>
              <button type="button" className={styles.deskAdd} aria-haspopup="dialog" onClick={openAdd}>+ add</button>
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
      <main className={styles.deskMain}>
        {/* the quiet bar (phase 45b), on the same three screens as on a phone */}
        {SIGNAL_SCREENS.includes(current) && <SignalBar desk />}
        {children}
      </main>
    </div>
  )
}
