import { useState, useEffect, useMemo } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { allNeeds, MODES, MODE_ORDER, TIME_RE } from '../lib/constants'
import { createDataStats, formatLastDone } from '../lib/dataStats'
import { isNative, checkNotifPermission, requestNotifPermission, scheduleReminders } from '../lib/native'
import { TYPES, TYPED_STARTERS, poolTag, itemReminderCount } from '../lib/practiceTypes'
import PracticeIcon from '../components/PracticeIcon'
import PracticeSheet from '../components/PracticeSheet'
import PanelBack from '../components/PanelBack'
import Switch from '../components/Switch'
import { ANCHOR_PRACTICE_STARTER } from '../lib/anchors'
import styles from './Practices.module.css'

const MAX = 10

const STARTERS = {
  movement:    ['walk', 'stretch', 'run', 'lift'],
  nutrition:   ['cook a meal', 'full water bottle', 'greens'],
  rest:        ['7 hours', 'nap', 'screens off by 10'],
  reflection:  ['journal', 'morning minutes', 'read', ANCHOR_PRACTICE_STARTER],
  community:   ['thoughtful text', 'call a friend', 'family dinner'],
  beauty:      ['time in nature', 'music', 'make something'],
  play:        ['game night', 'no-screen play', 'something silly'],
  information: ['learn one thing', 'read the news once'],
  intimacy:    ['check in with your person', 'undistracted time together'],
  touch:       ['hug someone', 'physical affection'],
  thrill:      ['something thrilling', 'cold plunge'],
  money:       ['review budget', 'no-spend day'],
  dwelling:    ['tidy one surface', '10-minute reset'],
}
const OB_FLAG = 'onboardingPracticesDone'

