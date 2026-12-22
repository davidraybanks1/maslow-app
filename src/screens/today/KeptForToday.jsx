import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { LENSES, shortDate } from '../../lib/bloom'
import { keptForToday, tileKind, tileText, tileMarks } from '../../lib/todayBloom'
import { packWall, noteField, TYPE, shuffleWall } from '../../lib/scrollWall'
import { useImageRatios } from '../../lib/imageRatio'
import { Tile, Label } from '../../components/bloom/index.jsx'
import KeptOpen, { NoteOpen } from './KeptOpen'
import { playRow, warmSounds } from './SoundOpen'
import * as player from '../../lib/soundPlayer'
import { overlayText } from '../../lib/overlay'
import styles from './TodayBloom.module.css'
import addStyles from './AddSheet.module.css'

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
// onAdd: the grid starts with the add square (always first, even with nothing
// kept); onAdd(box) gets the square's box, so a phone can lift it above the dim.
// bare: the wall alone (threads): no heading, lenses, hint or end line.
// openId / onOpenId: which card is open, when the screen keeps it (so one
// card is open across several walls); otherwise the wall keeps its own.
// openProps: more for the opened card (KeptOpen), as threads' inspo actions.
// more: a link at the right of the heading (Today's "more by need →"); the
// lenses then sit on the hint's line.
// editMode / onEditMode: Today's edit square, beside add. Off, an opened card
// is read-only (it shows what is saved, and a tap folds it); on, it opens with
// all its edit options and every card says so. Without onEditMode (threads)
// there is no edit square and opened cards are always editable.
// order: Today's fresh order, { seed, first } (useWallSeed): the cards in
// shuffleWall's order, the ones just added first. Without it (threads, a
// need's focus) the cards keep keptForToday's order.
export default function KeptForToday({ rows, deck = [], onToggle, onOpenNote, onImage, onOpen, error, desk = false, onlyToday = true, title = 'inspo', hint, empty, scroll = false, userId, canvas, onNoteSaved, onAdd, addOpen = false, bare = false, openId: shownId, onOpenId, openProps, more, editMode = false, onEditMode, order }) {
  const editable = onEditMode ? editMode : true
  const [lens, setLens] = useState('all')
  const [ownOpenId, setOwnOpenId] = useState(null) // the card opened in place on the wall
  const openId = onOpenId ? shownId : ownOpenId
  const setOpenId = onOpenId || setOwnOpenId
  const [openField, setOpenField] = useState(null) // an opened note's field, as on its tile
  const [cut, setCut] = useState({}) // id -> its words don't all fit its tile
  const deskCols = useDeskCols(scroll && desk)
  const cols = desk ? deskCols.cols : 4
  // (a lens filters first; the order of what remains is unchanged, since each
  // card's place depends only on the seed and its own id)
  const listed = keptForToday(rows, deck, lens, { onlyToday })
  const items = order ? shuffleWall(listed, order.seed, order.first) : listed
  const tagged = rows.filter(r => !onlyToday || r.on_today).length
  const total = tagged + deck.filter(c => (c.text || '').trim()).length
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
      lens={it.row.lens || undefined}
      meta={shortDate(it.row.date_key || it.row.created_at)}
      // on the wall the dot is gone: the opened card's chip is the control
      onToday={scroll ? undefined : !!it.row.on_today}
      onToggleToday={scroll ? undefined : () => onToggle(it.row)}
      todayLabel={it.row.on_today ? 'take off inspo' : 'put on today'}
      onOpen={onOpen ? () => onOpen(it.row) : it.row.image_url && tileKind(it.row) === 'photo' ? () => onImage?.(it.row.image_url) : undefined}
      {...grid}
    />
  )
  // a card opens in place: the grid splits round it, the tiles before it
  // above, the opened card across the full width, the rest placed again below
  const tools = scroll && onAdd ? [{ type: 'add', id: 'add' }, ...(onEditMode ? [{ type: 'edit', id: 'edit' }] : [])] : []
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
            if (t.kind === 'add') return (
              <button
                key="add"
                type="button"
                className={`${addStyles.addSq} ${styles.wallTile} ${t.edgeL && !desk ? addStyles.addSqEdge : ''}`}
                style={place}
                aria-label="add to your scroll"
                aria-haspopup="dialog"
                aria-expanded={addOpen}
                onClick={e => { setOpenId(null); onAdd(e.currentTarget.getBoundingClientRect()) }}
              >
                <span className={addStyles.addPlus} aria-hidden="true">+</span>
                <span className={addStyles.addWord} aria-hidden="true">add</span>
              </button>
            )
            // edit: outlined; on, inverted and "done". Any open card stays open.
            if (t.kind === 'edit') return (
              <button
                key="edit"
                type="button"
                className={`${styles.editSq} ${editMode ? styles.editSqOn : ''} ${styles.wallTile}`}
                style={place}
                aria-pressed={editMode}
                onClick={() => onEditMode(!editMode)}
              >
                <span className={addStyles.addWord}>{editMode ? 'done' : 'edit'}</span>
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
                  // any card opens here (another one open folds as it does)
                  onOpen: () => {
                    // a sound starts here, in the tap (never on load); another
                    // card opening stops the one before
                    if (t.kind === 'sound') playRow(own)
                    else player.stop()
                    setOpenId(id); setOpenField(t.field || null)
                  },
                  expanded: false,
                  controls: openDom(t.item),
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
  const lensGroup = (
    <div className={styles.lenses} role="group" aria-label="lens">
        <button type="button" className={`${styles.lensBtn} ${lens === 'all' ? styles.lensOn : ''}`} aria-pressed={lens === 'all'} aria-label="show all" onClick={() => setLens('all')}>all</button>
        {LENSES.map(l => (
          <button
            key={l.key}
            type="button"
            className={`${styles.lensBtn} ${lens === l.key ? styles.lensOn : ''}`}
            aria-pressed={lens === l.key}
            aria-label={`show ${l.key}`}
            title={l.key}
            onClick={() => setLens(l.key)}
          >{l.glyph}</button>
        ))}
      </div>
  )
  // a hint only when the screen gives one (a need's focus); Today has none
  const hintLine = hint ? <p className={styles.keptHint}>{hint}</p> : null
  return (
    <section ref={deskCols.ref} className={bare ? '' : styles.kept} {...(bare ? {} : { 'aria-labelledby': 'bloom-kept' })}>
      {!bare && <>
      <div className={styles.keptHead}>
        <Label id="bloom-kept" as="h2" className={styles.keptTitle}>{title} · {total} {total === 1 ? 'thing' : 'things'}</Label>
        {more || lensGroup}
      </div>
      {more ? (
        <div className={`${styles.keptSub} ${hintLine ? '' : styles.keptSubEnd}`}>
          {hintLine}
          {lensGroup}
        </div>
      ) : hintLine}
      </>}
      {error && <p className={styles.keptError} role="alert">{error}</p>}
      {scroll && wall.length > 0 ? (
        <>
          {grid(before, 'before')}
          {opened && (
            <div className={`${styles.openWrap} ${desk ? styles.openWrapDesk : ''}`}>
              {opened.type === 'note'
                ? <NoteOpen key={opened.id} card={opened.card} field={openField || noteField(opened.card)} id={openDom(opened)} userId={userId} onSaved={onNoteSaved} onFold={() => fold(opened.id)} editable={editable} />
                : <KeptOpen key={opened.id} row={opened.row} id={openDom(opened)} userId={userId} canvas={canvas} onToggle={onToggle} onImage={onImage} onFold={() => fold(opened.id)} editable={editable} {...openProps} />}
            </div>
          )}
          {grid(after, 'after')}
          {items.length === 0 && !bare && (
            <p className={styles.quiet}>
              {lens === 'all' ? (empty || 'nothing on today yet.') : `nothing ${title} seen as ${lens}.`}
            </p>
          )}
        </>
      ) : bare ? null : items.length > 0 ? (
        <div className={styles.grid}>
          {items.map(it => tile(it))}
        </div>
      ) : (
        <p className={styles.quiet}>
          {lens === 'all' ? (empty || 'nothing on today yet.') : `nothing ${title} seen as ${lens}.`}
        </p>
      )}
      {items.length > 0 && !bare && <Label faint as="p" className={styles.keptEnd}>{`that’s all ${items.length}.`}</Label>}
    </section>
  )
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
