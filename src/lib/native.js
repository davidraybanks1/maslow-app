// Native-shell helpers (Capacitor). Every function is a safe no-op on the web,
// so the PWA keeps today's behavior and the iOS app gets the native extras.
import { Capacitor } from '@capacitor/core'
import { TIME_RE } from './constants'
import { practiceNotifCopy, checklistItemNotifCopy } from './notifCopy'
import { configOf, MAX_ITEM_REMINDERS } from './practiceTypes'
import { wallSeed } from './wallSeed'

export function isNative() {
  if (import.meta.env.DEV && typeof window !== 'undefined' && window.__nativeForTest) return true
  return Capacitor.isNativePlatform()
}

/* Open a web page to read (phase 47): "read it" on a link, "open the page"
   where one is added or edited, and the privacy and terms links.
   In the iPhone app it is Apple's Safari view over the app, full screen with
   "done", in reader mode when the page has one (reader: true). The app
   cannot see what is read there. Never a web view of ours and never an
   iframe: with those the app could see the page.
   On the web: a new tab that cannot reach back to this one.
   Only http and https addresses. -> true when it opened, false when it could
   not (the caller says "couldn’t open that page."). The address is never
   written to the console. */
export const COULD_NOT_OPEN = 'couldn’t open that page.'
let closeHeard = false // the reader's "closed" is listened for once
export async function openPage(url, { reader = true } = {}) {
  let u
  try { u = new URL(String(url || '')) } catch { return false }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false
  const href = u.toString()
  if (!isNative()) {
    try {
      // (with "noopener" the browser returns null whether or not it opened)
      window.open(href, '_blank', 'noopener,noreferrer')
      wallSeed.stay('once') // coming back from that tab leaves Today's wall as it was
      return true
    } catch { return false }
  }
  try {
    const { InAppBrowser, DefaultSystemBrowserOptions, iOSViewStyle, DismissStyle } = await import('@capacitor/inappbrowser')
    // Today's wall stays as it was however long the page is read: until
    // the reader says it is closed
    if (!closeHeard) {
      closeHeard = true
      Promise.resolve(InAppBrowser.addListener?.('browserClosed', () => wallSeed.stay(false))).catch(() => { closeHeard = false })
    }
    wallSeed.stay(true)
    await InAppBrowser.openInSystemBrowser({
      url: href,
      options: {
        ...DefaultSystemBrowserOptions,
        iOS: { ...DefaultSystemBrowserOptions.iOS, enableReadersMode: !!reader, viewStyle: iOSViewStyle.FULL_SCREEN, closeButtonText: DismissStyle.DONE },
      },
    })
    return true
  } catch { wallSeed.stay(false); return false }
}

/* What was copied, read only when "paste" is tapped (phase 47): never on
   opening a screen. -> { text } | { error: 'empty' | 'refused' }. In the
   iPhone app the system's clipboard (iOS shows its own notice of the
   paste); on the web the browser's, which may ask first. */
export function canPaste() {
  if (isNative()) return true
  return typeof navigator !== 'undefined' && typeof navigator.clipboard?.readText === 'function'
}
export async function readClipboard() {
  try {
    let text = ''
    if (isNative()) {
      const { Clipboard } = await import('@capacitor/clipboard')
      const got = await Clipboard.read()
      text = typeof got?.value === 'string' && !/^image\//.test(got?.type || '') ? got.value : ''
    } else {
      text = await navigator.clipboard.readText()
    }
    return String(text || '').trim() ? { text: String(text) } : { error: 'empty' }
  } catch (e) {
    // (the plugin says "There is no data on the clipboard" by throwing)
    return { error: /no data|empty/i.test(String(e?.message || '')) ? 'empty' : 'refused' }
  }
}

/* Light haptic tick — used on practice check-ins. */
export async function hapticTick() {
  if (!isNative()) return
  try {
    const { Haptics, ImpactStyle } = await import('@capacitor/haptics')
    await Haptics.impact({ style: ImpactStyle.Light })
  } catch (e) { console.warn('[native]', e) }
}

/* Firmer haptic for a completed hold: the practice just checked off. */
export async function hapticSuccess() {
  if (!isNative()) return
  try {
    const { Haptics, NotificationType } = await import('@capacitor/haptics')
    await Haptics.notification({ type: NotificationType.Success })
  } catch (e) { console.warn('[native]', e) }
}

/* Hide the native splash once the app (or the daily ritual) has rendered. */
export async function hideSplash() {
  if (!isNative()) return
  try {
    const { SplashScreen } = await import('@capacitor/splash-screen')
    await SplashScreen.hide()
  } catch (e) { console.warn('[native]', e) }
}

