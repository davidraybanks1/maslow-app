import { useState } from 'react'
import { LENSES, shortDate } from '../../lib/bloom'
import { keptForToday, tileKind, tileText, packScroll } from '../../lib/todayBloom'
import { Tile, Label } from '../../components/bloom/index.jsx'
import styles from './TodayBloom.module.css'

/* "Kept for today": what the person tagged today with the red dot, then their
   notes to self as plain tiles (so nothing that used to be on Today goes
   missing). Tapping a dot takes that thing off today. A finite list: it ends
   with "that's all n." */
// For a need's focus: onlyToday false, a title ("kept for movement") and a
// hint of its own; every row tagged with the need, its dot showing whether it
// is also on Today.
// scroll: Today's scroll grid (packScroll), `cols` columns of tiles in
// different sizes that run off the screen's edges; otherwise the plain
// two-column grid.
export default function KeptForToday({ rows, deck = [], onToggle, onOpenNote, onImage, onOpen, error, desk = false, onlyToday = true, title = 'kept for today', hint, empty, scroll = false, cols = 4 }) {
  const [lens, setLens] = useState('all')
  const items = keptForToday(rows, deck, lens, { onlyToday })
  const tagged = rows.filter(r => !onlyToday || r.on_today).length
  const total = tagged + deck.filter(c => (c.text || '').trim()).length
  const tile = (it, grid = {}) => it.type === 'note' ? (
    <Tile key={it.id} kind="note" text={it.card.text} onOpen={onOpenNote} {...grid} />
  ) : (
    <Tile
      key={it.id}
      kind={tileKind(it.row)}
      text={tileText(it.row)}
      imageUrl={it.row.image_url || undefined}
      overlay={it.row.overlay || undefined}
      lens={it.row.lens || undefined}
      meta={shortDate(it.row.date_key || it.row.created_at)}
      onToday={!!it.row.on_today}
      onToggleToday={() => onToggle(it.row)}
      todayLabel={it.row.on_today ? 'take this off today' : 'keep this for today'}
      onOpen={onOpen ? () => onOpen(it.row) : it.row.image_url && tileKind(it.row) === 'photo' ? () => onImage?.(it.row.image_url) : undefined}
      {...grid}
    />
  )
  const packed = scroll && items.length > 0 ? packScroll(items, cols) : null
  return (
    <section className={styles.kept} aria-labelledby="bloom-kept">
      <div className={`${styles.keptHead} ${scroll ? styles.keptHeadScroll : ''}`}>
        <Label id="bloom-kept" as="h2" className={styles.keptTitle}>{title} · {total} {total === 1 ? 'thing' : 'things'}</Label>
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
      </div>
      <p className={`${styles.keptHint} ${scroll ? styles.keptHintScroll : ''}`}>
        {hint || (desk
          ? 'the dot is your “today” tag. tap it to take something off. tag anything from the scroll to bring it here.'
          : 'tap the dot to take something off today.')}
      </p>
      {error && <p className={styles.keptError} role="alert">{error}</p>}
      {packed ? (
        <div className={styles.bleed}>
          <div className={`${styles.scrollGrid} ${packed.padTop ? styles.scrollPad : ''}`} style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
            {packed.tiles.map(t => tile(t.item, {
              className: styles.scrollTile,
              style: { gridColumn: `${t.col + 1} / span ${t.w}`, gridRow: `${t.row + 1} / span ${t.h}` },
              fit: t.shape === 'long' ? 'long' : t.h > 1 ? undefined : t.w === 1 ? 'small' : 'row',
              narrow: t.w === 1,
              edgeL: t.edgeL,
              edgeR: t.edgeR,
              dark: true,
            }))}
          </div>
        </div>
      ) : items.length > 0 ? (
        <div className={styles.grid}>
          {items.map(it => tile(it))}
        </div>
      ) : (
        <p className={styles.quiet}>
          {lens === 'all' ? (empty || 'nothing kept for today yet.') : `nothing ${title} seen as ${lens}.`}
        </p>
      )}
      {items.length > 0 && <Label faint as="p" className={styles.keptEnd}>{`that’s all ${items.length}.`}</Label>}
    </section>
  )
}
