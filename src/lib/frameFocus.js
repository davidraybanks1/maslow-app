import { useEffect } from 'react'

const STOPS = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), [contenteditable="true"], [tabindex]:not([tabindex="-1"])'
const shown = el => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length) && getComputedStyle(el).visibility !== 'hidden'

// The stops inside el, in order.
export function tabStops(el) {
  return [...el.querySelectorAll(STOPS)].filter(x => !x.closest('[inert]') && shown(x))
}

/* A desktop (phase 49): while a dialog is open in the sidebar, Tab goes round
   that dialog and never out to the page behind it or to the right side. The
   right side is not dimmed or blocked: a click there still moves the cursor
   there, and Tab is then left alone.
   The dialog is the last one open in the sidebar ([data-frame]): what opened
   last is drawn last. On a phone this is never on. */
export function useFrameFocusTrap(on) {
  useEffect(() => {
    if (!on) return undefined
    const onKey = e => {
      if (e.key !== 'Tab' || e.defaultPrevented) return
      const frame = document.querySelector('[data-frame]')
      if (!frame) return
      const at = document.activeElement
      // (the cursor is in the page on the right: not ours)
      if (at && at !== document.body && !frame.contains(at)) return
      const dialogs = [...frame.querySelectorAll('[role="dialog"]')].filter(shown)
      const top = dialogs[dialogs.length - 1]
      if (!top) return
      const stops = tabStops(top)
      if (!stops.length) { e.preventDefault(); return }
      // each step is made here, not left to the browser: Safari's own Tab
      // skips buttons, and would walk straight out of a dialog of them
      e.preventDefault()
      const i = stops.indexOf(at)
      const next = e.shiftKey
        ? stops[i <= 0 ? stops.length - 1 : i - 1]
        : stops[i === -1 || i === stops.length - 1 ? 0 : i + 1]
      next.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [on])
}