/* Returns 'granted' | 'denied' | 'prompt'. No-ops to 'prompt' on web. */
export async function checkNotifPermission() {
  if (import.meta.env.DEV && typeof window !== 'undefined' && window.__nativePermForTest) return window.__nativePermForTest
  if (!isNative()) return 'prompt'
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications')
    const perm = await LocalNotifications.checkPermissions()
    if (perm.display === 'granted') return 'granted'
    if (perm.display === 'denied') return 'denied'
    return 'prompt'
  } catch (e) { console.warn('[native]', e); return 'prompt' }
}

/* Requests OS permission. Returns 'granted' | 'denied' | 'prompt'. No-ops to 'prompt' on web. */
export async function requestNotifPermission() {
  if (!isNative()) return 'prompt'
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications')
    const perm = await LocalNotifications.requestPermissions()
    if (perm.display === 'granted') return 'granted'
    if (perm.display === 'denied') return 'denied'
    return 'prompt'
  } catch (e) { console.warn('[native]', e); return 'prompt' }
}

// 1004 was the review reminder. It is retired, but stays in this list so the
// cancel below clears it from phones that still have it scheduled.
const REMINDER_IDS = [1001, 1002, 1003, 1004]
const PRACTICE_REMINDER_IDS = [2001, 2002, 2003, 2004, 2005, 2006, 2007, 2008, 2009, 2010]
// One per checklist item reminder, 4001-4020. Every rebuild cancels the whole
// range and lays it out again, so an id never outlives the item it was for.
export const ITEM_REMINDER_IDS = Array.from({ length: MAX_ITEM_REMINDERS }, (_, i) => 4001 + i)
export const isItemReminderId = id => id >= 4001 && id < 4001 + MAX_ITEM_REMINDERS

// Practice id written by the localNotificationActionPerformed listener when an
// item reminder is tapped; Today opens that checklist (on mount, or at once via
// maslow:open-practice if it is already showing).
export const pendingNotifPractice = { value: null }

// Slot written by the localNotificationActionPerformed listener; consumed by
// Today.jsx on mount (cold launch) or scrolled to immediately (app running).
export const pendingNotifSlot = { value: null }

const DEFAULT_MOOD_REMINDERS = {
  morning: { on: true, time: '09:00' },
  midday:  { on: true, time: '13:00' },
  evening: { on: true, time: '19:00' },
}

export const MOOD_SLOTS = [
  { slot: 'morning', id: 1001, body: 'Good morning. How are you feeling right at this moment?' },
  { slot: 'midday',  id: 1002, body: 'Good afternoon. How are you feeling right at this moment?' },
  { slot: 'evening', id: 1003, body: 'Good evening. How are you feeling right at this moment?' },
]

/* Group practices with reminder_on=true into notification batches.
   Practices whose time is within 30 minutes of the group's FIRST time share a
   notification. Invalid or missing times are dropped with a console.warn.
   Returns { time, practices } — full practice records so callers can match stats by id. */
export function groupReminders(practices) {
  const valid = []
  for (const p of practices) {
    // an archived practice is quiet, whatever its reminder flag still says
    if (!p.reminder_on || p.archived_at) continue
    if (!TIME_RE.test(p.reminder_time)) {
      console.warn(`[native] groupReminders: dropping "${p.label}" — invalid time: ${JSON.stringify(p.reminder_time)}`)
      continue
    }
    valid.push(p)
  }
  valid.sort((a, b) => a.reminder_time.localeCompare(b.reminder_time))

  const groups = []
  for (const p of valid) {
    const [h, m] = p.reminder_time.split(':').map(n => parseInt(n, 10))
    const minutes = h * 60 + m
    if (groups.length === 0 || minutes - groups[groups.length - 1]._anchor >= 30) {
      groups.push({ time: p.reminder_time, practices: [p], _anchor: minutes })
    } else {
      groups[groups.length - 1].practices.push(p)
    }
  }

  return groups.map(({ time, practices }) => ({ time, practices }))
}

/* The checklist item reminders to lay out, as LocalNotifications entries.
   Pure: same inputs, same answer, nothing scheduled here.
     practices    practicesDB rows (archived and non-checklists are ignored)
     tickedToday  { [practiceId]: boolean[] } — which items are ticked today
     now          a Date
     enabled      the person's reminders switch (off: nothing)
   Each item with a valid time repeats daily at that time. An item already
   ticked today whose time hasn't come yet skips today: it is laid out once,
   for tomorrow at that time, and the next rebuild (app open, resume, a new day,
   any edit or un-tick) puts it back on its daily repeat. At most
   MAX_ITEM_REMINDERS, in a stable order (oldest practice first, then item). */
