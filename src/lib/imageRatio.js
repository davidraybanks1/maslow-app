import { useEffect, useState } from 'react'
import { signedNoteImageUrl } from './store'

// A photo's own proportions (width / height), for Today's scroll wall. Taken
// from the row when it has image_w / image_h (migration 20261219000001);
// otherwise from the picture itself: the tile's own <img> reports its size as
// soon as it loads (noteRatio), and each photo not yet drawn is loaded once
// with Image() too. The answers are kept here, in memory, for the session, and
// every wall using them is told (it packs again). Nothing is written back.
const cache = new Map() // image_url -> ratio
const pending = new Map() // image_url -> Promise
const listeners = new Set()

export function storedRatio(row) {
  const w = Number(row?.image_w), h = Number(row?.image_h)
  return w > 0 && h > 0 ? w / h : null
}

export function knownRatio(row) {
  return storedRatio(row) || (row?.image_url ? cache.get(row.image_url) : null) || null
}

// A picture of src turned out w by h px (a 1px placeholder doesn't count).
export function noteRatio(src, w, h) {
  if (!src || !(w > 1 && h > 1)) return
  const r = w / h
  if (Math.abs((cache.get(src) || 0) - r) < 0.001) return
  cache.set(src, r)
  for (const fn of listeners) fn()
}

function measure(src) {
  if (cache.has(src)) return Promise.resolve(cache.get(src))
  if (pending.has(src)) return pending.get(src)
  const job = (async () => {
    let ratio = null
    try {
      const url = await signedNoteImageUrl(src)
      ratio = await new Promise(resolve => {
        if (typeof Image === 'undefined') { resolve(null); return }
        const img = new Image()
        img.decoding = 'async'
        img.onload = () => resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : null)
        img.onerror = () => resolve(null)
        img.src = url
      })
    } catch { ratio = null } // the signed link or the picture failed: the tile's own load may still tell
    pending.delete(src)
    if (ratio && !cache.has(src)) noteRatio(src, ratio * 1000, 1000)
    return ratio
  })()
  pending.set(src, job)
  return job
}

// rows: journal rows. -> { [row.id]: ratio } for every photo whose ratio is
// known; the rest are measured and the map grows as each one loads (until then
// the wall gives them a square, so nothing jumps while the page is still empty).
export function useImageRatios(rows) {
  const [, bump] = useState(0)
  const ratios = {}
  const missing = []
  for (const row of rows) {
    if (!row?.image_url) continue
    const r = knownRatio(row)
    if (r) ratios[row.id] = r
    else missing.push(row.image_url)
  }
  // any photo measured anywhere (its tile drew, or Image() loaded): pack again
  useEffect(() => {
    const fn = () => bump(n => n + 1)
    listeners.add(fn)
    return () => { listeners.delete(fn) }
  }, [])
  const key = missing.join('|')
  useEffect(() => {
    if (key) for (const src of key.split('|')) measure(src)
  }, [key])
  return ratios
}