export default function Practices({ state, addPractice, updatePractice, archivePractice, setPracticeReminder, stampReminderOffered, incrementOffersDeclined, completeOnboarding, updateRemindersEnabled, onClose, onNeeds, backTo, addFor, onAddForUsed }) {
  const navigate = useNavigate()
  const location = useLocation()
  const [editMode, setEditMode] = useState(false)
  const [obDone, setObDone] = useState(() => !!localStorage.getItem(OB_FLAG))
  // the type builder: null when closed, else what to open it with. The needs
  // page can send someone here to add a practice to a need they just made
  // (phase 41): the sheet is open, with that need picked. Once: the request
  // is cleared so coming back to this page does not open it again.
  const wanted = addFor || location.state?.addFor || null
  const [sheet, setSheet] = useState(() => (wanted && state.canvas?.[wanted] ? { needId: wanted } : null))
  useEffect(() => {
    if (!wanted) return
    onAddForUsed?.()
    if (location.state?.addFor) {
      const rest = { ...location.state }
      delete rest.addFor
      navigate(location.pathname, { replace: true, state: rest })
    }
  }, [])

  // Reminder state — native only
  const [notifPermission, setNotifPermission] = useState('prompt')
  const [pickerOpenFor, setPickerOpenFor] = useState(null)
  const [draftTimes, setDraftTimes] = useState({})
  const [permissionErrors, setPermissionErrors] = useState(new Set())

  const native = isNative()

  useEffect(() => {
    if (!native) return
    checkNotifPermission().then(setNotifPermission)
  }, [native])

  const useDB = Array.isArray(state.practicesDB) && state.practicesDB.length > 0
  const stats = createDataStats({ canvas: state.canvas, checkins: state.checkins, moods: state.moods, practices: state.practices, practicesDB: state.practicesDB })
  const lastDoneByKey = new Map(stats.getPracticeStats().map(p => [p.practice?.id || `${p.need.id}_${p.text}`, p.daysSinceLast]))

  // an archived practice's reminder is not one of the three
  const activeReminderCount = (state.practicesDB || []).filter(p => p.reminder_on && !p.archived_at).length

  // Count checkins per practice_id (from the last 30 days in state)
  const checkinCounts = useMemo(() => {
    const counts = {}
    for (const entries of Object.values(state.checkins || {})) {
      for (const entry of (entries || [])) {
        if (entry.practice_id) counts[entry.practice_id] = (counts[entry.practice_id] || 0) + 1
      }
    }
    return counts
  }, [state.checkins])

  // Brake checked here, before rendering — if declined >= 2, offerPracticeId is null and nothing renders
  const offerPracticeId = useMemo(() => {
    if (!native) return null
    if (notifPermission === 'denied') return null
    if ((state.reminderOffersDeclined ?? 0) >= 2) return null
    if (activeReminderCount >= 3) return null
    const candidates = (state.practicesDB || [])
      .filter(p =>
        !p.archived_at &&
        !p.reminder_on &&
        !p.reminder_offered_at &&
        (checkinCounts[p.id] || 0) >= 3
      )
      .sort((a, b) => (checkinCounts[b.id] || 0) - (checkinCounts[a.id] || 0))
    return candidates[0]?.id ?? null
  }, [native, notifPermission, state.reminderOffersDeclined, state.practicesDB, activeReminderCount, checkinCounts])

  const totalPractices = useDB
    ? state.practicesDB.filter(p => !p.archived_at).length
    : Object.values(state.practices || {}).flat().length
  // onboarding itself happens in its own flow; this only covers someone who somehow lands here mid-setup
  const showOnboardingCta = !obDone && !state.onboarded

  function doSchedule(overridePracticesDB) {
    scheduleReminders({
      remindersEnabled: state.remindersEnabled,
      moodReminders: state.moodReminders,
      practicesDB: overridePracticesDB ?? state.practicesDB,
      practiceStats: stats.getPracticeStats(),
      notifTypes: state.notifTypes,
    })
  }

  function getTakenTimes(excludeId) {
    const taken = []
    const mr = state.moodReminders || {}
    for (const [slot, data] of Object.entries(mr)) {
      if (data?.on && TIME_RE.test(data?.time)) taken.push({ time: data.time, label: `${slot} mood` })
    }
    for (const p of (state.practicesDB || [])) {
      if (p.id !== excludeId && p.reminder_on && !p.archived_at && TIME_RE.test(p.reminder_time)) {
        taken.push({ time: p.reminder_time, label: p.label })
      }
    }
    return taken.sort((a, b) => a.time.localeCompare(b.time))
  }

  async function handleToggleReminder(practice) {
    if (practice.reminder_on) {
      const newDB = (state.practicesDB || []).map(p =>
        p.id === practice.id ? { ...p, reminder_on: false } : p
      )
      try {
        await setPracticeReminder(practice.id, { on: false })
        doSchedule(newDB)
      } catch (e) { console.warn('[Practices] toggle off failed', e) }
      return
    }

    if (activeReminderCount >= 3) return

    let perm = notifPermission
    if (perm === 'prompt') {
      perm = await requestNotifPermission()
      setNotifPermission(perm)
    }
    if (perm !== 'granted') {
      setPermissionErrors(prev => new Set([...prev, practice.id]))
      return
    }
    setPermissionErrors(prev => { const n = new Set(prev); n.delete(practice.id); return n })

    const time = TIME_RE.test(practice.reminder_time) ? practice.reminder_time : '08:00'
    const newDB = (state.practicesDB || []).map(p =>
      p.id === practice.id ? { ...p, reminder_on: true, reminder_time: time } : p
    )
    try {
      await setPracticeReminder(practice.id, { on: true, time })
      doSchedule(newDB)
      setPickerOpenFor(practice.id)
    } catch (e) { console.warn('[Practices] toggle on failed', e) }
  }

  async function handleCommitTime(practiceId) {
    const draft = draftTimes[practiceId]
    setDraftTimes(prev => { const n = { ...prev }; delete n[practiceId]; return n })
    if (draft === undefined) return
    const practice = (state.practicesDB || []).find(p => p.id === practiceId)
    if (!practice) return
    const persisted = practice.reminder_time || ''
    if (TIME_RE.test(draft) && draft !== persisted) {
      const newDB = (state.practicesDB || []).map(p =>
        p.id === practiceId ? { ...p, reminder_time: draft } : p
      )
      try {
        await setPracticeReminder(practiceId, { on: true, time: draft })
        doSchedule(newDB)
      } catch (e) { console.warn('[Practices] time commit failed', e) }
    }
  }

  async function handleAcceptOffer(practice) {
    let perm = notifPermission
    if (perm === 'prompt') {
      perm = await requestNotifPermission()
      setNotifPermission(perm)
    }
    stampReminderOffered(practice.id)
    if (perm !== 'granted') {
      setPermissionErrors(prev => new Set([...prev, practice.id]))
      return
    }
    const time = TIME_RE.test(practice.reminder_time) ? practice.reminder_time : '08:00'
    const newDB = (state.practicesDB || []).map(p =>
      p.id === practice.id ? { ...p, reminder_on: true, reminder_time: time } : p
    )
    try {
      await setPracticeReminder(practice.id, { on: true, time })
      doSchedule(newDB)
      setPickerOpenFor(practice.id)
    } catch (e) { console.warn('[Practices] accept offer failed', e) }
  }

  function handleDeclineOffer(practice) {
    stampReminderOffered(practice.id)
    incrementOffersDeclined()
  }

  const sheetNeeds = allNeeds().filter(n => state.canvas[n.id])
  const fullNeeds = sheetNeeds.filter(n => {
    const count = useDB
      ? state.practicesDB.filter(p => p.need_id === n.id && !p.archived_at).length
      : (state.practices[n.id] || []).length
    return count >= MAX
  }).map(n => n.id)

  function handleSheetSave({ needId, label, kind, config }) {
    if (sheet?.practice?.id) updatePractice(sheet.practice.id, { label, kind, config })
    else addPractice(needId, label, { kind, config })
    setSheet(null)
  }

  function handleToggleEdit() {
    setEditMode(e => !e)
  }

  function handleOnboardingDone() {
    localStorage.setItem(OB_FLAG, '1')
    setObDone(true)
    if (!state.onboarded && completeOnboarding) completeOnboarding()
    navigate('/today')
  }

  return (
    <div className={styles.screen}>
      <div className={styles.header}>
        <div className={styles.eyebrowRow}>
          {backTo
            ? <PanelBack label={backTo} onClick={onClose} />
            : <button type="button" className={styles.needsLink} onClick={() => (onNeeds ? onNeeds() : navigate('/canvas', { state: location.state }))}>← needs</button>}
          {backTo && <button type="button" className={styles.needsLink} onClick={onNeeds}>needs →</button>}
          {!backTo && <button
            type="button"
            className={styles.closeBtn}
            onClick={() => (onClose ? onClose() : navigate(location.state?.returnTo || '/today', location.state?.fromProfile ? { state: { openProfile: true } } : undefined))}
            aria-label="close practices"
          >✕</button>}
        </div>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>practices</h1>
          <button type="button" className={styles.editBtn} aria-pressed={editMode} onClick={handleToggleEdit}>
            {editMode ? 'done' : 'edit'}
          </button>
        </div>
        <p className={styles.sub} data-counts>
          {totalPractices} {totalPractices === 1 ? 'practice' : 'practices'} · {sheetNeeds.length} {sheetNeeds.length === 1 ? 'need' : 'needs'}
        </p>
      </div>

      <section className={styles.addSection} aria-labelledby="add-practice-head">
        <h2 id="add-practice-head" className={styles.sectionHead}>add a new practice</h2>
        <div className={styles.typeGrid}>
          {TYPES.map(t => (
            <button type="button" key={t.id} className={styles.typeTile} onClick={() => setSheet({ kind: t.id })}>
              <span className={styles.glyph}><PracticeIcon kind={t.id} size={16} flat color="var(--bloom-ink)" /></span>
              <span className={styles.typeLabel}>{t.label}</span>
            </button>
          ))}
        </div>
      </section>

      <h2 className={`${styles.sectionHead} ${styles.editHead}`}>edit your practices</h2>

      <div className={`${styles.list} ${showOnboardingCta ? styles.listWithCta : ''}`}>
        {MODE_ORDER.map(mode => {
          const modeNeeds = allNeeds().filter(n => state.canvas[n.id] === mode)
          if (!modeNeeds.length) return null
          const modeColor = MODES[mode]?.color
          return modeNeeds.map(n => {
            const pool = useDB
              ? state.practicesDB.filter(p => p.need_id === n.id && !p.archived_at)
              : (state.practices[n.id] || []).map(label => ({ id: null, label }))
            const atMax = pool.length >= MAX
            return (
              <div key={n.id} className={styles.needGroup} data-need-group={n.id}>
                <div className={styles.needHeader}>
                  <span className={styles.needPip} style={{ background: modeColor }} aria-hidden="true" />
                  <h3 className={styles.needName}>{n.name}</h3>
                  <span className={styles.needTag}>{pool.length}/{MAX}</span>
                </div>

                <div className={styles.pool}>
                  {pool.length === 0 && (
                    (STARTERS[n.id] || []).length > 0 || (TYPED_STARTERS[n.id] || []).length > 0 ? (
                      <div className={styles.starterWrap}>
                        <div className={styles.starterLabel}>starters — tap to start</div>
                        <div className={styles.starterChips}>
                          {(STARTERS[n.id] || []).map(t => (
                            <button key={t} className={styles.starterChip} onClick={() => setSheet({ needId: n.id, name: t })}>+ {t}</button>
                          ))}
                          {(TYPED_STARTERS[n.id] || []).map(t => (
                            <button
                              key={t.label}
                              className={styles.starterChip}
                              onClick={() => setSheet({ kind: t.kind, needId: n.id, name: t.label, config: t.config })}
                            >+ {t.label}<span className={styles.starterTag}>{t.kind}</span></button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className={styles.empty}>no practices yet.</div>
                    )
                  )}
                  {pool.map(p => {
                    const takenTimes = native && !editMode && pickerOpenFor === p.id
                      ? getTakenTimes(p.id)
                      : []
                    const isAtCap = native && activeReminderCount >= 3 && !p.reminder_on
                    const hasPermError = native && permissionErrors.has(p.id)
                    return (
                      <div key={p.id || p.label} className={styles.poolItem}>
                        <>
                            {editMode && p.id ? (
                              <button
                                type="button"
                                className={`${styles.poolRow} ${styles.poolRowBtn}`}
                                aria-haspopup="dialog"
                                aria-label={`edit ${p.label}`}
                                onClick={() => setSheet({ kind: p.kind || 'check', needId: n.id, name: p.label, config: p.config, editing: true, practice: p })}
                              >
                                <span className={styles.glyph}><PracticeIcon kind={p.kind || 'check'} size={14} flat color="var(--bloom-ink)" /></span>
                                <span className={styles.poolText}>
                                  {p.label}
                                  {poolTag(p) && <span className={styles.poolTag}>{poolTag(p)}</span>}
                                </span>
                                <span className={styles.chev} aria-hidden="true">→</span>
                              </button>
                            ) : (
                            <div className={styles.poolRow}>
                              <span className={styles.glyph}><PracticeIcon kind={p.kind || 'check'} size={14} flat color="var(--bloom-ink)" /></span>
                              <span className={styles.poolText}>
                                {p.label}
                                {poolTag(p) && <span className={styles.poolTag}>{poolTag(p)}</span>}
                              </span>

                              {editMode ? null : native ? (
                                /* ── Reminder affordance (native only) ── */
                                <div className={styles.reminderControl}>
                                  {hasPermError ? (
                                    <span className={styles.reminderError}>enable in ios settings</span>
                                  ) : p.reminder_on ? (
                                    <>
                                      <input
                                        type="time"
                                        className={styles.reminderTimeInput}
                                        value={pickerOpenFor === p.id && draftTimes[p.id] !== undefined
                                          ? draftTimes[p.id]
                                          : (p.reminder_time || '08:00')}
                                        onFocus={() => setPickerOpenFor(p.id)}
                                        onChange={e => setDraftTimes(prev => ({ ...prev, [p.id]: e.target.value }))}
                                        onBlur={() => { handleCommitTime(p.id); setPickerOpenFor(null) }}
                                        onClick={e => e.stopPropagation()}
                                      />
                                      <Switch on label="turn off reminder" onClick={() => handleToggleReminder(p)} />
                                    </>
                                  ) : isAtCap ? (
                                    <span className={styles.reminderCapped}>3 reminders is the maximum</span>
                                  ) : p.id === offerPracticeId ? null : (
                                    <button
                                      className={styles.reminderOffBtn}
                                      onClick={() => handleToggleReminder(p)}
                                    >remind me</button>
                                  )}
                                </div>

                              ) : (
                                <span className={styles.lastDone}>{formatLastDone(lastDoneByKey.get(p.id || `${n.id}_${p.label}`))}</span>
                              )}
                            </div>
                            )}

                            {/* Taken times — shown while this practice's picker is focused */}
                            {takenTimes.length > 0 && (
                              <div className={styles.reminderTaken}>
                                <span className={styles.reminderTakenHead}>taken ·</span>
                                {takenTimes.map(t => (
                                  <span key={t.time + t.label} className={styles.reminderTakenItem}>
                                    {t.time} {t.label}
                                  </span>
                                ))}
                              </div>
                            )}

                            {/* Once-only reminder offer — appears below the row */}
                            {!editMode && p.id === offerPracticeId && (
                              <div className={styles.offerRow}>
                                <span className={styles.offerCopy}>remind me about this?</span>
                                <button className={styles.offerSetTime} onClick={() => handleAcceptOffer(p)}>set a time</button>
                                <button className={styles.offerNotNow} onClick={() => handleDeclineOffer(p)}>not now</button>
                              </div>
                            )}
                          </>
                      </div>
                    )
                  })}
                </div>

                {atMax ? (
                  <div className={styles.maxNote}>max {MAX} practices reached.</div>
                ) : (
                  <button className={styles.addToggle} onClick={() => setSheet({ needId: n.id })}>+ add practice</button>
                )}
              </div>
            )
          })
        })}
      </div>

      {sheet && (
        <PracticeSheet
          needs={sheetNeeds}
          fullNeeds={fullNeeds}
          initial={sheet}
          onSave={handleSheetSave}
          onArchive={sheet.practice?.id ? () => { archivePractice(sheet.practice.id); setSheet(null) } : undefined}
          onClose={() => setSheet(null)}
          itemRemindersElsewhere={itemReminderCount(state.practicesDB, sheet.practice?.id)}
          remindersEnabled={state.remindersEnabled}
          onRemindersOn={updateRemindersEnabled}
        />
      )}

      {showOnboardingCta && (
        <div className={styles.obFooter}>
          <button className={styles.obBtn} onClick={handleOnboardingDone}>
            {totalPractices === 0 ? "i'm done adding practices →" : 'start my day →'}
          </button>
        </div>
      )}
    </div>
  )
}
