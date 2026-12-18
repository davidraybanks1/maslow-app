import { useState } from 'react'
import { fmtTime, MAX_ITEMS } from '../../lib/practiceTypes'
import { Tick, Label, Go } from '../../components/bloom/index.jsx'
import styles from './TodayBloom.module.css'

/* An open checklist or ritual in the Bloom Scroll's own type: ticks, ruled
   rows, mono labels. Same data and the same callbacks as the old panels
   (PracticeRow's ChecklistPanel and RitualPanel); only the look is new. */

export function BloomChecklistPanel({ st, onToggleItem, onAddItem, onEdit }) {
  const { cfg } = st
  const [draft, setDraft] = useState('')
  function add() { if (onAddItem(draft)) setDraft('') }
  return (
    <div className={styles.bp}>
      <div className={styles.bpHead}>
        <Label faint>{cfg.need === 'all' ? 'items' : `any ${cfg.need} of ${st.items.length}`}</Label>
        <Label faint>{st.ticked} of {st.required}</Label>
      </div>
      {st.items.map((item, i) => {
        const time = cfg.reset === 'same' ? cfg.times?.[i] : null
        return (
          <div key={`${i}-${item}`} className={styles.bpItem}>
            <button type="button" className={styles.bpTick} aria-pressed={!!st.ticks[i]} onClick={() => onToggleItem(i)}>
              <Tick on={!!st.ticks[i]} />
              <span className={st.ticks[i] ? styles.bpDone : ''}>{item}</span>
            </button>
            {time
              ? <Label faint>{fmtTime(time).toLowerCase()}</Label>
              : cfg.reset === 'same' && onEdit ? <Go onClick={onEdit} aria-label={`remind me about ${item}`}>+ remind me</Go> : null}
          </div>
        )
      })}
      {cfg.reset === 'daily' && (
        <>
          {st.items.length < MAX_ITEMS && (
            <div className={styles.bpAdd}>
              <input
                className={styles.bpInput}
                value={draft}
                onChange={e => setDraft(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') add() }}
                placeholder="add something for today"
                maxLength={60}
                autoComplete="off"
                aria-label="add something for today"
              />
              <Go onClick={add} aria-label="add item">+ add</Go>
            </div>
          )}
          <Label faint as="p" className={styles.bpNote}>this list starts fresh each day.</Label>
        </>
      )}
      {onEdit && <button type="button" className={styles.bpEdit} onClick={onEdit}>edit list</button>}
    </div>
  )
}

export function BloomRitualPanel({ cfg, onEdit }) {
  return (
    <div className={styles.bp}>
      {cfg.anchor && (
        <div className={styles.bpBlock}><Label faint as="div">begins</Label><p>{cfg.anchor}</p></div>
      )}
      <div className={styles.bpBlock}>
        <Label faint as="div">steps</Label>
        <ol className={styles.bpSteps}>
          {cfg.steps.map((s, i) => <li key={i}><Label faint>{i + 1}</Label><span>{s}</span></li>)}
        </ol>
      </div>
      {cfg.setting && <div className={styles.bpBlock}><Label faint as="div">setting</Label><p>{cfg.setting}</p></div>}
      {cfg.closing && <div className={styles.bpBlock}><Label faint as="div">ends with</Label><p>{cfg.closing}</p></div>}
      {onEdit && <button type="button" className={styles.bpEdit} onClick={onEdit}>edit ritual</button>}
    </div>
  )
}