export function itemReminderPlan(practices = [], tickedToday = {}, now = new Date(), { enabled = true } = {}) {
  if (!enabled) return []
  const lists = practices
    .filter(p => p && p.id && !p.archived_at && p.kind === 'checklist')
    .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')) || String(a.id).localeCompare(String(b.id)))
  const out = []
  for (const p of lists) {
    const cfg = configOf(p)
    if (cfg.reset !== 'same') continue
    for (let i = 0; i < cfg.items.length; i++) {
      const t = cfg.times[i]
      if (!TIME_RE.test(t)) continue
      if (out.length >= ITEM_REMINDER_IDS.length) return out
      const [hour, minute] = t.split(':').map(n => parseInt(n, 10))
      const dueToday = new Date(now); dueToday.setHours(hour, minute, 0, 0)
      const skipToday = !!tickedToday?.[p.id]?.[i] && now < dueToday
      let schedule
      if (skipToday) {
        const tomorrow = new Date(dueToday); tomorrow.setDate(tomorrow.getDate() + 1)
        schedule = { at: tomorrow, allowWhileIdle: true }
      } else {
        schedule = { on: { hour, minute } }
      }
      const copy = checklistItemNotifCopy({ practiceLabel: p.label, item: cfg.items[i] })
      out.push({
        id: ITEM_REMINDER_IDS[out.length],
        title: copy.title,
        body: copy.body,
        schedule,
        extra: { practiceId: p.id, needId: p.need_id || null, item: i },
      })
    }
  }
  return out
}

// Fires when a practice timer ends, so it still rings with the screen locked or
// the app in the background. One at a time; 3001 is clear of the reminder ids.
const TIMER_ALERT_ID = 3001

export async function scheduleTimerAlert({ label, minutes, seconds }) {
  if (!isNative()) return
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications')
    let perm = await LocalNotifications.checkPermissions()
    if (String(perm.display).startsWith('prompt')) perm = await LocalNotifications.requestPermissions()
    if (perm.display !== 'granted') return
    await LocalNotifications.cancel({ notifications: [{ id: TIMER_ALERT_ID }] })
    await LocalNotifications.schedule({
      notifications: [{
        id: TIMER_ALERT_ID,
        title: 'Time\u2019s up',
        body: `${label}: your ${minutes} ${minutes === 1 ? 'minute is' : 'minutes are'} done.`,
        schedule: { at: new Date(Date.now() + Math.max(1, seconds) * 1000), allowWhileIdle: true },
      }],
    })
  } catch (e) { console.warn('[native]', e) }
}

export async function cancelTimerAlert() {
  if (!isNative()) return
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications')
    await LocalNotifications.cancel({ notifications: [{ id: TIMER_ALERT_ID }] })
  } catch (e) { console.warn('[native]', e) }
}

/* Daily mood prompts + per-practice reminders + checklist item reminders.
   tickedToday ({ [practiceId]: boolean[] }) lets a ticked item skip today. */
export async function scheduleReminders({
  remindersEnabled,
  moodReminders = DEFAULT_MOOD_REMINDERS,
  practicesDB = [],
  practiceStats = [],
  notifTypes = undefined,
  tickedToday = {},
  now = new Date(),
} = {}) {
  if (!isNative()) return
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications')
    const perm = await LocalNotifications.checkPermissions()
    if (perm.display !== 'granted') return

    await LocalNotifications.cancel({
      notifications: [...REMINDER_IDS, ...PRACTICE_REMINDER_IDS, ...ITEM_REMINDER_IDS].map(id => ({ id })),
    })

    if (!remindersEnabled) return

    const moodNotifs = MOOD_SLOTS
      .filter(s => moodReminders[s.slot]?.on)
      .filter(s => {
        const t = moodReminders[s.slot]?.time
        if (!TIME_RE.test(t)) {
          console.warn(`[native] skipping ${s.slot} reminder — invalid time: ${JSON.stringify(t)}`)
          return false
        }
        return true
      })
      .map(s => {
        const [h, m] = moodReminders[s.slot].time.split(':').map(n => parseInt(n, 10))
        return { id: s.id, title: 'Mood check', body: s.body, schedule: { on: { hour: h, minute: m } } }
      })

    const practiceGroups = groupReminders(practicesDB)
    const practiceNotifs = []
    let idIdx = 0
    for (const group of practiceGroups) {
      if (idIdx >= PRACTICE_REMINDER_IDS.length) break
      const labels = group.practices.map(p => p.label)
      const statsRow = group.practices.length === 1
        ? practiceStats.find(s => s.practice?.id === group.practices[0].id)
        : null
      const streak = statsRow?.streak ?? 0
      const daysSinceLast = statsRow?.daysSinceLast ?? null
      const copy = practiceNotifCopy({ labels, streak, daysSinceLast, types: notifTypes })
      if (!copy) continue
      const [h, m] = group.time.split(':').map(n => parseInt(n, 10))
      practiceNotifs.push({ id: PRACTICE_REMINDER_IDS[idIdx++], title: copy.title, body: copy.body, schedule: { on: { hour: h, minute: m } } })
    }

    const itemNotifs = itemReminderPlan(practicesDB, tickedToday, now, { enabled: !!remindersEnabled })

    const notifications = [...moodNotifs, ...practiceNotifs, ...itemNotifs]
    if (notifications.length > 0) {
      await LocalNotifications.schedule({ notifications })
    }
  } catch (e) { console.warn('[native]', e) }
}
