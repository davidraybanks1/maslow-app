import { useEffect, useRef, useState } from 'react'
import { allNeeds } from '../../lib/constants'
import { currentSlot } from '../../lib/slots'
import { normalizeBand } from '../../lib/frequency'
import { todayKey, addCapture } from '../../lib/store'
import { capturePayload, canSave, inspoMissing } from '../../lib/capture'
import { lastBg, rememberBg, marksForTrimmed } from '../../lib/wordsStyle'
import { BgRow, WordsPreview } from '../../components/bloom/WordsStyle'
import MarkWords from '../../components/bloom/MarkWords'
import { Label } from '../../components/bloom/index.jsx'
import CaptureTags from './CaptureTags'
import styles from './WordsSheet.module.css'

const DRAFT_KEY = 'bloom_words_draft'
const WRITE_DRAFT_KEY = 'bloom_write_draft' // the old write sheet's words (photos and links stay there)
const OLD_DRAFT_KEY = 'loam_composer_draft' // the old composer's words

// Words left in the old write sheet or the old composer move here once, so
// nothing typed before is lost. Words already here win; theirs are kept.
export function carryWordsDraft() {
  try {
    if (localStorage.getItem(DRAFT_KEY)) return
    const raw = JSON.parse(localStorage.getItem(WRITE_DRAFT_KEY) || 'null')
    const old = localStorage.getItem(OLD_DRAFT_KEY)
    let d = null
    if (raw && (raw.kind === 'entry' || raw.kind === 'quote') && (String(raw.text || '').trim() || String(raw.source || '').trim())) {
      d = { text: String(raw.text || ''), quote: raw.kind === 'quote', source: raw.kind === 'quote' ? String(raw.source || '') : '' }
      localStorage.removeItem(WRITE_DRAFT_KEY)
    } else if (old && old.trim()) d = { text: old, quote: false, source: '' }
    localStorage.removeItem(OLD_DRAFT_KEY)
    if (d) localStorage.setItem(DRAFT_KEY, JSON.stringify(d))
  } catch { /* storage unavailable */ }
}

function readDraft() {
  carryWordsDraft()
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null')
    if (d && typeof d === 'object') return { text: typeof d.text === 'string' ? d.text : '', quote: !!d.quote, source: typeof d.source === 'string' ? d.source : '' }
  } catch { /* storage unavailable */ }
  return { text: '', quote: false, source: '' }
}
function writeDraft(d) {
  try {
    if (!d.text.trim() && !d.source.trim()) localStorage.removeItem(DRAFT_KEY)
    else localStorage.setItem(DRAFT_KEY, JSON.stringify(d))
  } catch { /* storage unavailable */ }
}

/* Words (from "add to your scroll"): one field, the person's own words or
   someone else's ("someone else's" makes it a quote, with where it's from),
   a live preview of the tile it will be on the wall, its background, its
   marks ("mark words", its own screen), then the tags and "keep it". Length decides the tile, as on the wall: a short
   line is set as type, a long one is an entry with "read more". The draft is
   kept on this device as it is typed; closing never loses it.
   A full sheet on a phone, a centred panel on a desktop.
     preset  { onToday, needId } from the add square */
