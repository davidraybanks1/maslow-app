import { useState } from 'react'
import { needName } from '../../lib/constants'
import { Chip, Label } from '../../components/bloom/index.jsx'
import InspoWhere from '../threads/InspoWhere'
import styles from './CaptureTags.module.css'

/* The tags, after the capture, all optional: "inspo" (on when it came from
   Today's add square) and "+ need", which opens its chips. Inspo on asks
   "where should it show?": on today, or with a need (one of the mandala's
   needs, which must be chosen). A need once chosen shows as its own chip;
   tap it to change it.
     onToday, inspoWhere, inspoNeed, needId  the draft's
     needs                  the person's mandala needs, [{ id, name }]
     set                    (patch) => void, as the draft's */
export default function CaptureTags({ onToday, inspoWhere, inspoNeed, needId, needs = [], set }) {
  const [open, setOpen] = useState(null) // 'need' | null
  const where = inspoWhere || (onToday ? 'today' : null)
  const inspo = !!where
  return (
    <div className={styles.tags}>
      <Label faint as="div">tag it · all optional</Label>
      <div className={styles.chips}>
        <Chip small on={inspo} onClick={() => set(inspo ? { onToday: false, inspoWhere: null, inspoNeed: null } : { onToday: true, inspoWhere: 'today', inspoNeed: null })}>
          inspo
        </Chip>
        {open === 'need' ? needs.map(n => (
          <Chip key={n.id} small on={needId === n.id} onClick={() => { set({ needId: needId === n.id ? null : n.id }); setOpen(null) }}>{n.name}</Chip>
        )) : (
          <Chip small on={!!needId} onClick={() => setOpen('need')} aria-label={needId ? `need: ${needName(needId)}, change it` : 'add a need'}>
            {needId ? needName(needId) : '+ need'}
          </Chip>
        )}
      </div>
      {inspo && (
        <InspoWhere
          where={where}
          needId={inspoNeed}
          needs={needs}
          onChange={({ where: w, needId: n }) => set({ onToday: w === 'today', inspoWhere: w, inspoNeed: w === 'need' ? n || null : null })}
        />
      )}
    </div>
  )
}
