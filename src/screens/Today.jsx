import { useState, useEffect, useLayoutEffect, useRef, cloneElement } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { allNeeds, needName, MODES, MODE_ORDER, MODE_MAX_BUBBLES, MODE_WEIGHTS, JOURNAL_TRUNCATE } from '../lib/constants'
import { currentSlot, precedingSlots, slotAt, SLOTS, SLOT_NOUN, SLOT_GREETING } from '../lib/slots'
import { todayKey, loadJournalEntries, deleteJournalEntry, loadNoteDeck, loadCustomTags, addJournalEntry, uploadNoteImage, loadRevisitQueue } from '../lib/store'
import { createDataStats } from '../lib/dataStats'
import { formatClock as formatEntryTime } from '../lib/formatTime'
import { hapticTick, isNative, pendingNotifSlot, pendingNotifPractice } from '../lib/native'
import { normalizeBand, BAND_LABEL, THREADS, THREAD_COPY, FREQUENCY_INTRO, splitFrequencyWords } from '../lib/frequency'
import { useIsDesktop } from '../lib/useIsDesktop'
import FrequencyCard, { MOOD_PIP_COLOR } from '../components/FrequencyCard'
import Glyph from '../lib/glyphs'
import EntryEditor from '../components/EntryEditor'
import { ProgressRule, Dateline, ProfileBadge, CheckIn, EntryRow, WriteBlock, Greeting, PullQuote, NoteFolio, LabelRow, DayLedger } from '../components/loam'
import NoteStack from '../components/NoteStack'
import JournalQuote from '../components/JournalQuote'
import ManageDeck from '../components/ManageDeck'
import ManageTags from '../components/ManageTags'
import NeedsPopup from '../components/NeedsPopup'
import NeedPills from '../components/NeedPills'
import NeedsSection from '../components/NeedsSection'
import PracticeSheet from '../components/PracticeSheet'
import StretchSheet from '../components/StretchSheet'
import TimerTakeover from '../components/TimerTakeover'
import PracticeToast from '../components/PracticeToast'
import { DayToggle } from '../components/DaypartTabs'
import RetroMoodEdit from '../components/RetroMoodEdit'
import dpStyles from '../components/DaypartTabs.module.css'
import { usePracticeActions, practiceKey } from '../lib/usePracticeActions'
import { itemReminderCount } from '../lib/practiceTypes'
import styles from './Today.module.css'
import SignedImg from '../components/SignedImg'
import { ShapesPanel } from '../components/shapes/ShapesFlow'
import JournalPage from '../components/JournalPage'
import { shapeLabel } from '../lib/shapeFacts'
import EntryText from '../components/EntryText'
import shapeStyles from '../components/shapes/Shapes.module.css'

const MODE_THRESHOLDS = { exploration: 80, appreciation: 60, nourishment: 50, survival: 20 }

// Same thresholds as the almanac's observation cards (Data.jsx) - the two
// card types share a footprint, so a note steps its type down at the same
// lengths a finding does, rather than picking its own scale.
function noteLenAttr(text) {
  return text.length > 150 ? 'long' : text.length > 90 ? 'mid' : undefined
}

// Shared math: each mode owns ≤25% of total; returns [{color, from, to}] in percent

function formatQuoteDate(dateKey) {
  if (!dateKey) return ''
  const d = new Date(dateKey + 'T12:00:00')
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}



function formatScore(v) {
  return Number.isInteger(v) ? String(v) : `${Math.floor(v)}½`
}

// Split journal text at [H:MMam/pm] markers so they can be styled separately.
const TIMESTAMP_RE = /(\[\d{1,2}:\d{2}(?:am|pm)\])/g
function parseJournalEntry(text, timestampClass) {
  return text.split(TIMESTAMP_RE).map((part, i) =>
    /^\[\d{1,2}:\d{2}(?:am|pm)\]$/.test(part)
      ? <span key={i} className={timestampClass}>{part}</span>
      : part
  )
}

/* Notes to self you have swiped past this session. Kept outside the
   component so a trip to another tab does not bring them back; cleared when
   the app is reopened, so every day starts with the full deck. */
const reviewedNotes = { ids: new Set(), token: 0 }
function clearReviewedNotes() { reviewedNotes.ids = new Set(); reviewedNotes.token++ }
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') clearReviewedNotes() })
  window.addEventListener('pageshow', clearReviewedNotes)
}