export default function WordsSheet({ state, preset = null, onClose, desk = false }) {
  const [draft, setDraft] = useState(readDraft)
  const [bg, setBg] = useState(() => (readDraft().quote ? 'ink' : lastBg() || 'white'))
  const [bgChosen, setBgChosen] = useState(false) // picked here: a quote no longer turns it ink
  const [tags, setTags] = useState(() => {
    const onToday = preset ? !!preset.onToday : true
    const inspoNeed = preset?.inspoNeed || null
    return { onToday: onToday && !inspoNeed, inspoWhere: inspoNeed ? 'need' : onToday ? 'today' : null, inspoNeed, lens: null, needId: preset?.needId || null }
  })
  const [marks, setMarks] = useState([]) // on the words as typed
  const [marking, setMarking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const textRef = useRef(null)
  const today = todayKey()
  const slot = currentSlot()

  useEffect(() => { textRef.current?.focus({ preventScroll: true }) }, [])
  useEffect(() => { writeDraft(draft) }, [draft])

  const set = patch => { setError(null); setDraft(d => ({ ...d, ...patch })) }
  const openRooms = () => { onClose?.(); window.dispatchEvent(new CustomEvent('maslow:open-shapes', { detail: {} })) }
  const needs = allNeeds().filter(n => state.canvas?.[n.id])
  const kind = draft.quote ? 'quote' : 'entry'

  function setQuote(on) {
    set({ quote: on })
    // a quote sits on ink unless a background was picked here
    if (!bgChosen) setBg(on ? 'ink' : lastBg() || 'white')
  }
  function pickBg(key) { setBg(key); setBgChosen(true); rememberBg(key) }

  // the mood of the moment, kept on a free write as the composer does
  const slotMood = (state.moods || []).find(m => m.date_key === today && m.prompt_time === slot)
  const moodBand = slotMood ? normalizeBand(slotMood.mood) : null
  const moodFeeling = slotMood?.feeling || null

  const capture = { kind, text: draft.text, source: draft.source, tileBg: bg, marks, ...tags }
  const ready = canSave(capture) && !inspoMissing(tags)

  async function keep() {
    if (saving || !ready || !state.userId) return
    const row = capturePayload(capture, { moodBand, moodFeeling })
    setSaving(true); setError(null)
    const { data, error: err } = await addCapture(state.userId, today, slot, row)
    setSaving(false)
    if (err || !data) { setError('couldn’t keep that. try again.'); return }
    window.dispatchEvent(new CustomEvent('maslow:entry-added', { detail: { entry: data, dateKey: today } }))
    writeDraft({ text: '', quote: false, source: '' })
    onClose?.()
  }

  function onKeyDown(e) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); keep() }
    else if (e.key === 'Escape' && !marking) { e.preventDefault(); onClose?.() }
  }

  return (
    <div className={`${styles.layer} ${desk ? styles.layerDesk : ''}`}>
      {desk && <div className={styles.dim} onClick={onClose} aria-hidden="true" />}
      <div className={`${styles.sheet} ${desk ? styles.sheetDesk : ''}`} role="dialog" aria-modal="true" aria-labelledby="words-title" onKeyDown={onKeyDown}>
        <div className={styles.head}>
          <h2 id="words-title" className={styles.title}>words</h2>
          <button type="button" className={styles.close} onClick={onClose} aria-label="close (your words are kept)">close</button>
        </div>

        <textarea
          ref={textRef}
          className={styles.text}
          value={draft.text}
          onChange={e => set({ text: e.target.value })}
          placeholder={draft.quote ? 'the words, as they were said' : 'a line, or a page'}
          aria-label={draft.quote ? 'the quote' : 'your words'}
          rows={desk ? 6 : 5}
          maxLength={20000}
        />

        <button type="button" role="switch" aria-checked={draft.quote} className={styles.switchRow} onClick={() => setQuote(!draft.quote)}>
          <span className={styles.switchName}>someone else’s</span>
          <span className={`${styles.switch} ${draft.quote ? styles.switchOn : ''}`} aria-hidden="true"><span className={styles.knob} /></span>
        </button>
        {draft.quote && (
          <label className={styles.field}>
            <Label faint as="span">from · optional</Label>
            <input className={styles.input} placeholder="book, person, where you heard it" value={draft.source} maxLength={300} onChange={e => set({ source: e.target.value })} />
          </label>
        )}

        <div className={styles.block}>
          <Label faint as="div">how it will sit on the wall</Label>
          <div className={styles.previewBox}>
            <WordsPreview text={draft.text} quote={draft.quote} bg={bg} marks={marksForTrimmed(draft.text, marks)} />
          </div>
        </div>

        <div className={styles.block}>
          <Label faint as="div" id="words-bg">background</Label>
          <BgRow value={bg} onChange={pickBg} label="background" />
        </div>
        <button type="button" className={styles.markBtn} onClick={() => setMarking(true)} disabled={!draft.text.trim()}>mark words</button>

        <CaptureTags onToday={tags.onToday} inspoWhere={tags.inspoWhere} inspoNeed={tags.inspoNeed} lens={tags.lens} needId={tags.needId} needs={needs} set={p => setTags(t => ({ ...t, ...p }))} />

        {error && <p className={styles.error} role="alert">{error}</p>}
        <button type="button" className={styles.keep} onClick={keep} disabled={!ready || saving}>{saving ? 'keeping…' : 'keep it'}</button>
        {/* the writing rooms (three truths, tension...) still open from here */}
        <button type="button" className={styles.rooms} onClick={openRooms}>the writing rooms →</button>
      </div>
      {marking && <MarkWords text={draft.text} marks={marks} bg={bg} onDone={m => { setMarks(m); setMarking(false) }} />}
    </div>
  )
}
