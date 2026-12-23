import styles from './PanelBack.module.css'

// "← profile": the way back from a page the desktop profile opened in the side
// panel. Same look as the one on the profile's own views.
export default function PanelBack({ label, onClick }) {
  return (
    <button type="button" className={styles.back} onClick={onClick} aria-label={`back to ${label}`}>
      <span aria-hidden="true">←</span>
      {label}
    </button>
  )
}
