import { useState, useRef, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useLocation } from 'react-router-dom'
import { allNeeds, needName, MODE_ORDER, MODES, MODE_NEED_CAP, modeWord, MAX_CUSTOM_NEEDS, MAX_CUSTOM_NEED_NAME } from '../lib/constants'
import { canPlace } from '../lib/canvasRules'
import { useNeedDrag } from '../lib/useNeedDrag'
import Sheet from '../components/Sheet'
import PanelBack from '../components/PanelBack'
import sp from '../components/Sheet.module.css'
import styles from './CanvasScreen.module.css'

// Needs: which mode each need is in right now. Drag a need into a mode, or back
// to the library to take it out of play. Tapping a need opens a list instead,
// for anyone who'd rather not drag. Practices live on their own page.

export default function CanvasScreen({ state, updateCanvas, addCustomNeed, renameCustomNeed, deleteCustomNeed, archivePractice, onClose, onPractices, backTo }) {
  // onClose / onPractices are set when this is hosted in the desktop side panel
  const navigate = useNavigate()
  const location = useLocation()
  const canvas = state.canvas || {}

  const [moving, setMoving] = useState(null)   // need id: "move {need} to…"
  const [filling, setFilling] = useState(null) // mode: "add a need to {mode}"
  const [naming, setNaming] = useState(null)   // { id } to rename one, {} to create one
  const [draft, setDraft] = useState('')
  const [nameError, setNameError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [notice, setNotice] = useState(null)
  const noticeTimer = useRef(null)
  useEffect(() => () => clearTimeout(noticeTimer.current), [])

  function say(msg) {
    clearTimeout(noticeTimer.current)
    setNotice(msg)
    noticeTimer.current = setTimeout(() => setNotice(null), 3600)
  }

  // Everything that moves a need goes through here, so a drag, the list and the
  // slot picker all follow the same rules and bounce back the same way.
  function place(needId, target) {
    const res = canPlace(needId, target, canvas)
    if (!res.ok) { say(res.reason); return false }
    if (res.noop) return true
    Promise.resolve(updateCanvas(needId, target)).catch(() => say("couldn't save that move. try again."))
    return true
  }

  const { drag, chipProps } = useNeedDrag({
    onDrop: (id, over) => {
      if (over == null) return
      place(id, over === 'library' ? null : over)
    },
  })

  const customNeeds = state.customNeeds || []
  const isCustom = id => String(id).startsWith('c_')

  function openCreate() { setDraft(''); setNameError(''); setNaming({}) }
  function openRename(id) { setMoving(null); setDraft(needName(id)); setNameError(''); setNaming({ id }) }
  function closeNaming() { setNaming(null); setNameError('') }

  function submitName(e) {
    e.preventDefault()
    const res = naming?.id ? renameCustomNeed(naming.id, draft) : addCustomNeed(draft)
    if (!res.ok) { setNameError(res.reason); return }
    closeNaming()
    if (!naming?.id) say('added. drag it into a mode.')
  }

  function removeCustom(id) {
    ;(state.practicesDB || [])
      .filter(p => p.need_id === id && !p.archived_at)
      .forEach(p => archivePractice?.(p.id))
    deleteCustomNeed(id)
    setConfirmDelete(false)
    setMoving(null)
  }

  const placedIn = mode => allNeeds().filter(n => canvas[n.id] === mode)
  const library = allNeeds().filter(n => !canvas[n.id])
  // "8 of 9 places filled": each mode's places, a need past its cap not counted
  const places = MODE_ORDER.reduce((n, m) => n + MODE_NEED_CAP[m], 0)
  const filled = MODE_ORDER.reduce((n, m) => n + Math.min(placedIn(m).length, MODE_NEED_CAP[m]), 0)

  function handleClose() {
    if (onClose) { onClose(); return }
    navigate(location.state?.returnTo || '/today', location.state?.fromProfile ? { state: { openProfile: true } } : undefined)
  }

  // How a mode card (or the library) looks while a chip is held over it.
  function zoneClass(key) {
    if (!drag || drag.over !== key) return ''
    const target = key === 'library' ? null : key
    return canPlace(drag.id, target, canvas).ok ? styles.over : styles.overBad
  }

  function chip(need, variant) {
    const held = drag?.id === need.id
    return (
      <button
        key={need.id}
        type="button"
        data-need={need.id}
        className={`${variant === 'row' ? styles.row : styles.pill} ${held ? styles.held : ''}`}
        {...chipProps(need.id, need.name, id => setMoving(id))}
      >
        <span className={styles.chipName}>{need.name}</span>
        {variant === 'row' && <span className={styles.grip} aria-hidden="true" />}
      </button>
    )
  }

  return (
    <div className={styles.screen}>
      <div className={styles.header}>
        <div className={styles.eyebrowRow}>
          {backTo ? <PanelBack label={backTo} onClick={handleClose} /> : null}
          <button type="button" className={styles.link} onClick={() => (onPractices ? onPractices() : navigate('/practices', { state: location.state }))}>practices →</button>
          {!backTo && <button type="button" className={styles.closeBtn} onClick={handleClose} aria-label="close needs">✕</button>}
        </div>
        <h1 className={styles.title}>needs</h1>
        <p className={styles.sub} data-places>{filled} of {places} places filled</p>
      </div>

      <section className={styles.section} aria-labelledby="add-need-head">
        <h2 id="add-need-head" className={styles.sectionHead}>add a need</h2>
        <div
          data-drop="library"
          aria-label="needs not in a mode"
          className={`${styles.library} ${zoneClass('library')}`}
        >
          {library.length === 0 && <span className={styles.libraryEmpty}>drop here to remove</span>}
          <div className={styles.pills}>
            {library.map(n => chip(n, 'pill'))}
            {customNeeds.length < MAX_CUSTOM_NEEDS && (
              <button type="button" className={styles.createPill} onClick={openCreate}>+ create your own</button>
            )}
          </div>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="modes-head">
        <h2 id="modes-head" className={`${styles.sectionHead} ${styles.sectionHeadGap}`}>edit your modes</h2>
        <div className={styles.cards}>
          {MODE_ORDER.map(mode => {
            const placed = placedIn(mode)
            const cap = MODE_NEED_CAP[mode]
            return (
              <div
                key={mode}
                data-drop={mode}
                role="group"
                aria-label={modeWord(mode)}
                className={`${styles.card} ${zoneClass(mode)}`}
                style={{ '--mc': MODES[mode].color }}
              >
                <div className={styles.cardHead}>
                  <span className={styles.swatch} aria-hidden="true" />
                  <span className={styles.modeName}>{modeWord(mode)}</span>
                  <span className={styles.count}>{placed.length}/{cap}</span>
                </div>
                {/* more than the mode's places (from before the cap changed):
                    Today shows the first ones, in this list's order */}
                {placed.length > cap && (
                  <p className={styles.overCap}>only the first {cap} show on today. move one out to choose which.</p>
                )}
                <div className={styles.rows}>
                  {placed.map(n => chip(n, 'row'))}
                  {placed.length < cap && (
                    <button
                      type="button"
                      className={styles.addToggle}
                      onClick={() => setFilling(mode)}
                    >+ add need</button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </section>

      <div className={styles.live} role="status" aria-live="polite">
        {notice && <div className={styles.notice}>{notice}</div>}
      </div>

      {moving && (
        <Sheet variant="flush" kicker="move" label={`move ${needName(moving)}`} onClose={() => { setMoving(null); setConfirmDelete(false) }}>
          <h2 className={sp.head}>{needName(moving)}</h2>
          <div className={sp.choices}>
            {MODE_ORDER.map(m => {
              const here = canvas[moving] === m
              const res = canPlace(moving, m, canvas)
              const hint = here ? 'here'
                : !res.ok ? (moving === 'rest' && (m === 'exploration' || m === 'appreciation') ? 'not for rest' : 'full')
                : `${placedIn(m).length}/${MODE_NEED_CAP[m]}`
              return (
                <button
                  key={m}
                  type="button"
                  className={sp.choice}
                  style={{ '--mc': MODES[m].color }}
                  aria-pressed={here}
                  disabled={!here && !res.ok}
                  onClick={() => { if (!here) place(moving, m); setMoving(null) }}
                >
                  <span className={sp.swatch} />
                  <span className={sp.choiceName}>{modeWord(m)}</span>
                  <span className={sp.hint}>{hint}</span>
                </button>
              )
            })}
            {canvas[moving] && (
              <button
                type="button"
                className={sp.choice}
                disabled={!canPlace(moving, null, canvas).ok}
                onClick={() => { place(moving, null); setMoving(null) }}
              >
                <span className={sp.choiceName}>remove from modes</span>
                {!canPlace(moving, null, canvas).ok && <span className={sp.hint}>always on</span>}
              </button>
            )}
          </div>
          {isCustom(moving) && (
            <div className={styles.ownActions}>
              <button type="button" className={sp.underline} onClick={() => openRename(moving)}>rename</button>
              <button
                type="button"
                className={sp.underline}
                data-armed={confirmDelete ? '' : undefined}
                onClick={() => (confirmDelete ? removeCustom(moving) : setConfirmDelete(true))}
              >{confirmDelete ? 'tap again to delete' : 'delete'}</button>
              {confirmDelete && <p className={`${sp.note} ${styles.ownHint}`}>its practices are archived. history is kept.</p>}
            </div>
          )}
          <button type="button" className={sp.plain} onClick={() => { setMoving(null); setConfirmDelete(false) }}>cancel</button>
        </Sheet>
      )}

      {naming && (
        <Sheet variant="flush" kicker={naming.id ? 'rename need' : 'create a need'} label={naming.id ? 'rename need' : 'create a need'} onClose={closeNaming}>
          <h2 className={sp.head}>{naming.id ? 'rename' : 'create your own'}</h2>
          <form onSubmit={submitName}>
            <label htmlFor="own-need-name" className={styles.srOnly}>need name</label>
            <input
              id="own-need-name"
              className={sp.field}
              value={draft}
              maxLength={MAX_CUSTOM_NEED_NAME}
              placeholder="e.g. creativity"
              autoComplete="off"
              autoCapitalize="none"
              autoFocus
              onChange={e => { setDraft(e.target.value); setNameError('') }}
            />
            <p className={styles.nameError} role="alert">{nameError}</p>
            <button type="submit" className={sp.solid}>{naming.id ? 'save' : 'create'}</button>
          </form>
          <button type="button" className={sp.plain} onClick={closeNaming}>not now</button>
        </Sheet>
      )}

      {filling && (
        <Sheet variant="flush" kicker="add a need" label={`add a need to ${modeWord(filling)}`} onClose={() => setFilling(null)}>
          <h2 className={sp.head}>add to {modeWord(filling)}</h2>
          {library.length === 0 ? (
            <p className={sp.note}>every need is in a mode.</p>
          ) : (
            <div className={sp.choices}>
              {library.map(n => {
                const res = canPlace(n.id, filling, canvas)
                return (
                  <button
                    key={n.id}
                    type="button"
                    className={sp.choice}
                    style={{ '--mc': MODES[filling].color }}
                    disabled={!res.ok}
                    onClick={() => { place(n.id, filling); setFilling(null) }}
                  >
                    <span className={sp.choiceName}>{n.name}</span>
                    {!res.ok && <span className={sp.hint}>not for {modeWord(filling)}</span>}
                  </button>
                )
              })}
            </div>
          )}
          <button type="button" className={sp.plain} onClick={() => setFilling(null)}>cancel</button>
        </Sheet>
      )}

      {drag && createPortal(
        <div
          className={styles.ghost}
          style={{ width: drag.w, height: drag.h, transform: `translate(${drag.x - drag.ox}px, ${drag.y - drag.oy}px) scale(1.04)` }}
          aria-hidden="true"
        >
          {drag.label}
        </div>,
        document.body,
      )}
    </div>
  )
}
