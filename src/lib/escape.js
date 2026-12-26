import { useEffect, useRef } from 'react'

/* Escape closes one thing: the topmost (phase 41b).

   Everything that closes with Escape from anywhere on the page (a sheet, the
   desktop's side panel, the profile, a full-screen flow, the write page's
   focus mode) is a layer here, and one listener on window gives the key to
   the top layer only. Before this each had its own listener on document or
   window, so one press closed a sheet, the panel under it and switched the
   page under that into focus mode.

   The order is the order things were opened in: a layer takes its place the
   first time it renders active, so a parent that opens with its child in the
   same pass is still under the child.

   The listener is on window in the bubble phase, so an element's own
   onKeyDown runs first. One that handles Escape itself (an editor cancelling
   its edit, the marking screen) calls preventDefault or stopPropagation, as
   they all did already, and no layer hears that press.

     useEscapeLayer(handler, active = true)
       handler  what Escape does while this is the top layer; it always
                counts as handled, even when it chooses to do nothing
       active   false while the thing is closed
       base     true for a page itself (the write page): under every other
                layer whenever it mounted. The desktop panel can open before
                the page under it has mounted, and must still close first. */

const layers = []
let count = 0

function onKey(e) {
  if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return
  const top = layers[layers.length - 1]
  if (!top) return
  e.preventDefault()
  e.stopImmediatePropagation()
  top.handler.current?.(e)
}

function add(layer) {
  let i = layers.length
  while (i > 0 && layers[i - 1].order > layer.order) i -= 1
  layers.splice(i, 0, layer)
  if (layers.length === 1) window.addEventListener('keydown', onKey)
}

function remove(layer) {
  const i = layers.indexOf(layer)
  if (i >= 0) layers.splice(i, 1)
  if (!layers.length) window.removeEventListener('keydown', onKey)
}

export function useEscapeLayer(handler, active = true, base = false) {
  const ref = useRef(handler)
  ref.current = handler
  // its place in the order, taken when it opens and given up when it closes
  const order = useRef(null)
  if (!active) order.current = null
  else if (base) order.current = 0
  else if (order.current == null) { count += 1; order.current = count }

  useEffect(() => {
    if (!active) return undefined
    const layer = { handler: ref, order: order.current }
    add(layer)
    return () => remove(layer)
  }, [active])
}

// for tests: how many layers are open
export function escapeLayerCount() { return layers.length }
