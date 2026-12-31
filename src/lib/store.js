import { useState, useEffect, useRef } from 'react'
import { supabase } from './supabase'
import { shrinkImage, imageSize } from './imageResize'
import { STARTER_PRACTICES, STARTER_NOTES } from './starterContent.js'
import { TIME_RE, setCustomNeeds, MAX_CUSTOM_NEEDS, MAX_CUSTOM_NEED_NAME, allNeeds, MODE_ORDER, MODE_NEED_CAP, modeWord } from './constants'
import { sanitizeConfig } from './practiceTypes'
import { cleanTagLabel, OWN_TAG_MAX } from './threads'
import { localDateKey, isReadToday, ANCHOR_DAILY_MAX } from './anchors'
import { newId, overlayState, overlayRows, outboxKey, TIMEOUT_MS } from './outbox'
import { outbox, onOutbox, missingColumn, needsSignal, notKept, saidNoSignal, holdPractice, releasePractice, asideKey, readSetAside, setAsideLostAdditions, keptThornsKey, keptThornsCount } from './sync'
import * as Sentry from '@sentry/capacitor'

export { missingColumn }

const STORAGE_KEY = 'maslow_state'
const STATE_VERSION = 2

const UNIVERSAL_NEEDS = ['movement', 'nutrition', 'rest']
const ABOVE_NOURISHMENT_MODES = ['exploration', 'appreciation']

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    return JSON.parse(raw)
  } catch { return null }
}

function saveState(state) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)) } catch {}
}

export function logSupabaseError(fn, error) {
  console.error(`[${fn}] supabase error`, error)
}
// A save made from the app's state that did not go (a need, a practice, a
// reminder): logged as before, and when it was for want of a connection the
// person is told "this needs a signal. try again when you have one."
function saveFailed(fn, error) {
  logSupabaseError(fn, error)
  saidNoSignal(error)
}

// Set skip=true before supabase.auth.signUp() during onboarding to prevent
// the SIGNED_IN handler from navigating away from the post-signup destination.
export const signInNavRef = { skip: false }

const VALID_MODES = new Set(['exploration', 'appreciation', 'nourishment', 'survival'])

function sanitizeCanvas(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out = {}
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v !== 'string') continue
    out[k] = v === 'purpose' ? 'exploration' : VALID_MODES.has(v) ? v : null
    if (out[k] === null) delete out[k]
  }
  return out
}

// users.custom_needs: [{ id: 'c_xxxxxxxx', name }] - the person's own needs.
function sanitizeCustomNeeds(raw) {
  if (!Array.isArray(raw)) return []
  const out = []
  for (const c of raw) {
    if (!c || typeof c.id !== 'string' || !c.id.startsWith('c_') || typeof c.name !== 'string') continue
    const name = c.name.trim().slice(0, MAX_CUSTOM_NEED_NAME)
    if (name && !out.some(o => o.id === c.id)) out.push({ id: c.id, name })
  }
  return out.slice(0, MAX_CUSTOM_NEEDS)
}

function migrateState(saved) {
  try {
    const version = saved._version || 1

    if (version < 2) {
      // v1 → v2: replace intentions/feelings/weeklyNotes with practices
      // Reset checkins — old format used needId, new uses needId_index
      saved.practices = {}
      saved.checkins = {}
      delete saved.intentions
      delete saved.feelings
      delete saved.weeklyNotes
      delete saved.streak
      saved._version = 2
    }

    if (!saved.moods) saved.moods = []
    if (!saved.checkins || typeof saved.checkins !== 'object') saved.checkins = {}
    if (!saved.practices || typeof saved.practices !== 'object') saved.practices = {}
    if (!saved.practicesDB) saved.practicesDB = []
    delete saved.noteDeck // notes to self, kept by builds before anchors
    if (saved.onboardedAt === undefined) saved.onboardedAt = null
    if (saved.remindersEnabled === undefined) saved.remindersEnabled = null
    if (saved.notifPrimedAt === undefined) saved.notifPrimedAt = null
    if (saved.tourSeenAt === undefined) saved.tourSeenAt = null
    if (!saved.moodReminders) saved.moodReminders = { morning: { on: true, time: '09:00' }, midday: { on: true, time: '13:00' }, evening: { on: true, time: '19:00' } }
    if (saved.reminderOffersDeclined === undefined) saved.reminderOffersDeclined = 0
    if (!saved.notifTypes) saved.notifTypes = { streaks: true, skips: true, plain: true }
    saved.canvas = sanitizeCanvas(saved.canvas)
    saved.customNeeds = sanitizeCustomNeeds(saved.customNeeds)

    // Migrate old checkin format (string array like 'movement_go for a run')
    // to new object array format [{ id, need_id, practice_text, mode, completed_at }]
    for (const [dateKey, entries] of Object.entries(saved.checkins)) {
      if (!Array.isArray(entries) || entries.length === 0) continue
      if (typeof entries[0] !== 'string') continue
      saved.checkins[dateKey] = entries.map(key => {
        const sep = key.indexOf('_')
        return {
          id: null,
          need_id: sep > 0 ? key.slice(0, sep) : key,
          practice_text: sep > 0 ? key.slice(sep + 1) : '',
          mode: null,
          completed_at: null,
        }
      })
    }

    return saved
  } catch (e) {
    console.error('migrateState error', e)
    return {
      _version: STATE_VERSION,
      onboarded: saved.onboarded || false,
      userId: saved.userId || null,
      canvas: sanitizeCanvas(saved.canvas),
      customNeeds: [],
      practices: {},
      checkins: {},
      moods: [],
      profile: saved.profile || { name: '' },
      email: saved.email || '',
    }
  }
}

export function initialState() {
  const saved = loadState()
  // what is still waiting to be sent is laid over the saved copy (phase 45):
  // the copy is written a moment after the outbox, so it can be one tap behind
  if (saved) { const s = migrateState(saved); return s.userId ? overlayState(s, outbox.waiting(s.userId)) : s }
  return {
    _version: STATE_VERSION,
    onboarded: false,
    userId: null,
    canvas: {},
    customNeeds: [],
    practices: {},
    practicesDB: [],
    checkins: {},
    moods: [],
    profile: { name: '' },
    email: '',
    remindersEnabled: null,
    notifPrimedAt: null,
    tourSeenAt: null,
    moodReminders: { morning: { on: true, time: '09:00' }, midday: { on: true, time: '13:00' }, evening: { on: true, time: '19:00' } },
    reminderOffersDeclined: 0,
    notifTypes: { streaks: true, skips: true, plain: true },
  }
}

/* Supabase caps a single request at 1,000 rows (PostgREST max-rows). Anything
   that can outgrow that has to page, and it has to page NEWEST FIRST - so if a
   cap is ever hit anyway, what falls off is old history, never today. The
   first version of the all-time load did neither: 1,029 check-ins came back
   as the oldest 1,000, and the 29 that vanished were the last two days. */
const PAGE = 1000

async function fetchAllRows(table, userId) {
  const out = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .eq('user_id', userId)
      .order('date_key', { ascending: false })
      .order('created_at', { ascending: false })
      .range(from, from + PAGE - 1)
    // a failed page must fail the whole load: returning what we have would replace
    // good local history with a truncated copy (restoreFromSupabase catches this)
    if (error) { logSupabaseError(`fetchAllRows:${table}`, error); throw error }
    out.push(...(data || []))
    if (!data || data.length < PAGE) break
  }
  return out
}

const fetchMoods = userId => fetchAllRows('moods', userId)
const fetchCheckins = userId => fetchAllRows('checkins', userId)

// Practice columns the app reads. kind/config arrived with the practice-types
// migration (20261016172826); a row without them reads as a plain check.
const PRACTICE_COLS = 'id, label, need_id, kind, config, created_at, archived_at, reminder_on, reminder_time, reminder_offered_at'

async function restoreFromSupabase(userId, email) {
  try {
    const began = Date.now()
    const { data: user } = await supabase.from('users').select('*').eq('email', email).single()
    if (!user) return null

    // Rows created before users.id was set to auth.uid() may still carry a mismatched id.
    if (user.id !== userId) {
      console.warn('restoreFromSupabase: users.id does not match auth.uid() — likely a pre-migration row', { usersId: user.id, authUid: userId })
    }

    // All of it, not the last 30 days. The 30-day cutoff (344a73d) was a startup
    // perf call, but moods were still loaded all-time, so the ladder saw 105
    // days of moods against 31 days of check-ins and scored the other 74 days
    // as "met nothing" - which pulled every gap toward zero and hid a chain
    // that clears its gate at 1 day in a million. Streaks were capped at 31
    // days and "what changed" compared last month against an empty one for
    // the same reason. At ~10 rows a day this is ~200KB for a 100-day user;
    // when it isn't, the fix is to page the almanac's history, not to cut it.
    const [checkins, moods, { data: practicesRows, error: practicesErr }] = await Promise.all([
      fetchCheckins(user.id),
      fetchMoods(user.id),
      supabase.from('practices').select(PRACTICE_COLS).eq('user_id', user.id).order('created_at'),
    ])
    if (practicesErr) throw practicesErr
    const checkinsMap = {}
    for (const row of (checkins || [])) {
      if (!checkinsMap[row.date_key]) checkinsMap[row.date_key] = []
      checkinsMap[row.date_key].push({
        id: row.id,
        need_id: row.need_id,
        practice_text: row.practice_text || '',
        practice_id: row.practice_id || null,
        mode: row.mode || null,
        completed_at: row.completed_at || null,
        count: row.count || 1,
        detail: row.detail || null,
      })
    }
    const canvas = sanitizeCanvas(user.canvas)
    // The server's copy, with what this phone has not sent yet (and what it
    // sent while this was loading) laid over it, every time (phase 45):
    // without that, a load would take back what the person just did.
    return overlayState({
      _version: STATE_VERSION,
      onboarded: user.onboarded,
      userId: user.id,
      canvas,
      customNeeds: sanitizeCustomNeeds(user.custom_needs),
      practices: user.practices || {},
      practicesDB: practicesRows || [],
      checkins: checkinsMap,
      moods,
      profile: { name: user.name || '' },
      email: email,
      onboardedAt: user.onboarded_at || null,
      remindersEnabled: user.reminders_enabled ?? null,
      notifPrimedAt: user.notif_primed_at || null,
      tourSeenAt: user.tour_seen_at || null,
      moodReminders: user.mood_reminders || { morning: { on: true, time: '09:00' }, midday: { on: true, time: '13:00' }, evening: { on: true, time: '19:00' } },
      reminderOffersDeclined: user.reminder_offers_declined ?? 0,
      notifTypes: user.practice_notif_types || { streaks: true, skips: true, plain: true },
      // (phase 52) thorns are only there for an account that has them
      // switched on. The column missing (the migration not run) is off.
      thornsOn: user.thorns_on === true,
    }, outbox.ops(user.id, began))
  } catch (e) {
    console.error('restoreFromSupabase error', e)
    return null
  }
}

// Backward-compat copy of the practices list on users.practices. A supabase query is
// lazy: it only goes out once awaited or .then()-ed, so the bare calls this replaces
// were never sent at all.
function syncLegacyPractices(userId, practices) {
  return supabase.from('users').update({ practices }).eq('id', userId)
    .then(({ error }) => { if (error) logSupabaseError('syncLegacyPractices', error) })
}

