import { useState, useEffect, useRef, forwardRef, useImperativeHandle } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { isNative, checkNotifPermission, requestNotifPermission } from '../lib/native'
import { deleteAccount, wipeLocalData, signOutEverywhere } from '../lib/store'
import { formatTimeOfDay } from '../lib/formatTime'
import Sheet from './Sheet'
import { PracticesArt, TagsArt } from './ProfileArt'
import { AnchorMark } from './bloom/index.jsx'
import { ANCHOR_WORD } from '../lib/anchors'
import styles from './ProfileMenu.module.css'
import { version as APP_VERSION } from '../../package.json'

const SLOTS = ['morning', 'midday', 'evening']
const DEFAULT_SLOT_TIMES = { morning: '09:00', midday: '13:00', evening: '19:00' }
// quick picks, in minutes after midnight
const PRESETS = {
  morning: [420, 480, 540, 600],
  midday: [720, 780, 840],
  evening: [1140, 1200, 1230, 1290],
}
const TONES = [
  { key: 'streaks', label: 'streaks', desc: 'a cheer when one keeps going' },
  { key: 'skips', label: 'skips', desc: 'a nudge when one goes quiet' },
  { key: 'plain', label: 'time reminders', desc: 'at the time you set' },
]
// the four modes as lit spheres: light / base / dark
const SPHERES = [
  ['#7c9a8b', 'var(--loam-exploration)', '#0f2219'],
  ['#eef3eb', 'var(--loam-appreciation)', '#869c7d'],
  ['#feecb6', 'var(--loam-nourishment)', '#c98d07'],
  ['#fdbba6', 'var(--loam-survival)', '#c63a14'],
]
const lit = ([a, b, c]) => `radial-gradient(circle at 34% 26%, ${a} 0%, ${b} 55%, ${c} 100%)`
const GREEN_SPHERE = lit(SPHERES[0])

const FEEDBACK_EMAIL = 'hello@loamdaybook.com'
const DAY_START = 360 // 6 am
const DAY_SPAN = 1020 // 6 am to 11 pm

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
  return formatTimeOfDay(`${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`)
}
const dayPos = m => `${Math.min(100, Math.max(0, ((m - DAY_START) / DAY_SPAN) * 100)).toFixed(1)}%`

function Toggle({ on, onClick, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className={`${styles.toggle} ${on ? styles.toggleOn : ''}`}
      onClick={onClick}
    >
      <span className={styles.toggleKnob} />
    </button>
  )
}

function Chevron({ dir = 'right' }) {
  if (dir === 'down') {
    return <svg width="14" height="8" viewBox="0 0 14 8" aria-hidden="true"><path d="M1 1l6 6 6-6" fill="none" stroke="#8a8273" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
  }
  return <svg width="8" height="14" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="#8a8273" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
}

