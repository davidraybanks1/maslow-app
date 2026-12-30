import { createPortal } from 'react-dom'
import { useOverHost } from '../lib/overHost'

/* A surface that must cover the bottom bar is drawn outside the page's
   scroll container (phase 32b). That container (.content in App.module.css:
   overflow-y auto with -webkit-overflow-scrolling: touch) is its own layer on
   iOS, so a position: fixed child's z-index only counts inside it and the
   bottom bar, which sits outside it, paints on top.

   This is the one helper for all of them (phase 49): the sheets, the add
   sheets, the day page, the profile, the timer, the card. On a phone they
   are drawn into <body>; on a desktop into the sidebar's host, so they stay
   in the sidebar (lib/overHost). `side="page"` is the right side of a
   desktop, for the photo editor, which needs room.
   Events still reach the React parents; only the DOM place changes. */
export default function OverBody({ children, side }) {
  const host = useOverHost(side)
  // (a desktop's host is not on the page until the app's first paint)
  return host ? createPortal(children, host) : null
}