export function useAppState(onSignIn) {
  const [state, setState] = useState(initialState)
  const [authLoading, setAuthLoading] = useState(true)
  const checkinsRef = useRef(state.checkins)
  const userIdRef = useRef(state.userId)
  const stateRef = useRef(state)
  stateRef.current = state

  // Everything that walks the needs reads them from constants; keep that in step with state.
  setCustomNeeds(state.customNeeds)

  useEffect(() => { checkinsRef.current = state.checkins }, [state.checkins])
  useEffect(() => { userIdRef.current = state.userId }, [state.userId])

  useEffect(() => {
    async function checkSession() {
      try {
        // getSession() can hang (auth lock contention / stalled token refresh).
        // Race it against a timeout so the loader always dismisses; if the real
        // call resolves later, restore the session in the background.
        const sessionPromise = supabase.auth.getSession()
        const timeoutMs = 5000
        const result = await Promise.race([
          sessionPromise,
          new Promise(resolve => setTimeout(() => resolve({ timedOut: true }), timeoutMs)),
        ])
        setAuthLoading(false)

        async function restore(session) {
          if (!session?.user) return
          const restored = await restoreFromSupabase(session.user.id, session.user.email)
          if (restored) { setState(restored); saveState(restored) }
        }

        if (result?.timedOut) {
          console.warn(`checkSession: getSession() did not resolve within ${timeoutMs}ms — showing app from cached state`)
          sessionPromise.then(({ data }) => restore(data?.session)).catch(e => console.error('checkSession late-resolve error', e))
        } else {
          await restore(result?.data?.session)
        }
      } catch (e) {
        console.error('checkSession error', e)
        setAuthLoading(false)
      }
    }

    checkSession()

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      // NEVER await a Supabase call inside this callback — it holds the auth lock
      // and any nested Supabase call will deadlock. Defer all async work via setTimeout.
      if (event === 'SIGNED_IN' && session?.user) {
        // Capture both flags synchronously before yielding to the event loop.
        const shouldSkip = signInNavRef.skip
        signInNavRef.skip = false
        const { id, email } = session.user
        // auth-js re-announces SIGNED_IN every time the app returns to the foreground.
        // For the user already loaded that is not a sign-in: re-fetching would overwrite
        // in-flight taps and, on a bad connection, replace history with a partial copy.
        if (!shouldSkip && stateRef.current.userId === id) return
        Sentry.setUser({ id })
        setTimeout(() => {
          restoreFromSupabase(id, email)
            .then(restored => {
              if (!restored) return
              if (!shouldSkip) {
                setState(restored)
                saveState(restored)
                onSignIn?.()
              } else {
                // Onboarding path: persist to disk but don't overwrite the state
                // that completeOnboarding is building in memory.
                saveState(restored)
              }
            })
            .catch(e => console.error('onAuthStateChange restore error', e))
        }, 0)
      }
      if (event === 'SIGNED_OUT') {
        Sentry.setUser(null)
        // A session that ended by itself (expired, revoked) keeps what that
        // person had not sent yet, and nothing else, until they sign in
        // again. A sign-out they asked for clears that too (they were asked).
        const kept = signOutAsked ? null : userIdRef.current
        outbox.use(null)
        // (cleared now, not a moment later, so the state below starts empty)
        // (and the words of theirs the server refused, set aside for them)
        clearStorage({ keepOutboxOf: kept })
        cancelAllNotifications()
        setState(initialState())
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => { saveState(state) }, [state])

  // ── the outbox (phase 45) ──────────────────────────────────────────────────
  // Whose it is, and what happens here when the server answers.
  useEffect(() => {
    outbox.use(state.userId || null)
    // (phase 49b2) the app has opened: an addition begun on an earlier day
    // can no longer be reached from "your day", so its words are set aside
    if (state.userId) setAsideLostAdditions(state.userId)
  }, [state.userId])

  // one day's checks, changed in place
  function changeDay(date, fn) {
    setState(prev => {
      const next = { ...prev.checkins, [date]: fn(prev.checkins[date] || []) }
      checkinsRef.current = next
      return { ...prev, checkins: next }
    })
  }

  useEffect(() => {
    // another device had already made this check: ours takes the server's id
    const offSent = onOutbox('sent', (op, adopt) => {
      if (op.kind !== 'checkin.add' || !adopt) return
      changeDay(op.row.date_key, day => (day.some(e => e.id === adopt)
        ? day.filter(e => e.id !== op.id)
        : day.map(e => (e.id === op.id ? { ...e, id: adopt } : e))))
    })
    // the server will never take it: the screen goes back to what is true
    // (the person is told by the maslow:not-saved event)
    const offRefused = onOutbox('refused', op => {
      if (op.kind === 'checkin.add') changeDay(op.row.date_key, day => day.filter(e => e.id !== op.id))
      else if (op.kind === 'checkin.remove') changeDay(op.dateKey, day => (!op.was || day.some(e => e.id === op.id) ? day : [...day, op.was]))
      else if (op.kind === 'checkin.count') changeDay(op.dateKey, day => day.map(e => (e.id === op.id ? { ...e, count: op.was || 1 } : e)))
      else if (op.kind === 'checkin.detail') changeDay(op.dateKey, day => day.map(e => (e.id === op.id ? { ...e, detail: op.was || null } : e)))
      else if (op.kind === 'mood.set' || op.kind === 'mood.clear') {
        setState(prev => {
          const rest = (prev.moods || []).filter(m => !(m.date_key === op.row.date_key && m.prompt_time === op.row.prompt_time))
          return { ...prev, moods: op.was ? [op.was, ...rest] : rest }
        })
      }
    })
    return () => { offSent(); offRefused() }
  }, [])

  function updateCanvas(needId, mode) {
    if (mode == null && UNIVERSAL_NEEDS.includes(needId)) return Promise.resolve()

    if (needId === 'rest' && ABOVE_NOURISHMENT_MODES.includes(mode)) {
      console.warn(`updateCanvas: rest cannot be set to "${mode}" — capping at nourishment`)
      mode = 'nourishment'
    }

    return new Promise((resolve, reject) => {
      setState(prev => {
        const previousCanvas = prev.canvas
        const newCanvas = { ...prev.canvas }
        if (mode == null) {
          delete newCanvas[needId]
        } else {
          newCanvas[needId] = mode
        }
        if (prev.userId) {
          supabase.from('users').update({ canvas: newCanvas }).eq('id', prev.userId).then(({ error }) => {
            if (error) {
              saveFailed('updateCanvas', error)
              setState(p => ({ ...p, canvas: previousCanvas }))
              reject(error)
            } else {
              resolve()
            }
          })
        } else {
          resolve()
        }
        return { ...prev, canvas: newCanvas }
      })
    })
  }

  // ── Custom needs ───────────────────────────────────────────────────────────
  // A custom need lives in users.custom_needs; where it sits (which mode) lives
  // in users.canvas like any other need.

  function saveCustomNeeds(next, previous) {
    setState(prev => {
      if (prev.userId) {
        supabase.from('users').update({ custom_needs: next }).eq('id', prev.userId).then(({ error }) => {
          if (error) {
            saveFailed('saveCustomNeeds', error)
            setState(p => ({ ...p, customNeeds: previous }))
          }
        })
      }
      return { ...prev, customNeeds: next }
    })
  }

  // Create a need of the person's own and put it in a mode, in one save
  // (phase 41). mode is a mode key, or null to leave it out of the modes
  // ("decide later"). The two columns it touches (custom_needs and canvas) go
  // in ONE update, so a failure cannot leave a need with a place and no name,
  // or a name and no place; when it fails both are put back as they were.
  // → { ok: false, reason } | { ok: true, id, name, mode, saved: Promise }
  //   saved resolves when the server has it, and rejects when it did not save
  //   (by then the need is gone from the state again).
  function createCustomNeed(rawName, mode = null) {
    const name = String(rawName || '').replace(/\s+/g, ' ').trim()
    if (name.length < 2) return { ok: false, reason: 'give it a name.' }
    if (name.length > MAX_CUSTOM_NEED_NAME) return { ok: false, reason: `keep it to ${MAX_CUSTOM_NEED_NAME} characters.` }
    const now = stateRef.current
    const current = now.customNeeds || []
    if (current.length >= MAX_CUSTOM_NEEDS) return { ok: false, reason: `${MAX_CUSTOM_NEEDS} of your own is the most.` }
    if (allNeeds().some(n => n.name.toLowerCase() === name.toLowerCase())) return { ok: false, reason: 'you already have that one.' }
    if (mode != null) {
      if (!MODE_ORDER.includes(mode)) return { ok: false, reason: 'choose where it goes.' }
      const there = allNeeds().filter(n => (now.canvas || {})[n.id] === mode).length
      if (there >= MODE_NEED_CAP[mode]) return { ok: false, reason: `${modeWord(mode)} is full. move one out first.` }
    }
    const id = `c_${Math.random().toString(36).slice(2, 10)}`
    const need = { id, name }
    const customNeeds = [...current, need]
    const canvas = mode ? { ...(now.canvas || {}), [id]: mode } : null
    setState(prev => ({ ...prev, customNeeds: [...(prev.customNeeds || []), need], ...(mode ? { canvas: { ...prev.canvas, [id]: mode } } : {}) }))
    // put both back: only this need is taken out, so nothing else that changed meanwhile is lost
    const undo = () => setState(prev => {
      const back = { ...prev.canvas }
      delete back[id]
      return { ...prev, customNeeds: (prev.customNeeds || []).filter(c => c.id !== id), canvas: back }
    })
    const saved = !now.userId ? Promise.resolve() : new Promise((resolve, reject) => {
      const fail = error => { saveFailed('createCustomNeed', error); undo(); reject(error) }
      Promise.resolve(supabase.from('users').update(canvas ? { custom_needs: customNeeds, canvas } : { custom_needs: customNeeds }).eq('id', now.userId))
        .then(({ error }) => (error ? fail(error) : resolve()), fail)
    })
    return { ok: true, id, name, mode, saved }
  }

  function renameCustomNeed(id, rawName) {
    const name = String(rawName || '').replace(/\s+/g, ' ').trim()
    const current = stateRef.current.customNeeds || []
    if (!current.some(c => c.id === id)) return { ok: false, reason: 'not found.' }
    if (name.length < 2) return { ok: false, reason: 'give it a name.' }
    if (name.length > MAX_CUSTOM_NEED_NAME) return { ok: false, reason: `keep it to ${MAX_CUSTOM_NEED_NAME} characters.` }
    if (allNeeds().some(n => n.id !== id && n.name.toLowerCase() === name.toLowerCase())) return { ok: false, reason: 'you already have that one.' }
    saveCustomNeeds(current.map(c => c.id === id ? { ...c, name } : c), current)
    return { ok: true }
  }

  // Takes it out of its mode and off the list. Its practices are archived by the
  // caller first, so history stays and nothing is left dangling on Today.
  function deleteCustomNeed(id) {
    const current = stateRef.current.customNeeds || []
    if (!current.some(c => c.id === id)) return
    if (stateRef.current.canvas?.[id]) updateCanvas(id, null)
    saveCustomNeeds(current.filter(c => c.id !== id), current)
  }

  // kind/config come from the type builder; a bare add is a plain check.
  function addPractice(needId, text, { kind = 'check', config = null } = {}) {
    if (!text.trim()) return
    const cleanConfig = sanitizeConfig(kind, config)
    const label = text.trim()
    const before = stateRef.current
    if ((before.practices[needId] || []).length >= 10) return
    /* (phase 45c) The phone makes the practice's id, as it does a check's,
       so the practice has its real id from the first moment and a check on
       it never goes out with an id the server cannot take. Adding a
       practice still needs a signal. Until its save comes back, checks on
       it wait in the outbox without being handed to send (holdPractice). */
    const id = newId()
    const record = { id, label, need_id: needId, kind, config: cleanConfig, created_at: new Date().toISOString(), archived_at: null, reminder_on: false, reminder_time: null, reminder_offered_at: null }
    setState(prev => ({
      ...prev,
      practices: { ...prev.practices, [needId]: [...(prev.practices[needId] || []), label] },
      practicesDB: [...prev.practicesDB, record],
    }))
    const uid = before.userId
    if (!uid) return
    holdPractice(id)
    // (given up on, and stopped, after as long as the outbox gives a send:
    // checks on it must not be held for ever)
    let stop = null
    try { stop = new AbortController() } catch { /* none here */ }
    const giveUp = setTimeout(() => { try { stop?.abort() } catch { /* already over */ } }, TIMEOUT_MS)
    let q = supabase.from('practices')
      .insert({ id, user_id: uid, label, need_id: needId, kind, config: cleanConfig })
      .select(PRACTICE_COLS)
      .single()
    if (stop && typeof q.abortSignal === 'function') q = q.abortSignal(stop.signal)
    Promise.resolve(q).then(r => r, () => ({ data: null, error: { message: 'no answer' } })).then(({ data, error }) => {
      clearTimeout(giveUp)
      if (error) {
        saveFailed('addPractice', error)
        // Taken back off the screen, and its checks with it. None of them
        // has been handed to send (they were held), so taking them off
        // takes them out of the outbox whole; one that had been (the app
        // was restarted meanwhile) is taken off the server when it can be.
        const days = checkinsRef.current
        let next = days
        for (const date of Object.keys(days)) {
          const off = new Set(takeOff(uid, date, (days[date] || []).filter(e => e.practice_id === id)))
          if (off.size) next = { ...next, [date]: days[date].filter(e => !off.has(e)) }
        }
        checkinsRef.current = next
        setState(p => {
          const labels = [...(p.practices[needId] || [])]
          const at = labels.lastIndexOf(label)
          if (at !== -1) labels.splice(at, 1)
          return { ...p, checkins: next, practices: { ...p.practices, [needId]: labels }, practicesDB: p.practicesDB.filter(r => r.id !== id) }
        })
      } else {
        if (data) setState(p => ({ ...p, practicesDB: p.practicesDB.map(r => (r.id === id ? data : r)) }))
        // Also sync the JSONB for backward compat
        syncLegacyPractices(uid, stateRef.current.practices)
      }
      // what was held goes now (or has just been taken out)
      releasePractice(id)
    })
  }

  function renamePractice(practiceId, newLabel) {
    if (!newLabel.trim()) return
    const label = newLabel.trim()
    setState(prev => {
      const record = prev.practicesDB.find(p => p.id === practiceId)
      if (!record) return prev
      const previousPracticesDB = prev.practicesDB
      const previousPractices = prev.practices
      const updatedDB = prev.practicesDB.map(p => p.id === practiceId ? { ...p, label } : p)
      // Update JSONB: replace old label with new label in the need's array
      const needArr = (prev.practices[record.need_id] || []).map(t => t === record.label ? label : t)
      const newPractices = { ...prev.practices, [record.need_id]: needArr }
      if (prev.userId) {
        supabase.from('practices').update({ label }).eq('id', practiceId).then(({ error }) => {
          if (error) {
            saveFailed('renamePractice', error)
            setState(p => ({ ...p, practicesDB: previousPracticesDB, practices: previousPractices }))
          }
        })
        syncLegacyPractices(prev.userId, newPractices)
      }
      return { ...prev, practicesDB: updatedDB, practices: newPractices }
    })
  }

  // Change a practice's name, type, or settings in one go. A rename also
  // updates the label in the users.practices JSON copy, same as renamePractice.
  function updatePractice(practiceId, { label, kind, config }) {
    setState(prev => {
      const record = prev.practicesDB.find(p => p.id === practiceId)
      if (!record) return prev
      const nextLabel = label !== undefined && label.trim() ? label.trim() : record.label
      const nextKind = kind || record.kind || 'check'
      const nextConfig = sanitizeConfig(nextKind, config !== undefined ? config : record.config)
      const previousPracticesDB = prev.practicesDB
      const previousPractices = prev.practices
      const updatedDB = prev.practicesDB.map(p => p.id === practiceId ? { ...p, label: nextLabel, kind: nextKind, config: nextConfig } : p)
      let newPractices = prev.practices
      if (nextLabel !== record.label) {
        const needArr = (prev.practices[record.need_id] || []).map(t => t === record.label ? nextLabel : t)
        newPractices = { ...prev.practices, [record.need_id]: needArr }
      }
      if (prev.userId) {
        supabase.from('practices').update({ label: nextLabel, kind: nextKind, config: nextConfig }).eq('id', practiceId).then(({ error }) => {
          if (error) {
            saveFailed('updatePractice', error)
            setState(p => ({ ...p, practicesDB: previousPracticesDB, practices: previousPractices }))
          }
        })
        if (newPractices !== prev.practices) {
          syncLegacyPractices(prev.userId, newPractices)
        }
      }
      return { ...prev, practicesDB: updatedDB, practices: newPractices }
    })
  }

  function archivePractice(practiceId) {
    setState(prev => {
      const record = prev.practicesDB.find(p => p.id === practiceId)
      if (!record) return prev
      const previousPracticesDB = prev.practicesDB
      const previousPractices = prev.practices
      const archivedAt = new Date().toISOString()
      // archiving turns its reminder off too: an archived practice goes quiet
      const updatedDB = prev.practicesDB.map(p => p.id === practiceId ? { ...p, archived_at: archivedAt, reminder_on: false } : p)
      // Remove from JSONB for backward compat
      const needArr = (prev.practices[record.need_id] || []).filter(t => t !== record.label)
      const newPractices = { ...prev.practices, [record.need_id]: needArr }
      if (prev.userId) {
        supabase.from('practices').update({ archived_at: archivedAt, reminder_on: false }).eq('id', practiceId).then(({ error }) => {
          if (error) {
            saveFailed('archivePractice', error)
            setState(p => ({ ...p, practicesDB: previousPracticesDB, practices: previousPractices }))
          }
        })
        syncLegacyPractices(prev.userId, newPractices)
      }
      return { ...prev, practicesDB: updatedDB, practices: newPractices }
    })
  }

  // Keep old removePractice for any callers not yet migrated
  function removePractice(needId, index) {
    setState(prev => {
      const previousPractices = prev.practices
      const current = [...(prev.practices[needId] || [])]
      current.splice(index, 1)
      const newPractices = { ...prev.practices, [needId]: current }
      if (prev.userId) {
        supabase.from('users').update({ practices: newPractices }).eq('id', prev.userId).then(({ error }) => {
          if (error) {
            saveFailed('removePractice', error)
            setState(p => ({ ...p, practices: previousPractices }))
          }
        })
      }
      return { ...prev, practices: newPractices }
    })
  }

  // `detail` is the per-day value a typed practice carries (minutes, ticks,
  // stretch level, tally). count stays 1 here; the ×2 tap goes through
  // incrementCheckinCount.
  function checkIn(needId, practiceText, mode, date = todayKey(), practiceId = null, detail = null) {
    const uid = userIdRef.current
    if (!uid) {
      console.error('[checkIn] called without userId — practice not persisted')
      return
    }

    // (phase 45) The check goes in the outbox, on the phone, before anything
    // is sent, and the phone makes its id: the day and the time are the ones
    // of the tap, whenever it is sent, and sending it twice makes one row.
    // Nothing here takes it off again because of the connection.
    const completedAt = new Date().toISOString()
    const id = newId()
    const row = { id, user_id: uid, date_key: date, need_id: needId, practice_text: practiceText, practice_id: practiceId, mode: mode || null, completed_at: completedAt, count: 1, ...(detail ? { detail } : {}) }
    if (!outbox.add({ kind: 'checkin.add', id, row }, uid)) return
    const newEntry = { id, need_id: needId, practice_text: practiceText, practice_id: practiceId, mode: mode || null, completed_at: completedAt, count: 1, detail }

    const newCheckins = {
      ...checkinsRef.current,
      [date]: [...(checkinsRef.current[date] || []), newEntry],
    }
    checkinsRef.current = newCheckins
    setState(prev => ({ ...prev, checkins: newCheckins }))
  }

  // A check that has a row to take off on the server: it has an id, and not
  // the kind an older build gave a check whose save had not come back.
  const sendable = e => !!e?.id && !String(e.id).startsWith('pending_')
  // Queue taking these checks off; -> the ones that are now off (all of
  // them, unless the phone would not keep the change).
  function takeOff(uid, date, entries) {
    return entries.filter(e => !uid || !sendable(e) || outbox.add({ kind: 'checkin.remove', id: e.id, dateKey: date, was: e }, uid))
  }

  function removeCheckin(needId, date = todayKey()) {
    const uid = userIdRef.current
    const existing = checkinsRef.current[date] || []

    // Find the most recent entry for this need (last one in the append-ordered array)
    let lastIdx = -1
    for (let i = existing.length - 1; i >= 0; i--) {
      if (existing[i].need_id === needId) { lastIdx = i; break }
    }
    if (lastIdx === -1) return

    // (a check whose own save has not gone yet is taken off here too: both
    // wait in the outbox in order, or cancel out if neither was ever sent)
    const removed = existing[lastIdx]
    if (!takeOff(uid, date, [removed]).length) return
    const updated = existing.filter((_, i) => i !== lastIdx)
    const newCheckins = { ...checkinsRef.current, [date]: updated }
    checkinsRef.current = newCheckins
    setState(prev => ({ ...prev, checkins: newCheckins }))
  }

  function clearPracticeCheckins(needId, practiceText, date = todayKey()) {
    const uid = userIdRef.current
    const existing = checkinsRef.current[date] || []

    const toRemove = existing.filter(e => e.need_id === needId && e.practice_text === practiceText)
    if (toRemove.length === 0) return

    const off = new Set(takeOff(uid, date, toRemove))
    if (!off.size) return
    const kept = existing.filter(e => !off.has(e))
    const newCheckins = { ...checkinsRef.current, [date]: kept }
    checkinsRef.current = newCheckins
    setState(prev => ({ ...prev, checkins: newCheckins }))
  }

  function incrementCheckinCount(entryId, date = todayKey()) {
    const uid = userIdRef.current
    const entry = (checkinsRef.current[date] || []).find(e => e.id === entryId)
    if (!entry) return
    if (uid && sendable(entry) && !outbox.add({ kind: 'checkin.count', id: entryId, dateKey: date, count: 2, was: entry.count || 1 }, uid)) return
    changeDay(date, day => day.map(e => (e.id === entryId ? { ...e, count: 2 } : e)))
  }

  // Replace the detail on an existing check-in (a tick toggled, a stretch
  // level changed). Kept on the phone and sent when it can be.
  function setCheckinDetail(entryId, detail, date = todayKey()) {
    const uid = userIdRef.current
    const entry = (checkinsRef.current[date] || []).find(e => e.id === entryId)
    if (!entry) return
    if (uid && sendable(entry) && !outbox.add({ kind: 'checkin.detail', id: entryId, dateKey: date, detail, was: entry.detail || null }, uid)) return
    changeDay(date, day => day.map(e => (e.id === entryId ? { ...e, detail } : e)))
  }

  // The answer for a day and a part of it. Kept on the phone and sent when
  // it can be; only the last answer for that day and part is ever sent.
  async function logMood(userId, promptTime, mood, note, date, feeling) {
    if (!userId) return { error: 'Not authenticated' }
    const previous = (stateRef.current.moods || []).find(
      m => m.date_key === date && m.prompt_time === promptTime
    ) || null
    const row = { user_id: userId, date_key: date, prompt_time: promptTime, mood, note: note || null, feeling: feeling || null }
    if (!outbox.add({ kind: 'mood.set', row, was: previous }, userId)) return { error: notKept() }

    setState(prev => {
      const filtered = (prev.moods || []).filter(
        m => !(m.date_key === date && m.prompt_time === promptTime)
      )
      // created_at mirrors the row's: set on the first answer, kept on later ones
      return { ...prev, moods: [{ ...row, created_at: previous?.created_at || new Date().toISOString() }, ...filtered] }
    })
    return { error: null }
  }

  // (phase 46) That part of a day has no answer any more: a second tap on
  // the chosen mood, on a day opened from Data. Kept on the phone and sent
  // when it can be, like the answer itself; its note goes with it.
  async function clearMood(userId, promptTime, date) {
    if (!userId) return { error: 'Not authenticated' }
    const previous = (stateRef.current.moods || []).find(m => m.date_key === date && m.prompt_time === promptTime) || null
    if (!previous) return { error: null }
    if (!outbox.add({ kind: 'mood.clear', row: { user_id: userId, date_key: date, prompt_time: promptTime }, was: previous }, userId)) return { error: notKept() }
    setState(prev => ({ ...prev, moods: (prev.moods || []).filter(m => !(m.date_key === date && m.prompt_time === promptTime)) }))
    return { error: null }
  }

  function completeOnboarding(canvas, practices, profile, seededRows) {
    const { userId, email, ...profileData } = profile || {}
    setState(prev => ({
      ...prev,
      onboarded: true,
      onboardedAt: todayKey(),
      canvas: canvas || prev.canvas,
      practices: practices || prev.practices,
      practicesDB: seededRows || prev.practicesDB,
      // Only update profile if caller actually passed profile fields beyond userId.
      profile: Object.keys(profileData).length > 0 ? profileData : prev.profile,
      userId: userId || prev.userId,
      email: email || prev.email,
    }))
  }

  function updateRemindersEnabled(value) {
    setState(prev => {
      if (prev.userId) {
        supabase.from('users').update({ reminders_enabled: value }).eq('id', prev.userId).then(({ error }) => {
          if (error) {
            saveFailed('updateRemindersEnabled', error)
            // (phase 45c) not saved: the screen goes back to what is true
            setState(p => ({ ...p, remindersEnabled: prev.remindersEnabled }))
          }
        })
      }
      return { ...prev, remindersEnabled: value }
    })
  }

  function updateMoodReminder(slot, { on, time }) {
    setState(prev => {
      const updated = { ...prev.moodReminders, [slot]: { on, time } }
      if (prev.userId) {
        supabase.from('users').update({ mood_reminders: updated }).eq('id', prev.userId).then(({ error }) => {
          if (error) {
            saveFailed('updateMoodReminder', error)
            setState(p => ({ ...p, moodReminders: { ...p.moodReminders, [slot]: prev.moodReminders?.[slot] } }))
          }
        })
      }
      return { ...prev, moodReminders: updated }
    })
  }

  function updateNotifType(key, value) {
    setState(prev => {
      const updated = { ...prev.notifTypes, [key]: value }
      if (prev.userId) {
        supabase.from('users').update({ practice_notif_types: updated }).eq('id', prev.userId).then(({ error }) => {
          if (error) {
            saveFailed('updateNotifType', error)
            setState(p => ({ ...p, notifTypes: { ...p.notifTypes, [key]: prev.notifTypes?.[key] } }))
          }
        })
      }
      return { ...prev, notifTypes: updated }
    })
  }

  function markNotifPrimed() {
    const now = new Date().toISOString()
    setState(prev => {
      if (prev.userId) {
        supabase.from('users').update({ notif_primed_at: now }).eq('id', prev.userId).then(({ error }) => {
          if (error) logSupabaseError('markNotifPrimed', error)
        })
      }
      return { ...prev, notifPrimedAt: now }
    })
  }

  function markTourSeen() {
    const now = new Date().toISOString()
    setState(prev => {
      if (prev.userId) {
        supabase.from('users').update({ tour_seen_at: now }).eq('id', prev.userId).then(({ error }) => {
          if (error) logSupabaseError('markTourSeen', error)
        })
      }
      return { ...prev, tourSeenAt: now }
    })
  }

  function resetTour() {
    setState(prev => {
      if (prev.userId) {
        supabase.from('users').update({ tour_seen_at: null }).eq('id', prev.userId).then(({ error }) => {
          if (error) logSupabaseError('resetTour', error)
        })
      }
      return { ...prev, tourSeenAt: null }
    })
  }

  function replaceCanvas(fullCanvas) {
    return new Promise((resolve, reject) => {
      setState(prev => {
        const previousCanvas = prev.canvas
        if (prev.userId) {
          supabase.rpc('save_canvas', { p_canvas: fullCanvas }).then(({ error }) => {
            if (error) {
              saveFailed('replaceCanvas', error)
              setState(p => ({ ...p, canvas: previousCanvas }))
              reject(error)
            } else {
              resolve()
            }
          })
        } else {
          console.error('[replaceCanvas] called without userId')
          reject(new Error('not authenticated'))
        }
        return { ...prev, canvas: fullCanvas }
      })
    })
  }

  function syncCheckinDay(date, dayCheckins) {
    const newCheckins = { ...checkinsRef.current, [date]: dayCheckins }
    checkinsRef.current = newCheckins
    setState(prev => ({ ...prev, checkins: newCheckins }))
  }

  function stampReminderOffered(practiceId) {
    const offeredAt = new Date().toISOString()
    setState(prev => {
      const updatedDB = prev.practicesDB.map(p =>
        p.id === practiceId ? { ...p, reminder_offered_at: offeredAt } : p
      )
      if (prev.userId) {
        supabase.from('practices').update({ reminder_offered_at: offeredAt }).eq('id', practiceId)
          .then(({ error }) => { if (error) logSupabaseError('stampReminderOffered', error) })
      }
      return { ...prev, practicesDB: updatedDB }
    })
  }

  function incrementOffersDeclined() {
    setState(prev => {
      const newCount = (prev.reminderOffersDeclined ?? 0) + 1
      if (prev.userId) {
        supabase.from('users').update({ reminder_offers_declined: newCount }).eq('id', prev.userId)
          .then(({ error }) => { if (error) logSupabaseError('incrementOffersDeclined', error) })
      }
      return { ...prev, reminderOffersDeclined: newCount }
    })
  }

  function setPracticeReminder(practiceId, { on, time }) {
    return new Promise((resolve, reject) => {
      if (time !== undefined && !TIME_RE.test(time)) {
        reject(new Error(`setPracticeReminder: invalid time "${time}"`))
        return
      }
      setState(prev => {
        const activeCount = prev.practicesDB.filter(p => p.id !== practiceId && p.reminder_on && !p.archived_at).length
        if (on && activeCount >= 3) {
          reject(new Error('Maximum 3 practice reminders allowed'))
          return prev
        }
        const previousPracticesDB = prev.practicesDB
        const updatedDB = prev.practicesDB.map(p =>
          p.id === practiceId
            ? { ...p, reminder_on: on, ...(time !== undefined ? { reminder_time: time } : {}) }
            : p
        )
        if (prev.userId) {
          const updates = { reminder_on: on }
          if (time !== undefined) updates.reminder_time = time
          supabase.from('practices').update(updates).eq('id', practiceId).then(({ error }) => {
            if (error) {
              saveFailed('setPracticeReminder', error)
              setState(p => ({ ...p, practicesDB: previousPracticesDB }))
              reject(error)
            } else {
              resolve()
            }
          })
        } else {
          resolve()
        }
        return { ...prev, practicesDB: updatedDB }
      })
    })
  }

  return { state, authLoading, updateCanvas, replaceCanvas, createCustomNeed, renameCustomNeed, deleteCustomNeed, addPractice, renamePractice, updatePractice, archivePractice, removePractice, setPracticeReminder, stampReminderOffered, incrementOffersDeclined, checkIn, removeCheckin, clearPracticeCheckins, incrementCheckinCount, setCheckinDetail, logMood, clearMood, completeOnboarding, updateRemindersEnabled, updateMoodReminder, updateNotifType, markNotifPrimed, markTourSeen, resetTour, syncCheckinDay }
}

export function todayKey() {
  return localDateKey(new Date())
}

export function weekKey(date = new Date()) {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))  // Monday-anchored (was Sunday-anchored)
  return d.toLocaleDateString('en-CA')
}

