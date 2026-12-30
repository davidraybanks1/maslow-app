import { createContext, useContext } from 'react'

/* Where the things that stand over the page are drawn (components/OverBody).

   On a phone that is <body>, as it has been since phase 32b. On a desktop
   (phase 49) the phone app is a sidebar, so they are drawn into a host
   inside it and stay in the sidebar; the one thing that needs room (the
   photo editor) is drawn into the host on the right side, 'page'.

   App provides the hosts on a desktop: { frame, page }, each an element or
   null until it is on the page. With no provider (a phone, a test) it is
   <body>. */
export const OverHostContext = createContext(null)

export function useOverHost(side = 'frame') {
  const hosts = useContext(OverHostContext)
  if (!hosts) return typeof document !== 'undefined' ? document.body : null
  return hosts[side] || null
}

// Whether the app is being drawn as a desktop's sidebar (the page for words
// is beside it then).
export function useInFrame() {
  return !!useContext(OverHostContext)
}

/* The size of the box the app is drawn in: the sidebar on a desktop
   ([data-frame], which starts at the window's top left corner, so a pointer's
   clientX and clientY are already its own), the window on a phone. */
export function frameSize() {
  const el = typeof document !== 'undefined' ? document.querySelector('[data-frame]') : null
  if (el) return { w: el.clientWidth, h: el.clientHeight }
  return { w: window.innerWidth, h: window.innerHeight }
}
