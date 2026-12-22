import { useState } from 'react'
import { needName } from '../../lib/constants'
import { Chip, Label } from '../../components/bloom/index.jsx'
import styles from './CaptureTags.module.css'

/* The tags, after the capture, all optional and independent: "on today" (a
   toggle; on when it came from Today's add square) and "+ need", which opens
   the person's mandala needs. A need once chosen shows as its own chip: tap
   it to change it, or tap the chosen need again to clear it. Both can be on.
     onToday, needId  the draft's
     needs            the person's mandala needs, [{ id, name }]
     set              (patch) => void, as the draft's */
export default function CaptureTags({ onToday, needId, needs = [], set }) {
  const [open, setOpen] = useState(false) // the need chips
  return (
    <div className={styles.tags}>
      <Label faint as="div">tag it · all optional</Label>
      <div className={styles.chips}>
        <Chip small on={!!onToday} onClick={() => set({ onToday: !onToday })}>on today</Chip>
        {open ? needs.map(n => (
          <Chip key={n.id} small on={needId === n.id} onClick={() => { set({ needId: needId === n.id ? null : n.id }); setOpen(false) }}>{n.name}</Chip>
        )) : (
          <Chip small on={!!needId} onClick={() => setOpen(true)} aria-label={needId ? `need: ${needName(needId)}, change it` : 'add a need'}>
            {needId ? needName(needId) : '+ need'}
          </Chip>
        )}
      </div>
    </div>
  )
}