export async function signUpWithPassword(email, password) {
  const { data, error } = await supabase.auth.signUp({ email, password })
  return { data, error }
}

export async function signInWithPassword(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  return { data, error }
}

export async function loadJournalEntries(userId, dateKey) {
  const { data } = await supabase
    .from('journal')
    .select('id, entry, slot, need_id, state, custom, image_url, favorite, revisit, quoted_text, quoted_date, created_at, mood_band, mood_feeling, shape, revisit_question, revisit_marked_at')
    .eq('user_id', userId)
    .eq('date_key', dateKey)
    .order('created_at', { ascending: true })
  return data || []
}

// A written line's row (kind null), as the writing page has always saved it.
// anchor (migration 20261223000001) is written only when set, so a row
// without it saves before the migration has been run.
function journalRow(userId, dateKey, { entry, slot, needId, state, custom, imageUrl, quotedText, quotedDate, moodBand, moodFeeling, shape, anchor }) {
  const row = { user_id: userId, date_key: dateKey, entry, slot: slot || null, need_id: needId || null, state: state || null, custom: custom || null, image_url: imageUrl || null, quoted_text: quotedText || null, quoted_date: quotedDate || null, mood_band: moodBand || null, mood_feeling: moodFeeling || null, shape: shape || null }
  if (anchor) row.anchor = true
  return row
}

