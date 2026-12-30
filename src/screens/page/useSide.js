import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom'

/* What is open on the right side of a desktop (phase 49c): App's half of
   lib/pageSide. One thing at a time: a pane of App's own (an entry with room
   to write under it, a past day's page) or a screen's card (a bloom).

   The browser's back button closes what is open before it moves the
   sidebar. Opening adds a step to the history at the same address (the
   address is the sidebar's), marked with what was opened; going back to
   before that step closes it, and closing it here steps back over it.

   The same step serves a phone (phase 50): a card from a set that is open
   there (lib/openSet) tells App through `step`, and gets the one step for
   the whole visit: opening adds it, moving on to the next card puts the new
   card's name on the same step, closing goes back over it. An anchor, a
   bloom and a line are all one thing to this, so going from one to another
   never closes with a step back that could arrive late. Crossing between a
   phone's width and a desktop's with something open keeps the step.

     frame   the app is being drawn as a desktop's sidebar
   -> { side, step, pane, openId, covered, closeAll }
        side      the value for PageSideContext (null on a phone)
        step      the value for OpenStepContext (always there)
        pane      App's own pane, or null
        openId    the row that is open there, for marking it in the sidebar
        covered   something is over the page */
export function useSide({ frame }) {
  const navigate = useNavigate()
  const location = useLocation()
  const navType = useNavigationType()
  const [pane, setPaneState] = useState(null)
  const paneRef = useRef(null)
  const [cardId, setCardId] = useState(null)
  const card = useRef(null) // { id, close }: a screen's card on the right
  const [stepId, setStepId] = useState(null)
  const phone = useRef(null) // { id, close }: a set's card on a phone
  const [nav, setNav] = useState(null) // the set that is open: { at, total, go(dir) }

  // (a pane from a set says when it goes, however it went: onGone. `quiet`:
  // the set itself is the one taking it away.)
  const setPane = useCallback((next, quiet = false) => {
    const was = paneRef.current
    paneRef.current = next
    setPaneState(next)
    if (was && !quiet && !(next && next.inSet && was.inSet && next.row?.id === was.row?.id)) was.onGone?.()
  }, [])
  const openPane = useCallback(spec => {
    const c = card.current
    card.current = null
    setCardId(null)
    const key = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
    setPane({ ...spec, key })
    c?.close()
    return key
  }, [setPane])
  const closePane = useCallback(() => setPane(null), [setPane])
  const cardOpened = useCallback((id, close) => {
    const was = card.current
    card.current = { id, close }
    setCardId(id)
    setPane(null)
    if (was && was.id !== id) was.close()
  }, [setPane])
  const cardClosed = useCallback(id => {
    if (card.current?.id !== id) return
    card.current = null
    setCardId(null)
  }, [])
  const closeAll = useCallback(() => {
    const c = card.current
    const p = phone.current
    card.current = null
    phone.current = null
    setCardId(null)
    setStepId(null)
    setPane(null)
    c?.close()
    p?.close()
  }, [setPane])

  // ── a phone's card ──
  const opened = useCallback((id, close) => { phone.current = { id, close }; setStepId(id) }, [])
  const closed = useCallback(id => {
    if (phone.current?.id !== id) return
    phone.current = null
    setStepId(null)
  }, [])
  const dropPane = useCallback(id => {
    const p = paneRef.current
    if (p?.inSet && p.row?.id === id) setPane(null, true)
  }, [setPane])
  const step = useMemo(() => ({ opened, closed, dropPane }), [opened, closed, dropPane])

  // ── the history ──
  const openKey = frame
    ? pane ? `pane:${pane.key}` : cardId ? `card:${cardId}` : null
    : stepId ? `card:${stepId}` : null
  const pushed = useRef(null) // what the step in the history was added for
  const here = location.state?.side || null
  const where = useRef(location)
  where.current = location
  // (a step back over what was closed here is on its way: the browser makes
  // it a moment later. Something opened in that moment waits for it, or its
  // own step would be added first and the step back would then close it.)
  const stepping = useRef(false)
  // (and a screen that moved on to another address in that moment would be
  // undone by it: it is gone to again once the step back has arrived)
  const again = useRef(null)
  const seen = useRef(location.key)
  // (what the browser's back has just closed is still named open for one
  // more draw: it is not given a new step in that draw)
  const closing = useRef(null)
  useEffect(() => {
    const arrived = seen.current !== location.key
    seen.current = location.key
    if (arrived) {
      if (stepping.current && navType === 'PUSH') { again.current = { pathname: location.pathname, search: location.search, hash: location.hash, state: location.state }; return }
      stepping.current = false
      const to = again.current
      again.current = null
      if (to && navType === 'POP') { navigate({ pathname: to.pathname, search: to.search, hash: to.hash }, { state: to.state }); return }
      // the browser went back to before it was opened: it closes. (Looked
      // at before anything is added below, so a step added in this same
      // draw is never taken for one the browser has just left.)
      if (navType === 'POP' && pushed.current && here !== pushed.current) {
        pushed.current = null
        closing.current = openKey
        closeAll()
        return
      }
    }
    if (stepping.current) return
    if (closing.current != null) {
      if (openKey === closing.current) return
      closing.current = null
    }
    const at = where.current
    const to = { pathname: at.pathname, search: at.search, hash: at.hash }
    if (openKey && pushed.current !== openKey) {
      // found as it was left (the window was loaded again with it open):
      // the step is there already
      if (!pushed.current && at.state?.side === openKey) { pushed.current = openKey; return }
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

  const openId = !frame ? null : pane?.row?.id || cardId || null
  const side = useMemo(
    () => (frame ? { pane, openPane, closePane, openId, cardOpened, cardClosed, nav, setNav } : null),
    [frame, pane, openPane, closePane, openId, cardOpened, cardClosed, nav],
  )
  return { side, step, pane: frame ? pane : null, openId, covered: frame && !!openKey, closeAll }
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
