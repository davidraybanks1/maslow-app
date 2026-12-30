import OverBody from '../../components/OverBody'
import { useSheet } from './useSheet'
import { timeLabel } from '../../lib/dayLines'
import { Label } from '../../components/bloom/index.jsx'
import sheet from './AddSheet.module.css'
import styles from './AddChooser.module.css'

/* "add" (the bottom bar's plus, the side panel's "+ add"): asks first,
   write or bloom (design canvas board 47). Write is the common one, so its
   tile is ink. Nothing is saved here.
   A bottom sheet over a dim on a phone (closes by "close", the dim, a swipe
   down or Escape); a centred panel on a desktop. Focus goes back to what
   opened it.
     onWrite, onBloom, onClose  () => void
     draft  a line draft waiting on this device ({ text, at }), or null */
export default function AddChooser({ onWrite, onBloom, onClose, desk = false, draft = null }) {
  const { headRef, drag, pull } = useSheet({ onClose, desk })
  return (
    <OverBody>
    <div className={`${sheet.layer} ${desk ? sheet.layerDesk : ''}`}>
      <div className={sheet.dim} onClick={onClose} aria-hidden="true" data-dim="" />
      <div
        className={`${sheet.sheet} ${desk ? sheet.sheetDesk : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-chooser-title"
        style={drag ? { transform: `translateY(${drag}px)`, transition: 'none' } : undefined}
      >
        <div className={sheet.pull} {...pull}>
          {!desk && <span className={sheet.grab} aria-hidden="true" />}
          <div className={sheet.head}>
            <h2 id="add-chooser-title" ref={headRef} tabIndex={-1} className={sheet.title}>add</h2>
            <button type="button" className={sheet.close} onClick={onClose}>close</button>
          </div>
        </div>
        <div className={styles.tiles} role="group" aria-label="write or bloom">
          <button type="button" className={`${styles.tile} ${styles.write}`} onClick={onWrite}>
            <span className={styles.small}>journal</span>
            <span className={styles.big}>write</span>
            <span className={styles.line}>a line about your day</span>
          </button>
          <button type="button" className={`${styles.tile} ${styles.bloom}`} aria-haspopup="dialog" onClick={onBloom}>
            <span className={styles.small}>collect</span>
            <span className={styles.big}>bloom</span>
            <span className={styles.line}>something to keep in front of you</span>
          </button>
        </div>
        {draft?.text && (
          <Label faint as="p" className={styles.draft}>
            {draft.at && timeLabel(draft.at) ? `a draft from ${timeLabel(draft.at)} is waiting in write` : 'a draft is waiting in write'}
          </Label>
        )}
      </div>
    </div>
    </OverBody>
  )
}