// Insert a journal row; when it fails because one of the newer columns it
// names isn't there yet, insert it again without that group (each at most
// once), so the row itself is never lost: an anchor saves as a plain row.
async function insertFallback(row, groups, insert) {
  let r = { ...row }
  let res = await insert(r)
  for (let tries = 0; res.error && tries < groups.length; tries++) {
    const g = groups.find(names => names.some(n => n in r) && missingColumn(res.error, names))
    if (!g) break
    r = { ...r }
    for (const n of g) delete r[n]
    res = await insert(r)
  }
  return res
}

/* The data client asks again by itself when a load gets no answer: three
   more times, after 1, 2 and 4 seconds. While the phone itself says it has
   no connection that is seven seconds of "loading…" for nothing, so then the
   load is asked once (it is still asked: what the phone says is never a
   reason not to try). */
const askOnce = q => (typeof navigator !== 'undefined' && navigator.onLine === false && typeof q?.retry === 'function' ? q.retry(false) : q)
// a failure with no answer from the server at all (its own refusals carry a code)
const noAnswer = error => !!error && !error.code

/* (phase 45) A journal row with no file (a written line, words, a quote, a
   link) is kept on the phone and sent when it can be. The phone makes its id
   and stamps the moment, so it is on the day it was written whenever it is
   sent, and sending it twice makes one row. -> { data, error }: data is the
   row as the screens read it, at once; error only when the phone would not
   keep it. groups: the newer columns the sender may leave out (see
   insertFallback). */
