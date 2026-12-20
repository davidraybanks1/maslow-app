import { useLayoutEffect, useRef, useState } from 'react'
import { barsFor, resamplePeaks } from '../../lib/audio'
import styles from './Wave.module.css'

/* A sound's waveform (phase 14): mirrored bars, drawn in the text colour
   (white on a dark background, ink on a light one). Decoration on the wall;
   the opened card makes it a slider round it.
     peaks   0..100 each (the stored audio_peaks, or a recording's so far)
     bars    how many to draw (the peaks resampled); fit: as many as fit the
             width, each barW wide, gap apart
     played  0..1: the bars before it full, the rest faint (dim)
     lit     [from, to] 0..1: only the bars in it full, the rest faint (a
             trim window)
     slots   draw this many places, the peaks from the left (a recording as
             it grows); the rest a dotted line, the time still to come */
export function WaveBars({ peaks, bars, fit = false, barW = 3, gap = 3, played = null, lit = null, dim = 0.22, slots = null, height = '100%', className = '' }) {
  const ref = useRef(null)
  const width = useWidth(ref, fit)
  const n = fit ? barsFor(width, barW, gap) : (slots || bars || (peaks?.length || 1))
  const list = slots ? (peaks || []).slice(-slots) : resamplePeaks(peaks, n)
  const step = barW + gap
  // fit: one unit a pixel across, so bars keep their width; else stretched
  const total = fit ? Math.max(width, n * step - gap) : n * step - gap
  const at = played == null ? null : played * n
  const faint = i => (at != null && i >= at) || (lit && (i + 1 <= lit[0] * n || i >= lit[1] * n))
  return (
    <span ref={ref} className={`${styles.wave} ${className}`} style={{ height }} aria-hidden="true">
      <svg className={styles.svg} viewBox={`0 0 ${Math.max(1, total)} 100`} preserveAspectRatio="none" focusable="false">
        {list.map((p, i) => {
          const h = Math.max(4, p) // a quiet moment still shows as a short bar
          return <rect key={i} x={i * step} y={50 - h / 2} width={barW} height={h} rx={0} fill="currentColor" opacity={faint(i) ? dim : 1} />
        })}
        {slots && list.length < slots && (
          <line x1={list.length * step} x2={total} y1="50" y2="50" stroke="currentColor" strokeWidth="2" strokeDasharray="2 4" opacity="0.5" vectorEffect="non-scaling-stroke" />
        )}
      </svg>
    </span>
  )
}

// an element's width (measured after layout; 200 where nothing lays out)
function useWidth(ref, on) {
  const [w, setW] = useState(200)
  useLayoutEffect(() => {
    const el = ref.current
    if (!on || !el) return undefined
    const read = () => { const cw = el.clientWidth; if (cw) setW(cw) }
    read()
    if (typeof ResizeObserver !== 'function') return undefined
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [on])
  return w
}
