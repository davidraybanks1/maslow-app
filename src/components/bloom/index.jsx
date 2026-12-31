import { useLayoutEffect, useRef } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import ImageWithOverlay from './ImageWithOverlay'
import Wordmark from '../Wordmark'
import { BLOOM_TABS, bloomTabFor } from '../../lib/bloom'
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

/* Fitting type sets a size and measures at once, over and over. For someone
   who has asked for less motion, index.css gives every element a 0.01ms
   transition on every property, so a size just set had not taken effect yet
   when it was measured: the box was measured at the size before, and the
   words landed on the wrong size until something resized the tile (phase
   49b2; this, not a late font, is why the same screen gave two pictures).
   While it is being measured the element and what is in it have no
   transitions at all ([data-fit] in index.css). */
function measuring(el, run) {
  el.setAttribute('data-fit', '')
  try { return run() } finally { el.removeAttribute('data-fit') }
}

// Sets the words in el at the largest whole px size in range [least, most] at
// which they fit its box without a word overflowing; at the least size if none
// does. onCut(true) then: as many lines as fit show (the tile fades them).
// Fitted when drawn, when its box changes, and once more when the fonts have
// arrived; nothing moves if the size is already right.
function useFitText(ref, range, onCut, deps) {
  const cutRef = useRef(null)
  const cb = useRef(onCut)
  cb.current = onCut
  const [lo, hi] = range || []
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !lo) return undefined
    const fit = () => measuring(el, () => {
      let ok = false
      for (let s = hi; s >= lo; s--) {
        el.style.fontSize = `${s}px`
        if (el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1) { ok = true; break }
      }
      if (!ok) el.style.fontSize = `${lo}px`
      if (cutRef.current !== !ok) { cutRef.current = !ok; cb.current?.(!ok) }
    })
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
    const fit = () => measuring(box, fitNow)
    const fitNow = () => {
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
   A rose's mark (phase 51b; the code keeps the older name, as the columns
   do): a drawn rose. Its petals are laid over each other from the outside
   in, five, then five, then the heart, so each is filled with what it sits
   on (the surface) and only the line shows.
     variant  'line'   the line in the colour it sits in (currentColor), on
                       the surface behind it: --rose-surface, which a tile
                       sets to its own background (the ground otherwise)
              'white'  white on red (a rose that is waiting)
              'red'    red on the ground (one that has been read)
              'hollow' | 'filled': the older names, both drawn as 'line'
     size     px. The line is 1.5 under 30px and 1.3 from there up. */
