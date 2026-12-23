import styles from './AppHeader.module.css'
import Wordmark from './Wordmark'
import ProfileMenu from './ProfileMenu'

export default function AppHeader({ slot, name, email, remindersEnabled, updateRemindersEnabled, moodReminders, updateMoodReminder, notifTypes, updateNotifType, needCount, practiceCount, anchorCount, customTagCount, resetTour }) {
  return (
    <header className={styles.header}>
      <div className={styles.left}>
        <Wordmark size={30} lines={1} />
      </div>
      <div className={styles.right}>
        {slot}
        <ProfileMenu
          name={name} email={email}
          remindersEnabled={remindersEnabled} updateRemindersEnabled={updateRemindersEnabled}
          moodReminders={moodReminders} updateMoodReminder={updateMoodReminder}
          notifTypes={notifTypes} updateNotifType={updateNotifType}
          needCount={needCount}
          practiceCount={practiceCount}
          anchorCount={anchorCount}
          customTagCount={customTagCount}
          resetTour={resetTour}
        />
      </div>
    </header>
  )
}