const LOCAL_ROW = { kind: null, on_today: false, favorite: false, revisit: false, image_url: null }
function keepJournalRow(userId, row, groups, at = null) {
  const id = newId()
  const full = { id, ...row, created_at: at || new Date().toISOString() }
  const local = { ...LOCAL_ROW, ...full }
  if (!outbox.add({ kind: 'journal.add', id, row: full, local, groups }, userId)) return { data: null, error: notKept() }
  return { data: local, error: null }
}
// A change to a row that is still waiting to be sent cannot be made yet:
// there is no row on the server to change, and the change would be lost
// without a word. -> an error to show, or null when the row can be changed.
const stillWaiting = id => (outbox.has(id) ? needsSignal() : null)
// The journal rows waiting to be sent (and those sent since a load began),
// laid over what the load brought: keep says which belong, newestFirst how
// they are ordered.
function withWaiting(rows, userId, began, keep, newestFirst) {
  const all = overlayRows(rows, outbox.ops(userId, began), keep)
  if (all === rows) return rows
  const t = r => new Date(r.created_at).getTime()
  return [...all].sort((a, b) => (newestFirst ? t(b) - t(a) : t(a) - t(b)))
}

export async function addJournalEntry(userId, dateKey, fields) {
  // (a photo's row still needs a connection: its file does)
  if (!fields?.imageUrl) return keepJournalRow(userId, journalRow(userId, dateKey, fields), [ANCHOR_NAMES])
  const { data, error } = await insertFallback(journalRow(userId, dateKey, fields), [ANCHOR_NAMES], r => supabase
    .from('journal')
    .insert(r)
    .select('id, entry, slot, need_id, state, custom, image_url, favorite, revisit, quoted_text, quoted_date, created_at, mood_band, mood_feeling, shape, revisit_question, revisit_marked_at')
    .single())
  if (error) logSupabaseError('addJournalEntry', error)
  return { data, error }
}

// ── Bloom Scroll: a line about your day ─────────────────────────────────────
// One line from the write screen (/line): the same row the writing page saves
// (kind null), stamped with the part of the day and its mood, with the three
// tags. on_today and continues_id are written only when set. continues_id
// ("add to this": the line it continues) comes with migration
// 20261222000001; until it has been run the line is saved without it, as a
// plain line.
const CONTINUES = ['continues_id']
/* (phase 46) An entry written for a day that has passed ("+ add an entry" on
   a day opened from Data) is that day's in every way: its date_key, and its
   created_at too, which is put on that day at the clock time it was typed
   (dayStamp). Every list in the app, and in the older builds on the same
   account, orders by created_at, so the entry sits with its day everywhere
   and never at the top of a "newest" list as if it were written today. */
export function dayStamp(dateKey, now = new Date()) {
  const [y, m, d] = String(dateKey).split('-').map(Number)
  if (!y || !m || !d) return now.toISOString()
  const at = new Date(y, m - 1, d, now.getHours(), now.getMinutes(), now.getSeconds(), now.getMilliseconds())
  return Number.isNaN(at.getTime()) ? now.toISOString() : at.toISOString()
}
export async function addLine(userId, dateKey, { entry, slot, moodBand, moodFeeling, needId, custom, onToday, continuesId, anchor }) {
  const row = journalRow(userId, dateKey, { entry, slot, moodBand, moodFeeling, needId, custom, anchor })
  if (onToday) row.on_today = true
  if (continuesId) row.continues_id = continuesId
  return keepJournalRow(userId, row, [CONTINUES, ANCHOR_NAMES], dateKey && dateKey < todayKey() ? dayStamp(dateKey) : null)
}

// Everything written or kept on one day (phase 46: a day opened from Data),
// oldest first: its lines and its blooms. What is waiting to be sent for
// that day shows too. -> { rows, failed }
export async function loadDayRows(userId, dateKey) {
  if (!userId || !dateKey) return { rows: [], failed: false }
  const began = Date.now()
  const run = cols => askOnce(supabase
    .from('journal')
    .select(cols)
    .eq('user_id', userId)
    .eq('date_key', dateKey)
    .order('created_at', { ascending: true }))
  const { data, error } = await selectOptional(run, `${SCROLL_BASE}, kind, on_today, link_url, link_title, overlay`, [STYLE_GROUP, SOUND_GROUP, ANCHOR_GROUP, CONTINUES_GROUP])
  if (error) logSupabaseError('loadDayRows', error)
  return { rows: withWaiting(error ? [] : data || [], userId, began, r => r.date_key === dateKey, false), failed: !!error }
}

// The day's lines (kind null), oldest first; continues_id and the anchor
// columns when they are there. [] when the request fails.
const LINE_COLS = 'id, date_key, entry, slot, need_id, custom, created_at, mood_band, mood_feeling, kind, on_today'
const CONTINUES_GROUP = { cols: 'continues_id', names: CONTINUES }
// An anchor (migration 20261223000001): the tag and when it was last read.
// Asked for first like the other newer groups; until the migration has been
// run every row reads as not an anchor.
const ANCHOR_NAMES = ['anchor', 'anchor_read_at']
const ANCHOR_GROUP = { cols: 'anchor, anchor_read_at', names: ANCHOR_NAMES }
export async function loadDayLines(userId, dateKey) {
  if (!userId || !dateKey) return []
  const began = Date.now()
  const run = cols => askOnce(supabase
    .from('journal')
    .select(cols)
    .eq('user_id', userId)
    .eq('date_key', dateKey)
    .is('kind', null)
    .order('created_at', { ascending: true }))
  const { data, error } = await selectOptional(run, LINE_COLS, [CONTINUES_GROUP, ANCHOR_GROUP])
  if (error) logSupabaseError('loadDayLines', error)
  // (the lines still waiting to be sent show too, also when the load failed)
  return withWaiting(error ? [] : data || [], userId, began, r => r.date_key === dateKey && !r.kind, false)
}

// The day of some rows, by id: [{ id, date_key, created_at }]. "your day"
// asks for the entries its lines were written back to when they are from
// another day (phase 43), to say "added to aug 29". [] when the request
// fails, and then the stamp simply leaves that part out.
export async function loadRowDays(userId, ids = []) {
  if (!userId || !ids.length) return []
  const { data, error } = await supabase
    .from('journal')
    .select('id, date_key, created_at')
    .eq('user_id', userId)
    .in('id', ids)
  if (error) { logSupabaseError('loadRowDays', error); return [] }
  return data || []
}

// (Lines tagged on today from earlier days are no longer loaded for "your
// day": since phase 33 they are tiles on Today's wall, from loadKeptForToday.)

export async function loadAllJournalMeta(userId) {
  const { data } = await supabase
    .from('journal')
    .select('id, need_id, state, custom, mood_band, mood_feeling')
    .eq('user_id', userId)
  return data || []
}

