import { useState } from 'react'
import { needName } from '../../lib/constants'
import { Chip, Label } from '../../components/bloom/index.jsx'
import RoseSwitch from './RoseSwitch'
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
     label            the row's heading
     withAnchor       a bloom's capture (51e): the "make it a rose" row above
                      the tags (anchor: its value). While it is on, "on
                      today" is not shown, because a rose is on Today already;
                      what it was set to is kept, and comes back if the
                      switch goes off.
     anchorNote       where a line is written there is no switch (a line
                      becomes a rose from the line itself): a draft that
                      already has it on keeps it, and this small line says so
     todayNote        where a line is written: a small line under the row
                      while "on today" is on (what the chip does there). */
export default function CaptureTags({ onToday, needId, custom = null, needs = [], userId = null, set, label = 'tag it · all optional', withAnchor = false, anchor = false, anchorNote = null, todayNote = null, noToday = false }) {
  const [open, setOpen] = useState(null) // 'need' | 'tag' | null
  const own = useOwnTags(userId)
  // (noToday, phase 52: a thorn is never on Today, so it has no such chip)
  const rose = (withAnchor && !!anchor) || noToday
  return (
    <div className={withAnchor ? styles.withRose : undefined}>
    {withAnchor && <RoseSwitch on={!!anchor} onChange={next => set({ anchor: next })} />}
    <div className={`${styles.tags} ${withAnchor ? styles.tagsUnderRose : ''}`}>
      <Label faint as="div">{label}</Label>
      <div className={styles.chips}>
        {!rose && <Chip small on={!!onToday} onClick={() => set({ onToday: !onToday })}>on today</Chip>}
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
      {/* each note only while what it is about is on, so neither reads as if
          it applied to everything being kept (33b). A bloom's "on today" has
          no note, and its rose row says what it does itself. */}
      {!withAnchor && anchorNote && anchor && <Label faint as="p" className={styles.note} data-note="anchor">{anchorNote}</Label>}
      {!rose && onToday && todayNote && <Label faint as="p" className={styles.note} data-note="today">{todayNote}</Label>}
      {open === 'tag' && (
        <OwnTagPicker
          tags={own.tags}
          add={own.add}
          value={custom}
          onPick={label => { set({ custom: label }); setOpen(null) }}
        />
      )}
    </div>
    </div>
  )
}
