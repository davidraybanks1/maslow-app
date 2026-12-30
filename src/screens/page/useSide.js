import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom'

/* What is open on the right side of a desktop (phase 49c): App's half of
   lib/pageSide. One thing at a time: a pane of App's own (an entry with room
   to write under it, a past day's page) or a screen's card (a bloom).

   The browser's back button closes what is open before it moves the
   sidebar. Opening adds a step to the history at the same address (the
   address is the sidebar's), marked with what was opened; going back to
   before that step closes it, and closing it here steps back over it.

     frame   the app is being drawn as a desktop's sidebar
   -> { side, pane, openId, covered, closeAll }
        side      the value for PageSideContext (null on a phone)
        pane      App's own pane, or null
        openId    the row that is open there, for marking it in the sidebar
        covered   something is over the page */
export function useSide({ frame }) {
  const navigate = useNavigate()
  const location = useLocation()
  const navType = useNavigationType()
  const [pane, setPane] = useState(null)
  const [cardId, setCardId] = useState(null)
  const card = useRef(null) // { id, close }: a screen's card on the right

  const openPane = useCallback(spec => {
    const c = card.current
    card.current = null
    setCardId(null)
    setPane({ ...spec, key: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` })
    c?.close()
  }, [])
  const closePane = useCallback(() => setPane(null), [])
  const cardOpened = useCallback((id, close) => {
    const was = card.current
    card.current = { id, close }
    setCardId(id)
    setPane(null)
    if (was && was.id !== id) was.close()
  }, [])
  const cardClosed = useCallback(id => {
    if (card.current?.id !== id) return
    card.current = null
    setCardId(null)
  }, [])
  const closeAll = useCallback(() => {
    const c = card.current
    card.current = null
    setCardId(null)
    setPane(null)
    c?.close()
  }, [])

  // ── the history ──
  const openKey = !frame ? null : pane ? `pane:${pane.key}` : cardId ? `card:${cardId}` : null
  const pushed = useRef(null) // what the step in the history was added for
  const here = location.state?.side || null
  const where = useRef(location)
  where.current = location
  // (a step back over what was closed here is on its way: the browser makes
  // it a moment later. Something opened in that moment waits for it, or its
  // own step would be added first and the step back would then close it.)
  const stepping = useRef(false)
  useEffect(() => { stepping.current = false }, [location.key])
  useEffect(() => {
    if (stepping.current) return
    const at = where.current
    const to = { pathname: at.pathname, search: at.search, hash: at.hash }
    if (openKey && pushed.current !== openKey) {
      // opened, or opened in place of what was open (the same step then)
      const state = { ...(at.state || {}), side: openKey }
      navigate(to, { state, replace: !!pushed.current && at.state?.side === pushed.current })
      pushed.current = openKey
    } else if (!openKey && pushed.current) {
      // closed here: step back over it, if the history is still on it
      const was = pushed.current
      pushed.current = null
      if (at.state?.side === was) { stepping.current = true; navigate(-1) }
    }
  }, [openKey, navigate, location.key])
  // the browser went back to before it was opened: it closes
  useEffect(() => {
    if (navType !== 'POP' || !pushed.current || here === pushed.current) return
    pushed.current = null
    closeAll()
  }, [location.key, here, navType, closeAll])

  const openId = !frame ? null : pane?.row?.id || cardId || null
  const side = useMemo(
    () => (frame ? { pane, openPane, closePane, openId, cardOpened, cardClosed } : null),
    [frame, pane, openPane, closePane, openId, cardOpened, cardClosed],
  )
  return { side, pane: frame ? pane : null, openId, covered: !!openKey, closeAll }
}

/* The row or tile that is open on the right, marked in the sidebar: an
   entry's row inverts to ink; a bloom's tile gets a ring. The rows carry
   their ids already (data-entry, data-line-id, data-wall-id, …), so this is
   one small sheet of rules for that id, and no screen has to know. */
export function sideMarkCss(id) {
  if (!id) return ''
  const v = String(id).replace(/["\\\n]/g, '')
  const row = ['data-entry', 'data-line-id'].map(a => `[data-frame] [${a}="${v}"]`)
  const tile = ['data-wall-id', 'data-bloom-tile', 'data-small-bloom', 'data-found-bloom'].map(a => `[data-frame] [${a}="${v}"]`)
  return [
    // (the ink runs 10px past the row all round, and on to the sidebar's right edge)
    `${row.join(', ')} { background: var(--bloom-ink); color: var(--bloom-ground); box-shadow: 0 0 0 10px var(--bloom-ink), 24px 0 0 10px var(--bloom-ink); }`,
    `${row.map(r => `${r} *`).join(', ')} { color: var(--bloom-ground); border-color: var(--bloom-ground); }`,
    // a mood's mark on the ink (MoodMark): fine, bad and none are drawn in
    // the ground colour; a good one stays red. Fine is at 45%. So is none:
    // in these rows it is a bar the size of the others (not Data's small
    // dot) and the same grey as fine, so at full strength it would read as
    // the strongest mark of all.
    `${row.map(r => `${r} [data-mood="mid"]`).join(', ')}, ${row.map(r => `${r} [data-mood="none"]`).join(', ')} { background: rgba(246, 245, 240, .45); }`,
    `${row.map(r => `${r} [data-mood="bad"]`).join(', ')} { background: none; border-color: var(--bloom-ground); }`,
    `${tile.join(', ')} { outline: 2px solid var(--bloom-ink); outline-offset: 2px; }`,
  ].join('\n')
}
