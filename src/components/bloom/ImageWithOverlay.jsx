import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import SignedImg, { BLANK } from '../SignedImg'
import { noteRatio } from '../../lib/imageRatio'
import { cleanOverlay, overlayText } from '../../lib/overlay'
import styles from './ImageWithOverlay.module.css'

// The text styles, sized by the width of the picture as it is shown, so the
// layer reads the same in a small tile and in the full view.
const SIZE = {
  headline: { s: 0.075, m: 0.1, l: 0.13 },
  label: { s: 0.034, m: 0.044, l: 0.058 },
  note: { s: 0.045, m: 0.06, l: 0.08 },
}
const INK = 'var(--bloom-ink)'
const RED = 'var(--bloom-signal)'
const WHITE = 'var(--bloom-on-signal)'
const COLOR = { white: WHITE, ink: INK, red: RED }

export function textStyle(t, width) {
  const px = Math.max(9, (SIZE[t.style]?.[t.size] || 0.08) * width)
  const base = {
    left: `${t.x * 100}%`,
    top: `${t.y * 100}%`,
    maxWidth: `${(1 - t.x) * 100}%`,
    fontSize: `${px}px`,
  }
  if (t.style === 'label') {
    // a label sits on a plate of its colour, the words in the one that reads on it
    return { ...base, background: COLOR[t.color], color: t.color === 'ink' ? 'var(--bloom-ground)' : t.color === 'red' ? WHITE : INK, padding: `${px * 0.5}px ${px * 0.7}px` }
  }
  // words straight on a photo get a soft shadow so they read on anything
  return { ...base, color: COLOR[t.color], textShadow: t.color === 'ink' ? 'none' : '0 1px 14px rgba(0, 0, 0, .35)' }
}

const box = r => ({ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` })

// The marks (not spotlight): marker, underline, box.
export function MarkShape({ m, width }) {
  const thick = Math.round(width * 0.006)
  if (m.type === 'marker') return <span className={`${styles.marker} ${m.color === 'ink' ? styles.inkMarker : ''}`} style={box(m.rect)} />
  if (m.type === 'underline') {
    // a line along the bottom of what was marked
    const r = m.rect
    return <span className={styles.underline} style={{ left: `${r.x * 100}%`, top: `${(r.y + r.h) * 100}%`, width: `${r.w * 100}%`, height: Math.max(2, thick), background: m.color === 'ink' ? INK : RED }} />
  }
  if (m.type === 'box') return <span className={styles.box} style={{ ...box(m.rect), borderWidth: Math.max(2, thick), borderColor: m.color === 'ink' ? INK : RED }} />
  return null
}

// Spotlight: everything dims except the marked places (one layer, so two
// spotlights never darken each other).
export function Spotlights({ marks, id }) {
  const spots = marks.filter(m => m.type === 'spotlight')
  if (!spots.length) return null
  return (
    <svg className={styles.spot} viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="1" height="1">
          <rect x="0" y="0" width="1" height="1" fill="#fff" />
          {spots.map((m, i) => <rect key={i} x={m.rect.x} y={m.rect.y} width={m.rect.w} height={m.rect.h} fill="#000" />)}
        </mask>
      </defs>
      <rect x="0" y="0" width="1" height="1" fill="rgba(12,12,16,.55)" mask={`url(#${id})`} />
      {spots.map((m, i) => <rect key={i} x={m.rect.x} y={m.rect.y} width={m.rect.w} height={m.rect.h} fill="none" stroke={m.color === 'ink' ? '#0C0C10' : '#FF3B14'} strokeWidth="0.004" vectorEffect="non-scaling-stroke" />)}
    </svg>
  )
}

let nextId = 0

/* A photo or screenshot with its text and marks drawn on top, as a layer.
   The overlay's positions are fractions of the picture itself, so the layer is
   laid over exactly where the picture shows: the whole picture (fit
   'contain') or the part a tile crops to (fit 'cover').
     overlay    the stored overlay (or null)
     show       false: the original picture alone ("show original")
     hideTexts  the editor draws the texts itself, so it can move them
     children   drawn in the same box as the layer (the editor's handles)
   The overlay's words become part of the picture's alt text. */
export default function ImageWithOverlay({ src, overlay, alt = '', fit = 'contain', show = true, hideTexts = false, className = '', onBox, children }) {
  const wrap = useRef(null)
  const [natural, setNatural] = useState(null)
  const [frame, setFrame] = useState(null)
  const [maskId] = useState(() => `spot-${++nextId}`)
  const clean = cleanOverlay(overlay)
  const words = clean ? overlayText(clean) : ''

  // where the picture actually sits inside its box
  useLayoutEffect(() => {
    const el = wrap.current
    if (!el || !natural) return undefined
    const place = () => {
      const cw = el.clientWidth
      const ch = el.clientHeight
      if (!cw || !ch) return
      const scale = fit === 'cover' ? Math.max(cw / natural.w, ch / natural.h) : Math.min(cw / natural.w, ch / natural.h)
      const w = natural.w * scale
      const h = natural.h * scale
      const f = { left: (cw - w) / 2, top: (ch - h) / 2, width: w, height: h }
      setFrame(f)
      onBox?.(f)
    }
    place()
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null
    ro?.observe(el)
    return () => ro?.disconnect()
  }, [natural, fit])

  useEffect(() => { setNatural(null); setFrame(null) }, [src])

  return (
    <div ref={wrap} className={`${styles.wrap} ${fit === 'cover' ? styles.cover : ''} ${className}`}>
      <SignedImg
        src={src}
        alt={[alt, words].filter(Boolean).join(' · ')}
        className={styles.img}
        style={frame ? { left: frame.left, top: frame.top, width: frame.width, height: frame.height } : undefined}
        onLoad={e => {
          const img = e.currentTarget
          setNatural({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 })
          // the picture's own proportions, for a wall still guessing them
          if (img.getAttribute('src') !== BLANK) noteRatio(src, img.naturalWidth, img.naturalHeight)
        }}
      />
      {frame && (
        <div className={styles.layer} style={{ left: frame.left, top: frame.top, width: frame.width, height: frame.height }}>
          {show && clean && (
            <div className={styles.drawn} aria-hidden="true">
              {clean.marks.filter(m => m.type !== 'spotlight').map((m, i) => <MarkShape key={i} m={m} width={frame.width} />)}
              <Spotlights marks={clean.marks} id={maskId} />
              {!hideTexts && clean.texts.map((t, i) => (
                <span key={i} className={`${styles.text} ${styles[t.style]}`} style={textStyle(t, frame.width)}>{t.text}</span>
              ))}
            </div>
          )}
          {children}
        </div>
      )}
    </div>
  )
}
