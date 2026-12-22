import { Segments } from '../../components/bloom/index.jsx'
import styles from './TodayBloom.module.css'

/* The percent of the day's practices checked: of the day's required checks
   (13 when all nine places are filled), and a segment per required check. No
   visible label (board 45); a screen reader hears "practices checked today".
     percent  practicePercent(ring, ...) -> { done, total, pct } */
export default function DayProgress({ percent }) {
  return (
    <div className={styles.progress}>
      <div className={styles.pct}>
        <span className={styles.srOnly}>practices checked today </span>
        <span>{percent.pct}%</span>
      </div>
      <Segments done={percent.done} total={percent.total} label={`${percent.done} of ${percent.total} checks needed today`} />
    </div>
  )
}
