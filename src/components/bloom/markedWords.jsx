/* A note's words with the person's own marks (underline, marker, box), from
   the parts of a text card: strings, { t, mark } and { t, chip }. A space is
   never lost beside a marked phrase: the mark covers only the words, and the
   spaces around it are plain text, added where the parts run together.
     cls    class names by mark: { underline, marker, box }, and chipInk,
            chipRed, chip for a chip
   -> { words, chips } (React nodes) */
export function markedWords(parts = [], cls = {}) {
  const words = []
  const chips = []
  let prevEnd = ''
  ;(parts || []).forEach((p, i) => {
    if (p && typeof p === 'object' && p.chip) {
      chips.push(<span key={i} className={`${cls.chip || ''} ${p.chip === 'ink' ? cls.chipInk || '' : cls.chipRed || ''}`}>{String(p.t).trim()}</span>)
      return
    }
    const raw = typeof p === 'string' ? p : String(p?.t ?? '')
    const t = raw.trim()
    if (!t) { if (raw) words.push(' '); prevEnd = raw ? ' ' : prevEnd; return }
    if (words.length && !/\s$/.test(prevEnd) && !/^\s/.test(raw) && !/^[.,;:!?…’]/.test(t)) words.push(' ')
    else if (/^\s/.test(raw) && words.length) words.push(' ')
    words.push(typeof p === 'string' ? <span key={i}>{t}</span> : <span key={i} className={cls[p.mark] || ''}>{t}</span>)
    if (/\s$/.test(raw)) words.push(' ')
    prevEnd = raw
  })
  return { words, chips }
}
