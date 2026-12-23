import { forwardRef } from 'react'
import { Label } from '../../components/bloom/index.jsx'
import styles from './SectionHead.module.css'

/* The header of a section on Today (phase 36): "needs", "blooms" and "write"
   are all this one thing, so their rule, type and spacing cannot drift. The
   section's 1.5px ink rule, then a small mono label (an h2) in the page
   gutter, with room on the right for one control ("add" for write, "edit"
   for the desktop's needs; nothing for the others, and the row is as tall
   either way).
     id        the h2's id, for the section's aria-labelledby
     action    what sits at the right of the row, if anything
     flush     no space above the rule (the first thing in its column)
     desk      the desktop column (no pinned top bar to clear when scrolled to)
     ref       the row (write scrolls it to the top when the keyboard comes up) */
const SectionHead = forwardRef(function SectionHead({ id, children, action = null, flush = false, desk = false }, ref) {
  return (
    <div ref={ref} className={`${styles.head} ${flush ? styles.flush : ''} ${desk ? styles.desk : ''}`} data-section-head="">
      <Label as="h2" id={id} className={styles.title}>{children}</Label>
      {action}
    </div>
  )
})

export default SectionHead