export default function Today({ state, checkIn, removeCheckin, clearPracticeCheckins, incrementCheckinCount, setCheckinDetail, updatePractice, updateRemindersEnabled, logMood, onActiveDeckChanged, onCustomTagsChanged, profileMenu, profileMenuRef }) {
  const navigate = useNavigate()
  const location = useLocation()
  const isDesktop = useIsDesktop()
  const [today, setToday] = useState(() => todayKey())
  const [slot, setSlot] = useState(() => currentSlot())
  const checked = state.checkins[today] || []
  // Typed practices (timed, checklist, ritual, ...): what's done, what's in
  // progress, and what a tap does. Shared by the accordion and the desktop popup.
  const practices = usePracticeActions({ today, checked, checkIn, clearPracticeCheckins, incrementCheckinCount, setCheckinDetail })
  const [editingPractice, setEditingPractice] = useState(null)

  useEffect(() => {
    const id = setInterval(() => {
      setToday(todayKey())
      setSlot(currentSlot())
    }, 60_000)
    return () => clearInterval(id)
  }, [])

  // Cold-launch: mood reminder tapped while app was closed. App.jsx registers
  // the listener and stores the slot in pendingNotifSlot; Today.jsx consumes it
  // on mount so the scroll runs once Today's DOM is ready.
  useEffect(() => {
    if (!isNative() || !pendingNotifSlot.value) return
    pendingNotifSlot.value = null
    setTimeout(() => {
      try { document.querySelector('[data-tour="mood"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) } catch {}
    }, 300)
  }, [])

  // Completion ring: segments pack contiguously from 12 o'clock in mode order.
  // the tour points at the first mode that has needs in it (the one it opens)
  const firstTierMode = MODE_ORDER.find(m => allNeeds().some(n => state.canvas[n.id] === m))
  const ringArcs = []
  let totalRingFraction = 0
  for (const mode of MODE_ORDER) {
    const modeNeeds = allNeeds().filter(n => state.canvas[n.id] === mode)
    const maxBubbles = MODE_MAX_BUBBLES[mode] || 0
    const modeTarget = maxBubbles * modeNeeds.length
    let modeCompletions = 0
    for (const n of modeNeeds) {
      modeCompletions += Math.min(
        checked.filter(e => e.need_id === n.id).reduce((s, e) => s + (e.count || 1), 0),
        maxBubbles
      )
    }
    const fill = modeTarget > 0 ? Math.min(modeCompletions / modeTarget, 1) : 0
    ringArcs.push({ color: MODES[mode].pip, fill })
    totalRingFraction += fill / 4
  }
  const ringPct = Math.round(totalRingFraction * 100)

  // Space-owned: kept for Data/Log screens (not shown on Today any more)
  const spaceByMode = {}
  let spaceMax = 0
  let spaceDoneCount = 0
  for (const n of allNeeds()) {
    const mode = state.canvas[n.id]
    if (!mode) continue
    const maxBubbles = MODE_MAX_BUBBLES[mode] || 0
    spaceMax += maxBubbles
    const filled = Math.min(checked.filter(e => e.need_id === n.id).reduce((s, e) => s + (e.count || 1), 0), maxBubbles)
    if (filled > 0) spaceByMode[mode] = (spaceByMode[mode] || 0) + filled
    spaceDoneCount += filled
  }
  const spaceLeft = Math.max(0, spaceMax - spaceDoneCount)

  const todayMoods = (state.moods || []).filter(m => m.date_key === today)
  const stats = createDataStats({ canvas: state.canvas || {}, checkins: state.checkins || {}, moods: state.moods || [], practices: state.practices || {}, practicesDB: state.practicesDB || [] })
  const lastDoneMap = new Map(
    stats.getPracticeStats().map(p => [
      p.practice?.id || `${p.need.id}_${p.text}`,
      p.daysSinceLast,
    ])
  )
  const dateLabel = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })

  const [noteDeck, setNoteDeck] = useState(() => state.noteDeck || [])
  const [deckLoaded, setDeckLoaded] = useState(state.noteDeck != null && state.noteDeck !== undefined)
  const [activeCardIndex, setActiveCardIndex] = useState(0)
  const [deckHeight, setDeckHeight] = useState(undefined)
  const deckWrapperRef = useRef(null)
  const cardRefs = useRef([])

  const [lightboxImage, setLightboxImage] = useState(null)
  const [manageDeckOpen, setManageDeckOpen] = useState(false)
  const [manageTagsOpen, setManageTagsOpen] = useState(false)
  const [customTags, setCustomTags] = useState([])
  const [profileReturnTo, setProfileReturnTo] = useState(null)

  useEffect(() => {
    if (!state.userId) return
    loadCustomTags(state.userId).then(setCustomTags)
  }, [state.userId])

  // Open edit / tags when navigated here from profile sheet.
  // Dep on location.state (not []) so this re-fires when profile pushes the same
  // /today route while Today is already mounted — without it the state change is
  // invisible because useEffect([]) only runs on initial mount.
  useEffect(() => {
    const { openDeck, openTags, fromProfile, returnTo } = location.state || {}
    if (fromProfile && returnTo) setProfileReturnTo(returnTo)
    if (openDeck) {
      openManageDeck()
      navigate(location.pathname, { replace: true, state: {} })
    } else if (openTags) {
      setManageTagsOpen(true)
      navigate(location.pathname, { replace: true, state: {} })
    }
  }, [location.state]) // eslint-disable-line react-hooks/exhaustive-deps

  function loadDeck() {
    if (!state.userId) { console.error('[loadDeck] called without userId — session may be invalid'); return }
    loadNoteDeck(state.userId).then(deck => { setNoteDeck(deck); onActiveDeckChanged?.(deck) })
  }

  // Sync local deck state whenever restoreFromSupabase pushes a fresh noteDeck
  useEffect(() => {
    setNoteDeck(state.noteDeck || [])
    setDeckLoaded(true)
  }, [state.noteDeck])

  useLayoutEffect(() => {
    const heights = cardRefs.current.filter(Boolean).map(el => el.offsetHeight)
    if (heights.length) setDeckHeight(Math.max(...heights))
  }, [noteDeck])

  // Cards swiped past drop out of the rail; a re-render is forced when the
  // session memory is cleared (the app coming back to the foreground).
  const [, setReviewedTick] = useState(0)
  useEffect(() => {
    const onShow = () => setReviewedTick(t => t + 1)
    document.addEventListener('visibilitychange', onShow)
    window.addEventListener('pageshow', onShow)
    return () => { document.removeEventListener('visibilitychange', onShow); window.removeEventListener('pageshow', onShow) }
  }, [])
  const visibleDeck = isDesktop ? noteDeck : noteDeck.filter(c => !reviewedNotes.ids.has(c.id))
  const deckReviewed = !isDesktop && noteDeck.length > 0 && visibleDeck.length === 0

  // Desktop only: the rail is a plain horizontal scroller, nothing leaves it.
  function handleDeckScroll() {
    const wrapper = deckWrapperRef.current
    if (!wrapper || wrapper.clientWidth === 0) return
    setActiveCardIndex(Math.round(wrapper.scrollLeft / wrapper.clientWidth))
  }

  // Mobile: a note that slides off (NoteStack handles the drag and the motion
  // itself) is reviewed for the rest of the session. deckReviewed goes true at
  // once, so the practice is checked on the commit; when the slide is animated
  // the section stays mounted until NoteStack has closed it.
  const [deckClosing, setDeckClosing] = useState(false)
  const deckCloseRef = useRef(null)
  function handleNoteDismissed(id, animated) {
    reviewedNotes.ids.add(id)
    if (animated && noteDeck.every(c => reviewedNotes.ids.has(c.id))) setDeckClosing(true)
    setReviewedTick(t => t + 1)
  }

  // Reviewing the whole deck is a practice: when the last card goes, the
  // 'notes to self' practice (whatever it is called - read, review...) is
  // checked once for the day, which fills its bubble and lights the bloom.
  const autoCheckedFor = useRef(null)
  useEffect(() => {
    if (!deckReviewed || autoCheckedFor.current === today) return
    const matches = label => /notes? to self/i.test(label || '')
    let practice = null
    if (state.practicesDB && state.practicesDB.length > 0) {
      const p = state.practicesDB.find(p => !p.archived_at && matches(p.label) && state.canvas[p.need_id])
      if (p) practice = { needId: p.need_id, label: p.label, id: p.id }
    } else {
      for (const needId of Object.keys(state.practices || {})) {
        const label = (state.practices[needId] || []).find(matches)
        if (label && state.canvas[needId]) { practice = { needId, label, id: null }; break }
      }
    }
    if (!practice) return
    autoCheckedFor.current = today
    const done = checked.some(e => e.need_id === practice.needId && (practice.id && e.practice_id ? e.practice_id === practice.id : e.practice_text === practice.label))
    if (done) return
    checkIn(practice.needId, practice.label, state.canvas[practice.needId], undefined, practice.id)
    hapticTick()
  }, [deckReviewed, today])

  function openManageDeck() {
    setManageDeckOpen(true)
  }

  function advanceDeckCard(dir) {
    if (!noteDeck.length) return
    const next = (activeCardIndex + dir + noteDeck.length) % noteDeck.length
    setActiveCardIndex(next)
    const wrapper = deckWrapperRef.current
    if (wrapper) {
      const unit = isDesktop ? wrapper.clientWidth : 294
      wrapper.scrollTo({ left: next * unit, behavior: 'smooth' })
    }
  }

  const [journalEntries, setJournalEntries] = useState([])
  const [pendingDeleteId, setPendingDeleteId] = useState(null)
  const [editingEntryId, setEditingEntryId] = useState(null)
  const patchEntry = row => setJournalEntries(prev => prev.map(x => (x.id === row.id ? row : x)))
  const [expandedTodayEntries, setExpandedTodayEntries] = useState(() => new Set())
  const journalEntriesRef = useRef(null)

  useEffect(() => {
    if (!state.userId) return
    loadJournalEntries(state.userId, today).then(setJournalEntries)
  }, [state.userId, today])

  // The sticky global composer (same button, any screen — see GlobalComposer.jsx)
  // dispatches this after a successful save so Today's own list stays live
  // without needing a remount.
  useEffect(() => {
    function onEntryAdded(e) {
      if (e.detail?.dateKey === today) setJournalEntries(prev => [...prev, e.detail.entry])
    }
    window.addEventListener('maslow:entry-added', onEntryAdded)
    return () => window.removeEventListener('maslow:entry-added', onEntryAdded)
  }, [today])

  // an entry edited anywhere (Drafts, earlier today, here) takes its new words and tags
  useEffect(() => {
    function onEntryUpdated(e) {
      const row = e.detail?.entry
      if (row) setJournalEntries(prev => prev.map(x => (x.id === row.id ? { ...x, ...row } : x)))
    }
    window.addEventListener('maslow:entry-updated', onEntryUpdated)
    return () => window.removeEventListener('maslow:entry-updated', onEntryUpdated)
  }, [])

  // The drafts section is the shape picker, always showing. "blank page"
  // swaps in the plain composer below; a room opens in place. Anything that
  // dispatches `maslow:open-shapes` (e.g. the revisit card's "continue")
  // lands here on Today.
  const [plainDraft, setPlainDraft] = useState(false)
  const [shapesInit, setShapesInit] = useState(null)
  const shapesRef = useRef(null)
  useEffect(() => {
    function onOpen(e) {
      setPlainDraft(false)
      setShapesInit({ ...(e.detail || {}), at: Date.now() })
      setTimeout(() => shapesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
    }
    window.addEventListener('maslow:open-shapes', onOpen)
    return () => window.removeEventListener('maslow:open-shapes', onOpen)
  }, [])

  useEffect(() => {
    if (!pendingDeleteId) return
    function onDocMouseDown() { setPendingDeleteId(null) }
    document.addEventListener('mousedown', onDocMouseDown)
    return () => document.removeEventListener('mousedown', onDocMouseDown)
  }, [pendingDeleteId])

  async function handleDeleteEntry(id) {
    if (pendingDeleteId === id) {
      setPendingDeleteId(null)
      const entry = journalEntries.find(e => e.id === id)
      setJournalEntries(prev => prev.filter(e => e.id !== id))
      await deleteJournalEntry(id, entry?.image_url)
    } else {
      setPendingDeleteId(id)
    }
  }

  // ── Inline draft composer ──────────────────────────────────────────────
  // Today gets its own always-visible field at the bottom of the drafts
  // section, rather than the circle button + sheet the Almanac and Drafts
  // screens use (GlobalComposer.jsx) — a dedicated writing moment here
  // instead of the same sticky composer reused everywhere.
  const [draftText, setDraftText] = useState('')
  const [draftNeedId, setDraftNeedId] = useState(null)
  const [draftCustom, setDraftCustom] = useState(null)
  const [draftMoodBand, setDraftMoodBand] = useState(null)
  const [draftMoodFeeling, setDraftMoodFeeling] = useState(null)
  const [draftMoodInherited, setDraftMoodInherited] = useState(true)
  const [draftImage, setDraftImage] = useState(null)
  const [uploadingImage, setUploadingImage] = useState(false)
  const [quotedText, setQuotedText] = useState(null)
  const [quotedDate, setQuotedDate] = useState(null)
  const [quotePicker, setQuotePicker] = useState(false)
  const [quoteEntries, setQuoteEntries] = useState([])
  const [quoteLoading, setQuoteLoading] = useState(false)
  const [needPickerOpen, setNeedPickerOpen] = useState(false)
  const [customPickerOpen, setCustomPickerOpen] = useState(false)
  const [freqPickerOpen, setFreqPickerOpen] = useState(false)
  const [attachMenuOpen, setAttachMenuOpen] = useState(false)
  const [draftSaveError, setDraftSaveError] = useState(null)
  const [draftSaving, setDraftSaving] = useState(false)
  const freqPickerNewSlot = useRef(false)
  const draftFileInputRef = useRef(null)
  const attachMenuRef = useRef(null)

  useEffect(() => {
    if (!attachMenuOpen) return
    function onDown(e) {
      if (attachMenuRef.current && !attachMenuRef.current.contains(e.target)) setAttachMenuOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [attachMenuOpen])

  function resetDraft() {
    setDraftText('')
    setDraftNeedId(null)
    setDraftCustom(null)
    setDraftImage(null)
    setQuotedText(null)
    setQuotedDate(null)
    setDraftSaveError(null)
    setNeedPickerOpen(false)
    setCustomPickerOpen(false)
    setAttachMenuOpen(false)
    setFreqPickerOpen(false)
    setDraftMoodInherited(true)
    setDraftMoodBand(null)
    setDraftMoodFeeling(null)
  }

  // Mobile draft persistence: sync to localStorage on every change, recover on mount/day-change.
  const draftKey = `loam_draft_${today}`
  useEffect(() => {
    try {
      const saved = localStorage.getItem(draftKey)
      if (saved) setDraftText(saved)
    } catch {}
  }, [draftKey])
  useEffect(() => {
    try {
      if (draftText) localStorage.setItem(draftKey, draftText)
      else localStorage.removeItem(draftKey)
    } catch {}
  }, [draftText, draftKey])

  const slotMood = todayMoods.find(m => m.prompt_time === slot)
  const inheritedBand = slotMood ? normalizeBand(slotMood.mood) : null
  const inheritedFeeling = slotMood?.feeling || null
  const chipBand = draftMoodInherited ? inheritedBand : draftMoodBand
  const chipFeeling = draftMoodInherited ? inheritedFeeling : draftMoodFeeling
  const activeNeeds = allNeeds().filter(n => state.canvas[n.id])

  function openFreqPicker() {
    freqPickerNewSlot.current = !inheritedBand
    setFreqPickerOpen(o => !o)
    setNeedPickerOpen(false)
    setCustomPickerOpen(false)
  }

  async function handleAddEntry() {
    const text = draftText.trim()
    if (!text || !state.userId || draftSaving) return
    setDraftSaving(true)
    const { data, error } = await addJournalEntry(state.userId, today, {
      entry: text,
      slot,
      needId: draftNeedId,
      custom: draftCustom,
      imageUrl: draftImage,
      quotedText,
      quotedDate,
      moodBand: chipBand,
      moodFeeling: chipFeeling,
    })
    setDraftSaving(false)
    if (error) { setDraftSaveError('save failed — try again'); return }
    setJournalEntries(prev => [...prev, data])
    try { localStorage.removeItem(draftKey) } catch {}
    resetDraft()
    setPlainDraft(false)
  }

  async function handleDraftFilePick(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setUploadingImage(true)
    const { url } = await uploadNoteImage(state.userId, file)
    if (url) setDraftImage(url)
    setUploadingImage(false)
    e.target.value = ''
  }

  async function openQuotePicker() {
    setQuotePicker(true)
    if (state.userId) {
      setQuoteLoading(true)
      setQuoteEntries(await loadRevisitQueue(state.userId))
      setQuoteLoading(false)
    }
  }

  function handleDraftKeyDown(e) {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); handleAddEntry() }
  }

  function renderAttachControl() {
    const hasPhoto = !!draftImage
    const hasQuote = !!quotedText
    const offerPhoto = !hasPhoto
    const offerQuote = !hasQuote
    const noItems = !offerPhoto && !offerQuote
    return (
      <div className={styles.attachWrap} ref={attachMenuRef}>
        {attachMenuOpen && !noItems && (
          <div className={styles.attachMenu}>
            {offerPhoto && (
              <button className={styles.attachMenuItem} onClick={() => { draftFileInputRef.current?.click(); setAttachMenuOpen(false) }}>
                {uploadingImage ? 'uploading…' : 'photo'}
              </button>
            )}
            {offerQuote && (
              <button className={styles.attachMenuItem} onClick={() => { openQuotePicker(); setAttachMenuOpen(false) }}>revisit</button>
            )}
          </div>
        )}
        <button className={styles.attachBtn} onClick={() => !noItems && setAttachMenuOpen(o => !o)} aria-label="attach photo or quote" disabled={noItems}>⊕</button>
        {hasPhoto && (
          <button className={styles.attachChip} onClick={() => setDraftImage(null)}>
            <SignedImg src={draftImage} className={styles.attachThumb} alt="" />×
          </button>
        )}
        {hasQuote && (
          <button className={styles.attachChip} onClick={() => { setQuotedText(null); setQuotedDate(null) }}>
            ↩ {formatQuoteDate(quotedDate)} ×
          </button>
        )}
      </div>
    )
  }

  const draftPickers = (
    <>
      {freqPickerOpen && (
        <div className={styles.composerFreqPicker}>
          <FrequencyCard
            initialBand={chipBand}
            initialFeeling={chipFeeling}
            compact
            onSettle={(band, feeling) => {
              setDraftMoodBand(band)
              setDraftMoodFeeling(feeling || null)
              setDraftMoodInherited(false)
              if (feeling) setFreqPickerOpen(false)
              if (freqPickerNewSlot.current) logMood?.(state.userId, slot, band, null, today, feeling || null)
            }}
          />
        </div>
      )}
      {needPickerOpen && activeNeeds.length > 0 && (
        <div className={styles.composerPicker}>
          {activeNeeds.map(n => (
            <button key={n.id} className={styles.composerPickerItem} onClick={() => { setDraftNeedId(n.id); setNeedPickerOpen(false) }}>{n.name}</button>
          ))}
        </div>
      )}
      {customPickerOpen && customTags.length > 0 && (
        <div className={styles.composerPicker}>
          {customTags.map(t => (
            <button key={t.id} className={styles.composerPickerItem} onClick={() => { setDraftCustom(t.label); setCustomPickerOpen(false) }}>{t.label}</button>
          ))}
        </div>
      )}
    </>
  )

  const draftChips = (
    <>
      <div className={styles.composerChips}>
        <span className={styles.composerSlotChip}>{slot}</span>
        {chipBand ? (
          <button className={styles.composerTagActive} onClick={openFreqPicker}>
            <span className={styles.composerFreqDot} style={draftMoodInherited ? { border: `1.5px solid ${MOOD_PIP_COLOR[chipBand]}` } : { background: MOOD_PIP_COLOR[chipBand] }} />
            {chipFeeling || chipBand}
            {!draftMoodInherited && (
              <span className={styles.composerFreqClear} onPointerDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); setDraftMoodInherited(true); setDraftMoodBand(null); setDraftMoodFeeling(null); setFreqPickerOpen(false) }}>×</span>
            )}
          </button>
        ) : (
          <button className={styles.composerTagBtn} onClick={openFreqPicker}>+ feeling</button>
        )}
        {draftNeedId ? (
          <button className={styles.composerTagActive} onClick={() => setDraftNeedId(null)}>{draftNeedId} ×</button>
        ) : (
          <button className={styles.composerTagBtn} onClick={() => { setNeedPickerOpen(o => !o); setCustomPickerOpen(false); setFreqPickerOpen(false) }}>+ need</button>
        )}
        {customTags.length > 0 && (draftCustom ? (
          <button className={styles.composerTagActive} onClick={() => setDraftCustom(null)}>{draftCustom} ×</button>
        ) : (
          <button className={styles.composerTagBtn} onClick={() => { setCustomPickerOpen(o => !o); setNeedPickerOpen(false); setFreqPickerOpen(false) }}>+ custom</button>
        ))}
      </div>

      {draftPickers}
    </>
  )

  // The same tags on the phone's write block, as words. Choosing one keeps the
  // block open; the pickers below are shared with the desktop composer.
  const writeTags = (
    <>
      <div className={styles.writeTags}>
        <span className={styles.writeTagOn}>{slot}</span>
        {chipBand ? (
          <button type="button" className={styles.writeTagOn} onClick={openFreqPicker}>
            <span className={styles.writeTagDot} style={draftMoodInherited ? { border: `1.5px solid ${MOOD_PIP_COLOR[chipBand]}` } : { background: MOOD_PIP_COLOR[chipBand] }} />
            {chipFeeling || chipBand}
            {!draftMoodInherited && (
              <span role="button" aria-label="remove feeling" onPointerDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); setDraftMoodInherited(true); setDraftMoodBand(null); setDraftMoodFeeling(null); setFreqPickerOpen(false) }}> ×</span>
            )}
          </button>
        ) : (
          <button type="button" className={styles.writeTagAdd} onClick={openFreqPicker}>+ feeling</button>
        )}
        {draftNeedId ? (
          <button type="button" className={styles.writeTagOn} onClick={() => setDraftNeedId(null)}>{needName(draftNeedId)} ×</button>
        ) : (
          <button type="button" className={styles.writeTagAdd} onClick={() => { setNeedPickerOpen(o => !o); setCustomPickerOpen(false); setFreqPickerOpen(false) }}>+ need</button>
        )}
        {customTags.length > 0 && (draftCustom ? (
          <button type="button" className={styles.writeTagOn} onClick={() => setDraftCustom(null)}>{draftCustom} ×</button>
        ) : (
          <button type="button" className={styles.writeTagAdd} onClick={() => { setCustomPickerOpen(o => !o); setNeedPickerOpen(false); setFreqPickerOpen(false) }}>+ custom</button>
        ))}
      </div>
      <div className={styles.writePickers}>{draftPickers}</div>
    </>
  )

  const draftFileInput = (
    <input ref={draftFileInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleDraftFilePick} />
  )

  const draftQuotePickerOverlay = quotePicker && (
    <div className={styles.quotePicker} onClick={() => setQuotePicker(false)}>
      <div className={styles.quotePickerPanel} onClick={e => e.stopPropagation()}>
        <div className={styles.quotePickerHeader}>
          <span className={styles.quotePickerTitle}>revisit queue</span>
          <button className={styles.quotePickerClose} onClick={() => setQuotePicker(false)}>×</button>
        </div>
        <div className={styles.quotePickerList}>
          {quoteLoading && <div className={styles.quotePickerEmpty}>loading…</div>}
          {!quoteLoading && quoteEntries.length === 0 && (
            <div className={styles.quotePickerEmpty}>mark entries ↩ on Reflect to queue them here</div>
          )}
          {!quoteLoading && quoteEntries.map(e => (
            <button key={e.id} className={styles.quotePickerItem} onClick={() => { setQuotedText(e.entry); setQuotedDate(e.date_key); setQuotePicker(false) }}>
              <span className={styles.quotePickerItemDate}>{formatQuoteDate(e.date_key)}</span>
              <span className={styles.quotePickerItemText}>{(e.entry || '').length > 120 ? (e.entry || '').slice(0, 120) + '…' : (e.entry || '')}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )

  // Phones: the one need whose practices are open (only one at a time)
  const [openNeedId, setOpenNeedId] = useState(null)

  // Docked header: shows once the page's own progress rule has scrolled away.
  const pageRuleRef = useRef(null)
  const [docked, setDocked] = useState(false)
  useEffect(() => {
    if (isDesktop) return undefined
    const el = pageRuleRef.current
    const root = document.querySelector('[data-scroll]')
    if (!el || !root) return undefined
    const io = new IntersectionObserver(
      ([e]) => setDocked(!e.isIntersecting && e.boundingClientRect.top < (e.rootBounds?.top ?? 0)),
      { root }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [isDesktop])
  const [popupMode, setPopupMode] = useState(null)
  const tierElems = useRef({})
  const tierBtnElems = useRef({})

  // Tour demo-ring: animate the completion ring while card 1 is visible.
  // Sweeps 0→100% over 1800ms, holds 800ms, eases back to the real value.
  // Under prefers-reduced-motion the animation is skipped entirely.
  const [demoRing, setDemoRing] = useState(null)
  const demoRingCancelRef = useRef(null)
  const ringPctRef = useRef(ringPct)
  useEffect(() => { ringPctRef.current = ringPct }, [ringPct])

  useEffect(() => {
    function onDemoRing() {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      if (demoRingCancelRef.current) demoRingCancelRef.current()

      let rafId = null
      const timers = []
      let cancelled = false

      function cancel() {
        cancelled = true
        if (rafId) cancelAnimationFrame(rafId)
        timers.forEach(clearTimeout)
        setDemoRing(null)
        demoRingCancelRef.current = null
      }
      demoRingCancelRef.current = cancel

      timers.push(setTimeout(() => {
        if (cancelled) return
        const t0 = performance.now()
        function sweepUp(now) {
          if (cancelled) return
          const frac = Math.min((now - t0) / 1800, 1)
          setDemoRing(frac)
          if (frac < 1) { rafId = requestAnimationFrame(sweepUp); return }
          timers.push(setTimeout(() => {
            if (cancelled) return
            const real = ringPctRef.current / 100
            const t1 = performance.now()
            function sweepDown(now) {
              if (cancelled) return
              const t = Math.min((now - t1) / 700, 1)
              const ease = 1 - t * t  // ease-out quadratic
              const frac = real + (1 - real) * ease
              if (t < 1 && frac > real + 0.005) {
                setDemoRing(frac)
                rafId = requestAnimationFrame(sweepDown)
              } else {
                setDemoRing(null)
                demoRingCancelRef.current = null
              }
            }
            rafId = requestAnimationFrame(sweepDown)
          }, 800))
        }
        rafId = requestAnimationFrame(sweepUp)
      }, 600))
      // Safety net: if animation frames ever stall mid-sweep (a throttled
      // webview, a backgrounded app), the ring must not stay on a demo value.
      timers.push(setTimeout(() => { if (!cancelled) cancel() }, 600 + 1800 + 800 + 700 + 600))
    }

    function onDemoRingStop() {
      if (demoRingCancelRef.current) demoRingCancelRef.current()
    }

    window.addEventListener('maslow:demo-ring', onDemoRing)
    window.addEventListener('maslow:demo-ring-stop', onDemoRingStop)
    return () => {
      window.removeEventListener('maslow:demo-ring', onDemoRing)
      window.removeEventListener('maslow:demo-ring-stop', onDemoRingStop)
      if (demoRingCancelRef.current) demoRingCancelRef.current()
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Tour cross-component nudge: open/close the first need in the first mode.
  // Prefer exploration; fall back to the first mode in MODE_ORDER that has
  // at least one need on the canvas; dispatch nothing if canvas is empty.
  useEffect(() => {
    function onOpenTier() {
      const modeToOpen = MODE_ORDER.find(m => allNeeds().some(n => state.canvas[n.id] === m))
      if (!modeToOpen) return
      const first = allNeeds().find(n => state.canvas[n.id] === modeToOpen)
      if (first) setOpenNeedId(first.id)
    }
    function onCloseTier() {
      setOpenNeedId(null)
    }
    window.addEventListener('maslow:open-tier', onOpenTier)
    window.addEventListener('maslow:close-tier', onCloseTier)
    return () => {
      window.removeEventListener('maslow:open-tier', onOpenTier)
      window.removeEventListener('maslow:close-tier', onCloseTier)
    }
  }, [state.canvas]) // eslint-disable-line react-hooks/exhaustive-deps

  // A checklist item's reminder was tapped: open its need and its checklist.
  // Cold launch leaves the id in pendingNotifPractice; a running app sends
  // maslow:open-practice.
  useEffect(() => {
    function openPractice(practiceId) {
      const p = (state.practicesDB || []).find(x => x.id === practiceId)
      if (!p) return false
      setOpenNeedId(p.need_id)
      practices.openPanel(p.id)
      setTimeout(() => {
        try { document.querySelector(`[aria-label^="${CSS.escape(p.label)},"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }) } catch {}
      }, 350)
      return true
    }
    // kept until the practices have loaded, so a cold launch still lands
    if (pendingNotifPractice.value && openPractice(pendingNotifPractice.value)) pendingNotifPractice.value = null
    function onOpen(e) {
      pendingNotifPractice.value = null
      if (e.detail?.practiceId) openPractice(e.detail.practiceId)
    }
    window.addEventListener('maslow:open-practice', onOpen)
    return () => window.removeEventListener('maslow:open-practice', onOpen)
  }, [state.practicesDB])
  const [openRetroSlot, setOpenRetroSlot] = useState(null)
  // an earlier daypart's answer reopened for revising (simplified editor)
  const [retroEditing, setRetroEditing] = useState(false)
  useEffect(() => { setRetroEditing(false) }, [openRetroSlot])
  const [dayOpen, setDayOpen] = useState(false)
  // Reopens the *current* period's answer for editing (tapping its daypart).
  // Past periods use openRetroSlot's own row instead; this one expands the
  // main vibration card in place, since a finished answer hides its buttons.
  const [editingCurrent, setEditingCurrent] = useState(false)
  // A new period brings a fresh, unanswered card — never carry an open edit over.
  useEffect(() => { setEditingCurrent(false) }, [slot])
  const [showFreqInfo, setShowFreqInfo] = useState(false)

  const [moodSelections, setMoodSelections] = useState(() => {
    const init = {}
    todayMoods.forEach(m => { init[m.prompt_time] = normalizeBand(m.mood) })
    return init
  })

  const [moodFeelings, setMoodFeelings] = useState(() => {
    const init = {}
    todayMoods.forEach(m => { if (m.feeling) init[m.prompt_time] = m.feeling })
    return init
  })

  const [moodNotes, setMoodNotes] = useState(() => {
    const init = {}
    todayMoods.forEach(m => { init[m.prompt_time] = m.note || '' })
    return init
  })

  // The answers above are held per daypart, not per day. When the date rolls over with
  // the app still open, drop yesterday's so the new morning/midday/evening cards start
  // unanswered (the sync below then re-seeds from anything already logged for the new day).
  const moodsDay = useRef(today)
  useEffect(() => {
    if (moodsDay.current === today) return
    moodsDay.current = today
    setMoodSelections({}); setMoodFeelings({}); setMoodNotes({})
  }, [today])

  // Sync mood selections, feelings, and notes from the server after restoreFromSupabase loads.
  // Only fills empty slots — never overwrites live user input.
  useEffect(() => {
    const todayMoodsNow = (state.moods || []).filter(m => m.date_key === today)
    if (!todayMoodsNow.length) return
    setMoodSelections(prev => {
      const next = { ...prev }
      todayMoodsNow.forEach(m => { if (!next[m.prompt_time]) next[m.prompt_time] = normalizeBand(m.mood) })
      return next
    })
    setMoodFeelings(prev => {
      const next = { ...prev }
      todayMoodsNow.forEach(m => { if (!next[m.prompt_time] && m.feeling) next[m.prompt_time] = m.feeling })
      return next
    })
    setMoodNotes(prev => {
      const next = { ...prev }
      todayMoodsNow.forEach(m => { if (!next[m.prompt_time] && m.note) next[m.prompt_time] = m.note })
      return next
    })
  }, [state.moods, today])

  async function handleFrequencySettle(promptTime, band, feeling) {
    if (!band) return  // blank station → no write
    const priorBand = moodSelections[promptTime]
    const priorFeeling = moodFeelings[promptTime]
    setMoodSelections(prev => ({ ...prev, [promptTime]: band }))
    setMoodFeelings(prev => ({ ...prev, [promptTime]: feeling || null }))
    if (!logMood) return
    const { error } = await logMood(state.userId, promptTime, band, moodNotes[promptTime] || null, today, feeling || null)
    if (error) {
      setMoodSelections(prev => {
        const next = { ...prev }
        if (next[promptTime] !== band) return next
        if (priorBand !== undefined) next[promptTime] = priorBand; else delete next[promptTime]
        return next
      })
      setMoodFeelings(prev => {
        const next = { ...prev }
        if (next[promptTime] !== (feeling || null)) return next
        if (priorFeeling !== undefined) next[promptTime] = priorFeeling; else delete next[promptTime]
        return next
      })
    }
  }

  const journalEntryCount = journalEntries.length

  const daypartsData = SLOTS.map(s => ({
    name: s,
    isCurrent: s === slot,
    isSelected: s === (openRetroSlot || slot),
    band: moodSelections[s] || null,
    hasFeeling: !!(moodFeelings[s]),
    feeling: moodFeelings[s] || null,
    onTap: s === slot
      ? () => { setOpenRetroSlot(null); setEditingCurrent(e => !e) }
      : precedingSlots(slot).includes(s)
        ? () => { setEditingCurrent(false); setOpenRetroSlot(o => o === s ? null : s) }
        : null,
  }))

  // when the current part of the day was first answered (the stamp's time line)
  // when a part of the day was answered, but only if it was answered within its own
  // hours (a morning added at 2:30PM shows no time)
  const answeredAt = s => {
    const at = (state.moods || []).find(m => m.date_key === today && m.prompt_time === s)?.created_at
    return at && slotAt(at) === s ? at : null
  }
  const recordedAt = answeredAt(slot)
  // every check-in answer on the phone ticks once, then saves
  const settleWithTick = (s, b, f) => { hapticTick(); handleFrequencySettle(s, b, f) }
  // the opened area's rows: the tiles' data, plus when each part of the day was answered
  const ledgerItems = daypartsData.map(d => ({
    ...d,
    isEarlier: precedingSlots(slot).includes(d.name),
    recordedAt: answeredAt(d.name),
  }))

  // something to open: a check-in already made, or an earlier part of the day to add
  const canLookBack = daypartsData.some(d => d.band) || precedingSlots(slot).length > 0

  const profileInitial = ((state.profile?.name || state.email || '?').trim()[0] || '?').toUpperCase()

  return (
    <div className={styles.screen}>
    {!isDesktop && (
      <div className={styles.dockAnchor}>
        {docked && (
          <div className={styles.dock}>
            <Dateline onboardedAt={state.onboardedAt}>
              <ProfileBadge docked initial={profileInitial} onClick={() => profileMenuRef?.current?.open()} />
            </Dateline>
            <ProgressRule tour={null} pct={demoRing !== null ? Math.round(demoRing * 100) : ringPct} />
          </div>
        )}
      </div>
    )}
    <div className={styles.desktopWrap}>

      {/* ── Header ── */}
      {isDesktop ? (
        <div className={styles.header}>
          <div className={styles.headerAccount}>{profileMenu}</div>
          <div className={styles.headerRow}>
            <div className={styles.headerLeft}>
              <div className={styles.greeting}>good {SLOT_GREETING[slot]}.</div>
              <div className={styles.dateLabel}>{dateLabel}</div>
            </div>
          </div>
        </div>
      ) : (
        <>
          <Dateline onboardedAt={state.onboardedAt}>
            <ProfileBadge
              initial={profileInitial}
              onClick={() => profileMenuRef?.current?.open()}
              data-tour="profile"
            />
          </Dateline>
          {cloneElement(profileMenu, { hideTrigger: true })}
          <Greeting word={SLOT_GREETING[slot]} />
        </>
      )}

      {/* ── Progress rule (replaces stone pile) ── */}
      <ProgressRule innerRef={pageRuleRef} pct={demoRing !== null ? Math.round(demoRing * 100) : ringPct} />

      {/* ── Scrollable / grid body ── */}
      <div className={styles.list}>
        <div className={styles.colLeft}>

        {/* ── Note to self deck ── */}
        {(!deckReviewed || deckClosing) && <div ref={deckCloseRef} className={styles.deckClose}><div className={styles.reflectiveSection}>
            <div className={styles.noteDeckSection} {...(!isDesktop && { role: 'region', 'aria-label': 'note to self' })}>
              {noteDeck.length > 0 ? (
                isDesktop ? (
                  <div
                    className={styles.noteDeckWrapper}
                    data-tour="note"
                    ref={deckWrapperRef}
                    onScroll={handleDeckScroll}
                  >
                    {noteDeck.map((card, i) => (
                      <div
                        key={card.id}
                        className={styles.noteDeckCard}
                        ref={el => { cardRefs.current[i] = el }}
                      >
                        <div className={styles.noteDeckEyebrow}><Glyph kind="note" />NOTE TO SELF</div>
                        <div className={styles.noteDeckBody}>
                          <span className={styles.noteText} data-len={noteLenAttr(card.text)}>{card.text}</span>
                          {card.image_url && (
                            <SignedImg
                              src={card.image_url}
                              alt=""
                              className={styles.noteThumbnail}
                              onClick={() => setLightboxImage(card.image_url)}
                            />
                          )}
                        </div>
                        <div className={styles.noteDeckFooter}>
                          <div className={styles.deckControls}>
                            <>
                              {noteDeck.length > 1 && (
                                <button className={styles.deckArrow} onClick={() => advanceDeckCard(-1)} aria-label="previous card">‹</button>
                              )}
                              <span className={styles.noteDeckCounter}>{Math.min(activeCardIndex + 1, noteDeck.length)}/{noteDeck.length}</span>
                              {noteDeck.length > 1 && (
                                <button className={styles.deckArrow} onClick={() => advanceDeckCard(1)} aria-label="next card">›</button>
                              )}
                            </>
                          </div>
                          <button className={styles.noteEditPill} onClick={openManageDeck}>edit</button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <>
                    <NoteStack
                      dataTour="note"
                      cards={visibleDeck}
                      onDismiss={handleNoteDismissed}
                      onCommit={hapticTick}
                      closeRef={deckCloseRef}
                      onClosed={() => setDeckClosing(false)}
                      renderCard={card => (
                        <PullQuote noTopRule text={card.text}>
                          {card.image_url && (
                            <SignedImg
                              src={card.image_url}
                              alt=""
                              className={styles.noteThumbnail}
                              onClick={() => setLightboxImage(card.image_url)}
                            />
                          )}
                        </PullQuote>
                      )}
                      footer={next => (
                        <NoteFolio
                          index={Math.min(noteDeck.length - visibleDeck.length + 1, noteDeck.length)}
                          total={noteDeck.length}
                          onNext={next}
                          onEdit={openManageDeck}
                        />
                      )}
                    />
                  </>
                )
              ) : !isDesktop ? (
                <>
                  <PullQuote noTopRule text={deckLoaded ? undefined : '—'}>
                    {deckLoaded && <button className={styles.noteAddBtn} onClick={openManageDeck}>+ add a note to self</button>}
                  </PullQuote>
                  <NoteFolio />
                </>
              ) : deckLoaded ? (
                /* inside the wrapper so the card is centred like the deck's own */
                <div className={styles.noteDeckWrapper}>
                  <div className={styles.noteDeckCard}>
                    <div className={styles.noteDeckEyebrow}><Glyph kind="note" />NOTE TO SELF</div>
                    <div className={styles.noteDeckBody}>
                      <button className={styles.noteAddBtn} onClick={openManageDeck}>+ add a note to self</button>
                    </div>
                    <div className={styles.noteDeckFooter}><span /></div>
                  </div>
                </div>
              ) : (
                <div className={styles.noteDeckWrapper}>
                  <div className={styles.noteDeckCard}>
                    <div className={styles.noteDeckEyebrow}><Glyph kind="note" />NOTE TO SELF</div>
                    <div className={styles.noteDeckBody}>
                      <span className={styles.noteEmpty}>—</span>
                    </div>
                    <div className={styles.noteDeckFooter}><span /></div>
                  </div>
                </div>
              )}
            </div>
          </div></div>}

        {/* ── Mood / Check-in ── */}
        {isDesktop ? (
          <div className={styles.moodCard} data-tour="mood">
            <div className={styles.freqHeader}>
              <span className={styles.freqHeaderLabel}>feeling</span>
              <button
                type="button"
                className={styles.freqInfoBtn}
                aria-expanded={showFreqInfo}
                aria-label={showFreqInfo ? 'hide what these mean' : 'what these mean'}
                onClick={() => setShowFreqInfo(v => !v)}
              >i</button>
            </div>
            {openRetroSlot && (
              <div className={styles.retroRow}>
                {retroEditing ? (
                  <RetroMoodEdit
                    key={openRetroSlot}
                    slotName={openRetroSlot}
                    initialBand={moodSelections[openRetroSlot] || null}
                    initialFeeling={moodFeelings[openRetroSlot] || null}
                    onSave={(band, feeling) => { handleFrequencySettle(openRetroSlot, band, feeling); setRetroEditing(false); setOpenRetroSlot(null); setDayOpen(false) }}
                    onCancel={() => { setRetroEditing(false); setOpenRetroSlot(null); setDayOpen(false) }}
                  />
                ) : (
                  <FrequencyCard
                    key={openRetroSlot}
                    initialBand={moodSelections[openRetroSlot] || null}
                    initialFeeling={moodFeelings[openRetroSlot] || null}
                    onSettle={(band, feeling) => { handleFrequencySettle(openRetroSlot, band, feeling); setOpenRetroSlot(null) }}
                    onEdit={() => setRetroEditing(true)}
                    pastTense
                    slotName={openRetroSlot}
                  />
                )}
              </div>
            )}
            <div className={styles.freqShell}>
              <FrequencyCard
                key={slot}
                initialBand={moodSelections[slot] || null}
                initialFeeling={moodFeelings[slot] || null}
                onSettle={(band, feeling) => { handleFrequencySettle(slot, band, feeling); if (feeling) setEditingCurrent(false) }}
                editing={editingCurrent}
                dayparts={daypartsData}
                slotName={slot}
              />
            </div>
            {showFreqInfo && (
              <div className={styles.freqInfoPanel}>
                <p className={styles.freqInfoIntro}>{FREQUENCY_INTRO}</p>
                {THREADS.map(t => (
                  <p key={t}>
                    <span className={styles.freqInfoCat}>{t}</span> — {splitFrequencyWords(THREAD_COPY[t].definition).map((seg, i) =>
                      seg.bold ? <b key={i}>{seg.text}</b> : seg.text
                    )}
                  </p>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div data-tour="mood">
            <CheckIn
              band={moodSelections[slot] || null}
              feeling={moodFeelings[slot] || null}
              onBand={b => settleWithTick(slot, b, null)}
              onFeeling={f => { settleWithTick(slot, moodSelections[slot] || 'mid', f); setEditingCurrent(false) }}
              editing={editingCurrent}
              onToggleEdit={() => { setOpenRetroSlot(null); setEditingCurrent(e => !e) }}
              inlineFeeling
              stamp
              recordedAt={recordedAt}
              trailing={canLookBack ? <DayToggle open={dayOpen} onToggle={() => setDayOpen(o => !o)} controls="day-vibrations" /> : null}
            />
            {canLookBack && (
              <div id="day-vibrations" className={`${dpStyles.drop} ${dayOpen ? dpStyles.dropOpen : ''}`} aria-hidden={!dayOpen} {...(dayOpen ? {} : { inert: '' })}>
                <div className={dpStyles.dropClip}>
                  <DayLedger
                    items={ledgerItems}
                    openSlot={openRetroSlot}
                    editingCurrent={editingCurrent}
                    // the card's own answer (as the old card's onSettle): save, then close the card
                    onCardPick={(band, feeling) => { settleWithTick(openRetroSlot, band, feeling); setOpenRetroSlot(null) }}
                    onCardClose={() => setOpenRetroSlot(null)}
                    // the edit view (as the old editor): a mood only ticks; a feeling saves and closes the area
                    onReviseTick={() => hapticTick()}
                    onReviseSave={(band, feeling) => { settleWithTick(openRetroSlot, band, feeling); setRetroEditing(false); setOpenRetroSlot(null); setDayOpen(false) }}
                    onReviseCancel={() => { setRetroEditing(false); setOpenRetroSlot(null); setDayOpen(false) }}
                  />
                </div>
              </div>
            )}
          </div>
        )}
        <div className={styles.moodDivider} />

        {/* ── Needs & Practices ── */}
        <div className={styles.practicesCard}>
          {isDesktop ? (
            <>
              <div className={styles.tierSectionHeader}>
                <span className={styles.tierSectionLabel}>
                  <Glyph kind="mode" />
                  CANVAS
                </span>
                <span className={styles.tierSectionHint}>tap a mode to fill it</span>
              </div>
              <div className={styles.tierList}>
                {MODE_ORDER.map(mode => {
                  const modeNeeds = allNeeds().filter(n => state.canvas[n.id] === mode)
                  if (!modeNeeds.length) return null
                  const pip = MODES[mode]?.pip
                  const maxBubbles = MODE_MAX_BUBBLES[mode] || 0
                  const totalPossible = maxBubbles * modeNeeds.length
                  let modeDone = 0
                  for (const n of modeNeeds) {
                    modeDone += Math.min(
                      checked.filter(e => e.need_id === n.id).reduce((s, e) => s + (e.count || 1), 0),
                      maxBubbles
                    )
                  }
                  const progressPct = totalPossible > 0 ? Math.round((modeDone / totalPossible) * 100) : 0
                  const isPopupOpen = popupMode === mode
                  return (
                    <div
                      key={mode}
                      className={styles.tier}
                      data-tour={mode === firstTierMode ? 'modes' : undefined}
                      ref={el => { tierElems.current[mode] = el }}
                    >
                      <button
                        className={styles.tierHeader}
                        onClick={() => setPopupMode(isPopupOpen ? null : mode)}
                        aria-expanded={isPopupOpen}
                        aria-controls={`needs-popup-${mode}`}
                        ref={el => { tierBtnElems.current[mode] = el }}
                      >
                        <div className={styles.tierHeaderTop}>
                          <div className={`${styles.tierDot}${mode === 'exploration' ? ` ${styles.exploreBlack}` : ''}`} style={mode === 'exploration' ? undefined : { background: pip }} />
                          <span className={styles.tierName}>{mode}</span>
                          <span className={styles.tierCount}>{modeDone}/{totalPossible}</span>
                        </div>
                        <div className={styles.tierBar}>
                          <div
                            className={`${styles.tierBarFill}${mode === 'exploration' ? ` ${styles.exploreBlack}` : ''}`}
                            style={{ width: `${progressPct}%`, ...(mode === 'exploration' ? {} : { background: pip }) }}
                          />
                        </div>
                        <NeedPills mode={mode} needs={modeNeeds} />
                      </button>
                    </div>
                  )
                })}
              </div>
            </>
          ) : (
            <NeedsSection
              state={state}
              checked={checked}
              practices={practices}
              lastDoneMap={lastDoneMap}
              openNeedId={openNeedId}
              onOpenNeed={setOpenNeedId}
              navigate={navigate}
              onEditPractice={(need, practice) => setEditingPractice({ need, practice })}
              tourMode={firstTierMode}
            />
          )}
          <button
            type="button"
            className={styles.editNeeds}
            onClick={() => navigate('/practices', { state: { returnTo: '/today' } })}
          >edit</button>
          {isDesktop && popupMode && (() => {
            const pNeeds = allNeeds().filter(n => state.canvas[n.id] === popupMode)
            return (
              <NeedsPopup
                key={popupMode}
                mode={popupMode}
                pip={MODES[popupMode]?.pip}
                modeNeeds={pNeeds}
                maxBubbles={MODE_MAX_BUBBLES[popupMode] || 0}
                checked={checked}
                lastDoneMap={lastDoneMap}
                state={state}
                practices={practices}
                onEdit={(need, practice) => setEditingPractice({ need, practice })}
                navigate={navigate}
                triggerEl={tierBtnElems.current[popupMode]}
                onClose={() => setPopupMode(null)}
              />
            )
          })()}
        </div>

        </div>{/* /colLeft */}

        <div className={styles.colRight}>

        {/* ── Journal ── */}
        {isDesktop ? (
          <div className={styles.journalSection}>
            <div className={styles.journalDeskHeader}>
              <span className={styles.journalDeskLabel}>JOURNAL</span>
              {journalEntryCount > 0 && (
                <span className={styles.journalDeskCount}> / {journalEntryCount} {journalEntryCount === 1 ? 'entry' : 'entries'} today</span>
              )}
            </div>
            <div ref={shapesRef} className={styles.journalBottom}>
              {plainDraft ? (
                <div>
                  <div className={styles.journalComposerCard} data-tour="journal">
                    {draftChips}
                    <div className={styles.journalComposerWrap}>
                      <textarea
                        className={styles.journalComposerInput}
                        placeholder="create a draft…"
                        value={draftText}
                        onChange={e => setDraftText(e.target.value)}
                        onKeyDown={handleDraftKeyDown}
                        maxLength={10000}
                        rows={3}
                      />
                      <div className={styles.journalComposerFooter}>
                        {renderAttachControl()}
                        <span className={styles.journalHint}>⌘↵</span>
                        <button className={styles.journalAddBtn} onClick={handleAddEntry} disabled={!draftText.trim() || draftSaving}>add</button>
                      </div>
                    </div>
                    {draftSaveError && <div className={styles.journalSaveError}>{draftSaveError}</div>}
                    {draftFileInput}
                  </div>
                  <div className={shapeStyles.footInline}>
                    <button className={shapeStyles.cancel} onClick={() => setPlainDraft(false)}>cancel</button>
                  </div>
                </div>
              ) : (
                <ShapesPanel state={state} mode="inline" initial={shapesInit} onJustWrite={() => setPlainDraft(true)} />
              )}
            </div>
            <div className={styles.journalScroll} ref={journalEntriesRef}>
              <div className={styles.journalEntries}>
                {journalEntries.length === 0 ? (
                  <span className={styles.journalEntriesEmpty}>nothing written yet — start a draft on the left</span>
                ) : journalEntries.map(e => {
                  return (
                  <div key={e.id} className={styles.journalEntryCard}>
                    <div className={styles.journalEntryMeta}>
                      <span className={styles.journalEntryTime}>{formatEntryTime(e.created_at)}</span>
                      {e.mood_band && <span className={styles.journalFreqChip}><span className={styles.journalFreqDot} style={{ background: MOOD_PIP_COLOR[e.mood_band] }} />{e.mood_feeling || e.mood_band}</span>}
                      {e.slot && <span className={styles.journalSlotChip}>{e.slot}</span>}
                      {e.state && <span className={styles.journalStateTag}>{e.state}</span>}
                      {e.need_id && <span className={styles.journalNeedTag}>{e.need_id}</span>}
                      {e.custom && <span className={styles.journalNeedTag}>{e.custom}</span>}
                      {e.shape && shapeLabel(e.shape) && <span className={shapeStyles.shapeChip}>{shapeLabel(e.shape)}</span>}
                      <button
                        className={`${styles.journalEntryDelete}${pendingDeleteId === e.id ? ` ${styles.journalEntryDeletePending}` : ''}`}
                        onMouseDown={ev => ev.stopPropagation()}
                        onClick={() => handleDeleteEntry(e.id)}
                        aria-label={pendingDeleteId === e.id ? 'confirm delete' : 'delete entry'}
                      >{pendingDeleteId === e.id ? 'delete?' : '×'}</button>
                    </div>
                    {(() => {
                      const body = e.entry || ''
                      const isExp = expandedTodayEntries.has(e.id)
                      const trunc = body.length > JOURNAL_TRUNCATE
                      const display = !isExp && trunc ? body.slice(0, JOURNAL_TRUNCATE).trimEnd() + '…' : body
                      const toggle = () => setExpandedTodayEntries(prev => { const s = new Set(prev); isExp ? s.delete(e.id) : s.add(e.id); return s })
                      return (
                        <>
                          {e.quoted_text && (
                            <JournalQuote
                              text={e.quoted_text}
                              dateLabel={formatQuoteDate(e.quoted_date)}
                              blockClass={styles.journalQuoteBlock}
                              dateClass={styles.journalQuoteDate}
                              textClass={styles.journalQuoteText}
                              readMoreClass={styles.journalQuoteReadMore}
                            />
                          )}
                          <div className={styles.journalEntryText}><EntryText text={display} shape={e.shape} /></div>
                          {!isExp && trunc && <button className={styles.journalReadMore} onClick={toggle}>read more</button>}
                          {e.image_url && <SignedImg src={e.image_url} className={styles.journalEntryImage} alt="" />}
                        </>
                      )
                    })()}
                  </div>
                  )
                })}
              </div>
            </div>
          </div>
        ) : (
          <>
            <WriteBlock
              text={draftText}
              onTextChange={setDraftText}
              onKeyDown={handleDraftKeyDown}
              onSubmit={handleAddEntry}
              onClear={resetDraft}
              saving={draftSaving}
              error={draftSaveError}
              stamp={`${slot} · ${formatEntryTime(new Date())}`}
              tags={writeTags}
              attach={renderAttachControl()}
              keepOpen={freqPickerOpen || needPickerOpen || customPickerOpen || attachMenuOpen || !!draftNeedId || !!draftCustom || !!draftImage || !!quotedText || !draftMoodInherited}
              entryCount={journalEntryCount}
              onRooms={() => window.dispatchEvent(new CustomEvent('maslow:open-shapes', { detail: {} }))}
            />
            {draftFileInput}
            {journalEntries.length > 0 && (
              <div className={styles.journalMobileEntries}>
                <LabelRow left={`TODAY'S ENTRIES · ${journalEntries.length}`} />
                {journalEntries.map(e => {
                  const isExp = expandedTodayEntries.has(e.id)
                  return (
                    <EntryRow
                      key={e.id}
                      slot={e.slot}
                      time={formatEntryTime(e.created_at)}
                      text={e.entry || ''}
                      shape={e.shape}
                      expanded={isExp}
                      onToggleExpand={() => setExpandedTodayEntries(prev => { const s = new Set(prev); isExp ? s.delete(e.id) : s.add(e.id); return s })}
                      moodBand={e.mood_band || undefined}
                      moodFeeling={e.mood_feeling || undefined}
                      moodPipColor={e.mood_band ? MOOD_PIP_COLOR[e.mood_band] : undefined}
                      tags={[e.state, e.need_id && needName(e.need_id), e.custom]}
                      roomTag={e.shape ? shapeLabel(e.shape) : undefined}
                      quotedText={e.quoted_text || undefined}
                      quotedDate={e.quoted_date ? formatQuoteDate(e.quoted_date) : undefined}
                      imageUrl={e.image_url || undefined}
                      onImageClick={setLightboxImage}
                      pendingDelete={pendingDeleteId === e.id}
                      onDelete={() => handleDeleteEntry(e.id)}
                      onEdit={() => setEditingEntryId(e.id)}
                      editing={editingEntryId === e.id}
                      editor={p => <EntryEditor {...p} entry={e} state={state} onPatch={patchEntry} onClose={() => setEditingEntryId(null)} />}
                    />
                  )
                })}
              </div>
            )}
          </>
        )}
        {draftQuotePickerOverlay}

        </div>{/* /colRight */}

      </div>
    </div>{/* /desktopWrap */}

      {manageDeckOpen && (
        <ManageDeck
          userId={state.userId}
          onClose={() => {
            setManageDeckOpen(false)
            loadDeck()
            if (profileReturnTo) {
              navigate(profileReturnTo, { state: { openProfile: true } })
              setProfileReturnTo(null)
            }
          }}
          onDeckChanged={deck => { setNoteDeck(deck); onActiveDeckChanged?.(deck) }}
        />
      )}

      {manageTagsOpen && (
        <ManageTags
          userId={state.userId}
          onClose={updatedTags => {
            setManageTagsOpen(false)
            setCustomTags(updatedTags)
            onCustomTagsChanged?.(updatedTags.length)
            if (profileReturnTo) {
              navigate(profileReturnTo, { state: { openProfile: true } })
              setProfileReturnTo(null)
            }
          }}
        />
      )}

      {lightboxImage && (
        <div className={styles.lightboxOverlay} onClick={() => setLightboxImage(null)}>
          <button className={styles.lightboxClose} onClick={() => setLightboxImage(null)}>×</button>
          <SignedImg src={lightboxImage} alt="" className={styles.lightboxImage} onClick={e => e.stopPropagation()} />
        </div>
      )}

      {practices.stretchFor && (
        <StretchSheet
          practice={practices.stretchFor.practice}
          initialLevel={practices.statusOf(practices.stretchFor.need, practices.stretchFor.practice).detail?.level ?? null}
          onSave={practices.saveStretch}
          onClose={practices.closeStretch}
        />
      )}

      {practices.timerFor && (
        <TimerTakeover
          label={practices.timerFor.practice.label}
          minutes={practices.statusOf(practices.timerFor.need, practices.timerFor.practice).cfg.minutes}
          onFinish={practices.finishTimer}
          onClose={practices.endTimer}
        />
      )}

      {editingPractice && (
        <PracticeSheet
          needs={[]}
          initial={{
            kind: editingPractice.practice.kind || 'check',
            needId: editingPractice.need.id,
            name: editingPractice.practice.label,
            config: editingPractice.practice.config,
            editing: true,
          }}
          onSave={({ label, kind, config }) => {
            updatePractice(editingPractice.practice.id, { label, kind, config })
            setEditingPractice(null)
          }}
          onClose={() => setEditingPractice(null)}
          itemRemindersElsewhere={itemReminderCount(state.practicesDB, editingPractice.practice.id)}
          remindersEnabled={state.remindersEnabled}
          onRemindersOn={updateRemindersEnabled}
        />
      )}

      <PracticeToast message={practices.notice} />

    </div>
  )
}

