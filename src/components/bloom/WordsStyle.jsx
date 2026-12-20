import { useLayoutEffect, useRef, useState } from 'react'
import { PALETTE } from '../../lib/wordsStyle'
import { wallKind, shapesFor, shapeSize, tileHeight, TYPE, GAP } from '../../lib/scrollWall'
import { Tile } from './index.jsx'
import styles from './WordsStyle.module.css'

/* The words' background: seven squares (white, pink, blue, gold, sage,
   green, ink). The chosen one has a ring of ground, then ink.
     value     a palette key
     onChange  (key) => void */
export function BgRow({ value, onChange, label = 'background' }) {
  return (
    <div className={styles.bgRow} role="radiogroup" aria-label={label}>
      {PALETTE.map(p => (
        <button
          key={p.key}
          type="button"
          role="radio"
          aria-checked={value === p.key}
          aria-label={p.key}
          title={p.key}
          className={`${styles.bgSq} ${value === p.key ? styles.bgOn : ''}`}
          style={{ background: p.hex }}
          onClick={() => onChange(p.key)}
        />
      ))}
    </div>
  )
}

/* How words will sit on the wall: the real tile, at the shape the wall would
   give it (the same shape rule as the wall, on a phone's four columns), as
   they are typed and styled.
     text, quote  the words, and whether they are someone else's
     bg           a palette key
     marks        their marks (13c) */
export function WordsPreview({ text, quote = false, bg, marks }) {
  const box = useRef(null)
  const [width, setWidth] = useState(340)
  const [whole, setWhole] = useState(false)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return undefined
    const fit = () => { if (el.clientWidth) setWidth(el.clientWidth) }
    fit()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const words = String(text || '').trim()
  const shown = words || (quote ? 'the words, as they were said' : 'your words')
  const row = { id: 'preview', entry: shown, kind: quote ? 'quote' : null, tile_bg: bg }
  const item = { type: 'journal', id: 'preview', row }
  const kind = wallKind(item) // entry | long | quote
  const cols = 4
  const colW = (width - GAP * (cols - 1)) / cols
  const shape = shapesFor(item, { cols, colW, gap: GAP })[0]
  const w = shapeSize(shape, { cols, colW, gap: GAP })[0]
  const h = tileHeight(item, shape, { cols, colW, gap: GAP })
  const long = kind === 'long'

  // a long entry whose words all fit shows them whole, as on the wall
  useLayoutEffect(() => {
    if (!long) return
    const p = box.current?.querySelector('p')
    if (!p) return
    const ok = p.scrollHeight <= p.clientHeight + 1
    if (ok !== whole) setWhole(ok)
  })

  return (
    <div ref={box} className={styles.preview} data-shape={shape}>
      <div className={words ? undefined : styles.previewEmpty} style={{ width: Math.round(w * colW + (w - 1) * GAP), height: h }}>
        <Tile
          kind={quote ? 'quote' : 'entry'}
          bg={bg}
          text={shown}
          marks={words ? marks : undefined}
          bare
          dark
          fit={long ? 'long' : w === 1 ? 'small' : undefined}
          whole={long && whole}
          fitType={TYPE[kind]?.[shape]}
          narrow={w === 1}
          style={{ width: '100%', height: '100%' }}
        />
      </div>
    </div>
  )
}
