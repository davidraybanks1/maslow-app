import { Label, Segments } from '../../components/bloom/index.jsx'
import styles from './TodayBloom.module.css'

/* "practices checked today": the percent of the day's required checks (13
   when all nine places are filled), and a segment per required check.
     percent  practicePercent(ring, ...) -> { done, total, pct } */
export default function DayProgress({ percent }) {
  return (
    <div className={styles.progress}>
      <Label faint as="div">practices checked today</Label>
      <div className={styles.pct}>{percent.pct}%</div>
      <Segments done={percent.done} total={percent.total} label={`${percent.done} of ${percent.total} checks needed today`} />
    </div>
  )
}
