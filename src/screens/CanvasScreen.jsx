import { useState, useRef, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useLocation } from 'react-router-dom'
import { allNeeds, needName, MODE_ORDER, MODES, MODE_NEED_CAP, MAX_CUSTOM_NEEDS, MAX_CUSTOM_NEED_NAME } from '../lib/constants'
import { canPlace } from '../lib/canvasRules'
import { useNeedDrag } from '../lib/useNeedDrag'
import Sheet from '../components/Sheet'
import PanelBack from '../components/PanelBack'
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
        <h1 className={styles.title}>Needs</h1>
      </div>

      <section className={styles.section} aria-labelledby="add-need-head">
        <h2 id="add-need-head" className={styles.sectionHead}>Add a need</h2>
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
        <h2 id="modes-head" className={`${styles.sectionHead} ${styles.sectionHeadGap}`}>Edit your modes</h2>
        <div className={styles.cards}>
          {MODE_ORDER.map(mode => {
            const placed = placedIn(mode)
            const cap = MODE_NEED_CAP[mode]
            return (
              <div
                key={mode}
                data-drop={mode}
                role="group"
                aria-label={mode}
                className={`${styles.card} ${zoneClass(mode)}`}
                style={{ '--mc': MODES[mode].color }}
              >
                <div className={styles.cardHead}>
                  <span className={styles.dot} />
                  <span className={styles.modeName}>{mode}</span>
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
        <Sheet label={`move ${needName(moving)}`} onClose={() => { setMoving(null); setConfirmDelete(false) }}>
          <h2 className={styles.sheetTitle}>Move {needName(moving)}</h2>
          <div className={styles.choices}>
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
                  className={styles.choice}
                  style={{ '--mc': MODES[m].color }}
                  aria-pressed={here}
                  disabled={!here && !res.ok}
                  onClick={() => { if (!here) place(moving, m); setMoving(null) }}
                >
                  <span className={styles.dot} />
                  <span className={styles.choiceName}>{m}</span>
                  <span className={styles.choiceHint}>{hint}</span>
                </button>
              )
            })}
            {canvas[moving] && (
              <button
                type="button"
                className={styles.choice}
                disabled={!canPlace(moving, null, canvas).ok}
                onClick={() => { place(moving, null); setMoving(null) }}
              >
                <span className={styles.choiceName}>remove from modes</span>
                {!canPlace(moving, null, canvas).ok && <span className={styles.choiceHint}>always on</span>}
              </button>
            )}
          </div>
          {isCustom(moving) && (
            <div className={styles.ownActions}>
              <button type="button" className={styles.ownBtn} onClick={() => openRename(moving)}>rename</button>
              <button
                type="button"
                className={`${styles.ownBtn} ${confirmDelete ? styles.ownBtnArmed : ''}`}
                onClick={() => (confirmDelete ? removeCustom(moving) : setConfirmDelete(true))}
              >{confirmDelete ? 'tap again to delete' : 'delete'}</button>
              {confirmDelete && <p className={styles.ownHint}>its practices are archived. history is kept.</p>}
            </div>
          )}
          <button type="button" className={styles.sheetCancel} onClick={() => { setMoving(null); setConfirmDelete(false) }}>cancel</button>
        </Sheet>
      )}

      {naming && (
        <Sheet label={naming.id ? 'rename need' : 'create a need'} onClose={closeNaming}>
          <h2 className={styles.sheetTitle}>{naming.id ? 'Rename' : 'Create your own'}</h2>
          <form onSubmit={submitName}>
            <label htmlFor="own-need-name" className={styles.srOnly}>need name</label>
            <input
              id="own-need-name"
              className={styles.nameInput}
              value={draft}
              maxLength={MAX_CUSTOM_NEED_NAME}
              placeholder="e.g. creativity"
              autoComplete="off"
              autoCapitalize="none"
              autoFocus
              onChange={e => { setDraft(e.target.value); setNameError('') }}
            />
            <p className={styles.nameError} role="alert">{nameError}</p>
            <button type="submit" className={styles.primaryBtn}>{naming.id ? 'Save' : 'Create'}</button>
          </form>
          <button type="button" className={styles.sheetCancel} onClick={closeNaming}>not now</button>
        </Sheet>
      )}

      {filling && (
        <Sheet label={`add a need to ${filling}`} onClose={() => setFilling(null)}>
          <h2 className={styles.sheetTitle}>Add to {filling}</h2>
          {library.length === 0 ? (
            <p className={styles.sheetNote}>every need is in a mode.</p>
          ) : (
            <div className={styles.choices}>
              {library.map(n => {
                const res = canPlace(n.id, filling, canvas)
                return (
                  <button
                    key={n.id}
                    type="button"
                    className={styles.choice}
                    style={{ '--mc': MODES[filling].color }}
                    disabled={!res.ok}
                    onClick={() => { place(n.id, filling); setFilling(null) }}
                  >
                    <span className={styles.choiceName}>{n.name}</span>
                    {!res.ok && <span className={styles.choiceHint}>not for {filling}</span>}
                  </button>
                )
              })}
            </div>
          )}
          <button type="button" className={styles.sheetCancel} onClick={() => setFilling(null)}>cancel</button>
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
