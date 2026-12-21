import { Chip, Label } from '../../components/bloom/index.jsx'
import styles from './Threads.module.css'

/* "where should it show?": inspo on today, or with a need (the mandala's
   needs as chips; one must be chosen). Used when adding a thing (its tags)
   and in threads' inspo sheet.
     where   'today' | 'need'
     needId  the need, when with a need
     needs   the person's mandala needs, [{ id, name }]
     onChange({ where, needId }) */
export default function InspoWhere({ where, needId, needs = [], onChange }) {
  return (
    <div className={styles.where}>
      <Label faint as="div" id="inspo-where">where should it show?</Label>
      <div className={styles.whereTwo} role="group" aria-labelledby="inspo-where">
        <button type="button" className={`${styles.whereTile} ${where === 'today' ? styles.whereOn : ''}`} aria-pressed={where === 'today'} onClick={() => onChange({ where: 'today', needId: null })}>on today</button>
        <button type="button" className={`${styles.whereTile} ${where === 'need' ? styles.whereOn : ''}`} aria-pressed={where === 'need'} onClick={() => onChange({ where: 'need', needId })}>with a need</button>
      </div>
      {where === 'need' && (
        needs.length ? (
          <div className={styles.whereNeeds} role="group" aria-label="which need">
            {needs.map(n => <Chip key={n.id} small on={needId === n.id} onClick={() => onChange({ where: 'need', needId: n.id })}>{n.name}</Chip>)}
          </div>
        ) : <Label faint as="p">no needs on your mandala yet.</Label>
      )}
      {where === 'need' && needs.length > 0 && !needId && <Label faint as="p" className={styles.whereHint}>choose a need for it.</Label>}
    </div>
  )
}
