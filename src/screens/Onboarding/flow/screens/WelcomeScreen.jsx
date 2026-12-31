import styles from './Welcome.module.css'
import ScrollRows from '../../../../components/ScrollRows'
import { APP_NAME } from '../../../../lib/brand'

// The very first screen (phase 53c): the scroll, stopped, at the top ("bloom /
// scroll" in ink, faint rows above it and one below, ending on an ink rule),
// the line under it, and "begin" and "sign in" at the bottom. Nothing moves.
// The scroll is a picture of the name: a screen reader hears the name.
// When the screen is short the rows above give way first (the block is cut
// from the top), so "begin" and "sign in" are always on the screen.
export default function WelcomeScreen({ onNext, onSignIn }) {
  return (
    <div className={styles.welcome} data-welcome="">
      <div className={styles.scroll} role="img" aria-label={APP_NAME} data-welcome-scroll="">
        <div className={styles.rows} aria-hidden="true">
          <div className={styles.faint}><ScrollRows from={-4} to={-1} /></div>
          <ScrollRows from={0} to={1} />
          <div className={styles.faint}><ScrollRows from={2} to={2} /></div>
        </div>
      </div>
      <div className={styles.rule} data-welcome-rule="" />
      <div className={styles.under}>
        <h1 className={styles.line} data-welcome-line="">anxiety isn’t who you are.<br />it’s who you aren’t.</h1>
        <div className={styles.foot}>
          <button type="button" className={styles.begin} onClick={onNext} data-welcome-begin="">
            <span>begin</span>
            <span aria-hidden="true">→</span>
          </button>
          <button type="button" className={styles.signIn} onClick={onSignIn} data-welcome-signin="">sign in</button>
        </div>
      </div>
    </div>
  )
}
