import { useState } from 'react'
import { LENSES, lensGlyph } from '../../lib/bloom'
import { needName } from '../../lib/constants'
import { Chip, Label } from '../../components/bloom/index.jsx'
import styles from './CaptureTags.module.css'

/* The tags, after the capture, all optional: "● for today" (on when it came
   from Today's add square), "+ lens" and "+ need", each opening its chips. A
   lens or need once chosen shows as its own chip; tap it to change it.
     onToday, lens, needId  the draft's
     needs                  the person's needs, [{ id, name }]
     set                    (patch) => void, as the draft's */
export default function CaptureTags({ onToday, lens, needId, needs = [], set }) {
  const [open, setOpen] = useState(null) // 'lens' | 'need' | null
  return (
    <div className={styles.tags}>
      <Label faint as="div">tag it · all optional</Label>
      <div className={styles.chips}>
        <Chip small on={!!onToday} onClick={() => set({ onToday: !onToday })}>
          <span className={styles.dot} aria-hidden="true">●</span> for today
        </Chip>
        {open === 'lens' ? LENSES.map(l => (
          <Chip key={l.key} small on={lens === l.key} onClick={() => { set({ lens: lens === l.key ? null : l.key }); setOpen(null) }}>{l.glyph} {l.key}</Chip>
        )) : (
          <Chip small on={!!lens} onClick={() => setOpen('lens')} aria-label={lens ? `lens: ${lens}, change it` : 'add a lens'}>
            {lens ? `${lensGlyph(lens)} ${lens}` : '+ lens'}
          </Chip>
        )}
        {open === 'need' ? needs.map(n => (
          <Chip key={n.id} small on={needId === n.id} onClick={() => { set({ needId: needId === n.id ? null : n.id }); setOpen(null) }}>{n.name}</Chip>
        )) : (
          <Chip small on={!!needId} onClick={() => setOpen('need')} aria-label={needId ? `need: ${needName(needId)}, change it` : 'add a need'}>
            {needId ? needName(needId) : '+ need'}
          </Chip>
        )}
      </div>
    </div>
  )
}
