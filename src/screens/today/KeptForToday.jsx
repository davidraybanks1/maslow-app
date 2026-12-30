import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { shortDate } from '../../lib/bloom'
import { keptForToday, isLine, tileKind, tileText, tileMarks, anchorItems, anchorKindWord, linkFace } from '../../lib/todayBloom'
import { packWall, TYPE, shuffleWall } from '../../lib/scrollWall'
import { useImageRatios } from '../../lib/imageRatio'
import { weaveAnchors, ANCHOR_WORD } from '../../lib/anchors'
import { firstWords } from '../../lib/dayLines'
import { frameSize } from '../../lib/overHost'
import { useOpenSet, takeAtLoad } from '../../lib/openSet'
import { Tile, Label } from '../../components/bloom/index.jsx'
import { OpenCards } from './OpenCard'
import { playRow, warmSounds } from './SoundOpen'
import * as player from '../../lib/soundPlayer'
import { overlayText } from '../../lib/overlay'
import SectionHead from './SectionHead'
import styles from './TodayBloom.module.css'

/* "Kept for today": what the person tagged "today", with the day's anchors
   woven through it. A finite list; it simply ends (no closing line).
   On Today's wall (scroll) the faces carry only their content, no dot. A
   tap opens any card full screen (OpenCard, phase 37), the anchors' card;
   on a desktop it is on the right side. The opened card's "on today" chip
   takes it off today.
   What is open, and the set it is one of, is the wall's (phase 50;
   lib/openSet): everything on the wall, the day's anchors and the tagged
   lines included, in reading order: by each tile's place, top to bottom,
   then left to right (not the packer's list order, which can differ). The
   order is fixed as ids when a card is opened, so reading an anchor, which
   draws the wall again, never moves it under the finger. One taken off
   today while it is open stays on the screen, its chip off, and is out of
   the set once the person moves on. */