export async function loadJournalArchive(userId) {
  const { data } = await supabase
    .from('journal')
    .select('id, date_key, entry, slot, need_id, state, custom, image_url, favorite, revisit, quoted_text, quoted_date, created_at, mood_band, mood_feeling, shape, revisit_question, revisit_marked_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
  return data || []
}

// The latest handful of drafts, newest first — the "continue" room's thread.
export async function loadRecentDrafts(userId, limit = 12) {
  const { data } = await supabase
    .from('journal')
    .select('id, date_key, entry, need_id, mood_band, mood_feeling, quoted_text, quoted_date, revisit, revisit_question, shape, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit)
  return data || []
}

export async function toggleJournalFavorite(id, favorite) {
  const waits = stillWaiting(id)
  if (waits) return { error: waits }
  const { error } = await supabase.from('journal').update({ favorite }).eq('id', id)
  if (error) logSupabaseError('toggleJournalFavorite', error)
  return { error }
}

export async function toggleJournalRevisit(id, revisit, question) {
  const q = revisit && question ? String(question).trim().slice(0, 300) : ''
  const patch = revisit
    ? { revisit: true, revisit_marked_at: new Date().toISOString(), revisit_question: q || null }
    : { revisit: false, revisit_marked_at: null, revisit_question: null }
  const waits = stillWaiting(id)
  if (waits) return { error: waits }
  const { error } = await supabase.from('journal').update(patch).eq('id', id)
  if (error) logSupabaseError('toggleJournalRevisit', error)
  return { error }
}

// A draft you came back to and answered stops being "revisit" unless you keep it open.
export async function settleRevisit(id) {
  const { error } = await supabase.from('journal').update({ revisit: false, revisit_marked_at: null, revisit_question: null }).eq('id', id)
  if (error) logSupabaseError('settleRevisit', error)
  return { error }
}

export async function loadRevisitQueue(userId) {
  const { data } = await supabase
    .from('journal')
    .select('id, date_key, entry, favorite, created_at, revisit_marked_at, revisit_question, need_id, mood_band, mood_feeling, shape, quoted_text, quoted_date')
    .eq('user_id', userId)
    .eq('revisit', true)
    .order('revisit_marked_at', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
  return data || []
}

export async function loadDayCheckins(userId, dateKey) {
  const { data } = await supabase
    .from('checkins')
    .select('*')
    .eq('user_id', userId)
    .eq('date_key', dateKey)
  return (data || []).map(row => ({
    id: row.id,
    need_id: row.need_id,
    practice_text: row.practice_text || '',
    practice_id: row.practice_id || null,
    mode: row.mode || null,
    completed_at: row.completed_at || null,
    count: row.count || 1,
    detail: row.detail || null,
  }))
}

export async function updateJournalEntryTags(id, { needId, customLabel, moodBand, moodFeeling }) {
  const updates = {}
  if (needId !== undefined)      updates.need_id      = needId
  if (customLabel !== undefined) updates.custom       = customLabel
  if (moodBand !== undefined)    updates.mood_band    = moodBand
  if (moodFeeling !== undefined) updates.mood_feeling = moodFeeling
  const waits = stillWaiting(id)
  if (waits) return { error: waits }
  const { error } = await supabase.from('journal').update(updates).eq('id', id)
  if (error) logSupabaseError('updateJournalEntryTags', error)
  return { error }
}

// ── Bloom Scroll: "kept for today" ──────────────────────────────────────────
// The journal rows the person tagged "today" (on_today), any date. Until
// migration 20261218000001_bloom_journal.sql has been run the column does not
// exist; the request then fails and Today shows nothing kept, without error.
// custom (the person's own tag) is an original column, so it is in the base
// here as in SCROLL_BASE: no fallback needed
const KEPT_COLS = 'id, date_key, entry, slot, need_id, custom, image_url, quoted_text, quoted_date, created_at, mood_band, mood_feeling, shape, kind, on_today, link_url, link_title, overlay'
// The words' own style (migration 20261220000001): asked for first; until the
// migration has been run, the same rows without it.
const STYLE_COLS = 'tile_bg, marks'
const STYLE_NAMES = ['tile_bg', 'marks']
// A sound's clip (migration 20261220000002), likewise: asked for first.
const SOUND_COLS = 'audio_path, audio_ms, audio_peaks'
const SOUND_NAMES = ['audio_path', 'audio_ms', 'audio_peaks']
// (inspo_need, migration 20261221000001, is retired in phase 22: the column
// stays, and is never asked for or written.)
const SIZE_GROUP = { cols: 'image_w, image_h', names: ['image_w', 'image_h'] }
const STYLE_GROUP = { cols: STYLE_COLS, names: STYLE_NAMES }
const SOUND_GROUP = { cols: SOUND_COLS, names: SOUND_NAMES }

export async function loadKeptForToday(userId) {
  if (!userId) return []
  const began = Date.now()
  const kept = cols => askOnce(supabase
    .from('journal')
    .select(cols)
    .eq('user_id', userId)
    .eq('on_today', true)
    .order('created_at', { ascending: false })
    .limit(200))
  // the newer columns are asked for first; any not there yet are dropped
  // (before migration 20261219000001 that is the sizes too)
  const { data, error } = await selectOptional(kept, KEPT_COLS, [SIZE_GROUP, STYLE_GROUP, SOUND_GROUP, ANCHOR_GROUP])
  if (error) console.warn('[loadKeptForToday] not available yet', error.message)
  const rows = [...withWaiting(error ? [] : data || [], userId, began, r => !!r.on_today, true)]
  // (phase 45b) failed: nothing could be loaded, which is not the same as
  // nothing being there; what waits to be sent is still in the list
  if (error) rows.failed = true
  return rows
}

// Ask for base plus the optional column groups; when the request fails
// because a group's columns aren't there yet (its migration not run), ask
// again without that group, until it works or fails for another reason.
async function selectOptional(run, base, groups) {
  let live = [...groups]
  for (;;) {
    const res = await run([base, ...live.map(g => g.cols)].join(', '))
    if (!res.error) return res
    const i = live.findIndex(g => missingColumn(res.error, g.names))
    if (i < 0) return res
    live = live.filter((_, k) => k !== i)
  }
}

// ── Bloom Scroll: the scroll ────────────────────────────────────────────────
// Everything the person captured, newest first. Asks for the Bloom columns
// (kind, on_today, link_*); until migration 20261218000001 has been run
// those do not exist, so it asks again without them and the scroll still shows.
const SCROLL_BASE = 'id, date_key, entry, slot, need_id, state, custom, image_url, favorite, revisit, quoted_text, quoted_date, created_at, mood_band, mood_feeling, shape'
// Supabase gives 1000 rows at most for one request, so the scroll is asked
// for a page at a time until a page comes back short (phase 43). The order
// has the id as well, so two rows made at the same instant keep their places
// from one page to the next. SCROLL_MAX_PAGES is only a stop for a server
// that never sends a short page.
export const SCROLL_PAGE = 1000
const SCROLL_MAX_PAGES = 200
async function everyPage(page) {
  const rows = []
  for (let n = 0; n < SCROLL_MAX_PAGES; n++) {
    const res = await page(n * SCROLL_PAGE, (n + 1) * SCROLL_PAGE - 1)
    if (res.error) return { data: null, error: res.error }
    const got = res.data || []
    rows.push(...got)
    if (got.length < SCROLL_PAGE) break
  }
  return { data: rows, error: null }
}
// continues_id (what a line answers) is asked for with the other newer
// groups: before its migration the rows come without it.
export async function loadScroll(userId) {
  if (!userId) return { rows: [], bloom: false }
  const began = Date.now()
  // what is waiting to be sent shows too (phase 45). failed: nothing could
  // be loaded at all, so a screen can say so over what is waiting.
  const out = (rows, bloom, failed) => ({ rows: withWaiting(rows, userId, began, () => true, true), bloom, ...(failed ? { failed: true } : {}) })
  const scroll = cols => everyPage((from, to) => askOnce(supabase
    .from('journal')
    .select(cols)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: true })
    .range(from, to)))
  const full = await selectOptional(scroll, `${SCROLL_BASE}, kind, on_today, link_url, link_title, overlay`, [STYLE_GROUP, SOUND_GROUP, ANCHOR_GROUP, CONTINUES_GROUP])
  if (!full.error) return out(full.data || [], true)
  // (no answer at all: asking for fewer columns would get none either)
  if (noAnswer(full.error)) { logSupabaseError('loadScroll', full.error); return out([], false, true) }
  const base = await scroll(SCROLL_BASE)
  if (base.error) logSupabaseError('loadScroll', base.error)
  return out(base.data || [], false, !!base.error)
}

// One captured thing, edited from the scroll: its words (or a link's own
// line), need, "today" tag and own tag, in one write. The three tags are
// independent: any, all or none. undefined leaves a field alone; null
// clears it.
// custom: the person's own tag, as its label (journal.custom).
// tileBg and marks: the words' own style, written only when given.
// anchor: the anchor tag (migration 20261223000001); until the migration
// has been run the rest of the edit is saved without it. Taking the tag off
// leaves anchor_read_at as it is.
export async function updateScrollItem(id, { text, linkTitle, quotedText, needId, onToday, custom, overlay, tileBg, marks, anchor, moodBand, moodFeeling }) {
  const updates = {}
  // (a link's words from the page, phase 47: an original column)
  if (quotedText !== undefined) updates.quoted_text = quotedText
  // (its mood: the card's editor on Threads, phase 43d; both are original columns)
  if (moodBand !== undefined)    updates.mood_band    = moodBand
  if (moodFeeling !== undefined) updates.mood_feeling = moodFeeling
  if (anchor !== undefined)    updates.anchor     = !!anchor
  if (custom !== undefined)    updates.custom     = custom
  if (tileBg !== undefined)    updates.tile_bg    = tileBg
  if (marks !== undefined)     updates.marks      = marks
  if (overlay !== undefined)   updates.overlay    = overlay // text and marks only; image_url is never written
  if (text !== undefined)      updates.entry      = text
  if (linkTitle !== undefined) updates.link_title = linkTitle
  if (needId !== undefined)    updates.need_id    = needId
  if (onToday !== undefined)   updates.on_today   = !!onToday
  if (!Object.keys(updates).length) return { error: null }
  const waits = stillWaiting(id)
  if (waits) return { error: waits }
  let { error } = await supabase.from('journal').update(updates).eq('id', id)
  if (error && 'anchor' in updates && missingColumn(error, ANCHOR_NAMES)) {
    const rest = { ...updates }
    delete rest.anchor
    ;({ error } = Object.keys(rest).length ? await supabase.from('journal').update(rest).eq('id', id) : { error })
  }
  if (error) logSupabaseError('updateScrollItem', error)
  return { error }
}

// ── Bloom Scroll: capture ───────────────────────────────────────────────────
// Save one capture (a free write, a photo or screenshot, a link, a quote) as a
// journal row. row comes from capturePayload() in lib/capture.js and holds only
// the columns it uses, so a plain free write saves even before migration
// 20261218000001 has been run. Returns the saved row.
// A photo's image_w / image_h come with migration 20261219000001; until it has
// been run the insert is tried again without them, so nothing is lost.
export async function addCapture(userId, dateKey, slot, row) {
  // (phase 45) words, a quote or a link: no file, so it is kept on the phone
  // and sent when it can be. A photo or a sound still needs a connection.
  if (!row.image_url && !row.audio_path) return keepJournalRow(userId, { user_id: userId, date_key: dateKey, slot: slot || null, ...row }, [STYLE_NAMES, ANCHOR_NAMES])
  const insert = r => supabase
    .from('journal')
    .insert({ user_id: userId, date_key: dateKey, slot: slot || null, ...r })
    .select('*')
    .single()
  // a newer column not there yet: kept without it (the words plain, the
  // photo unsized, an anchor a plain bloom), each group at most once
  const { data, error } = await insertFallback(row, [STYLE_NAMES, ['image_w', 'image_h'], ANCHOR_NAMES], insert)
  if (error) logSupabaseError('addCapture', error)
  return { data, error }
}

// (missingColumn, whether a request failed because a column isn't there yet,
// lives in lib/sync.js now and is exported from here as before)

// ── Bloom Scroll: the mandala and rewrites ─────────────────────────────────
// users.mandala and the rewrites table come with migration
// 20261218000002_bloom_mandala_rewrites.sql. Until it has been run these
// report { ready: false } and Today keeps its plain practice list.
export async function loadMandala(userId) {
  if (!userId) return { mandala: {}, ready: false }
  const { data, error } = await supabase.from('users').select('mandala').eq('id', userId).maybeSingle()
  if (error) { console.warn('[loadMandala] not available yet', error.message); return { mandala: {}, ready: false } }
  return { mandala: data?.mandala || {}, ready: true }
}

// Merges into what is stored: fields the app no longer reads (an older
// account's bench, middle, middle_at and history) are kept, never overwritten.
export async function saveMandala(userId, patch) {
  const { data, error: readError } = await supabase.from('users').select('mandala').eq('id', userId).maybeSingle()
  if (readError) { logSupabaseError('saveMandala', readError); return { error: readError } }
  const current = data?.mandala && typeof data.mandala === 'object' && !Array.isArray(data.mandala) ? data.mandala : {}
  const mandala = { ...current, ...patch }
  const { error } = await supabase.from('users').update({ mandala }).eq('id', userId)
  if (error) logSupabaseError('saveMandala', error)
  return { error }
}

// One rewrite: row from rewritePayload() in lib/mandala.js.
export async function saveRewrite(userId, row) {
  const { data, error } = await supabase.from('rewrites').insert({ user_id: userId, ...row }).select('*').single()
  if (error) logSupabaseError('saveRewrite', error)
  return { data, error }
}

// A need's (or the middle's) rewrites, newest first.
export async function loadRewrites(userId, needId) {
  if (!userId) return []
  let q = supabase.from('rewrites').select('id, need_id, pinned_item_ids, body, one_line, created_at').eq('user_id', userId)
  q = needId ? q.eq('need_id', needId) : q.is('need_id', null)
  const { data, error } = await q.order('created_at', { ascending: false }).limit(20)
  if (error) { console.warn('[loadRewrites] not available yet', error.message); return [] }
  return data || []
}

// The newest rewrite that pinned this one thing, or null: its one line is the
// person's "in my words" for it. Read only; null until the rewrites table
// exists (migration 20261218000002).
export async function loadRewriteFor(userId, itemId) {
  if (!userId || !itemId) return null
  const { data, error } = await supabase
    .from('rewrites')
    .select('id, one_line, created_at')
    .eq('user_id', userId)
    .contains('pinned_item_ids', [itemId])
    .order('created_at', { ascending: false })
    .limit(1)
  if (error) { console.warn('[loadRewriteFor] not available yet', error.message); return null }
  return data?.[0] || null
}

// Put a journal row on today or take it off. Only on_today changes: its need
// (need_id) is a separate tag and stays as it is.
export async function setJournalOnToday(id, on) {
  const waits = stillWaiting(id)
  if (waits) return { error: waits }
  const { error } = await supabase.from('journal').update({ on_today: !!on }).eq('id', id)
  if (error) logSupabaseError('setJournalOnToday', error)
  return { error }
}

// ── Bloom Scroll: anchors (migration 20261223000001) ────────────────────────
// Every anchor the person has, any kind, newest first, with what a tile and
// the open card need. [] when the request fails, and before the migration
// has been run (no row is an anchor then).
export async function loadAnchors(userId) {
  if (!userId) return []
  const run = cols => supabase
    .from('journal')
    .select(cols)
    .eq('user_id', userId)
    .eq('anchor', true)
    .order('created_at', { ascending: false })
  const { data, error } = await selectOptional(run, `${KEPT_COLS}, anchor, anchor_read_at`, [SIZE_GROUP, STYLE_GROUP, SOUND_GROUP])
  if (error) {
    if (!missingColumn(error, ANCHOR_NAMES)) logSupabaseError('loadAnchors', error)
    return []
  }
  return data || []
}

// An anchor was opened and closed: read now. Nothing is written when it was
// already read today, whether the caller knows (readAt) or not: the update
// only touches a row last read before today began on this clock.
export async function markAnchorRead(userId, id, { readAt } = {}) {
  const now = new Date()
  // (a row still waiting to be sent has nothing on the server to mark yet)
  if (isReadToday({ anchor_read_at: readAt }, localDateKey(now)) || outbox.has(id)) return { error: null, readAt, changed: false }
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString()
  const at = now.toISOString()
  const { data, error } = await supabase
    .from('journal')
    .update({ anchor_read_at: at })
    .eq('id', id)
    .eq('user_id', userId)
    .or(`anchor_read_at.is.null,anchor_read_at.lt."${dayStart}"`)
    .select('id')
  if (error) { logSupabaseError('markAnchorRead', error); return { error, readAt, changed: false } }
  const changed = (data || []).length > 0
  return { error: null, readAt: changed ? at : readAt, changed }
}

// Tag a journal row an anchor or take the tag off. Only anchor changes:
// anchor_read_at is left as it is either way.
export async function setJournalAnchor(userId, id, on) {
  const waits = stillWaiting(id)
  if (waits) return { error: waits }
  const { error } = await supabase.from('journal').update({ anchor: !!on }).eq('id', id).eq('user_id', userId)
  if (error) logSupabaseError('setJournalAnchor', error)
  return { error }
}

export async function updateJournalEntryText(id, text) {
  const waits = stillWaiting(id)
  if (waits) return { error: waits }
  const { error } = await supabase.from('journal').update({ entry: text }).eq('id', id)
  if (error) logSupabaseError('updateJournalEntryText', error)
  return { error }
}

// An entry edited in place: its text and its tags in one write, so a save can't
// land half-way. Same rules as above: undefined leaves a field alone, null
// clears it. Never touches the day's mood check-ins.
export async function updateJournalEntry(id, { text, needId, customLabel, moodBand, moodFeeling }) {
  const updates = {}
  if (text !== undefined)        updates.entry        = text
  if (needId !== undefined)      updates.need_id      = needId
  if (customLabel !== undefined) updates.custom       = customLabel
  if (moodBand !== undefined)    updates.mood_band    = moodBand
  if (moodFeeling !== undefined) updates.mood_feeling = moodFeeling
  if (!Object.keys(updates).length) return { error: null }
  const { error } = await supabase.from('journal').update(updates).eq('id', id)
  if (error) logSupabaseError('updateJournalEntry', error)
  return { error }
}

// ── Custom tags ─────────────────────────────────────────────────────────────

export async function loadCustomTags(userId) {
  const { data } = await supabase
    .from('custom_tags')
    .select('id, label, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: true })
  return data || []
}

export async function createCustomTag(userId, label) {
  const { data, error } = await supabase
    .from('custom_tags')
    .insert({ user_id: userId, label })
    .select('id, label, created_at')
    .single()
  if (error) logSupabaseError('createCustomTag', error)
  return { data, error }
}

// The person's own tag from what they typed (phase 23: the capture and the
// editor): cleaned as ManageTags cleans it (cleanTagLabel) and at most
// OWN_TAG_MAX long. A label they already have is that one, never a second
// row; one made meanwhile elsewhere (the table's unique label, 23505) is
// taken as theirs too. -> { tag: { id?, label }, error }; tag null when
// nothing was typed.
export async function addOwnTag(userId, raw, existing = []) {
  const label = cleanTagLabel(raw, OWN_TAG_MAX)
  if (!label) return { tag: null, error: null }
  const have = existing.find(t => t.label === label)
  if (have) return { tag: have, error: null }
  const { data, error } = await createCustomTag(userId, label)
  if (error?.code === '23505') return { tag: { label }, error: null }
  if (error) return { tag: null, error }
  return { tag: data, error: null }
}

export async function deleteCustomTag(id) {
  const { error } = await supabase
    .from('custom_tags')
    .delete()
    .eq('id', id)
  if (error) logSupabaseError('deleteCustomTag', error)
  return { error }
}

export async function loadCustomTagUsageCounts(userId) {
  const { data } = await supabase
    .from('journal')
    .select('custom')
    .eq('user_id', userId)
    .not('custom', 'is', null)
  const counts = {}
  for (const row of data || []) {
    if (row.custom) counts[row.custom] = (counts[row.custom] || 0) + 1
  }
  return counts
}

// audioPath: a sound's stored clip, removed too (best effort: the row is
// what matters, and a file left behind is only the person's own)
export async function deleteJournalEntry(id, imageUrl, audioPath) {
  // the deleted row comes back with source_note_id: a row copied from the old
  // notes shares its photo file with the note older builds still show
  const waits = stillWaiting(id)
  if (waits) return { error: waits }
  const { data, error } = await supabase
    .from('journal')
    .delete()
    .eq('id', id)
    .select('source_note_id')
  if (error) { logSupabaseError('deleteJournalEntry', error); return { error } }
  // the photo goes only when the row is known to be gone and was not such a copy
  const gone = Array.isArray(data) ? data : []
  if (gone.length > 0 && !gone.some(r => r.source_note_id)) removeStorageImage(imageUrl)
  if (audioPath) {
    try {
      const r = supabase.storage.from(AUDIO_BUCKET).remove([audioPath])
      r?.catch?.(() => {})
    } catch { /* best effort */ }
  }
  return { error: null }
}

// ── Bloom Scroll: sound (phase 14) ─────────────────────────────────────────
// A clip is the app's own WAV (lib/audio.js), kept in the private
// journal-audio bucket at {user_id}/{uuid}.wav (migration 20261220000002).
// The row stores the PATH; the app signs it for a few minutes to play.
export const AUDIO_BUCKET = 'journal-audio'
const AUDIO_TTL_S = 600
const audioCache = new Map() // path -> { url, exp }

const uuid = () => (globalThis.crypto?.randomUUID
  ? globalThis.crypto.randomUUID()
  : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`)

export async function uploadSound(userId, blob) {
  if (!userId || !blob) return { path: null, error: new Error('nothing to keep') }
  const path = `${userId}/${uuid()}.wav`
  const { error } = await supabase.storage.from(AUDIO_BUCKET).upload(path, blob, { contentType: 'audio/wav', upsert: false })
  if (error) { logSupabaseError('uploadSound', error); return { path: null, error } }
  return { path, error: null }
}

// A short-lived URL for a stored clip (cached until a minute before it ends),
// or null.
export async function signedSoundUrl(path) {
  if (!path) return null
  const hit = audioCache.get(path)
  if (hit && hit.exp > Date.now()) return hit.url
  const { data, error } = await supabase.storage.from(AUDIO_BUCKET).createSignedUrl(path, AUDIO_TTL_S)
  if (error || !data?.signedUrl) { logSupabaseError('signedSoundUrl', error); return null }
  audioCache.set(path, { url: data.signedUrl, exp: Date.now() + (AUDIO_TTL_S - 60) * 1000 })
  return data.signedUrl
}
// the signed URL if one is ready now (a tap plays it at once)
export function cachedSoundUrl(path) {
  const hit = path && audioCache.get(path)
  return hit && hit.exp > Date.now() ? hit.url : null
}

// Legacy single-blob helpers — kept for Log/Data screens that haven't migrated yet
export async function loadJournalEntry(userId, dateKey) {
  const entries = await loadJournalEntries(userId, dateKey)
  return entries.map(e => e.entry || '').filter(Boolean).join('\n\n')
}

export async function saveJournalEntry(userId, dateKey, entry) {
  return addJournalEntry(userId, dateKey, { entry, slot: null, needId: null, state: null })
}

// The note_deck table (notes to self, before anchors) is no longer read or
// written by the app. Its rows stay where they are for older builds, and
// deleteAccount still removes a person's rows with the rest of their data.

// A stored photo (journal or the old notes), removed best effort.
function removeStorageImage(imageUrl) {
  if (!imageUrl) return
  const marker = SIGN_MARKERS.find(m => imageUrl.includes(m))
  if (marker) supabase.storage.from('note-images').remove([decodeURIComponent(imageUrl.split(marker)[1].split('?')[0])])
}

const IMAGE_EXT_BY_TYPE = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
  'image/gif': 'gif', 'image/heic': 'heic',
}
const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic'])
const MAX_IMAGE_BYTES = 5 * 1024 * 1024

export async function uploadNoteImage(userId, original) {
  // Redrawn on the device first (longest side 2000px), which also drops the
  // photo's EXIF and location. Then only real images, and not enormous ones:
  // the 5 MB cap stays as the safety net. The bucket enforces the same limits.
  const file = await shrinkImage(original)
  const nameExt = (file.name?.split('.').pop() || '').toLowerCase()
  const ext = IMAGE_EXT_BY_TYPE[file.type] || (IMAGE_EXTS.has(nameExt) ? nameExt : null)
  if (!ext) return { url: null, error: new Error('That file type is not supported. Use a JPG, PNG, WebP, GIF or HEIC photo.') }
  if (file.size > MAX_IMAGE_BYTES) return { url: null, error: new Error('That photo is larger than 5 MB.') }
  const path = `${userId}/${Date.now()}.${ext}`
  const { error } = await supabase.storage.from('note-images').upload(path, file)
  if (error) { logSupabaseError('uploadNoteImage', error); return { url: null, error } }
  // Stored in the same public-URL shape as before so existing rows keep working.
  // The bucket is private, so every display goes through signedNoteImageUrl().
  const { data } = supabase.storage.from('note-images').getPublicUrl(path)
  // the stored picture's own size, so the scroll can keep its proportions
  const size = await imageSize(file)
  return { url: data.publicUrl, error: null, width: size?.width || null, height: size?.height || null }
}

// Turn a stored note-image URL into a short-lived signed URL the browser can load.
// Anything that is not one of our storage URLs (a blob: preview, say) passes through.
const SIGN_MARKERS = ['/storage/v1/object/public/note-images/', '/storage/v1/object/sign/note-images/']
const SIGN_TTL_S = 3600
const signedCache = new Map() // path -> { url, exp }

export async function signedNoteImageUrl(src) {
  if (!src) return src
  let path = null
  for (const m of SIGN_MARKERS) {
    const i = src.indexOf(m)
    if (i !== -1) { path = decodeURIComponent(src.slice(i + m.length).split('?')[0]); break }
  }
  if (!path) return src
  const hit = signedCache.get(path)
  if (hit && hit.exp > Date.now()) return hit.url
  const { data, error } = await supabase.storage.from('note-images').createSignedUrl(path, SIGN_TTL_S)
  if (error || !data?.signedUrl) { logSupabaseError('signedNoteImageUrl', error); return src }
  signedCache.set(path, { url: data.signedUrl, exp: Date.now() + (SIGN_TTL_S - 300) * 1000 })
  return data.signedUrl
}

export async function loadUserCreatedAt(userId) {
  const { data } = await supabase
    .from('users')
    .select('created_at')
    .eq('id', userId)
    .single()
  return data?.created_at || null
}

export async function loadPracticeCompletionStats(userId) {
  const now = new Date()
  const monthStartKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`

  const { data } = await supabase
    .from('checkins')
    .select('need_id, practice_text, date_key')
    .eq('user_id', userId)
  if (!data) return []

  const map = new Map()
  for (const row of data) {
    if (!row.practice_text) continue
    const key = `${row.need_id}|${row.practice_text}`
    if (!map.has(key)) map.set(key, { need_id: row.need_id, practice_text: row.practice_text, total: 0, month: 0 })
    const entry = map.get(key)
    entry.total++
    if (row.date_key >= monthStartKey) entry.month++
  }
  return [...map.values()].sort((a, b) => b.total - a.total)
}

export async function loadDebriefs(userId) {
  const { data } = await supabase
    .from('debriefs')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
  return data || []
}

export async function saveDebrief(userId, { dateKey, nature, environment, entry, stepsCompleted, type = 'anxiety' }) {
  const { data, error } = await supabase
    .from('debriefs')
    .insert({
      user_id: userId,
      date_key: dateKey,
      nature,
      environment,
      entry,
      steps_completed: stepsCompleted,
      type,
    })
    .select()
    .single()
  if (error) logSupabaseError('saveDebrief', error)
  return { data, error }
}

export async function loadDebriefTypes(userId) {
  const { data } = await supabase
    .from('debrief_types')
    .select('*')
    .eq('user_id', userId)
    .order('sort_order', { ascending: true })
  const result = { nature: [], environment: [], peak: [] }
  for (const row of (data || [])) {
    if (result[row.category]) result[row.category].push(row)
  }
  return result
}

export async function saveDebriefType(userId, { category, name, color }) {
  const { data, error } = await supabase
    .from('debrief_types')
    .upsert({ user_id: userId, category, name, color }, { onConflict: 'user_id,category,name' })
    .select()
  if (error) logSupabaseError('saveDebriefType', error)
  return { data, error }
}

export async function deleteDebriefType(userId, { category, name }) {
  const { error } = await supabase
    .from('debrief_types')
    .delete()
    .eq('user_id', userId)
    .eq('category', category)
    .eq('name', name)
  if (error) logSupabaseError('deleteDebriefType', error)
  return { error }
}

// `overrides` swaps a need's starter practices; `notes` (an array of strings)
// swaps the starter anchors. At most five go in, a day's review.
export async function seedStarterContent(userId, canvasObj, overrides = {}, notes = null) {
  async function doSeed() {
    // Practices: idempotency guard is separate from notes guard
    const { data: existingPractices } = await supabase
      .from('practices').select('id').eq('user_id', userId).limit(1)

    let practices = null
    let practicesDB = null

    if (!existingPractices || existingPractices.length === 0) {
      const canvasNeedIds = Object.keys(canvasObj || {})
      const practicesJsonb = {}
      const practicesRows = []
      for (const needId of canvasNeedIds) {
        const labels = needId in overrides
          ? overrides[needId]
          : STARTER_PRACTICES[needId]
        if (!labels || labels.length === 0) continue
        // An override entry is a plain label or { label, kind, config } (a
        // practice picked in onboarding); a bare label is a plain check.
        const entries = labels.map(l => (typeof l === 'string' ? { label: l } : l))
        practicesJsonb[needId] = entries.map(e => e.label)
        for (const e of entries) {
          // Every row carries kind and config. supabase-js fills a field a row
          // leaves out with null, and both columns are NOT NULL, so one picked
          // practice next to plain starters used to fail the whole batch (and
          // the notes after it), leaving a new account empty.
          const kind = e.kind || 'check'
          practicesRows.push({ user_id: userId, label: e.label, need_id: needId, kind, config: e.kind ? sanitizeConfig(kind, e.config) : {} })
        }
      }
      if (practicesRows.length > 0) {
        const { data: inserted, error: pErr } = await supabase
          .from('practices')
          .insert(practicesRows)
          .select(PRACTICE_COLS)
        if (pErr) {
          // Log it and carry on: the notes below are independent of this batch.
          logSupabaseError('seedStarterContent:practices', pErr)
        } else {
          const { error: uErr } = await supabase
            .from('users').update({ practices: practicesJsonb }).eq('id', userId)
          if (uErr) logSupabaseError('seedStarterContent:users.practices', uErr)
          practices = practicesJsonb
          practicesDB = inserted || []
        }
      }
    }

    // Anchors: the notes chosen in onboarding (or the starter ones) kept as
    // quote blooms tagged an anchor, through the same insert a bloom takes.
    // Only into an empty journal, so a second run adds nothing. Until the
    // anchors migration is applied they save as plain quote blooms.
    let anchors = []
    const { data: existingEntries, error: eErr } = await supabase
      .from('journal').select('id').eq('user_id', userId).limit(1)
    // (nor when some are already waiting to be sent from this phone)
    const waitingHere = outbox.waiting(userId).some(o => o.kind === 'journal.add')
    if (!eErr && !waitingHere && (!existingEntries || existingEntries.length === 0)) {
      const chosen = (notes || []).map(t => (t || '').trim()).filter(Boolean).slice(0, ANCHOR_DAILY_MAX)
      const texts = chosen.length > 0 ? chosen : STARTER_NOTES
      const dateKey = todayKey()
      const saved = await Promise.all(texts.map(entry => addCapture(userId, dateKey, null, { kind: 'quote', entry, anchor: true })))
      anchors = saved.map(r => r.data).filter(Boolean)
      for (const entry of anchors) {
        window.dispatchEvent(new CustomEvent('maslow:entry-added', { detail: { entry, dateKey } }))
      }
    }

    return { practices, practicesDB, anchors }
  }

  try {
    return await Promise.race([
      doSeed(),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('seedStarterContent: timed out after 5s')), 5000)
      ),
    ])
  } catch (err) {
    logSupabaseError('seedStarterContent', err)
    return null
  }
}

