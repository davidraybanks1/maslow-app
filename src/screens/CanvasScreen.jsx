import { useState, useRef, useEffect } from 'react'
import OverBody from '../components/OverBody'
import { useNavigate, useLocation } from 'react-router-dom'
import { allNeeds, needName, MODE_ORDER, MODES, MODE_NEED_CAP, modeWord, MAX_CUSTOM_NEEDS, MAX_CUSTOM_NEED_NAME } from '../lib/constants'
import { canPlace, countIn } from '../lib/canvasRules'
import { useNeedDrag } from '../lib/useNeedDrag'
import Sheet from '../components/Sheet'
import PanelBack from '../components/PanelBack'
import sp from '../components/Sheet.module.css'
import styles from './CanvasScreen.module.css'
import { failedWords } from '../lib/sync'

// Needs: which mode each need is in right now. Drag a need into a mode, or back
// to the library to take it out of play. Tapping a need opens a list instead,
// for anyone who'd rather not drag. Practices live on their own page.
//
// A need of the person's own (phase 41) is made and placed in one step: the
// create sheet asks for its name and where it goes, from "+ create your own"
// at the top or from the first row of a mode's "add to {mode}" sheet. Once it
// is in a mode a notice offers the next step, adding a practice.

const LATER = 'later' // the create sheet's last row: no mode yet

