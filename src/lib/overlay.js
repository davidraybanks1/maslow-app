// Text and marks on a photo or screenshot (Bloom Scroll, phase 5). Only this
// data is stored (journal.overlay); the image itself is never changed or sent
// again, and the app never reads what is in it. Every position is a fraction
// (0..1) of the image, so the layer lands in the same place at any size.
//
//   overlay = {
//     texts: [{ text, style: 'headline'|'label'|'note', size: 's'|'m'|'l', color: 'white'|'ink'|'red', x, y }],
//     marks: [{ type: 'marker'|'underline'|'box'|'spotlight', color: 'red'|'ink', rect: { x, y, w, h } }],
//   }
// A text's x, y is its top-left corner.

export const TEXT_STYLES = ['headline', 'label', 'note']
export const TEXT_SIZES = ['s', 'm', 'l']
export const TEXT_COLORS = ['white', 'ink', 'red']
export const MARK_TYPES = ['marker', 'underline', 'box', 'spotlight']
export const MARK_COLORS = ['red', 'ink']
export const MAX_TEXTS = 8
export const MAX_MARKS = 24
export const MAX_TEXT_LENGTH = 200
const MIN_MARK = 0.01 // a mark smaller than 1% of the image either way is a slip

const r4 = n => Math.round(n * 10000) / 10000
export function clamp01(v) {
  const n = Number(v)
  if (!Number.isFinite(n)) return 0
  return r4(Math.min(1, Math.max(0, n)))
}
const pick = (v, list, fallback) => (list.includes(v) ? v : fallback)

export function cleanText(t) {
  if (!t || typeof t !== 'object') return null
  const text = String(t.text ?? '').replace(/\s+\n/g, '\n').trim().slice(0, MAX_TEXT_LENGTH)
  if (!text) return null
  return {
    text,
    style: pick(t.style, TEXT_STYLES, 'headline'),
    size: pick(t.size, TEXT_SIZES, 'm'),
    color: pick(t.color, TEXT_COLORS, 'white'),
    x: clamp01(t.x),
    y: clamp01(t.y),
  }
}

// A rect inside the image: its corner clamped to 0..1, its size cut to fit.
export function clampRect(rect) {
  const r = rect && typeof rect === 'object' ? rect : {}
  const x = clamp01(r.x)
  const y = clamp01(r.y)
  const w = r4(Math.min(Math.max(0, Number(r.w) || 0), 1 - x))
  const h = r4(Math.min(Math.max(0, Number(r.h) || 0), 1 - y))
  return { x, y, w, h }
}

export function cleanMark(m) {
  if (!m || typeof m !== 'object' || !MARK_TYPES.includes(m.type)) return null
  const rect = clampRect(m.rect)
  if (rect.w < MIN_MARK || (m.type !== 'underline' && rect.h < MIN_MARK)) return null
  return { type: m.type, color: pick(m.color, MARK_COLORS, 'red'), rect }
}

// The overlay as it is stored: cleaned, capped, or null when there is nothing.
export function cleanOverlay(raw) {
  const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const texts = (Array.isArray(o.texts) ? o.texts : []).map(cleanText).filter(Boolean).slice(0, MAX_TEXTS)
  const marks = (Array.isArray(o.marks) ? o.marks : []).map(cleanMark).filter(Boolean).slice(0, MAX_MARKS)
  return texts.length || marks.length ? { texts, marks } : null
}

export function hasOverlay(o) {
  return !!(o && ((o.texts && o.texts.length) || (o.marks && o.marks.length)))
}

// What the overlay says, for the image's alt text.
export function overlayText(o) {
  return (o?.texts || []).map(t => t.text.replace(/\s+/g, ' ')).join(' · ')
}

// The rect between two points (0..1), whichever way it was dragged.
export function rectBetween(a, b) {
  const x1 = clamp01(Math.min(a.x, b.x))
  const y1 = clamp01(Math.min(a.y, b.y))
  const x2 = clamp01(Math.max(a.x, b.x))
  const y2 = clamp01(Math.max(a.y, b.y))
  return { x: x1, y: y1, w: r4(x2 - x1), h: r4(y2 - y1) }
}

// The one field an overlay edit writes: never image_url, never anything else.
export function overlayUpdate(overlay) {
  return { overlay: cleanOverlay(overlay) }
}

// Size steps, for the size control and a pinch.
export function stepSize(size, dir) {
  const i = TEXT_SIZES.indexOf(size)
  return TEXT_SIZES[Math.min(TEXT_SIZES.length - 1, Math.max(0, (i < 0 ? 1 : i) + dir))]
}
