import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { shortDate } from '../../lib/bloom'
import { keptForToday, tileKind, tileText, tileMarks, anchorItems, anchorKindWord } from '../../lib/todayBloom'
import { packWall, noteField, TYPE, shuffleWall } from '../../lib/scrollWall'
import { useImageRatios } from '../../lib/imageRatio'
import { weaveAnchors, isReadToday, anchorProgress, ANCHOR_WORD } from '../../lib/anchors'
import { firstWords } from '../../lib/dayLines'
import { Tile, Label, AnchorMark } from '../../components/bloom/index.jsx'
import KeptOpen, { NoteOpen } from './KeptOpen'
import { playRow, warmSounds } from './SoundOpen'
import * as player from '../../lib/soundPlayer'
import { overlayText } from '../../lib/overlay'
import styles from './TodayBloom.module.css'

/* "Kept for today": what the person tagged "today", then their notes to self
   as plain tiles (so nothing that used to be on Today goes missing). A finite
   list: it ends with "that's all n."
   On Today's wall (scroll) the faces carry only their content, no dot:
   tapping any card opens it in place across the full width (KeptOpen /
   NoteOpen), and its "● today" chip there takes it off today. */
// For a need's focus: onlyToday false, a title ("kept for movement") and a
// hint of its own; every row tagged with the need, its dot showing whether it
// is also on Today.
// scroll: Today's scroll wall (packWall): photos at their own proportions,
// text as tall as its words, running off the screen's edges: 4 columns on a
// phone (both edges); on a desktop 6 to 8 by the room there is, running off
// the right edge only. Otherwise the plain two-column grid.
// bare: the wall alone (threads): no heading, hint or end line.
// openId / onOpenId: which card is open, when the screen keeps it (so one
// card is open across several walls); otherwise the wall keeps its own.
// more: a link at the right of the heading (Today's "more by need →").
// editMode / onEditMode: Today's edit square, first on the wall. Off, an opened card
// is read-only (it shows what is saved, and a tap folds it); on, it opens with
// all its edit options and every card says so. Without onEditMode (threads)
// there is no edit square and opened cards are always editable.
// order: Today's fresh order, { seed, first } (useWallSeed): the cards in
// shuffleWall's order, the ones just added first. Without it (threads, a
// need's focus) the cards keep keptForToday's order.
// anchors: the day's picked anchors (pickAnchors), woven through the wall
// (weaveAnchors) after the fresh order; an anchor that is also on today is
// there once, as an anchor. today: the date key (read today or not).
// onOpenAnchor(row): any anchor tile opens the anchor card (read or not).
// practiceMarked: all read marked the practice (the end row says so).
export default function KeptForToday({ rows, deck = [], onToggle, onOpenNote, onImage, onOpen, error, desk = false, onlyToday = true, title = 'on today', hint, empty, scroll = false, userId, canvas, onNoteSaved, bare = false, openId: shownId, onOpenId, more, editMode = false, onEditMode, order, anchors = [], today = null, onOpenAnchor, practiceMarked = false }) {
  const editable = onEditMode ? editMode : true
  const [ownOpenId, setOwnOpenId] = useState(null) // the card opened in place on the wall
  const openId = onOpenId ? shownId : ownOpenId
  const setOpenId = onOpenId || setOwnOpenId
  const [openField, setOpenField] = useState(null) // an opened note's field, as on its tile
  const [cut, setCut] = useState({}) // id -> its words don't all fit its tile
  const deskCols = useDeskCols(scroll && desk)
  const cols = desk ? deskCols.cols : 4
  // (a card's place depends only on the seed and its own id, so taking one
  // away leaves the others' order as it was)
  const anchorIds = new Set(anchors.map(r => r.id))
  const listed = keptForToday(rows, null, { onlyToday, without: anchorIds })
  const woven = anchorItems(anchors, firstWords)
  const items = weaveAnchors(order ? shuffleWall(listed, order.seed, order.first) : listed, woven)
  const total = items.length // the blooms shown, and the anchors
  const progress = anchorProgress(anchors, today)
  const anchorState = it => (it.anchor ? { read: isReadToday(it.source, today), kind: anchorKindWord(it.source), line: it.source.kind == null } : undefined)
  const tile = (it, grid = {}) => it.type === 'note' ? (
    <Tile key={it.id} kind="note" text={it.card.text} field={noteField(it.card)} parts={it.card.parts} marks={it.card.marks || undefined} onOpen={onOpenNote} {...grid} />
  ) : (
    <Tile
      key={it.id}
      kind={tileKind(it.row)}
      bg={it.row.tile_bg || undefined}
      marks={tileMarks(it.row)}
      text={tileText(it.row)}
      imageUrl={it.row.image_url || undefined}
      overlay={it.row.overlay || undefined}
      peaks={it.row.audio_peaks || undefined}
      ms={it.row.audio_ms || undefined}
      meta={shortDate(it.row.date_key || it.row.created_at)}
      // on the wall the dot is gone: the opened card's chip is the control
      onToday={scroll ? undefined : !!it.row.on_today}
      onToggleToday={scroll ? undefined : () => onToggle(it.row)}
      todayLabel={it.row.on_today ? 'take off today' : 'put on today'}
      onOpen={onOpen ? () => onOpen(it.row) : it.row.image_url && tileKind(it.row) === 'photo' ? () => onImage?.(it.row.image_url) : undefined}
      {...grid}
      anchor={anchorState(it)}
    />
  )
  // a card opens in place: the grid splits round it, the tiles before it
  // above, the opened card across the full width, the rest placed again below
  // (add lives in the bottom bar and the side panel now: the wall leads with edit)
  const tools = scroll && onEditMode ? [{ type: 'edit', id: 'edit' }] : []
  const wall = [...tools, ...items]
  const at = openId ? wall.findIndex(it => it.id === openId) : -1
  const before = at >= 0 ? wall.slice(0, at) : wall
  const after = at >= 0 ? wall.slice(at + 1) : []
  const opened = at >= 0 ? wall[at] : null
  const openDom = it => `kept-open-${it.id}`
  const fold = id => {
    setOpenId(null)
    // focus back on the tile it opened from
    requestAnimationFrame(() => document.querySelector(`[aria-controls="${openDom({ id })}"]`)?.focus({ preventScroll: true }))
  }
  const ratios = useImageRatios(rows)
  // a sound plays from the tap that opens it: its URL is signed ahead; and
  // leaving Today (this going) stops whatever plays
  useEffect(() => { if (scroll) warmSounds(rows) }, [scroll, rows])
  useEffect(() => () => player.stop(), [])
  const [whole, setWhole] = useState({}) // id -> a long entry's words all fit its tile (no fade)
  const wallWidth = useWallWidth(scroll, desk)
  const grid = (list, key) => {
    if (!list.length) return null
    const wall = packWall(list, { cols, width: wallWidth.width, ratios })
    return (
      <div className={desk ? styles.bleedDesk : styles.bleed}>
        <div ref={key === 'before' ? wallWidth.ref : undefined} className={`${styles.wall} ${desk ? styles.wallDesk : ''}`} style={{ height: Math.ceil(wall.height) }} data-wall={key}>
          {wall.tiles.map(t => {
            const place = { left: t.left, top: t.top, width: t.width, height: t.h }
            // edit: outlined; on, inverted and "done". Any open card stays open.
            if (t.kind === 'edit') return (
              <button
                key="edit"
                type="button"
                className={`${styles.editSq} ${editMode ? styles.editSqOn : ''} ${t.edgeL && !desk ? styles.editSqEdge : ''} ${styles.wallTile}`}
                style={place}
                aria-pressed={editMode}
                onClick={() => onEditMode(!editMode)}
              >
                <span className={styles.editWord}>{editMode ? 'done' : 'edit'}</span>
              </button>
            )
            const long = t.kind === 'long'
            const own = t.item.type !== 'note' ? t.item.row : null
            const id = t.item.id
            // a note, short entry or quote: its words at the largest size that
            // fits its shape; if they don't all fit, it opens in place
            const fitType = TYPE[t.kind]?.[t.shape]
            return (
              <div key={id} className={styles.wallTile} style={place} data-wall-id={id} data-shape={t.shape} data-long={long ? '' : undefined} data-edge-l={t.edgeL && !desk ? '' : undefined} data-edge-r={t.edgeR && !desk ? '' : undefined}>
                {tile(t.item, {
                  className: styles.scrollTile,
                  style: { width: '100%', height: '100%' },
                  fit: long ? 'long' : t.w === 1 ? 'small' : undefined,
                  whole: long && !!whole[id],
                  ...(t.kind === 'note' ? { field: t.field } : {}),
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
                  // an anchor opens full screen, read or not; any other card
                  // opens here (another one open folds as it does)
                  onOpen: t.item.anchor ? () => { player.stop(); setOpenId(null); onOpenAnchor?.(t.item.source) } : () => {
                    // a sound starts here, in the tap (never on load); another
                    // card opening stops the one before
                    if (t.kind === 'sound') playRow(own)
                    else player.stop()
                    setOpenId(id); setOpenField(t.field || null)
                  },
                  expanded: t.item.anchor ? undefined : false,
                  controls: t.item.anchor ? undefined : openDom(t.item),
                  // an anchor is named as one, read or not (its words, a line's first few)
                  ...(t.item.anchor ? { label: anchorLabel(t.item, today) } : {}),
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
      const ok = text.scrollHeight <= text.clientHeight + 1 && text.getBoundingClientRect().bottom <= el.getBoundingClientRect().bottom - 10
      if (ok !== !!whole[el.dataset.wallId]) fits[el.dataset.wallId] = ok
    }
    if (Object.keys(fits).length) setWhole(w => ({ ...w, ...fits }))
  })
  // a hint only when the screen gives one (a need's focus); Today has none
  return (
    <section ref={deskCols.ref} className={bare ? '' : styles.kept} {...(bare ? {} : { 'aria-labelledby': 'bloom-kept' })}>
      {!bare && <>
      <div className={styles.keptHead}>
        <Label id="bloom-kept" as="h2" className={styles.keptTitle}>{title} · {total} {total === 1 ? 'thing' : 'things'}</Label>
        {progress.total > 0 || more ? (
          <span className={styles.keptHeadRight}>
            {progress.total > 0 && <Label faint as="span" data-anchor-count="">{`${ANCHOR_WORD} · ${progress.read} of ${progress.total}`}</Label>}
            {more}
          </span>
        ) : null}
      </div>
      {hint && <p className={styles.keptHint}>{hint}</p>}
      </>}
      {error && <p className={styles.keptError} role="alert">{error}</p>}
      {scroll && wall.length > 0 ? (
        <>
          {grid(before, 'before')}
          {opened && (
            <div className={`${styles.openWrap} ${desk ? styles.openWrapDesk : ''}`}>
              {opened.type === 'note'
                ? <NoteOpen key={opened.id} card={opened.card} field={openField || noteField(opened.card)} id={openDom(opened)} userId={userId} onSaved={onNoteSaved} onFold={() => fold(opened.id)} editable={editable} />
                : <KeptOpen key={opened.id} row={opened.row} id={openDom(opened)} userId={userId} canvas={canvas} onToggle={onToggle} onImage={onImage} onFold={() => fold(opened.id)} editable={editable} />}
            </div>
          )}
          {grid(after, 'after')}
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
      {items.length > 0 && !bare && (progress.allRead ? (
        // every anchor read: the end is a black row (and the practice, when
        // one was marked by it)
        <div className={styles.keptEndDone} data-anchors-done="">
          <span className={styles.keptEndWords}>
            <span className={styles.keptEndLine}>{endLine(items.length - progress.total, progress.total)}</span>
            {practiceMarked && <span className={styles.keptEndMarked}>reflection · practice marked</span>}
          </span>
          <AnchorMark variant="filled" size={30} />
        </div>
      ) : <Label faint as="p" className={styles.keptEnd}>{`that’s all ${items.length}.`}</Label>)}
    </section>
  )
}

// "that's all 5 blooms, and all 4 anchors." (just the anchors when they are all)
function endLine(blooms, anchors) {
  const a = `${anchors} ${anchors === 1 ? ANCHOR_WORD.replace(/s$/, '') : ANCHOR_WORD}`
  return blooms > 0
    ? `that’s all ${blooms} ${blooms === 1 ? 'bloom' : 'blooms'}, and all ${a}.`
    : `that’s all ${a}.`
}

// A screen reader's name for an anchor tile: what it is, read or not, and its
// words as the tile shows them.
function anchorLabel(item, today) {
  const row = item.source
  const read = isReadToday(row, today)
  const words = read ? '' : item.row.kind === 'link' ? (row.link_title || '') : (item.row.entry || '').trim()
  return [`${ANCHOR_WORD.replace(/s$/, '')}, ${anchorKindWord(row)}`, read ? 'read today' : 'not read yet', words].filter(Boolean).join(', ')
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
  const [width, setWidth] = useState(() => (typeof window !== 'undefined' && !desk ? window.innerWidth + 26 : 760))
  useLayoutEffect(() => {
    const el = ref.current
    if (!on || !el) return
    const fit = () => { if (el.clientWidth) setWidth(el.clientWidth) }
    fit()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  })
  return { ref, width }
}