export default function CanvasScreen({ state, updateCanvas, createCustomNeed, renameCustomNeed, deleteCustomNeed, archivePractice, onClose, onPractices, onAddPractice, backTo }) {
  // onClose / onPractices / onAddPractice are set when this is hosted in the desktop side panel
  const navigate = useNavigate()
  const location = useLocation()
  const canvas = state.canvas || {}

  const [moving, setMoving] = useState(null)   // need id: "move {need} to…"
  const [filling, setFilling] = useState(null) // mode: "add a need to {mode}"
  const [naming, setNaming] = useState(null)   // { id }: rename one of their own
  const [creating, setCreating] = useState(null) // { where: a mode | LATER | null }: the create sheet
  const [saving, setSaving] = useState(null)   // the id of the need being saved
  const [draft, setDraft] = useState('')
  const [nameError, setNameError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [notice, setNotice] = useState(null)   // { text, action?: { label, run } }
  const noticeTimer = useRef(null)
  const whereRef = useRef(null)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false; clearTimeout(noticeTimer.current) } }, [])

  // A plain notice goes after a moment. One with an action stays until it is
  // used, dismissed, or the page is left.
  function say(msg, action = null) {
    clearTimeout(noticeTimer.current)
    setNotice({ text: msg, action })
    if (!action) noticeTimer.current = setTimeout(() => setNotice(null), 3600)
  }
  function addPracticeFor(id) {
    setNotice(null)
    if (onAddPractice) onAddPractice(id)
    else navigate('/practices', { state: { ...(location.state || {}), addFor: id } })
  }

  // Everything that moves a need goes through here, so a drag, the list and the
  // slot picker all follow the same rules and bounce back the same way.
  function place(needId, target) {
    const res = canPlace(needId, target, canvas)
    if (!res.ok) { say(res.reason); return false }
    if (res.noop) return true
    Promise.resolve(updateCanvas(needId, target)).catch(e => say(failedWords(e, "couldn't save that move. try again.")))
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
  // six of their own is the most: at six, neither way in is offered
  const canCreate = customNeeds.length < MAX_CUSTOM_NEEDS

  // how many needs a mode holds; the one being saved is not counted, so its
  // own row does not turn to "full" under the person while the save is out
  const inMode = m => countIn(canvas, m, saving)
  const hasRoom = m => inMode(m) < MODE_NEED_CAP[m]

  // The create sheet. From a mode, that mode is chosen. From the top: the one
  // mode with room if there is exactly one, "decide later" if none has, and
  // nothing yet when there are several to choose from.
  function openCreate(from = null) {
    const free = MODE_ORDER.filter(hasRoom)
    const where = from ? (free.includes(from) ? from : null) : free.length === 1 ? free[0] : free.length === 0 ? LATER : null
    setFilling(null); setDraft(''); setNameError('')
    setCreating({ where })
  }
  function closeCreate() { if (saving) return; setCreating(null); setNameError('') }
  function openRename(id) { setMoving(null); setDraft(needName(id)); setNameError(''); setNaming({ id }) }
  function closeNaming() { setNaming(null); setNameError('') }

  function submitName(e) {
    e.preventDefault()
    const res = renameCustomNeed(naming.id, draft)
    if (!res.ok) { setNameError(res.reason); return }
    closeNaming()
  }

  // Name and place go in one save. The sheet stays open until the save is
  // back, so a failure leaves the typed name where it was.
  function submitCreate(e) {
    e.preventDefault()
    if (saving) return
    if (!creating?.where) { setNameError('choose where it goes.'); return }
    const mode = creating.where === LATER ? null : creating.where
    const res = createCustomNeed(draft, mode)
    if (!res.ok) { setNameError(res.reason); return }
    setSaving(res.id)
    Promise.resolve(res.saved).then(
      () => {
        if (!alive.current) return
        setSaving(null); setCreating(null); setNameError('')
        if (mode) say(`${res.name || draft.trim()} is in ${modeWord(mode)}.`, { label: 'add a practice', run: () => addPracticeFor(res.id) })
        else say('added. put it in a mode when you’re ready.')
      },
      e => {
        if (!alive.current) return
        setSaving(null)
        setNameError(failedWords(e, "couldn't save that. try again."))
      },
    )
  }

  // the rows of "where does it go?": the four modes, then "decide later"
  const whereRows = [...MODE_ORDER.map(m => ({ key: m, full: !hasRoom(m) })), { key: LATER, full: false }]
  const whereOpen = whereRows.filter(r => !r.full).map(r => r.key)
  function chooseWhere(key) { setCreating(c => (c ? { ...c, where: key } : c)); setNameError('') }
  // a radio group: the arrow keys move the choice along the rows that are open
  function onWhereKey(e) {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]
    if (!step && e.key !== 'Home' && e.key !== 'End') return
    e.preventDefault()
    const at = whereOpen.indexOf(creating?.where)
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? whereOpen.length - 1
      : at < 0 ? (step > 0 ? 0 : whereOpen.length - 1) : (at + step + whereOpen.length) % whereOpen.length
    chooseWhere(whereOpen[to])
    whereRef.current?.querySelector(`[data-where="${whereOpen[to]}"]`)?.focus()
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
    <div className={`${styles.screen} ${notice?.action ? styles.screenNoticed : ''}`}>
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
            {canCreate && (
              <button type="button" className={styles.createPill} aria-haspopup="dialog" onClick={() => openCreate()}>+ create your own</button>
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

      {/* the words are announced; the action and the dismiss sit beside them */}
      <div className={`${styles.live} ${notice?.action ? styles.liveWide : ''}`}>
        {notice && (
          <div className={`${styles.notice} ${notice.action ? styles.noticeAct : ''}`} data-notice="">
            <span role="status" aria-live="polite" className={styles.noticeText}>{notice.text}</span>
            {notice.action && (
              <>
                <button type="button" className={styles.noticeGo} onClick={notice.action.run}>{notice.action.label} <span aria-hidden="true">→</span></button>
                <button type="button" className={styles.noticeClose} onClick={() => setNotice(null)} aria-label="dismiss">✕</button>
              </>
            )}
          </div>
        )}
        {!notice && <span role="status" aria-live="polite" />}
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

      {creating && (
        <Sheet variant="flush" kicker="create a need" label="create a need" closeText="close ✕" aboveKeyboard onClose={closeCreate}>
          <h2 className={sp.head}>create your own</h2>
          <form onSubmit={submitCreate}>
            <label htmlFor="own-need-name" className={styles.srOnly}>need name</label>
            <input
              id="own-need-name"
              className={sp.field}
              value={draft}
              maxLength={MAX_CUSTOM_NEED_NAME}
              placeholder="e.g. creativity"
              autoComplete="off"
              autoCapitalize="none"
              data-autofocus=""
              onChange={e => { setDraft(e.target.value); setNameError('') }}
            />
            <p id="own-need-where" className={styles.whereLabel}>where does it go?</p>
            <div ref={whereRef} role="radiogroup" aria-labelledby="own-need-where" className={`${sp.choices} ${styles.where}`} onKeyDown={onWhereKey}>
              {whereRows.map(r => {
                const on = creating.where === r.key
                // one stop for the Tab key: the chosen row, or the first open one
                const stop = creating.where ? on : r.key === whereOpen[0]
                return (
                  <button
                    key={r.key}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    data-where={r.key}
                    tabIndex={stop ? 0 : -1}
                    className={sp.choice}
                    style={r.key === LATER ? undefined : { '--mc': MODES[r.key].color }}
                    disabled={r.full || !!saving}
                    onClick={() => chooseWhere(r.key)}
                  >
                    {r.key !== LATER && <span className={sp.swatch} />}
                    <span className={sp.choiceName}>{r.key === LATER ? 'decide later' : modeWord(r.key)}</span>
                    {r.key !== LATER && <span className={sp.hint}>{r.full ? 'full' : `${inMode(r.key)}/${MODE_NEED_CAP[r.key]}`}</span>}
                  </button>
                )
              })}
            </div>
            <p className={styles.nameError} role="alert">{nameError}</p>
            <button type="submit" className={`${sp.solid} ${styles.createBtn}`} disabled={!!saving} data-waiting={creating.where ? undefined : ''}>create</button>
          </form>
        </Sheet>
      )}

      {naming && (
        <Sheet variant="flush" kicker="rename need" label="rename need" onClose={closeNaming}>
          <h2 className={sp.head}>rename</h2>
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
            <button type="submit" className={sp.solid}>save</button>
          </form>
          <button type="button" className={sp.plain} onClick={closeNaming}>not now</button>
        </Sheet>
      )}

      {filling && (
        <Sheet variant="flush" kicker="add a need" label={`add a need to ${modeWord(filling)}`} closeText="close ✕" onClose={() => setFilling(null)}>
          <h2 className={sp.head}>add to {modeWord(filling)}</h2>
          {(canCreate || library.length > 0) && (
            <div className={sp.choices}>
              {/* their own first: it opens the create sheet with this mode chosen */}
              {canCreate && (
                <button type="button" className={sp.choice} aria-haspopup="dialog" onClick={() => openCreate(filling)}>
                  <span className={sp.choiceName}>+ create your own</span>
                  <span className={sp.hint} aria-hidden="true">→</span>
                </button>
              )}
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
          {library.length === 0 && <p className={sp.note}>every need is in a mode.</p>}
          <button type="button" className={sp.plain} onClick={() => setFilling(null)}>cancel</button>
        </Sheet>
      )}

      {drag && (
        <OverBody>
        <div
          className={styles.ghost}
          style={{ width: drag.w, height: drag.h, transform: `translate(${drag.x - drag.ox}px, ${drag.y - drag.oy}px) scale(1.04)` }}
          aria-hidden="true"
        >
          {drag.label}
        </div>
        </OverBody>
      )}
    </div>
  )
}
