import { useState } from 'react'
import { needName } from '../../lib/constants'
import { Chip, Label } from '../../components/bloom/index.jsx'
import { useOwnTags, OwnTagPicker } from './OwnTag'
import styles from './CaptureTags.module.css'

/* The tags, after the capture, all optional and independent: "on today" (a
   toggle; on when it came from "add to your scroll"), "+ need", which opens
   the person's mandala needs, and "+ your tag", which opens their own tags
   and a field for a new one. A need or a tag once chosen shows as its own
   chip: tap it to change it, or tap the chosen one again to clear it. All
   three can be on.
     onToday, needId, custom  the draft's (custom: the tag's label)
     needs            the person's mandala needs, [{ id, name }]
     userId           for their own tags
     set              (patch) => void, as the draft's
     label            the row's heading */
export default function CaptureTags({ onToday, needId, custom = null, needs = [], userId = null, set, label = 'tag it · all optional' }) {
  const [open, setOpen] = useState(null) // 'need' | 'tag' | null
  const own = useOwnTags(userId)
  return (
    <div className={styles.tags}>
      <Label faint as="div">{label}</Label>
      <div className={styles.chips}>
        <Chip small on={!!onToday} onClick={() => set({ onToday: !onToday })}>on today</Chip>
        {open === 'need' ? needs.map(n => (
          <Chip key={n.id} small on={needId === n.id} onClick={() => { set({ needId: needId === n.id ? null : n.id }); setOpen(null) }}>{n.name}</Chip>
        )) : (
          <Chip small on={!!needId} onClick={() => setOpen('need')} aria-label={needId ? `need: ${needName(needId)}, change it` : 'add a need'}>
            {needId ? needName(needId) : '+ need'}
          </Chip>
        )}
        {open !== 'need' && (
          <Chip small on={!!custom} aria-expanded={open === 'tag'} onClick={() => setOpen(open === 'tag' ? null : 'tag')} aria-label={custom ? `your tag: ${custom}, change it` : 'add your tag'}>
            {custom || '+ your tag'}
          </Chip>
        )}
      </div>
      {open === 'tag' && (
        <OwnTagPicker
          tags={own.tags}
          add={own.add}
          value={custom}
          onPick={label => { set({ custom: label }); setOpen(null) }}
        />
      )}
    </div>
  )
}