export async function deleteAccount() {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session?.access_token) return { error: 'Not authenticated' }

  const res = await fetch(
    `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/delete-account`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        'Content-Type': 'application/json',
      },
    }
  )
  const body = await res.json().catch(() => ({}))
  if (!res.ok) return { error: body.error || 'Deletion failed' }
  return { error: null }
}

export async function wipeLocalData() {
  // Clear localStorage entirely (maslow_state + all sb-* auth keys, and what
  // was waiting to be sent: the account it was for is gone)
  outbox.use(null)
  try { localStorage.clear() } catch {}

  // Clear all IndexedDB databases
  try {
    const dbs = await indexedDB.databases().catch(() => [])
    await Promise.all(dbs.map(d => new Promise(res => {
      const req = indexedDB.deleteDatabase(d.name)
      req.onsuccess = res
      req.onerror = res
    })))
  } catch {}

  await cancelAllNotifications()
}

// Cancel every scheduled local notification (native only). Reminders carry the
// person's own practice names, so they must not outlive their session.
export async function cancelAllNotifications() {
  try {
    const { Capacitor } = await import('@capacitor/core')
    if (Capacitor.isNativePlatform()) {
      const { LocalNotifications } = await import('@capacitor/local-notifications')
      const pending = await LocalNotifications.getPending()
      if (pending.notifications?.length) {
        await LocalNotifications.cancel({ notifications: pending.notifications })
      }
    }
  } catch {}
}

