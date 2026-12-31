import { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback, Component, lazy, Suspense } from 'react'
import * as Sentry from '@sentry/capacitor'
import { HeaderSlotContext } from './lib/headerSlot'
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation, useNavigationType, useParams } from 'react-router-dom'
import { useAppState, loadCustomTags } from './lib/store'
import { useIsDesktop } from './lib/useIsDesktop'
import { useAnchorCount } from './lib/useAnchorCount'
import { useTypingFocus, useKeyboardInset } from './lib/keyboard'
import { hideSplash, scheduleReminders, isNative, checkNotifPermission, pendingNotifSlot, pendingNotifPractice, isItemReminderId, MOOD_SLOTS } from './lib/native'
import { checklistTicksToday } from './lib/practiceTypes'
import { readProgress } from './lib/practiceProgress'
import { todayKey } from './lib/store'
import { createDataStats } from './lib/dataStats'
import NotifPrimingSheet, { DEVICE_FLAG_KEY } from './components/NotifPrimingSheet'
import OnboardingTour from './components/OnboardingTour'
import LoadingScreen, { FONT_WAIT_MS } from './components/LoadingScreen'
import { afterSignInPath, RootRedirect, UnknownRedirect } from './lib/landing'
import OnboardingFlow from './screens/Onboarding/OnboardingFlow'
import Practices from './screens/Practices'
import Today from './screens/Today'
import CanvasScreen from './screens/CanvasScreen'
import Log from './screens/Log'
import Threads from './screens/Threads'
import TagPage from './screens/threads/TagPage'
import BloomsPage from './screens/threads/BloomsPage'
import { oldThreadsLink } from './lib/lookBack'
import SignIn from './screens/SignIn'
import UpdatePassword from './screens/UpdatePassword'
import AppHeader from './components/AppHeader'
import ProfileMenu from './components/ProfileMenu'
import { OverHostContext } from './lib/overHost'
import { useFrameFocusTrap } from './lib/frameFocus'
import DeskPage from './screens/page/DeskPage'
import PagePane from './screens/page/PagePane'
import { useSide, sideMarkCss } from './screens/page/useSide'
import { PageSideContext, OpenStepContext, writeForDay } from './lib/pageSide'
import { BloomTabBar } from './components/bloom/index.jsx'
import AddFlow from './screens/today/AddFlow'
import LineWrite from './screens/write/LineWrite'
import ThornSteps from './screens/thorns/ThornSteps'
import ThornsPage from './screens/thorns/ThornsPage'
import ThornOpen from './screens/thorns/ThornOpen'
import PatternsPage from './screens/thorns/PatternsPage'
import BeliefPage from './screens/thorns/BeliefPage'
import { ThornsFor } from './screens/thorns/GrewFrom'
import { thornsOn } from './lib/thorns'
import { thornOpened, thornPane, THORNS_PATH } from './screens/thorns/thornWords'
import ThornPane from './screens/thorns/ThornPane'
import { hasBloomGround } from './lib/bloom'
import MakeItYours from './screens/MakeItYours'
import MandalaFocus from './screens/mandala/MandalaFocus'
import Rewrite from './screens/mandala/Rewrite'
import DataBloom from './screens/data/DataBloom'
const Primitives = import.meta.env.DEV ? lazy(() => import('./screens/Primitives')) : null
// the onboarding picture deck with sample text on top (dev only: /dev/deck)
const DeckPreview = import.meta.env.DEV ? lazy(() => import('./screens/DeckPreview')) : null
import UpdateToast from './components/UpdateToast'
import SignalNotices from './components/bloom/SignalNotices'
import BloomWrite from './screens/write/BloomWrite'
import WordsSheet from './screens/write/WordsSheet'
import SoundSheet from './screens/write/SoundSheet'
import ShapesFlow from './components/shapes/ShapesFlow'
import styles from './App.module.css'

class AppErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null } }
  static getDerivedStateFromError(error) { return { error } }
  componentDidCatch(error, info) {
    Sentry.captureException(error, { contexts: { react: { componentStack: info.componentStack } } })
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100vh', gap: 16, padding: 24, fontFamily: 'var(--font-mono)', color: 'var(--ink3)', textAlign: 'center' }}>
          <div style={{ fontSize: 13 }}>something went wrong</div>
          <button onClick={() => { this.setState({ error: null }); window.location.reload() }} style={{ fontSize: 12, padding: '8px 20px', borderRadius: 8, border: '0.5px solid var(--border)', background: 'none', cursor: 'pointer', color: 'var(--ink)' }}>
            reload
          </button>
          {/* reloading re-renders the same screen, so a crash on that screen would repeat for good */}
          <button onClick={() => { window.location.assign('/today') }} style={{ fontSize: 12, padding: '8px 20px', borderRadius: 8, border: '0.5px solid var(--border)', background: 'none', cursor: 'pointer', color: 'var(--ink)' }}>
            go to today
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

function Protected({ children, onboarded, userId }) {
  if (!onboarded) return <Navigate to="/onboarding" replace />
  if (!userId) return <Navigate to="/signin" replace />
  return children
}

/* /line on a desktop (phase 49c). Nothing in the sidebar writes journal
   words there: a line is written on the page at the right. Opened to add to
   a line, or for a day that has passed (a link from before, or the window
   went wide with the write screen open), that opens on the right, and the
   sidebar shows the screen it came from. */
function LineToSide({ side, state, thorns = false }) {
  const forDay = /^\d{4}-\d{2}-\d{2}$/.test(state?.forDay || '') ? state.forDay : null
  const continues = state?.continues?.id ? state.continues : null
  useEffect(() => {
    if (!side) return
    if (forDay) writeForDay(side, forDay, todayKey())
    else if (continues) side.openPane({ kind: 'entry', mode: 'adds', row: continues, answers: [] })
    // (phase 52e) the thorn box in the sidebar: the right side turns to ink
    else if (thorns && state?.thorn) side.openPane(thornPane('new'))
  }, []) // (once, when it opens)
  return <Navigate to={forDay ? '/data' : '/today'} replace />
}

/* (phase 52e) On a desktop a thorn's steps, and one opened, are on the right
   side; the sidebar shows the thorns page (or Today, for one being written).
   An address or a link that asks for one opens it there.
     on     the account has thorns switched on (otherwise nothing opens) */
function ThornToSide({ side, on, state }) {
  const { id } = useParams()
  const mode = id ? 'open' : state?.mode === 'again' || state?.mode === 'edit' ? state.mode : 'new'
  const which = id || (mode === 'new' ? null : state?.id || null)
  useEffect(() => {
    if (side && on && (mode === 'new' || which)) side.openPane(thornPane(mode, which))
  }, []) // (once, when it opens)
  return <Navigate to={!on ? '/threads' : mode === 'new' ? '/today' : THORNS_PATH} replace />
}

const PREFERS_REDUCED_MOTION = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
const RITUAL_MS    = PREFERS_REDUCED_MOTION ? 1000 : 2600 // the launch: the name rolls for 2.1s, then half a second still
const LOADER_FADE_MS = 350 // matches --motion-page

function AppInner() {
  const navigate = useNavigate()
  const location = useLocation()
  const navType = useNavigationType()
  const contentRef = useRef(null)
  const [headerSlot, setHeaderSlot] = useState(null)

  // Reset scroll on every PUSH navigation (tab taps, in-app links).
  // useLayoutEffect fires synchronously after DOM mutations and before paint,
  // eliminating the one-frame flash of the incoming screen at the old position.
  // POP (browser back/forward) is left alone so position can restore naturally.
  useLayoutEffect(() => {
    if (navType !== 'POP' && contentRef.current) {
      contentRef.current.scrollTop = 0
    }
  }, [location.pathname]) // eslint-disable-line react-hooks/exhaustive-deps

  // Ritual timer: loader never dismisses before RITUAL_MS, even on instant init.
  // The launch waits a moment for its letters (FONT_WAIT_MS at most) and says
  // when it starts: the time is counted from then. The count from opening is
  // only the backstop, for when the launch never shows.
  const [ritualElapsed, setRitualElapsed] = useState(false)
  const [launchStarted, setLaunchStarted] = useState(false)
  const onLaunchStart = useCallback(() => setLaunchStarted(true), [])
  useEffect(() => {
    const t = setTimeout(() => setRitualElapsed(true), RITUAL_MS + (launchStarted ? 0 : FONT_WAIT_MS))
    return () => clearTimeout(t)
  }, [launchStarted])

  // Loader fade-out state — keep component mounted through the 350ms opacity transition
  const [loaderFading, setLoaderFading] = useState(false)
  // The ritual greeting plays once per day. Every other open renders the app
  // instantly from cached local state while auth resolves in the background.
  const [showLoader, setShowLoader] = useState(() => {
    try { return localStorage.getItem('maslow_last_ritual') !== new Date().toDateString() } catch { return true }
  })

  const isDesktop = useIsDesktop()
  const typing = useTypingFocus()
  const kbInset = useKeyboardInset()

  // Updated every render so the SIGNED_IN handler always reads the current pathname
  // rather than the one captured at mount. Without this, password-reset flows would
  // land on /password (via onSuccess), then get bounced to /today when the deferred
  // SIGNED_IN event fired with a stale /signin check.
  const onSignInRef = useRef(null)
  onSignInRef.current = () => {
    const to = afterSignInPath(location.pathname)
    if (to) navigate(to)
  }

  const { state, authLoading, updateCanvas, replaceCanvas, createCustomNeed, renameCustomNeed, deleteCustomNeed, addPractice, renamePractice, updatePractice, archivePractice, removePractice, setPracticeReminder, stampReminderOffered, incrementOffersDeclined, checkIn, removeCheckin, clearPracticeCheckins, incrementCheckinCount, setCheckinDetail, logMood, clearMood, completeOnboarding, updateRemindersEnabled, updateMoodReminder, updateNotifType, markNotifPrimed, markTourSeen, resetTour, syncCheckinDay } = useAppState(
    () => onSignInRef.current?.()
  )

  // The capture: opened by `maslow:open-capture` ({ detail: { kind, onToday,
  // needId, source? } }) from the add sheet (AddFlow) and anything else that adds.
  // A photo or a link opens BloomWrite; anything
  // else is words, which have one screen (WordsSheet); a sound has its own
  // (SoundSheet). null: closed.
  const [composer, setComposer] = useState(null)
  useEffect(() => {
    const onOpen = e => setComposer({ preset: e.detail || null, at: Date.now() })
    window.addEventListener('maslow:open-capture', onOpen)
    return () => window.removeEventListener('maslow:open-capture', onOpen)
  }, [])

  // The shape picker / writing rooms. Any screen opens them by dispatching
  // `maslow:open-shapes` ({ detail: { shape?, source? } }); they open as this
  // overlay on a phone and on a desktop alike.
  const [shapesOpen, setShapesOpen] = useState(null)
  useEffect(() => {
    function onOpen(e) {
      setShapesOpen({ ...(e.detail || {}), at: Date.now() })
    }
    window.addEventListener('maslow:open-shapes', onOpen)
    return () => window.removeEventListener('maslow:open-shapes', onOpen)
  }, [])

  // Per-device OS notification permission. Checked once when onboarded so we
  // can show the priming sheet even on a reinstall where notifPrimedAt is set.
  const [deviceNotifPerm, setDeviceNotifPerm] = useState(null)
  useEffect(() => {
    if (!isNative() || !state.onboarded || !state.userId) return
    checkNotifPermission().then(setDeviceNotifPerm)
  }, [state.onboarded, state.userId]) // eslint-disable-line react-hooks/exhaustive-deps

  const [customTagCount, setCustomTagCount] = useState(0)
  useEffect(() => {
    if (!state.userId) return
    loadCustomTags(state.userId).then(tags => setCustomTagCount(tags.length))
  }, [state.userId])
  const anchorCount = useAnchorCount(state.userId) // the profile's anchors tile

  // A desktop (phase 49): the signed-in app is a sidebar at the left, with
  // the page for words on the right. Onboarding and signing in keep the
  // whole window. What stands over the phone's page is drawn into the
  // sidebar's host (lib/overHost); on a phone there are no hosts: <body>.
  const frame = isDesktop && state.onboarded && !!state.userId
  const [frameHost, setFrameHost] = useState(null)
  const [pageHost, setPageHost] = useState(null)
  const hosts = useMemo(() => (frame ? { frame: frameHost, page: pageHost } : null), [frame, frameHost, pageHost])
  useFrameFocusTrap(frame)
  // the page's focus mode: the sidebar leaves (the page turns it on and off)
  const [pageFocus, setPageFocus] = useState(false)
  // (phase 49c) what is open on the right, over the page: an entry with room
  // to write under it, a past day's page, or a bloom's card
  // (phase 50: and the one step in the history for a card open on a phone)
  const { side, step, pane, openId, covered, closeAll } = useSide({ frame })
  // "write" from the add sheet is the page itself: what is over it closes
  useEffect(() => {
    if (!frame) return undefined
    window.addEventListener('maslow:focus-page', closeAll)
    return () => window.removeEventListener('maslow:focus-page', closeAll)
  }, [frame, closeAll])

  // Dismiss once the ritual timer elapses. A cached session is enough to enter
  // the app — we never make a returning user wait on the auth round-trip.
  const hasCachedSession = state.onboarded && !!state.userId
  useEffect(() => {
    if ((hasCachedSession || !authLoading) && ritualElapsed && showLoader && !loaderFading) {
      setLoaderFading(true)
      try { localStorage.setItem('maslow_last_ritual', new Date().toDateString()) } catch {}
      setTimeout(() => setShowLoader(false), LOADER_FADE_MS)
    }
  }, [authLoading, hasCachedSession, ritualElapsed])

  // Native shell: dismiss the iOS splash once we're rendering (loader or app),
  // and keep the local reminder schedule in sync with the reminder settings.
  useEffect(() => { hideSplash() }, [])

  // Mood reminder tap → navigate to Today and scroll the mood card into view.
  // Registered here (AppInner has navigate) so Capacitor can deliver the action
  // on cold launch once the listener is registered — no earlier race is possible
  // because addListener runs synchronously during the first useEffect pass.
  // Cold launch: pendingNotifSlot.value is set here; Today.jsx mount consumes it.
  // App already running: navigate('/today') + setTimeout scroll handles it
  // (Today may already be mounted and won't remount from a same-path navigate).
  useEffect(() => {
    if (!isNative()) return
    let plugin
    async function register() {
      try {
        const { LocalNotifications } = await import('@capacitor/local-notifications')
        plugin = LocalNotifications
        await LocalNotifications.addListener('localNotificationActionPerformed', ev => {
          // a checklist item's reminder: open Today on that checklist
          if (isItemReminderId(ev.notification.id)) {
            const practiceId = ev.notification.extra?.practiceId
            pendingNotifPractice.value = practiceId || null
            navigate('/today')
            if (practiceId) setTimeout(() => window.dispatchEvent(new CustomEvent('maslow:open-practice', { detail: { practiceId } })), 200)
            return
          }
          const slot = MOOD_SLOTS.find(s => s.id === ev.notification.id)?.slot
          if (!slot) return
          pendingNotifSlot.value = slot
          navigate('/today')
          setTimeout(() => {
            try { document.querySelector('[data-tour="mood"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) } catch {}
          }, 200)
        })
      } catch (e) { console.warn('[native] notif listener:', e) }
    }
    register()
    return () => { try { plugin?.removeAllListeners?.() } catch {} }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const scheduleTimerRef = useRef(null)
  const scheduleNowRef = useRef(() => {})
  // the whole local schedule, rebuilt from the latest state; checklist items
  // ticked today (on this device, or finished) skip today's reminder
  scheduleNowRef.current = () => {
    if (!state.onboarded || !state.userId) return
    const stats = createDataStats({ canvas: state.canvas, checkins: state.checkins, moods: state.moods, practices: state.practices, practicesDB: state.practicesDB })
    const day = todayKey()
    scheduleReminders({
      remindersEnabled: state.remindersEnabled,
      moodReminders: state.moodReminders,
      practicesDB: state.practicesDB,
      practiceStats: stats.getPracticeStats(),
      notifTypes: state.notifTypes,
      tickedToday: checklistTicksToday(state.practicesDB, state.checkins?.[day] || [], readProgress(day)),
      now: new Date(),
    })
  }
  const scheduleSoon = () => {
    clearTimeout(scheduleTimerRef.current)
    scheduleTimerRef.current = setTimeout(() => scheduleNowRef.current(), 600)
  }
  useEffect(() => {
    if (state.onboarded && state.userId) scheduleSoon()
    return () => clearTimeout(scheduleTimerRef.current)
  }, [state.onboarded, state.userId, state.remindersEnabled, state.moodReminders, state.practicesDB, state.checkins, state.canvas, state.notifTypes])
  // ...and again when a checklist item is ticked or un-ticked, when the app
  // comes back to the front, and when the day turns over
  useEffect(() => {
    if (!isNative()) return
    let day = todayKey()
    const onTick = () => scheduleSoon()
    const onVisible = () => { if (document.visibilityState === 'visible') scheduleSoon() }
    const rollover = setInterval(() => { const d = todayKey(); if (d !== day) { day = d; scheduleSoon() } }, 60_000)
    window.addEventListener('maslow:checklist-ticked', onTick)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(rollover)
      window.removeEventListener('maslow:checklist-ticked', onTick)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  // Someone who hasn't onboarded gets the same splash as the first onboarding
  // screen, so the daily loader stays out of their way.
  // above the early return: a hook after it changes the hook count when the loader ends
  const profileMenuRef = useRef(null)
  if (showLoader && state.onboarded) {
    const firstName = (state.profile?.name || '').trim().split(' ')[0]
    return <LoadingScreen greeting={firstName ? `Hey, ${firstName}` : 'Hey, you'} fading={loaderFading} onStart={onLaunchStart} />
  }

  // Built once, handed to whichever screen wants to render it. AppHeader
  // (the logo bar) only earns its keep on screens that actually put
  // something in its slot — everywhere else (Today, the Almanac, Drafts)
  // it was a full-width row holding nothing but the mark and this menu, so
  // those screens render the menu themselves, up in their own title row,
  // instead of paying for a whole extra bar.
  const needCount = Object.values(state.canvas || {}).filter(Boolean).length
  const practiceCount = Array.isArray(state.practicesDB) && state.practicesDB.length > 0
    ? state.practicesDB.filter(p => !p.archived_at).length
    : Object.values(state.practices || {}).flat().length
  const profileMenuEl = (
    <ProfileMenu
      ref={profileMenuRef}
      name={state.profile?.name} email={state.email}
      remindersEnabled={state.remindersEnabled} updateRemindersEnabled={updateRemindersEnabled}
      moodReminders={state.moodReminders} updateMoodReminder={updateMoodReminder}
      notifTypes={state.notifTypes} updateNotifType={updateNotifType}
      needCount={needCount}
      practiceCount={practiceCount}
      anchorCount={anchorCount}
      customTagCount={customTagCount}
      resetTour={resetTour}
    />
  )

  return (
    <HeaderSlotContext.Provider value={setHeaderSlot}>
    <OverHostContext.Provider value={hosts}>
    <PageSideContext.Provider value={side}>
    <OpenStepContext.Provider value={step}>
    {/* (phase 52c) only an account with thorns switched on is known to them */}
    <ThornsFor.Provider value={thornsOn(state) ? state : null}>
    {/* (what is open on the right is marked in the sidebar) */}
    {frame && openId && <style data-side-mark="">{sideMarkCss(openId)}</style>}
    {/* On a desktop (phase 49) this shell, the phone app, is the sidebar
        (data-frame: App.module.css), and the page for words is beside it. */}
    <div className={styles.shell} style={{ '--kb': kbInset + 'px' }} {...(state.onboarded && { 'data-tabbar': '' })} {...(headerSlot && { 'data-appheader': '' })} {...(frame && { 'data-frame': '', role: 'region', 'aria-label': 'the app' })} {...(frame && pageFocus && { 'data-away': '' })}>
      <div className={styles.column}>
      {state.onboarded && headerSlot && (
        <div className={styles.appHeader}>
          <AppHeader slot={headerSlot} name={state.profile.name} email={state.email} remindersEnabled={state.remindersEnabled} updateRemindersEnabled={updateRemindersEnabled} moodReminders={state.moodReminders} updateMoodReminder={updateMoodReminder} notifTypes={state.notifTypes} updateNotifType={updateNotifType} needCount={needCount} practiceCount={practiceCount} anchorCount={anchorCount} customTagCount={customTagCount} resetTour={resetTour} />
        </div>
      )}
      <div className={styles.content} ref={contentRef} data-scroll {...(hasBloomGround(location.pathname, false) && { 'data-bloom': '' })}>
        <Routes>
          <Route path="/" element={<RootRedirect onboarded={state.onboarded} />} />
          <Route path="/onboarding" element={state.onboarded ? <Navigate to="/today" replace /> : <OnboardingFlow updateCanvas={updateCanvas} completeOnboarding={completeOnboarding} />} />
          <Route path="/today" element={<Protected onboarded={state.onboarded} userId={state.userId}><Today state={state} addPractice={addPractice} updateRemindersEnabled={updateRemindersEnabled} checkIn={checkIn} removeCheckin={removeCheckin} clearPracticeCheckins={clearPracticeCheckins} incrementCheckinCount={incrementCheckinCount} setCheckinDetail={setCheckinDetail} updatePractice={updatePractice} logMood={logMood} onCustomTagsChanged={setCustomTagCount} profileMenu={profileMenuEl} profileMenuRef={profileMenuRef} /></Protected>} />
          <Route path="/capture" element={<Protected onboarded={state.onboarded} userId={state.userId}>{['photo', 'link'].includes(location.state?.preset?.kind)
            ? <BloomWrite state={state} preset={location.state.preset} onClose={() => navigate('/today')} />
            : <WordsSheet state={state} preset={{ kind: 'words', onToday: false, needId: null, ...location.state?.preset }} onClose={() => navigate('/today')} />}</Protected>} />
          <Route path="/you" element={<Protected onboarded={state.onboarded} userId={state.userId}><MakeItYours state={state} profileMenu={profileMenuEl} profileMenuRef={profileMenuRef} /></Protected>} />
          {/* the mandala lives on "make it yours" now; a need's own screen stays */}
          <Route path="/mandala" element={<Navigate to="/you" replace />} />
          <Route path="/mandala/:needId" element={<Protected onboarded={state.onboarded} userId={state.userId}><MandalaFocus state={state} checkIn={checkIn} clearPracticeCheckins={clearPracticeCheckins} incrementCheckinCount={incrementCheckinCount} setCheckinDetail={setCheckinDetail} updatePractice={updatePractice} updateRemindersEnabled={updateRemindersEnabled} profileMenu={profileMenuEl} profileMenuRef={profileMenuRef} /></Protected>} />
          {/* (a desktop writes a line on the page at the right; the write
              screen is still where a line is added to, or written for a
              day that has passed) */}
          <Route path="/line" element={frame
            ? <LineToSide side={side} state={location.state} thorns={thornsOn(state)} />
            : <Protected onboarded={state.onboarded} userId={state.userId}><LineWrite state={state} logMood={logMood} /></Protected>} />
          {/* (phase 52b) a thorn's steps after the first: only for an account
              with thorns switched on, anyone else lands on Today */}
          <Route path="/thorn" element={frame
            ? <ThornToSide side={side} on={thornsOn(state)} state={location.state} />
            : <Protected onboarded={state.onboarded} userId={state.userId}><ThornSteps state={state} /></Protected>} />
          <Route path="/rewrite" element={<Protected onboarded={state.onboarded} userId={state.userId}><Rewrite state={state} profileMenu={profileMenuEl} profileMenuRef={profileMenuRef} /></Protected>} />
          {/* two old links: ?mode=inspo is all blooms now, ?filter=anchors the anchors' page */}
          <Route path="/threads" element={oldThreadsLink(location.search)
            ? <Navigate to={oldThreadsLink(location.search)} replace />
            : <Protected onboarded={state.onboarded} userId={state.userId}><Threads state={state} profileMenu={profileMenuEl} profileMenuRef={profileMenuRef} /></Protected>} />
          <Route path="/threads/blooms" element={<Protected onboarded={state.onboarded} userId={state.userId}><BloomsPage state={state} profileMenu={profileMenuEl} profileMenuRef={profileMenuRef} /></Protected>} />
          <Route path="/threads/tag/:type/:key" element={<Protected onboarded={state.onboarded} userId={state.userId}><TagPage state={state} profileMenu={profileMenuEl} profileMenuRef={profileMenuRef} /></Protected>} />
          {/* (phase 52c) thorns: their page, and one opened. Each takes an
              account without thorns to Threads, asking for nothing. */}
          <Route path="/threads/thorns" element={<Protected onboarded={state.onboarded} userId={state.userId}><ThornsPage state={state} profileMenu={profileMenuEl} profileMenuRef={profileMenuRef} /></Protected>} />
          {/* (phase 52d) what keeps coming up, and a belief */}
          <Route path="/threads/thorns/patterns" element={<Protected onboarded={state.onboarded} userId={state.userId}><PatternsPage state={state} profileMenu={profileMenuEl} profileMenuRef={profileMenuRef} /></Protected>} />
          <Route path="/threads/thorns/belief/:id" element={<Protected onboarded={state.onboarded} userId={state.userId}><BeliefPage state={state} profileMenu={profileMenuEl} profileMenuRef={profileMenuRef} /></Protected>} />
          <Route path="/threads/thorns/:id" element={frame
            ? <ThornToSide side={side} on={thornsOn(state)} state={null} />
            : <Protected onboarded={state.onboarded} userId={state.userId}><ThornOpen state={state} /></Protected>} />
          {/* the scroll is threads now: an old link still lands there */}
          <Route path="/scroll" element={<Navigate to={{ pathname: '/threads', search: location.search }} replace />} />
          {/* the old write page is gone (phase 49d). A desktop's writing is
              the page on the right, which is always there; a phone's is the
              write screen */}
          <Route path="/write" element={<Navigate to={frame ? '/today' : '/line'} replace />} />
          {/* /log stays (phase 49d): a picture on a written entry, and the
              earlier entry a revisit answers, can only be seen there */}
          <Route path="/drafts" element={<Navigate to="/log" replace />} />
          <Route path="/practices" element={<Protected onboarded={state.onboarded} userId={state.userId}><Practices state={state} updateRemindersEnabled={updateRemindersEnabled} addPractice={addPractice} renamePractice={renamePractice} updatePractice={updatePractice} archivePractice={archivePractice} setPracticeReminder={setPracticeReminder} stampReminderOffered={stampReminderOffered} incrementOffersDeclined={incrementOffersDeclined} completeOnboarding={completeOnboarding} /></Protected>} />
          <Route path="/data" element={<Protected onboarded={state.onboarded} userId={state.userId}><DataBloom state={state} checkIn={checkIn} clearPracticeCheckins={clearPracticeCheckins} logMood={logMood} clearMood={clearMood} profileMenu={profileMenuEl} profileMenuRef={profileMenuRef} /></Protected>} />
          <Route path="/log" element={<Protected onboarded={state.onboarded} userId={state.userId}><Log state={state} syncCheckinDay={syncCheckinDay} profileMenu={profileMenuEl} profileMenuRef={profileMenuRef} /></Protected>} />
          <Route path="/canvas" element={<Protected onboarded={state.onboarded} userId={state.userId}><CanvasScreen state={state} updateCanvas={updateCanvas} createCustomNeed={createCustomNeed} renameCustomNeed={renameCustomNeed} deleteCustomNeed={deleteCustomNeed} archivePractice={archivePractice} /></Protected>} />
          <Route path="/signin" element={<SignIn />} />
          <Route path="/password" element={<UpdatePassword />} />
          {import.meta.env.DEV && Primitives && <Route path="/primitives" element={<Suspense fallback={null}><Primitives /></Suspense>} />}
          {import.meta.env.DEV && DeckPreview && <Route path="/dev/deck" element={<Suspense fallback={null}><DeckPreview /></Suspense>} />}
          <Route path="/settings" element={<Navigate to="/today" replace />} />
          <Route path="*" element={<UnknownRedirect />} />
        </Routes>
      </div>
      </div>
      {/* (the write screen is full screen: no bar) */}
      {state.onboarded && !typing && location.pathname !== '/line' && location.pathname !== '/thorn' && !(thornsOn(state) && thornOpened(location.pathname)) && <BloomTabBar />}
      {/* "add": write or bloom, then the four ways to bloom */}
      {state.onboarded && <AddFlow page={frame} typing={typing} userId={state.userId} />}
      {state.onboarded && (
        composer && (['photo', 'link'].includes(composer.preset?.kind)
          ? <BloomWrite key={`${state.userId}-${composer.at}`} state={state} preset={composer.preset} onClose={() => setComposer(null)} />
          : composer.preset?.kind === 'sound'
          ? <SoundSheet key={`${state.userId}-${composer.at}`} state={state} preset={composer.preset} onClose={() => setComposer(null)} />
          : <WordsSheet key={`${state.userId}-${composer.at}`} state={state} preset={composer.preset} onClose={() => setComposer(null)} />)
      )}
      {state.onboarded && (
        <ShapesFlow state={state} logMood={logMood} open={shapesOpen} onClose={() => setShapesOpen(null)} />
      )}
      {isNative() && state.onboarded && state.userId && state.tourSeenAt != null &&
       deviceNotifPerm === 'prompt' &&
       (() => { try { return !localStorage.getItem(DEVICE_FLAG_KEY) } catch { return true } })() &&
       (state.notifPrimedAt == null || state.remindersEnabled) && (
        <NotifPrimingSheet
          updateRemindersEnabled={updateRemindersEnabled}
          markNotifPrimed={markNotifPrimed}
          onAnswer={setDeviceNotifPerm}
        />
      )}
      {location.pathname === '/today' && state.onboarded && state.userId && state.tourSeenAt == null && (
        <OnboardingTour markTourSeen={markTourSeen} />
      )}
      {/* what a phone draws into <body> is drawn here, so it stays in the
          sidebar (components/OverBody) */}
      {frame && <div ref={setFrameHost} data-frame-host="" />}
    </div>
    {/* the right side: the page for words. Always there, and never dimmed
        or blocked by what is open in the sidebar. */}
    {frame && (
      <main className={styles.page} aria-label="your page" data-page="">
        <DeskPage key={state.userId} state={state} logMood={logMood} focus={pageFocus} setFocus={setPageFocus} covered={covered}>
          {/* what opens over the page: an entry or a past day's page */}
          {pane && pane.kind !== 'thorn' && <PagePane key={pane.key} pane={pane} state={state} logMood={logMood} onClose={closeAll} />}
          {/* (phase 52e) a thorn: this whole side in ink, the page underneath */}
          {pane && pane.kind === 'thorn' && thornsOn(state) && <ThornPane key={pane.key} pane={pane} state={state} side={side} onClose={closeAll} />}
          {/* what a screen draws on this side: a bloom's card, and the one
              thing from the app that needs room, the photo editor */}
          <div ref={setPageHost} data-page-host="" />
        </DeskPage>
      </main>
    )}
    </ThornsFor.Provider>
    </OpenStepContext.Provider>
    </PageSideContext.Provider>
    </OverHostContext.Provider>
    </HeaderSlotContext.Provider>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AppErrorBoundary>
        <AppInner />
      </AppErrorBoundary>
      {!isNative() && <UpdateToast />}
      <SignalNotices />
    </BrowserRouter>
  )
}
