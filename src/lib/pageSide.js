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

/* A card has closed: on a phone the focus goes back to the tile it opened
   from. On a desktop the card was on the right, and the focus goes back to
   the page for words (DeskPage), the cursor where it was: so not here. */
export function focusBackOnTile(id) {
  if (typeof document === 'undefined') return
  requestAnimationFrame(() => {
    if (document.querySelector('[data-frame]')) return
    document.querySelector(`[data-wall-id="${id}"] button`)?.focus({ preventScroll: true })
  })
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
