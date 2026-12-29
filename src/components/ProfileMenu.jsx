import { useState, useEffect, useRef, forwardRef, useImperativeHandle } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { isNative, checkNotifPermission, requestNotifPermission, openPage, COULD_NOT_OPEN } from '../lib/native'
import { deleteAccount, wipeLocalData, signOutEverywhere, unsentCount } from '../lib/store'
import { formatTimeOfDay } from '../lib/formatTime'
import { GRID_SIZE } from '../lib/mandala'
import { ANCHOR_WORD } from '../lib/anchors'
import { NUDGES } from '../lib/nudgeWords'
import { useEscapeLayer } from '../lib/escape'
import Sheet from './Sheet'
import Switch from './Switch'
import styles from './ProfileMenu.module.css'
import { version as APP_VERSION } from '../../package.json'

const SLOTS = ['morning', 'midday', 'evening']
const DEFAULT_SLOT_TIMES = { morning: '09:00', midday: '13:00', evening: '19:00' }

const FEEDBACK_EMAIL = 'hello@loamdaybook.com'
const DAY_START = 360 // 6 am
const DAY_SPAN = 1020 // 6 am to 11 pm
// what deleting an account removes, as the sheet says it
const DELETE_COPY = 'this removes your needs, practices, check-ins, lines, blooms and sounds from our servers. it cannot be undone.'
const DELETE_WORD = 'delete'

