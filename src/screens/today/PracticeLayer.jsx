import StretchSheet from '../../components/StretchSheet'
import TimerTakeover from '../../components/TimerTakeover'
import PracticeSheet from '../../components/PracticeSheet'
import PracticeToast from '../../components/PracticeToast'
import { itemReminderCount } from '../../lib/practiceTypes'
import styles from './TodayBloom.module.css'

/* What opens over a screen of practices (Today, a need's focus): the stretch
   slider, the full-screen timer, the practice editor, the quiet notice and the
   "checked · undo" line. One place, so every screen that shows practices
   behaves the same. */
export default function PracticeLayer({ state, practices, editingPractice, onEditDone, updatePractice, updateRemindersEnabled }) {
  return (
    <>
      {practices.stretchFor && (
        <StretchSheet
          practice={practices.stretchFor.practice}
          initialLevel={practices.statusOf(practices.stretchFor.need, practices.stretchFor.practice).detail?.level ?? null}
          onSave={practices.saveStretch}
          onClose={practices.closeStretch}
        />
      )}
      {practices.timerFor && (
        <TimerTakeover
          label={practices.timerFor.practice.label}
          minutes={practices.statusOf(practices.timerFor.need, practices.timerFor.practice).cfg.minutes}
          onFinish={practices.finishTimer}
          onClose={practices.endTimer}
        />
      )}
      {editingPractice && (
        <PracticeSheet
          needs={[]}
          initial={{
            kind: editingPractice.practice.kind || 'check',
            needId: editingPractice.need.id,
            name: editingPractice.practice.label,
            config: editingPractice.practice.config,
            editing: true,
          }}
          onSave={({ label, kind, config }) => {
            updatePractice(editingPractice.practice.id, { label, kind, config })
            onEditDone()
          }}
          onClose={onEditDone}
          itemRemindersElsewhere={itemReminderCount(state.practicesDB, editingPractice.practice.id)}
          remindersEnabled={state.remindersEnabled}
          onRemindersOn={updateRemindersEnabled}
        />
      )}
      <PracticeToast message={practices.notice} />
      {practices.undoFor && (
        <div className={styles.undo} role="status">
          <span>{practices.undoFor.practice.label} · checked</span>
          <button type="button" onClick={practices.undo}>undo</button>
        </div>
      )}
    </>
  )
}
