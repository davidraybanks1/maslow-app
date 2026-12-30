import { createContext, useContext, useEffect, useRef } from 'react'

/* The right side of a desktop (phase 49c). Something to read or answer opens
   there, over the page for words; the page and its draft stay as they are
   underneath. Only one thing is open at a time.

   App provides this on a desktop; on a phone there is no provider and
   usePageSide() is null, so every screen does what it always did.

     pane                 what App itself has open there, or null:
                            { kind: 'entry', mode: 'answer' | 'adds', row, answers }
                              an entry, with room to write under it
                              (answer: written back to it, as Threads does;
                               adds: "add to this" from your day)
                            { kind: 'day', forDay }
                              a past day's page ("+ add an entry")
     openPane(spec)       open one (whatever was open closes)
     closePane()
     openId               the id of the row that is open there (an entry, or
                          a bloom's card), for marking it in the sidebar
     cardOpened(id, close)  a screen's own card (OpenCard) is on the right:
                          it is the one thing open; close() is how App closes
                          it when something else opens or the browser goes back
     cardClosed(id) */
export const PageSideContext = createContext(null)
export const usePageSide = () => useContext(PageSideContext)

/* "+ add an entry" for a day, on a desktop: a day that has passed gets its
   own page on the right, with its own draft. Today is the page itself. */
export function writeForDay(side, dk, today) {
  if (dk && today && dk < today) side.openPane({ kind: 'day', forDay: dk })
  else { try { window.dispatchEvent(new CustomEvent('maslow:focus-page')) } catch { /* no window */ } }
}

/* The one step in the history for a card that is open on a phone (phase 50).
   App keeps it, on a phone and on a desktop, beside the right side's own
   (screens/page/useSide): opening adds the step, moving on to another card
   keeps the same step, closing goes back over it, and the browser's back
   closes the card.
     opened(id, close)   a set's card is open on a phone (lib/openSet)
     closed(id)
     dropPane(id)        the right side's pane for this row closes, quietly
                         (its set closed while the window was a phone's) */
export const OpenStepContext = createContext(null)
export const useOpenStep = () => useContext(OpenStepContext)

// The tile of a row, on whichever wall or list drew it.
const TILE = ['data-wall-id', 'data-bloom-tile', 'data-small-bloom', 'data-found-bloom']
export function tileOf(id) {
  if (typeof document === 'undefined' || !id) return null
  const v = String(id).replace(/["\\\n]/g, '')
  return document.querySelector(TILE.map(a => `[${a}="${v}"]`).join(', '))
}

/* A card has closed: on a phone the focus goes back to the tile it opened
   from. On a desktop the card was on the right, and the focus goes back to
   the page for words (DeskPage), the cursor where it was: so not here. */
export function focusBackOnTile(id) {
  if (typeof document === 'undefined') return
  requestAnimationFrame(() => {
    if (document.querySelector('[data-frame]')) return
    const el = tileOf(id)
    const to = el?.matches('button') ? el : el?.querySelector('button')
    to?.focus({ preventScroll: true })
  })
}

/* The tile of the card that is open, brought into view if it is out of it
   (phase 50): under the card on a phone, so the screen is at the last one
   shown when the card closes; in the sidebar on a desktop. Only up or down,
   and only as far as it takes: a wall that runs off the sides never moves
   sideways. */
export function showTile(id) {
  const el = tileOf(id)
  if (!el || typeof window === 'undefined') return
  let box = el.parentElement
  while (box && box !== document.body) {
    const flow = getComputedStyle(box).overflowY
    if ((flow === 'auto' || flow === 'scroll') && box.scrollHeight > box.clientHeight + 1) break
    box = box.parentElement
  }
  const own = box && box !== document.body
  const r = el.getBoundingClientRect()
  const top = own ? box.getBoundingClientRect().top : 0
  const bottom = own ? box.getBoundingClientRect().bottom : window.innerHeight
  const room = 16
  // (a tile taller than the room it has is shown from its top)
  let by = 0
  if (r.top < top + room) by = r.top - top - room
  else if (r.bottom > bottom - room) by = Math.min(r.bottom - bottom + room, r.top - top - room)
  if (!by) return
  if (own) box.scrollTop += by
  else window.scrollBy(0, by)
}

// A screen's card on the right side tells App it is there, for as long as it
// is. On a phone this does nothing.
export function useSideCard(id, onClose) {
  const side = usePageSide()
  const close = useRef(onClose)
  close.current = onClose
  const opened = side?.cardOpened
  const closed = side?.cardClosed
  useEffect(() => {
    if (!opened || !id) return undefined
    opened(id, () => close.current?.())
    return () => closed(id)
  }, [opened, closed, id])
  return side
}