// The only keys sign-out leaves on this device: flags about the device itself
// that say nothing about a person. Everything else is removed, so a key added
// later is cleared by default. (This was once a list of keys to remove, and the
// bloom_* drafts were never added to it: the next person to sign in on the
// phone saw the last person's words.) If you are unsure whether a key is
// personal, leave it off this list.
export const SIGN_OUT_KEEP_KEYS = [
  'notifPrimedOnDevice', // the notification explainer has been shown on this phone
]
// supabase-js owns its session keys and signOut removes them itself; touching
// them here could cut across a sign-out that is still in flight.
const AUTH_KEY_PREFIX = 'sb-'

function clearStorageArea(area, keep = []) {
  try {
    const s = area()
    if (!s) return
    for (const k of Object.keys(s)) {
      if (SIGN_OUT_KEEP_KEYS.includes(k) || k.startsWith(AUTH_KEY_PREFIX) || keep.includes(k)) continue
      s.removeItem(k)
    }
  } catch { /* storage unavailable: nothing was kept there either */ }
}

// keepOutboxOf: the one person whose unsent things stay on the device
// (phase 45: a session that ended by itself), and with them the words of
// theirs the server refused, which were set aside for them to take (phase
// 45c). Both are stored under their id, so nobody else ever sees or sends
// them.
function clearStorage({ keepOutboxOf = null } = {}) {
  clearStorageArea(() => globalThis.localStorage, keepOutboxOf ? [outboxKey(keepOutboxOf), asideKey(keepOutboxOf), keptThornsKey(keepOutboxOf)] : [])
  clearStorageArea(() => globalThis.sessionStorage)
}

// Everything on this device that belongs to the signed-in person, short of the
// auth session itself (which signOut removes): cached state, every draft
// (theirs by key or not), today's progress, what was waiting to be sent, and
// their scheduled reminders.
export async function clearLocalSession(options) {
  clearStorage(options)
  await cancelAllNotifications()
}

// How many things this person has made that have not been sent yet: asked
// before signing out, which loses them. Words the server refused and that
// were set aside on the phone are counted too: they are nowhere else.
// So are thorns the server refused (phase 52), kept where the thorn is.
export const unsentCount = () => outbox.count() + (outbox.user() ? readSetAside(outbox.user()).length + keptThornsCount(outbox.user()) : 0)

// true while a sign-out the person asked for is under way: the SIGNED_OUT it
// causes then clears everything, their unsent things included.
let signOutAsked = false

// Sign out so that it works with no connection too. A normal sign-out has to reach
// the server; when it cannot, the session would stay on the phone, so drop it locally.
export async function signOutEverywhere() {
  signOutAsked = true
  try {
    const { error } = await supabase.auth.signOut()
    if (error) await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
    outbox.use(null)
    await clearLocalSession()
  } finally {
    signOutAsked = false
  }
}
