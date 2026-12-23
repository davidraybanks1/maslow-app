import { createPortal } from 'react-dom'

/* A full-screen surface that must cover the bottom bar is drawn into <body>,
   as Sheet is (phase 32b). The page's scroll container (.content in
   App.module.css: overflow-y auto with -webkit-overflow-scrolling: touch) is
   its own layer on iOS, so a position: fixed child's z-index only counts
   inside it and the bottom bar, which sits outside it, paints on top. Chromium
   and desktop WebKit don't do that, so it only shows on a phone.
   Events still reach the React parents; only the DOM place changes. */
export default function OverBody({ children }) {
  return createPortal(children, document.body)
}
