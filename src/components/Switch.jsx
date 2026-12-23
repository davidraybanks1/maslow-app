import styles from './Switch.module.css'

/* A flat rectangular switch (the profile's, phase 27): ink with a light knob
   at the right when on, outlined with an ink knob at the left when off. No
   radius; a quick slide that reduced motion turns off. A real switch:
   role="switch", aria-checked, and a label. */
export default function Switch({ on, onClick, label, className = '', ...rest }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={!!on}
      aria-label={label}
      className={`${styles.switch} ${on ? styles.on : ''} ${className}`}
      onClick={onClick}
      {...rest}
    >
      <span className={styles.knob} aria-hidden="true" />
    </button>
  )
}