// For a need's focus: onlyToday false, a title ("kept for movement") and a
// hint of its own; every row tagged with the need, its dot showing whether it
// is also on Today.
// scroll: Today's scroll wall (packWall): photos at their own proportions,
// text as tall as its words, running off the screen's edges: 4 columns on a
// phone (both edges); on a desktop 6 to 8 by the room there is, running off
// the right edge only. Otherwise the plain two-column grid.
// bare: the wall alone (threads): no heading or hint.
// onOpen(row, ids): the plain grid (a need's page): the screen opens the
// card itself; ids is the grid's order, for its set.
// lines: Today's wall (phase 33): a written line tagged "on today" is a tile
// here too, the tile a words entry gets, in the wall's order like any other;
// opened, it offers only what a line can do (OpenCard asLine). An anchor
// that is also on today is there once, as the anchor. Not on a need's page
// or on threads.
// headline: Today's header ("blooms"): the section header Today's three
// sections share (SectionHead: the ink rule, then a small mono label), with
// nothing beside it; without it the heading is the title and its count.
// editMode / onEditMode: Today's edit square, black, closing the wall's first
// row on the right (the first bloom starts it). Off, an opened card
// is read-only (it shows what is saved, and a tap folds it); on, it opens with
// all its edit options and every card says so. Without onEditMode (threads)
// there is no edit square and opened cards are always editable.
// order: Today's fresh order, { seed, first } (useWallSeed): the cards in
// shuffleWall's order, the ones just added first. Without it (threads, a
// need's focus) the cards keep keptForToday's order.
// anchors: the day's picked anchors (pickAnchors), woven through the wall
// (weaveAnchors) after the fresh order; an anchor that is also on today is
// there once, as an anchor. anchorsRead: the ids read this visit (useAnchors'
// visitRead), which is what decides how an anchor tile looks; one read
// earlier today shows its words again on a fresh open.
// Any anchor tile opens the anchor card (read or not).
// onAnchorLeft(id): an anchor that was the one shown was left, by a swipe,
// an arrow or closing: that is what counts as read (useAnchors' read). One
// that was only beside the card in a swipe that settled back was not shown.
// mood: an opened card's editor offers its mood too (threads).
export default function KeptForToday({ rows, onToggle, onImage, onOpen, error, notice = null, desk = false, onlyToday = true, title = 'on today', hint, empty, scroll = false, userId, canvas, bare = false, headline, lines = false, editMode = false, onEditMode, order, anchors = [], anchorsRead = [], onAnchorLeft, mood = false }) {
  const editable = onEditMode ? editMode : true
  const [cut, setCut] = useState({}) // id -> its words don't all fit its tile
  const deskCols = useDeskCols(scroll && desk)
  const cols = desk ? deskCols.cols : 4
  // (a card's place depends only on the seed and its own id, so taking one
  // away leaves the others' order as it was)
  // (worked out again only when what is on the wall changes, phase 50: a
  // move from one open card to the next draws the app again, and a wall of
  // two hundred must not be drawn again with it)
  const seed = order?.seed
  const first = order?.first
  const items = useMemo(() => {
    const anchorIds = new Set(anchors.map(r => r.id))
    const listed = keptForToday(rows, null, { onlyToday, without: anchorIds, lines })
    const woven = anchorItems(anchors, firstWords)
    return weaveAnchors(seed != null ? shuffleWall(listed, seed, first) : listed, woven)
  }, [rows, anchors, onlyToday, lines, seed, first])
  const total = items.length // the blooms shown, and the anchors
  // a rose on the wall (51c): its card as that bloom's would be, and its foot
  const anchorState = it => (it.anchor ? { read: anchorsRead.includes(it.source.id), line: it.source.kind == null } : undefined)
  const tile = (it, grid = {}) => (
    <Tile
      key={it.id}
      kind={tileKind(it.row)}
      bg={it.row.tile_bg || undefined}
      marks={tileMarks(it.row)}
      text={tileText(it.row)}
      link={tileKind(it.row) === 'link' ? linkFace(it.row) : undefined}
      imageUrl={it.row.image_url || undefined}
      overlay={it.row.overlay || undefined}
      peaks={it.row.audio_peaks || undefined}
      ms={it.row.audio_ms || undefined}
      meta={shortDate(it.row.date_key || it.row.created_at)}
      // on the wall the dot is gone: the opened card's chip is the control
      onToday={scroll ? undefined : !!it.row.on_today}
      onToggleToday={scroll ? undefined : () => onToggle(it.row)}
      todayLabel={it.row.on_today ? 'take off today' : 'put on today'}
      onOpen={onOpen ? () => onOpen(it.row, items.map(x => x.id)) : it.row.image_url && tileKind(it.row) === 'photo' ? () => onImage?.(it.row.image_url) : undefined}
      {...grid}
      anchor={anchorState(it)}
    />
  )
  // (add lives in the bottom bar and the side panel now. The edit square is
  // listed first; the packer sets it in the last column of the first row and
  // hands it back after that row's cards)
  const tools = scroll && onEditMode ? [{ type: 'edit', id: 'edit' }] : []
  // Nothing splits (phase 37): the card opens full screen over the wall
  // (OpenCard), which stays exactly as it was underneath.
  const wall = [...tools, ...items]
  const openDom = id => `kept-open-${id}`
  const ratios = useImageRatios(rows)
  // a sound plays from the tap that opens it: its URL is signed ahead; and
  // leaving Today (this going) stops whatever plays
  useEffect(() => { if (scroll) warmSounds(rows) }, [scroll, rows])
  useEffect(() => () => player.stop(), [])
  const [whole, setWhole] = useState({}) // id -> a long entry's words all fit its tile (no fade)
  const wallWidth = useWallWidth(scroll, desk)
  const ratioKey = Object.keys(ratios).map(k => `${k}:${ratios[k]}`).join('|')
  const hasEdit = tools.length > 0
  const { packed, reading, byId } = useMemo(() => {
    const packed = scroll && wall.length ? packWall(wall, { cols, width: wallWidth.width, ratios }) : null
    // the order the person sees: by each tile's place, top to bottom, then
    // left to right
    const reading = packed
      ? packed.tiles.filter(t => t.item).sort((a, b) => Math.round(a.top) - Math.round(b.top) || a.left - b.left).map(t => t.item.id)
      : items.map(it => it.id)
    return { packed, reading, byId: new Map(items.map(it => [it.id, it])) }
  }, [items, scroll, hasEdit, cols, wallWidth.width, ratioKey])
  // (what the tiles call is the newest the screen gave, whenever they were drawn)
  const fns = useRef(null)
  fns.current = { onEditMode }
  // (an anchor's card shows the row itself; one that has left the wall is
  // still the person's row for as long as it is open)
  const rowOf = id => { const it = byId.get(id); return it ? (it.anchor ? it.source : it.row) : rows.find(r => r.id === id) || null }
  const set = useOpenSet({
    rowOf,
    has: id => byId.has(id),
    onLeft: id => { if (byId.get(id)?.anchor) onAnchorLeft?.(id) },
  })
  // the window was loaded again with a card of this wall open: it is open
  // again (an anchor stays open over a reload, as it always did)
  // (the wall may still be filling then: until the person moves, the set is
  // the wall as it comes to be)
  const again = useRef(null)
  useEffect(() => {
    if (!scroll || !reading.length) return
    const id = takeAtLoad(reading)
    if (id) { again.current = { id, n: reading.length, shown: false }; set.openAt(id, reading); return }
    const a = again.current
    if (!a) return
    // (it is not the one shown until the draw after it was opened)
    if (set.id === a.id && !set.moved) a.shown = true
    else if (a.shown || set.id) { again.current = null; return }
    if (reading.length !== a.n && reading.includes(a.id)) { a.n = reading.length; set.openAt(a.id, reading) }
  })
  const cardFor = (row, id) => {
    const it = byId.get(id)
    if (it?.anchor) return { anchor: true, read: anchorsRead.includes(id) }
    return { id: openDom(id), userId, canvas, onToggle, editable, asLine: lines && isLine(row), mood }
  }
  const grid = key => {
    if (!packed) return null
    const wall = packed
    return (
      <div className={desk ? styles.bleedDesk : styles.bleed}>
        <div ref={wallWidth.ref} className={`${styles.wall} ${desk ? styles.wallDesk : ''}`} style={{ height: Math.ceil(wall.height) }} data-wall={key}>
          {wall.tiles.map(t => {
            const place = { left: t.left, top: t.top, width: t.width, height: t.h }
            // edit: a black square; on, it reads "done". Any open card stays open.
            if (t.kind === 'edit') return (
              <button
                key="edit"
                type="button"
                data-edit-square=""
                className={`${styles.editSq} ${t.edgeR ? styles.editSqEdge : ''} ${styles.wallTile}`}
                style={place}
                aria-pressed={editMode}
                onClick={() => fns.current.onEditMode(!editMode)}
              >
                <span className={styles.editWord}>{editMode ? 'done' : 'edit'}</span>
              </button>
            )
            const long = t.kind === 'long'
            const own = t.item.row
            const id = t.item.id
            // a short entry or quote: its words at the largest size that
            // fits its shape; if they don't all fit, it opens in place
            const fitType = TYPE[t.kind]?.[t.shape]
            return (
              <div key={id} className={styles.wallTile} style={place} data-wall-id={id} data-shape={t.shape} data-long={long ? '' : undefined} data-edge-l={t.edgeL && !desk ? '' : undefined} data-edge-r={t.edgeR && !desk ? '' : undefined}>
                {tile(t.item, {
                  className: styles.scrollTile,
                  style: { width: '100%', height: '100%' },
                  fit: long ? 'long' : t.w === 1 ? 'small' : undefined,
                  whole: long && !!whole[id],
                  fitType,
                  cut: !!fitType && !!cut[id],
                  onCut: fitType ? v => setCut(c => (!!c[id] === v ? c : { ...c, [id]: v })) : undefined,
                  narrow: t.w === 1,
                  edgeL: t.edgeL && !desk, // a desktop wall runs off the right only
                  edgeR: t.edgeR,
                  dark: true,
                  // nothing on the face but the content; a photo is named for a
                  // screen reader by its own words, or as a photo and its date
                  bare: true,
                  label: own && tileKind(own) === 'photo'
                    ? [overlayText(own.overlay) || 'photo', shortDate(own.date_key || own.created_at)].filter(Boolean).join(', ')
                    : own && tileKind(own) === 'sound'
                    ? ['sound', `${Math.round((own.audio_ms || 0) / 1000)} seconds`, (own.entry || '').trim()].filter(Boolean).join(', ')
                    : undefined,
                  // any card opens full screen, an anchor read or not, as
                  // one of the wall's set in the order it is in now
                  onOpen: () => {
                    // a sound starts here, in the tap (never on load, and
                    // never an anchor's); another card opening stops the
                    // one before
                    if (t.kind === 'sound' && !t.item.anchor) playRow(own)
                    else player.stop()
                    set.openAt(id, reading)
                  },
                  // an anchor is named as one, read or not (its words, a line's first few)
                  ...(t.item.anchor ? { label: anchorLabel(t.item, anchorsRead.includes(t.item.source.id)) } : {}),
                })}
                {/* edit mode is on: a quiet dashed frame on every card */}
                {onEditMode && editMode && <span className={styles.editCue} aria-hidden="true" data-edit-cue="" />}
              </div>
            )
          })}
        </div>
      </div>
    )
  }
  // (the tiles are drawn again only when the wall, how an anchor looks, or
  // edit mode changes: not when a card opens, moves on or closes)
  const readKey = anchorsRead.join('|')
  const hasEditMode = !!onEditMode
  const gridEl = useMemo(() => grid('before'), [packed, readKey, editMode, hasEditMode, cut, whole, desk])
  // after drawing: a long entry whose words all fit shows them in full
  const sectionRef = deskCols.ref
  useLayoutEffect(() => {
    if (!scroll) return
    const root = sectionRef.current
    if (!root) return
    // a long entry whose words all fit shows them in full: no fade, no "read more"
    const fits = {}
    for (const el of root.querySelectorAll('[data-wall-id][data-long]')) {
      const text = el.querySelector('p')
      if (!text) continue
      // (the words may be cut inside their own box, or by the tile's foot)
      // (a rose's card ends where its foot begins)
      const foot = el.querySelector('[data-rose-foot]')?.offsetHeight || 0
      const ok = text.scrollHeight <= text.clientHeight + 1 && text.getBoundingClientRect().bottom <= el.getBoundingClientRect().bottom - foot - 10
      if (ok !== !!whole[el.dataset.wallId]) fits[el.dataset.wallId] = ok
    }
    if (Object.keys(fits).length) setWhole(w => ({ ...w, ...fits }))
  })
  // a hint only when the screen gives one (a need's focus); Today has none
  return (
    <section ref={deskCols.ref} className={bare ? '' : `${styles.kept} ${headline ? styles.keptLed : ''} ${items.length > 0 ? styles.keptFilled : ''}`} {...(bare ? {} : { 'aria-labelledby': 'bloom-kept' })}>
      {!bare && <>
      {headline
        ? <SectionHead id="bloom-kept" desk={desk}>{headline}</SectionHead>
        : (
          <div className={styles.keptHead}>
            <Label id="bloom-kept" as="h2" className={styles.keptTitle}>{title} · {total} {total === 1 ? 'thing' : 'things'}</Label>
          </div>
        )}
      {hint && <p className={styles.keptHint}>{hint}</p>}
      </>}
      {error && <p className={styles.keptError} role="alert">{error}</p>}
      {notice}
      {scroll && wall.length > 0 ? (
        <>
          {gridEl}
          {items.length === 0 && !bare && (
            <p className={styles.quiet}>{empty || 'nothing on today yet.'}</p>
          )}
        </>
      ) : bare ? null : items.length > 0 ? (
        <div className={styles.grid}>
          {items.map(it => tile(it))}
        </div>
      ) : (
        <p className={styles.quiet}>{empty || 'nothing on today yet.'}</p>
      )}
      {/* (the one that is open may have left the wall: taken off today
          while open, it stays until the person moves on) */}
      {scroll && <OpenCards set={set} card={cardFor} />}
    </section>
  )
}