const ROSE_OUTER = [[12, 6.4], [17.33, 10.27], [15.29, 16.53], [8.71, 16.53], [6.67, 10.27]]
const ROSE_INNER = [[13.83, 9.5], [14.95, 12.96], [11.99, 15.1], [9.05, 12.95], [10.18, 9.49]]
export function AnchorMark({ variant = 'line', size = 21, className = '' }) {
  const look = variant === 'white' ? styles.roseWhite : variant === 'red' ? styles.roseRed : ''
  const petal = { strokeWidth: size >= 30 ? 1.3 : 1.5 }
  return (
    <svg className={`${styles.bloomMark} ${look} ${className}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false" data-bloom-mark={variant}>
      {ROSE_OUTER.map(([cx, cy]) => <circle key={`o${cx}`} cx={cx} cy={cy} r="5.1" {...petal} />)}
      {ROSE_INNER.map(([cx, cy]) => <circle key={`i${cx}`} cx={cx} cy={cy} r="3.7" {...petal} />)}
      <circle cx="12" cy="12" r="3.5" {...petal} />
      <path d="M12 12.4a1 1 0 1 1 1.1-1.2 2.2 2.2 0 0 1-3.2 2.1" {...petal} fill="none" strokeLinecap="round" />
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
  // a rose on ink or deep green takes the stripes made for a dark card
  const DARK = ['ink', 'green']
  const roseDark = !!anchor && !onImage && (kind === 'link' || (kind === 'sound' ? !bg || DARK.includes(bg) : type ? DARK.includes(field) : DARK.includes(bg) || (dark && kind === 'quote' && !bgCls)))
  const cls = [
    styles.tile, onImage && styles.tilePhoto, kind === 'link' && styles.tileLink, kind === 'sound' && styles.tileSound,
    fit === 'small' && styles.tileSmall, fit === 'row' && styles.tileRow, long && styles.tileLong, edgeL && styles.tileEdgeL, edgeR && styles.tileEdgeR,
    dark && kind === 'quote' && styles.tileDark, bare && styles.tileBare,
    type && styles.tileNote, type && String(text || '').trim().length <= 24 && styles.tileNoteShort, fieldCls, bgCls && styles.tileBg, bgCls, fitType && styles.tileFit, cut && styles.tileCut,
    anchor && styles.tileRose, anchor?.line && styles.tileLineAnchor, anchor?.read && styles.tileRoseRead, roseDark && styles.tileRoseDark, className,
  ].filter(Boolean).join(' ')
  const body = (
    <>
      {/* the picture with its text and marks, cropped to the tile */}
      {onImage && <ImageWithOverlay src={imageUrl} overlay={overlay} fit="cover" className={styles.tileImg} />}
      {/* a rose that has been read: stripes over its card, under its words */}
      {anchor && <span className={styles.roseStripes} aria-hidden="true" data-rose-stripes="" />}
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
    </>
  )
  return (
    <div className={cls} style={style} data-rose={anchor ? (anchor.read ? 'read' : 'waiting') : undefined}>
      {onOpen
        ? <button type="button" className={styles.tileOpen} onClick={onOpen} aria-expanded={expanded} aria-controls={controls} aria-label={bare ? label : undefined}>{body}</button>
        : <div className={styles.tileOpen}>{body}</div>}
      {/* a rose's foot, under its card (51c): red with the rose in white while
          it waits; read, it empties to the ground with a red outline, "read"
          at the left and the rose in red. A tap on it opens the card too (the
          button reaches over it). */}
      {anchor && (
        <span className={styles.roseFoot} aria-hidden="true" data-rose-foot="">
          <AnchorMark variant={anchor.read ? 'red' : 'white'} size={21} />
          {anchor.read && <span className={styles.roseRead} data-rose-read="">read</span>}
        </span>
      )}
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

/* ── Wordmark ──────────────────────────────────────────────────────────────
   The small mark in a top bar (phase 53: the drawn one, components/Wordmark),
   at the size the letters were. */
export function BloomMark({ size = 19 }) {
  return <Wordmark size={size} />
}

/* "add": asks first, write or bloom (App owns the chooser). Any screen opens
   it the same way. */
export function openAdd() {
  window.dispatchEvent(new CustomEvent('maslow:open-add'))
}

/* ── Phone shell ───────────────────────────────────────────────────────────
   Along the bottom (phases 48, 48c): add first, a round ink plus at the
   left, wholly inside the bar with air between it and the rule above, so
   nothing stands over the page. Then the places (BLOOM_TABS) as three
   words, centred on the phone's width and level with the plus; the one you
   are on is bold and underlined (each word keeps the room its bold self
   needs, so choosing one moves nothing). Phone only. */
export function BloomTabBar() {
  const { pathname } = useLocation()
  const current = bloomTabFor(pathname)
  return (
    <nav className={styles.tabBar} aria-label="Primary" data-tour="nav">
      <button type="button" className={styles.addPlus} aria-label="add" aria-haspopup="dialog" data-add-plus="" onClick={e => {
        // (Safari does not focus a button it is tapped on: the sheet gives
        // focus back to whatever had it, so the plus takes it first)
        e.currentTarget.focus({ preventScroll: true })
        openAdd()
      }}>
        <svg width="17" height="17" viewBox="0 0 17 17" aria-hidden="true" focusable="false">
          <path d="M8.5 0V17M0 8.5H17" fill="none" stroke="currentColor" strokeWidth="2.2" />
        </svg>
      </button>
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
    </nav>
  )
}