// `desk` is set on the desktop. There the profile is not an overlay of its own:
// it lives in the shell's side panel like every other view, so the avatar only
// toggles it, the pages it links to open in that same panel, and its contents
// are portalled into the panel's host element.
//   desk = { open, host, onToggle, onClose, onGo }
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
  const [page, setPage] = useState('home') // 'home' | 'reminders'
  const [moreOpen, setMoreOpen] = useState(false)
  const [editing, setEditing] = useState(null) // null | slot
  const [confirmSignOut, setConfirmSignOut] = useState(false)
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  const [deleteTyped, setDeleteTyped] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState(null)
  const [notifPermission, setNotifPermission] = useState('prompt')
  const navigate = useNavigate()
  const location = useLocation()
  const avatarRef = useRef(null)
  const panelRef = useRef(null)
  const bodyRef = useRef(null)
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

  function resetView() {
    setPage('home')
    setMoreOpen(false)
    setEditing(null)
    setConfirmSignOut(false)
    setShowDeleteDialog(false)
    setDeleteTyped('')
    setDeleteError(null)
  }

  // page: 'reminders' opens straight on the reminders view ("make it yours")
  function openMenu(page) {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
    resetView()
    if (page === 'reminders') setPage('reminders')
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

  useEffect(() => {
    if (!mounted) return
    function onKey(e) {
      if (e.key !== 'Escape') return
      if (editing) setEditing(null)
      else if (confirmSignOut) setConfirmSignOut(false)
      else if (showDeleteDialog) { setShowDeleteDialog(false); setDeleteTyped(''); setDeleteError(null) }
      else close()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  async function handleSignOut() {
    close()
    await signOutEverywhere()
    navigate('/signin')
  }

  async function handleDeleteAccount() {
    if (deleteTyped !== 'DELETE') return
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
  const tonesOn = TONES.filter(t => toneOn(t.key)).length
  const permissionDenied = isNative() && notifPermission === 'denied' && !on

  const goTo = (path, state) => close(() => navigate(path, { state: { fromProfile: true, returnTo: location.pathname, ...state } }))
  // on the desktop these open in the shell's panel instead of navigating
  const open = (view, path, state) => (desk ? desk.onGo(view) : goTo(path, state))

  const home = (
    <div className={`${styles.view} ${styles.viewIn}`} key="home">
      <div className={styles.titleRow}>
        <h2 className={styles.title}>profile.</h2>
        <button type="button" className={styles.closeBtn} aria-label="close" onClick={() => close()}>
          <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true"><path d="M1 1l10 10M11 1L1 11" stroke="#1d1b16" strokeWidth="1.2" strokeLinecap="round" /></svg>
        </button>
      </div>

      <div className={`${styles.card} ${styles.identity}`}>
        <div className={styles.name}>{displayName}</div>
        <div className={styles.mono}>
          {needCount} need{needCount !== 1 ? 's' : ''} · {anchorCount} anchor{anchorCount !== 1 ? 's' : ''}
        </div>
      </div>

      <div className={styles.group}>
      <h3 className={styles.groupLabel}>customize</h3>
      <button type="button" className={`${styles.card} ${styles.youRow}`} onClick={() => close(() => navigate('/you'))}>
        <span className={styles.tileLabel}>make it yours</span>
        <span aria-hidden="true">→</span>
      </button>
      <div className={styles.tiles}>
        <button type="button" className={`${styles.card} ${styles.tile}`} onClick={() => open('needs', '/canvas')}>
          <div className={styles.spheres} aria-hidden="true">
            {SPHERES.map((s, i) => <span key={i} className={styles.sphere9} style={{ background: lit(s) }} />)}
          </div>
          <div className={styles.tileText}><span className={styles.tileLabel}>needs</span><span className={styles.mono}>{needCount} · modes</span></div>
        </button>
        <button type="button" className={`${styles.card} ${styles.tile}`} onClick={() => open('practices', '/practices')}>
          <PracticesArt />
          <div className={styles.tileText}><span className={styles.tileLabel}>practices</span><span className={styles.mono}>{practiceCount} · types</span></div>
        </button>
        <button type="button" className={`${styles.card} ${styles.tile}`} data-profile-anchors onClick={() => close(() => navigate(`/threads?filter=${ANCHOR_WORD}`))}>
          <AnchorMark variant="filled" size={34} />
          <div className={styles.tileText}><span className={styles.tileLabel}>{ANCHOR_WORD}</span><span className={styles.mono}>{anchorCount} · in threads</span></div>
        </button>
        <button type="button" className={`${styles.card} ${styles.tile}`} onClick={() => open('tags', '/today', { openTags: true })}>
          <TagsArt />
          <div className={styles.tileText}><span className={styles.tileLabel}>tags</span><span className={styles.mono}>{customTagCount} · custom</span></div>
        </button>
      </div>
      </div>

      <button type="button" className={`${styles.card} ${styles.remCard}`} onClick={() => setPage('reminders')}>
        <div className={styles.remHead}>
          <div className={styles.remTitleCol}>
            <span className={styles.remTitle}>reminders</span>
            <span className={styles.mono}>
              {on ? `${slotsOn} check-in${slotsOn !== 1 ? 's' : ''} · ${tonesOn} practice nudge${tonesOn !== 1 ? 's' : ''} on` : 'off'}
            </span>
          </div>
          <Chevron />
        </div>
        <div className={styles.dayLine}>
          <div className={styles.dayRule} />
          <span className={`${styles.dayEnd} ${styles.dayEndL}`}>6:00AM</span>
          <span className={`${styles.dayEnd} ${styles.dayEndR}`}>11:00PM</span>
          {SLOTS.map(s => {
            const d = slotData(s), m = slotMinutes(s), lightOn = on && d.on
            return (
              <div key={s} className={styles.dayStop} style={{ left: dayPos(m) }}>
                <span
                  className={`${styles.daySphere} ${lightOn ? '' : styles.daySphereOff}`}
                  style={lightOn ? { background: GREEN_SPHERE } : undefined}
                />
                <span className={`${styles.dayTime} ${lightOn ? '' : styles.dayTimeOff}`}>{lightOn ? fmt(m) : 'off'}</span>
              </div>
            )
          })}
        </div>
      </button>

      <div className={styles.more}>
        <button type="button" className={styles.moreHead} aria-expanded={moreOpen} onClick={() => setMoreOpen(o => !o)}>
          <div className={styles.moreText}>
            <span className={styles.moreTitle}>account, help &amp; about</span>
            <span className={styles.mono}>{email ? `${email} · ` : ''}version {APP_VERSION}</span>
          </div>
          <span className={`${styles.moreChevron} ${moreOpen ? styles.moreChevronOpen : ''}`}><Chevron dir="down" /></span>
        </button>
        {moreOpen && (
          <div className={styles.moreList}>
            {email && (
              <div className={styles.moreRow}><span>email address</span><span className={styles.mono}>{email}</span></div>
            )}
            <button type="button" className={styles.moreRow} onClick={() => (desk ? desk.onGo('password') : close(() => navigate('/password')))}>change password</button>
            {resetTour && (
              <button type="button" className={styles.moreRow} onClick={() => { resetTour(); close() }}>show hints again</button>
            )}
            <a className={styles.moreRow} href={`mailto:${FEEDBACK_EMAIL}?subject=The%20Bloom%20Scroll%20feedback`} onClick={() => close()}>suggest something</a>
            <div className={styles.legalRow}>
              <a href="https://loamdaybook.com/privacy" target="_blank" rel="noopener noreferrer">privacy</a>
              <a href="https://loamdaybook.com/terms" target="_blank" rel="noopener noreferrer">terms</a>
            </div>
            <p className={styles.careNote}>the bloom scroll is for self-reflection, not medical care. if you’re in crisis, call or text 988 (US).</p>
          </div>
        )}
      </div>

      <button type="button" className={styles.signOut} onClick={() => setConfirmSignOut(true)}>sign out</button>
      <button type="button" className={styles.deleteAccountLink} onClick={() => { setShowDeleteDialog(true); setDeleteTyped(''); setDeleteError(null) }}>delete account</button>
    </div>
  )

  const reminders = (
    <div className={`${styles.view} ${styles.viewIn}`} key="reminders">
      <div className={styles.remPageHead}>
        <button type="button" className={styles.back} onClick={() => { setPage('home'); setEditing(null) }}>
          <svg width="7" height="12" viewBox="0 0 8 14" aria-hidden="true"><path d="M7 1L1 7l6 6" fill="none" stroke="#3d392f" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          profile
        </button>
        <div className={styles.remPageRow}>
          <h2 className={styles.title}>reminders.</h2>
          <Toggle on={on} onClick={handleMasterToggle} label="all reminders" />
        </div>
        {permissionDenied && (
          <div className={styles.mono}>turn on notifications for this app in your ios settings.</div>
        )}
      </div>

      <div ref={bodyRef} className={`${styles.remBody} ${on ? '' : styles.remBodyOff}`}>
        <div className={`${styles.card} ${styles.listCard}`}>
          <div className={`${styles.mono} ${styles.cardLabel}`}>check-ins</div>
          {SLOTS.map((slot, i) => {
            const d = slotData(slot), m = slotMinutes(slot)
            return (
              <div key={slot} className={`${styles.slotRow} ${styles.slot} ${i < SLOTS.length - 1 ? styles.rule : ''}`}>
                <span className={`${styles.slotLabel} ${styles.slotName}`}>{slot}</span>
                <button
                  type="button"
                  className={`${styles.pill} ${d.on ? '' : styles.pillOff}`}
                  aria-haspopup="dialog"
                  aria-label={`${slot} time, ${d.on ? fmt(m) : 'off'}`}
                  onClick={() => setEditing(slot)}
                >{d.on ? fmt(m) : 'off'}</button>
                <Toggle on={!!d.on} onClick={() => saveSlot(slot, { on: !d.on })} label={`${slot} check-in`} />
              </div>
            )
          })}
        </div>

        <div className={`${styles.card} ${styles.listCard}`}>
          <div className={`${styles.mono} ${styles.cardLabel}`}>practice nudges</div>
          {TONES.map((t, i) => (
            <div key={t.key} className={`${styles.tone} ${i < TONES.length - 1 ? styles.rule : ''}`}>
              <div className={styles.toneText}>
                <span className={styles.toneLabel}>{t.label}</span>
                <span className={`${styles.mono} ${styles.toneDesc}`}>{t.desc}</span>
              </div>
              <Toggle on={toneOn(t.key)} onClick={() => updateNotifType?.(t.key, !toneOn(t.key))} label={t.label} />
            </div>
          ))}
        </div>
      </div>
    </div>
  )

  const timeSheet = editing && (() => {
    const slot = editing, d = slotData(slot), m = slotMinutes(slot)
    return (
      <Sheet label={`${slot} check-in time`} onClose={() => setEditing(null)}>
        <h2 className={styles.shTitle}>{slot}</h2>
        <div className={styles.shStepper}>
          <button type="button" className={styles.shStep} onClick={() => saveSlot(slot, { minutes: m - 15, on: true })}>− 15</button>
          <span className={styles.shTime} aria-live="polite">{fmt(m)}</span>
          <button type="button" className={styles.shStep} onClick={() => saveSlot(slot, { minutes: m + 15, on: true })}>+ 15</button>
        </div>
        <div className={styles.shPresets}>
          {PRESETS[slot].map(t => (
            <button
              key={t}
              type="button"
              className={`${styles.shPreset} ${d.on && m === t ? styles.shPresetOn : ''}`}
              onClick={() => saveSlot(slot, { minutes: t, on: true })}
            >{fmt(t)}</button>
          ))}
        </div>
        <button type="button" className={styles.shDone} onClick={() => setEditing(null)}>Done</button>
      </Sheet>
    )
  })()

  const confirmEl = confirmSignOut && (
    <div className={styles.confirmScrim} onClick={() => setConfirmSignOut(false)}>
      <div className={`${styles.card} ${styles.dialog}`} role="dialog" aria-modal="true" aria-label="sign out" onClick={e => e.stopPropagation()}>
        <div className={styles.dialogTitle}>sign out of the bloom scroll?</div>
        <div className={styles.dialogBody}>
          {email ? `everything stays saved to ${email}. you can sign back in any time.` : 'everything stays saved. you can sign back in any time.'}
        </div>
        <div className={styles.dialogBtns}>
          <button type="button" className={styles.dialogPrimary} onClick={handleSignOut}>sign out</button>
          <button type="button" className={styles.dialogCancel} onClick={() => setConfirmSignOut(false)}>not now</button>
        </div>
      </div>
    </div>
  )

  const deleteDialogEl = showDeleteDialog && (
    <div className={styles.confirmScrim} onClick={() => { if (!deleting) { setShowDeleteDialog(false); setDeleteTyped(''); setDeleteError(null) } }}>
      <div className={`${styles.card} ${styles.dialog} ${styles.deleteDialog}`} role="dialog" aria-modal="true" aria-label="delete account" onClick={e => e.stopPropagation()}>
        <div className={styles.dialogTitle}>delete your account?</div>
        <div className={styles.dialogBody}>
          <p>this permanently deletes your entries, photos, links, rewrites, mandala, practices and check-ins, along with your moods, anchors and any older notes. it cannot be undone.</p>
          <p className={styles.dialogBodySmall}>type <strong>DELETE</strong> to confirm.</p>
          <input
            className={styles.deleteConfirmInput}
            type="text"
            value={deleteTyped}
            onChange={e => setDeleteTyped(e.target.value)}
            placeholder="DELETE"
            autoComplete="off"
            autoCapitalize="characters"
            disabled={deleting}
          />
          {deleteError && <div className={styles.deleteError}>{deleteError}</div>}
        </div>
        <div className={styles.dialogBtns}>
          <button
            type="button"
            className={styles.dialogDanger}
            onClick={handleDeleteAccount}
            disabled={deleteTyped !== 'DELETE' || deleting}
          >{deleting ? 'deleting…' : 'delete my account'}</button>
          <button type="button" className={styles.dialogCancel} onClick={() => { setShowDeleteDialog(false); setDeleteTyped(''); setDeleteError(null) }} disabled={deleting}>cancel</button>
        </div>
      </div>
    </div>
  )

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
          <div className={styles.scroll}>
            {page === 'home' ? home : reminders}
          </div>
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
            <div className={styles.scroll}>
              {page === 'home' ? home : reminders}
            </div>
          </div>
        </div>,
        document.body
      )}
      {/* the two confirm dialogs sit above the menu (phone and desk alike), on
          the body, so the panel's own transform and scrolling can't hold them */}
      {mounted && (confirmEl || deleteDialogEl) && createPortal(confirmEl || deleteDialogEl, document.body)}
      {mounted && timeSheet}
    </div>
  )
})

export default ProfileMenu
