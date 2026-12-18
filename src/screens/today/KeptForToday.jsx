import { useState } from 'react'
import { LENSES, shortDate } from '../../lib/bloom'
import { keptForToday, tileKind, tileText } from '../../lib/todayBloom'
import { Tile, Label } from '../../components/bloom/index.jsx'
import styles from './TodayBloom.module.css'

/* "Kept for today": what the person tagged today with the red dot, then their
   notes to self as plain tiles (so nothing that used to be on Today goes
   missing). Tapping a dot takes that thing off today. A finite list: it ends
   with "that's all n." */
// For a need's focus: onlyToday false, a title ("kept for movement") and a
// hint of its own; every row tagged with the need, its dot showing whether it
// is also on Today.
export default function KeptForToday({ rows, deck = [], onToggle, onOpenNote, onImage, onOpen, error, desk = false, onlyToday = true, title = 'kept for today', hint, empty }) {
  const [lens, setLens] = useState('all')
  const items = keptForToday(rows, deck, lens, { onlyToday })
  const tagged = rows.filter(r => !onlyToday || r.on_today).length
  const total = tagged + deck.filter(c => (c.text || '').trim()).length
  return (
    <section className={styles.kept} aria-labelledby="bloom-kept">
      <div className={styles.keptHead}>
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
      <p className={styles.keptHint}>
        {hint || (desk
          ? 'the dot is your “today” tag. tap it to take something off. tag anything from the scroll to bring it here.'
          : 'tap the dot to take something off today.')}
      </p>
      {error && <p className={styles.keptError} role="alert">{error}</p>}
      {items.length > 0 ? (
        <div className={styles.grid}>
          {items.map(it => it.type === 'note' ? (
            <Tile key={it.id} kind="note" text={it.card.text} onOpen={onOpenNote} />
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
            />
          ))}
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