const toMinutes = hhmm => {
  const [h, m] = String(hhmm || '').split(':').map(n => parseInt(n, 10))
  return (Number.isFinite(h) ? h : 9) * 60 + (Number.isFinite(m) ? m : 0)
}
const wrap = m => ((m % 1440) + 1440) % 1440
const toHHMM = m => {
  const v = wrap(m)
  return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`
}
function fmt(m) {
  const v = wrap(m), h = Math.floor(v / 60), mm = v % 60
  return formatTimeOfDay(`${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`).toLowerCase()
}
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
// a long name steps down so it fits on one or two lines
const nameStep = name => (name.length > 18 ? styles.nameS : name.length > 11 ? styles.nameM : '')

const WINDOW = `window ${fmt(DAY_START)} to ${fmt(DAY_START + DAY_SPAN)}`
// the quarter hours inside the window, the time chips
const QUARTERS = Array.from({ length: DAY_SPAN / 15 + 1 }, (_, i) => DAY_START + i * 15)

/* The set-a-time sheet's body: the time large, the window, the quarter-hour
   chips inside it, and "other time" for any minute (the old stepper reached
   any time of day, so that stays possible). Saves only on "save time". */
function TimeSheet({ slot, minutes, onSave, onCancel }) {
  const [draft, setDraft] = useState(minutes)
  const chipsRef = useRef(null)
  useEffect(() => {
    chipsRef.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView?.({ block: 'center' })
  }, [])
  return (
    <div className={styles.sheetBody} data-sheet="time">
      <div className={styles.top}>
        <span className={styles.label}>{slot} check-in</span>
        <button type="button" className={styles.textBtn} onClick={onCancel}>cancel</button>
      </div>
      <p className={styles.timeBig} aria-live="polite">{fmt(draft)}</p>
      <p className={styles.label}>{WINDOW}</p>
      <div ref={chipsRef} className={styles.chips} role="group" aria-label="times">
        {QUARTERS.map(t => (
          <button key={t} type="button" className={`${styles.chip} ${t === draft ? styles.chipOn : ''}`} aria-pressed={t === draft} onClick={() => setDraft(t)}>
            {fmt(t)}
          </button>
        ))}
      </div>
      <div className={styles.timeFoot}>
        <label className={styles.other}>
          <span className={styles.label}>other time</span>
          <input
            type="time"
            className={styles.otherField}
            value={toHHMM(draft)}
            onChange={e => { if (e.target.value) setDraft(toMinutes(e.target.value)) }}
          />
        </label>
        <button type="button" className={`${styles.solid} ${styles.saveTime}`} onClick={() => onSave(draft)}>save time</button>
      </div>
    </div>
  )
}

// `desk` is set on the desktop. There the profile is not an overlay of its own:
// it lives in the shell's side panel like every other view, so the avatar only
// toggles it, the pages it links to open in that same panel, and its contents
// are portalled into the panel's host element.
//   desk = { open, host, onToggle, onClose, onGo }
//
// Inside it, a short stack of views (no routes): profile, account and
// reminders, with "← profile" back from the other two, and the small sheets
// (set a time, sign out, delete account) over them.
const ProfileMenu = forwardRef(function ProfileMenu({
  desk,
  name, email,
  remindersEnabled, updateRemindersEnabled,
  moodReminders, updateMoodReminder,
  notifTypes, updateNotifType,
  needCount = 0,
  practiceCount = 0,
  anchorCount = 0,
  customTagCount = 0,
  resetTour,
  hideTrigger = false,
}, ref) {
  const [phase, setPhase] = useState(null) // null | 'open' | 'closing'
  const [page, setPage] = useState('home') // 'home' | 'account' | 'reminders'
  const [from, setFrom] = useState(null)   // the view the last move left, for focus on the way back
  const [editing, setEditing] = useState(null) // null | slot
  const [confirmSignOut, setConfirmSignOut] = useState(false)
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  const [deleteTyped, setDeleteTyped] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState(null)
  const [notifPermission, setNotifPermission] = useState('prompt')
  // privacy and terms open as any page does (native.js openPage, phase 47):
  // Apple's Safari view over the app on an iPhone (no reader mode: they are
  // pages of ours, shown as they are), a new tab on the web
  const [docSaid, setDocSaid] = useState(null)
  const openDoc = async e => {
    e.preventDefault()
    setDocSaid(null)
    if (!(await openPage(e.currentTarget.href, { reader: false }))) setDocSaid(COULD_NOT_OPEN)
  }
  const navigate = useNavigate()
  const location = useLocation()
  const avatarRef = useRef(null)
  const panelRef = useRef(null)
  const bodyRef = useRef(null)
  const deleteInputRef = useRef(null)
  const closeTimerRef = useRef(null)

  const mounted = phase !== null
  const isOpen = phase === 'open'
  const on = !!remindersEnabled

  const initial = ((name || email || '').trim()[0] || '?').toUpperCase()
  const displayName = (name || (email || '').split('@')[0] || 'you').trim().toLowerCase()

  useEffect(() => () => { if (closeTimerRef.current) clearTimeout(closeTimerRef.current) }, [])

  // desktop: the shell decides when the profile is showing
  const deskOpen = !!desk?.open
  useEffect(() => {
    if (!desk) return
    if (deskOpen) { resetView(); setPhase('open') } else { setPhase(null); resetView() }
  }, [deskOpen])

  // Re-open the profile when returning from a profile sub-page (needs / tags).
  // The navigate state { openProfile: true } is set by the sub-page's ✕ button.
  useEffect(() => {
    if (!location.state?.openProfile) return
    openMenu()
    navigate(location.pathname, { replace: true, state: {} })
  }, [location.state]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!isNative()) return
    checkNotifPermission().then(p => setNotifPermission(p))
  }, [])

  // While reminders are off the body is dimmed and shouldn't take focus either.
  useEffect(() => {
    if (!bodyRef.current) return
    if (on) bodyRef.current.removeAttribute('inert')
    else bodyRef.current.setAttribute('inert', '')
  }, [on, page, mounted])

  // Focus the panel when it opens so Escape and tabbing start inside it.
  useEffect(() => {
    if (isOpen) panelRef.current?.focus()
  }, [isOpen])

  // Moving between views: into a view, its heading takes focus; back on the
  // profile, the row that opened the view does.
  useEffect(() => {
    const panel = panelRef.current
    if (!panel || !from) return
    const target = page === 'home'
      ? panel.querySelector(`[data-row="${from}"]`)
      : panel.querySelector('[data-view-head]')
    target?.focus()
  }, [page, from])

  // The delete sheet opens with the cursor in its field.
  useEffect(() => {
    if (!showDeleteDialog) return
    const t = setTimeout(() => deleteInputRef.current?.focus(), 30)
    return () => clearTimeout(t)
  }, [showDeleteDialog])

  function resetView() {
    setPage('home')
    setFrom(null)
    setEditing(null)
    setConfirmSignOut(false)
    closeDelete()
  }

  function go(next) {
    setFrom(page)
    setPage(next)
    setEditing(null)
  }
  const back = () => go('home')

  // page: 'reminders' opens straight on the reminders view ("make it yours")
  function openMenu(page) {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
    resetView()
    if (page === 'reminders') { setFrom('home'); setPage('reminders') }
    setPhase('open')
  }

  function close(onDone) {
    if (desk) { desk.onClose?.(); onDone?.(); return }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const finish = () => {
      setPhase(null)
      resetView()
      if (!onDone) avatarRef.current?.focus()
      onDone?.()
    }
    if (reduced) { finish(); return }
    const mobile = !window.matchMedia('(min-width: 900px)').matches
    setPhase('closing')
    closeTimerRef.current = setTimeout(finish, mobile ? 220 : 150)
  }

  // Expose openMenu() so an external trigger (e.g. ProfileBadge) can open the sheet
  // without rendering the built-in trigger button (hideTrigger mode);
  // open('reminders') opens it on its reminders view.
  useImperativeHandle(ref, () => ({ open: openMenu }), [])

  // a sheet opened from here is its own layer over this one and closes first
  useEscapeLayer(() => {
    if (editing) setEditing(null)
    else if (confirmSignOut) setConfirmSignOut(false)
    else if (showDeleteDialog) closeDelete()
    else if (page !== 'home') back()
    else close()
  }, mounted)

  async function handleSignOut() {
    setConfirmSignOut(false)
    close()
    await signOutEverywhere()
    navigate('/signin')
  }

  function openDelete() {
    setDeleteTyped('')
    setDeleteError(null)
    setShowDeleteDialog(true)
  }
  function closeDelete() {
    if (deleting) return
    setShowDeleteDialog(false)
    setDeleteTyped('')
    setDeleteError(null)
  }
  const deleteReady = deleteTyped.trim().toLowerCase() === DELETE_WORD

  async function handleDeleteAccount() {
    if (!deleteReady || deleting) return
    setDeleting(true)
    setDeleteError(null)
    const { error } = await deleteAccount()
    if (error) {
      setDeleting(false)
      setDeleteError(error)
      return
    }
    // Wipe everything local, then go to sign-in
    await wipeLocalData()
    await supabase.auth.signOut().catch(() => {})
    navigate('/signin')
  }

  async function handleMasterToggle() {
    if (on) { updateRemindersEnabled?.(false); return }
    if (!isNative()) {
      // On web there's no OS permission to ask for; record the setting for the iOS app.
      updateRemindersEnabled?.(true)
      return
    }
    let p = notifPermission
    if (p === 'prompt') {
      p = await requestNotifPermission()
      setNotifPermission(p)
    }
    if (p === 'granted') updateRemindersEnabled?.(true)
    // 'denied': don't flip; the caption points to iOS settings instead.
  }

  const slotData = slot => moodReminders?.[slot] || { on: true, time: DEFAULT_SLOT_TIMES[slot] }
  const slotMinutes = slot => toMinutes(slotData(slot).time || DEFAULT_SLOT_TIMES[slot])
  function saveSlot(slot, { minutes, on: slotOn }) {
    updateMoodReminder?.(slot, { on: slotOn, time: toHHMM(minutes ?? slotMinutes(slot)) })
  }

  const toneOn = key => (notifTypes ? notifTypes[key] !== false : true)
  const slotsOn = SLOTS.filter(s => slotData(s).on).length
  const tonesOn = NUDGES.filter(t => toneOn(t.key)).length
  const permissionDenied = isNative() && notifPermission === 'denied' && !on

  const goTo = (path, state) => close(() => navigate(path, { state: { fromProfile: true, returnTo: location.pathname, ...state } }))
  // on the desktop these open in the shell's panel instead of navigating
  const open = (view, path, state) => (desk ? desk.onGo(view) : goTo(path, state))

  // ── the profile ──
  const cells = [
    { key: 'needs', n: needCount, of: ` of ${GRID_SIZE}`, sub: 'the nine', onClick: () => open('needs', '/canvas') },
    { key: 'practices', n: practiceCount, sub: 'by type', onClick: () => open('practices', '/practices') },
    { key: ANCHOR_WORD, n: anchorCount, sub: 'open in threads', onClick: () => close(() => navigate(`/threads?filter=${ANCHOR_WORD}`)), attrs: { 'data-profile-anchors': '' } },
    { key: 'tags', n: customTagCount, sub: 'your own', onClick: () => open('tags', '/today', { openTags: true }) },
  ]
  const remSummary = on ? `${plural(slotsOn, 'check-in')} · ${plural(tonesOn, 'nudge')} on` : 'off'

  const home = (
    <div className={`${styles.view} ${styles.viewIn}`} key="home">
      <div className={styles.top}>
        <span className={styles.label}>profile</span>
        <button type="button" className={styles.textBtn} aria-label="close" onClick={() => close()}>close ✕</button>
      </div>

      <h2 className={`${styles.name} ${nameStep(displayName)}`}>{displayName}</h2>
      <p className={`${styles.label} ${styles.counts}`}>{plural(needCount, 'need')} · {plural(anchorCount, 'anchor')}</p>

      <button type="button" className={styles.solidRow} onClick={() => close(() => navigate('/you'))}>
        <span>make it yours</span><span aria-hidden="true">→</span>
      </button>

      <div className={styles.grid} role="group" aria-label="customize">
        {cells.map(c => (
          <button
            key={c.key}
            type="button"
            className={styles.cell}
            aria-label={`${c.key}, ${c.n}${c.of || ''}, ${c.sub}`}
            onClick={c.onClick}
            {...c.attrs}
          >
            <span className={styles.label}>{c.key}</span>
            <span className={styles.cellNum}>{c.n}{c.of && <span className={styles.cellOf}>{c.of}</span>}</span>
            <span className={styles.label}>{c.sub}</span>
          </button>
        ))}
      </div>

      <button type="button" className={`${styles.row} ${styles.remRow}`} data-row="reminders" onClick={() => go('reminders')}>
        <span className={styles.rowName}>reminders</span>
        <span className={styles.label}>{remSummary} →</span>
      </button>
      <div className={styles.slots} role="group" aria-label="check-in times">
        {SLOTS.map(s => {
          const d = slotData(s), m = slotMinutes(s), lightOn = on && !!d.on
          return (
            <button
              key={s}
              type="button"
              className={`${styles.slotCell} ${lightOn ? styles.slotCellOn : ''}`}
              data-slot={s}
              data-on={lightOn ? '' : undefined}
              aria-haspopup="dialog"
              aria-label={`${s} check-in, ${lightOn ? fmt(m) : 'off'}: set a time`}
              onClick={() => setEditing(s)}
            >
              <span className={styles.label}>{s}</span>
              <span className={styles.slotTime}>{fmt(m)}</span>
            </button>
          )
        })}
      </div>
      <div className={`${styles.label} ${styles.windowLine}`} data-window>
        <span>window {fmt(DAY_START)}</span><span>{fmt(DAY_START + DAY_SPAN)}</span>
      </div>

      <button type="button" className={styles.row} data-row="account" onClick={() => go('account')}>
        <span className={styles.rowName}>account, help &amp; about</span>
        <span className={styles.label} aria-hidden="true">→</span>
      </button>
    </div>
  )

  // ── account ──
  const account = (
    <div className={`${styles.view} ${styles.viewIn}`} key="account">
      <button type="button" className={styles.back} onClick={back}>← profile</button>
      <h2 className={styles.head} data-view-head tabIndex={-1}>account</h2>

      <div className={styles.rows}>
        {email && (
          <div className={styles.row} data-account-row="email">
            <span className={styles.rowName}>email address</span>
            <span className={`${styles.label} ${styles.rowValue}`}>{email}</span>
          </div>
        )}
        <button type="button" className={styles.row} onClick={() => (desk ? desk.onGo('password') : close(() => navigate('/password')))}>
          <span className={styles.rowName}>change password</span><span className={styles.label} aria-hidden="true">→</span>
        </button>
        {resetTour && (
          <button type="button" className={styles.row} onClick={() => { resetTour(); close() }}>
            <span className={styles.rowName}>show hints again</span>
          </button>
        )}
        <a className={styles.row} href={`mailto:${FEEDBACK_EMAIL}?subject=The%20Bloom%20Scroll%20feedback`} onClick={() => close()}>
          <span className={styles.rowName}>suggest something</span><span className={styles.label} aria-hidden="true">↗</span>
        </a>
        <a className={styles.row} href="https://loamdaybook.com/privacy" target="_blank" rel="noopener noreferrer" onClick={openDoc}>
          <span className={styles.rowName}>privacy</span><span className={styles.label} aria-hidden="true">↗</span>
        </a>
        <a className={styles.row} href="https://loamdaybook.com/terms" target="_blank" rel="noopener noreferrer" onClick={openDoc}>
          <span className={styles.rowName}>terms</span><span className={styles.label} aria-hidden="true">↗</span>
        </a>
        {docSaid && <p className={styles.label} role="alert">{docSaid}</p>}
        <div className={styles.row} data-account-row="version">
          <span className={styles.rowName}>version</span>
          <span className={`${styles.label} ${styles.rowValue}`}>{APP_VERSION}</span>
        </div>
      </div>

      <button type="button" className={styles.solid} onClick={() => setConfirmSignOut(true)}>sign out</button>
      <button type="button" className={styles.plain} onClick={openDelete}>delete account</button>
      <p className={`${styles.label} ${styles.care}`}>the bloom scroll is for self-reflection, not medical care. if you’re in crisis, call or text 988 (US).</p>
    </div>
  )

  // ── reminders ──
  const reminders = (
    <div className={`${styles.view} ${styles.viewIn}`} key="reminders">
      <button type="button" className={styles.back} onClick={back}>← profile</button>
      <h2 className={`${styles.head} ${styles.headRem}`} data-view-head tabIndex={-1}>reminders</h2>
      {permissionDenied && (
        <p className={`${styles.label} ${styles.note}`}>turn on notifications for this app in your ios settings.</p>
      )}

      <div className={styles.rows}>
        <div className={styles.row}>
          <span className={styles.rowText}>
            <span className={styles.rowName}>all reminders</span>
            <span className={styles.label}>one switch for everything below</span>
          </span>
          <Switch on={on} onClick={handleMasterToggle} label="all reminders" />
        </div>
      </div>

      <div ref={bodyRef} className={`${styles.remBody} ${on ? '' : styles.remBodyOff}`} data-rem-body>
        <p className={`${styles.label} ${styles.section}`}>check-ins · {WINDOW}</p>
        <div className={styles.rows}>
          {SLOTS.map(slot => {
            const d = slotData(slot), m = slotMinutes(slot)
            return (
              <div key={slot} className={styles.row} data-slot-row={slot}>
                <button
                  type="button"
                  className={styles.timeBtn}
                  aria-haspopup="dialog"
                  aria-label={`${slot} time, ${d.on ? fmt(m) : 'off'}: set a time`}
                  onClick={() => setEditing(slot)}
                >
                  <span className={styles.label}>{slot}</span>
                  <span className={`${styles.timeRow} ${d.on ? '' : styles.dim}`}>{fmt(m)}</span>
                </button>
                <Switch on={!!d.on} onClick={() => saveSlot(slot, { on: !d.on })} label={`${slot} check-in`} />
              </div>
            )
          })}
        </div>

        <p className={`${styles.label} ${styles.section}`}>practice nudges</p>
        <div className={styles.rows}>
          {NUDGES.map(t => (
            <div key={t.key} className={styles.row} data-nudge={t.key}>
              <span className={styles.rowText}>
                <span className={styles.rowName}>{t.name}</span>
                <span className={styles.label}>{t.sub}</span>
              </span>
              <Switch on={toneOn(t.key)} onClick={() => updateNotifType?.(t.key, !toneOn(t.key))} label={t.name} />
            </div>
          ))}
        </div>
      </div>
    </div>
  )

  const timeSheet = editing && (
    <Sheet variant="flush" label={`${editing} check-in time`} onClose={() => setEditing(null)}>
      <TimeSheet
        slot={editing}
        minutes={slotMinutes(editing)}
        onCancel={() => setEditing(null)}
        onSave={minutes => { saveSlot(editing, { minutes, on: true }); setEditing(null) }}
      />
    </Sheet>
  )

  // ── the two confirm sheets ──
  // (phase 45) things made on this phone and not sent yet would be lost by
  // signing out, so that is asked first, with the number
  const unsent = confirmSignOut ? unsentCount() : 0
  const signOutSheet = confirmSignOut && (
    <Sheet variant="flush" label="sign out" onClose={() => setConfirmSignOut(false)}>
      {unsent > 0 ? (
        <div className={styles.sheetBody} data-sheet="sign-out" data-unsent={unsent}>
          <span className={styles.label}>sign out</span>
          <h2 className={styles.sheetHead}>{unsent === 1 ? '1 thing hasn’t been sent yet.' : `${unsent} things haven’t been sent yet.`}</h2>
          <p className={styles.sheetText}>sign out and lose {unsent === 1 ? 'it' : 'them'}?</p>
          <button type="button" className={styles.solid} onClick={() => setConfirmSignOut(false)}>stay</button>
          <button type="button" className={styles.plain} onClick={handleSignOut}>sign out</button>
        </div>
      ) : (
        <div className={styles.sheetBody} data-sheet="sign-out">
          <span className={styles.label}>sign out</span>
          <h2 className={styles.sheetHead}>sign out of this phone?</h2>
          <p className={styles.sheetText}>your scroll stays on your account. sign back in any time and it is all there.</p>
          <button type="button" className={styles.solid} onClick={handleSignOut}>sign out</button>
          <button type="button" className={styles.plain} onClick={() => setConfirmSignOut(false)}>not now</button>
        </div>
      )}
    </Sheet>
  )

  const deleteSheet = showDeleteDialog && (
    <Sheet variant="flush" label="delete account" onClose={closeDelete}>
      <div className={styles.sheetBody} data-sheet="delete">
        <span className={styles.label}>delete account</span>
        <h2 className={styles.sheetHead}>delete everything?</h2>
        <p className={styles.sheetText}>{DELETE_COPY}</p>
        <label className={styles.label} htmlFor="profile-delete-confirm">type delete to confirm</label>
        <input
          ref={deleteInputRef}
          id="profile-delete-confirm"
          className={styles.field}
          type="text"
          value={deleteTyped}
          onChange={e => setDeleteTyped(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') handleDeleteAccount() }}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          disabled={deleting}
        />
        {deleteError && <p className={styles.error} role="alert">{String(deleteError).toLowerCase()}</p>}
        <button type="button" className={styles.solid} onClick={handleDeleteAccount} disabled={!deleteReady || deleting}>
          {deleting ? 'deleting…' : 'delete my account'}
        </button>
        <button type="button" className={styles.plain} onClick={closeDelete} disabled={deleting}>keep my account</button>
      </div>
    </Sheet>
  )

  const view = page === 'account' ? account : page === 'reminders' ? reminders : home

  return (
    <div className={styles.wrapper}>
      {hideTrigger ? (
        <span ref={avatarRef} style={{ display: 'none' }} aria-hidden="true" />
      ) : (
        <button
          ref={avatarRef}
          data-tour="profile"
          className={`${styles.avatar} ${isOpen ? styles.avatarOpen : ''}`}
          onClick={() => (desk ? desk.onToggle() : phase === 'open' ? close() : openMenu())}
          aria-label="Account menu"
          aria-expanded={isOpen}
        >
          {initial}
        </button>
      )}

      {mounted && desk && desk.host && createPortal(
        <div ref={panelRef} tabIndex={-1} role="region" aria-label="profile" className={`${styles.panel} ${styles.panelDesk}`}>
          <div className={styles.scroll}>{view}</div>
        </div>,
        desk.host
      )}

      {mounted && !desk && createPortal(
        <div className={styles.layer}>
          <div className={`${styles.scrim} ${phase === 'closing' ? styles.scrimClosing : ''}`} onClick={() => close()} />
          <div
            ref={panelRef}
            tabIndex={-1}
            role="dialog"
            aria-label="profile"
            className={`${styles.panel} ${phase === 'closing' ? styles.panelClosing : ''}`}
          >
            <div className={styles.scroll}>{view}</div>
          </div>
        </div>,
        document.body
      )}
      {/* the sheets render on the body (Sheet portals itself), above the
          panel on a phone and on a desktop alike */}
      {mounted && (signOutSheet || deleteSheet)}
      {mounted && timeSheet}
    </div>
  )
})

export default ProfileMenu
