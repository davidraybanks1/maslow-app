import styles from './ScrollRows.module.css'

/* The scroll (phase 53): "bloom", "scroll", "bloom", "scroll"… in the app's
   headline letters, one word to a row, each row 0.769em after the last. Row 0
   is "bloom" and row 1 "scroll"; the rows before and after carry on the same
   way (so an even row is always "bloom").

   The rows are a picture of the name, hidden from a screen reader: whatever
   draws them says the name itself.
     from, to   the first and the last row to draw (from may be negative) */
export const ROW_EM = 0.769
export const rowWord = i => (Math.abs(i) % 2 === 0 ? 'bloom' : 'scroll')

export default function ScrollRows({ from, to }) {
  const rows = []
  for (let i = from; i <= to; i++) rows.push(<div key={i} className={styles.row} data-row={i}>{rowWord(i)}</div>)
  return rows
}