// A screen reader's name for a rose's tile: what it is, read this visit or
// not, and its words as the tile shows them (read or not: the content stays).
function anchorLabel(item, read) {
  const row = item.source
  const words = item.row.kind === 'link' ? linkFace(row).lead : (item.row.entry || '').trim()
  return [`${ANCHOR_WORD.replace(/s$/, '')}, ${anchorKindWord(row)}`, read ? 'read' : 'not read yet', words].filter(Boolean).join(', ')
}

// A desktop grid's columns: 6 to 8, by the width it has (about 110px each).
function useDeskCols(on) {
  const ref = useRef(null)
  const [cols, setCols] = useState(6)
  useEffect(() => {
    const el = ref.current
    if (!on || !el || typeof ResizeObserver === 'undefined') return
    const fit = () => setCols(Math.max(6, Math.min(8, Math.floor((el.clientWidth + 8) / 118))))
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [on])
  return { ref, cols }
}

// The wall's width in px (it is wider than its column: it runs off the edges).
function useWallWidth(on, desk) {
  const ref = useRef(null)
  const [width, setWidth] = useState(() => (typeof window !== 'undefined' && !desk ? frameSize().w + 26 : 760))
  const last = useRef(width)
  useLayoutEffect(() => {
    const el = ref.current
    if (!on || !el) return
    // Only a width that has changed is set (phase 44). This runs after every
    // draw, and setting the same width again right after another change
    // (a long entry found to fit, then not) made the wall draw again each
    // time, without end, until the page stopped.
    const fit = () => {
      const w = el.clientWidth
      if (!w || w === last.current) return
      last.current = w
      setWidth(w)
    }
    fit()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  })
  return { ref, width }
}
