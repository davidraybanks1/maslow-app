import { useEffect, useState } from 'react'
import { signedNoteImageUrl } from './store'

// A photo's own proportions (width / height), for Today's scroll wall. Taken
// from the row when it has image_w / image_h (migration 20261219000001);
// otherwise the picture is loaded once with Image() and the answer kept here,
// in memory, for the session. Nothing is written back (no backfill).
const cache = new Map() // image_url -> ratio
const pending = new Map() // image_url -> Promise

export function storedRatio(row) {
  const w = Number(row?.image_w), h = Number(row?.image_h)
  return w > 0 && h > 0 ? w / h : null
}

export function knownRatio(row) {
  return storedRatio(row) || (row?.image_url ? cache.get(row.image_url) : null) || null
}

function measure(src) {
  if (cache.has(src)) return Promise.resolve(cache.get(src))
  if (pending.has(src)) return pending.get(src)
  const job = (async () => {
    const url = await signedNoteImageUrl(src)
    const ratio = await new Promise(resolve => {
      if (typeof Image === 'undefined') { resolve(null); return }
      const img = new Image()
      img.onload = () => resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : null)
      img.onerror = () => resolve(null)
      img.src = url
    })
    pending.delete(src)
    if (ratio) cache.set(src, ratio)
    return ratio
  })()
  pending.set(src, job)
  return job
}

// rows: journal rows. -> { [row.id]: ratio } for every photo whose ratio is
// known; the rest are measured and the map grows as they load (until then the
// wall gives them a square, so nothing jumps while the page is still empty).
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
  const key = missing.join('|')
  useEffect(() => {
    if (!key) return
    let live = true
    Promise.all(key.split('|').map(measure)).then(() => { if (live) bump(n => n + 1) })
    return () => { live = false }
  }, [key])
  return ratios
}
