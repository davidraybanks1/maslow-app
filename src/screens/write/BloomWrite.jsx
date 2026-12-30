import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { allNeeds } from '../../lib/constants'
import { currentSlot } from '../../lib/slots'
import { normalizeBand, moodForSlot } from '../../lib/frequency'
import { formatClock } from '../../lib/formatTime'
import { todayKey, addCapture, uploadNoteImage } from '../../lib/store'
import { capturePayload, canSave, emptyDraft, restoreDraft, draftIsEmpty } from '../../lib/capture'
import LinkFields from './LinkFields'
import ImageWithOverlay from '../../components/bloom/ImageWithOverlay'
import OverlayEditor from '../../components/bloom/OverlayEditor'
import { hasOverlay } from '../../lib/overlay'
import { BloomMark, Headline, Label } from '../../components/bloom/index.jsx'
import CaptureTags from './CaptureTags'
import { ANCHOR_SHEET_NOTE } from '../../lib/anchors'
import { carryWordsDraft } from './WordsSheet'
import { failedWords } from '../../lib/sync'
import styles from './BloomWrite.module.css'

const DRAFT_KEY = 'bloom_write_draft'
const IMAGE_LINK = ['photo', 'link']

// Words left here from before move to the words screen first (carryWordsDraft),
// so this sheet only ever holds a photo or a link.
function readDraft(kind) {
  carryWordsDraft()
  try {
    const raw = localStorage.getItem(DRAFT_KEY)
    if (raw) {
      const d = restoreDraft(JSON.parse(raw))
      if (IMAGE_LINK.includes(d.kind)) return d
    }
  } catch { /* storage unavailable */ }
  return { ...emptyDraft(), kind: IMAGE_LINK.includes(kind) ? kind : 'photo' }
}
function writeDraft(d) {
  try {
    if (draftIsEmpty(d)) localStorage.removeItem(DRAFT_KEY)
    else localStorage.setItem(DRAFT_KEY, JSON.stringify(d))
  } catch { /* storage unavailable */ }
}

// (a screenshot is a photo: chosen from the photos)
const KIND_ADDS = [
  { kind: 'photo', label: '+ photo' },
  { kind: 'link', label: '+ link' },
]

/* A photo (or screenshot) or a link, from "add to your scroll", then tagged
   if the person wants (CaptureTags: on today, a need) and kept as
   one journal row (lib/capture.js). Words have their own screen (WordsSheet):
   "+ words" here closes this and opens it. Everything
   saved lands on the scroll; tagged "today", it is kept on Today too.
   The draft is kept on this device as it is typed, and closing never loses it.
   A link (phase 47) is its address, its title, words from the page the
   person chose to keep and words of their own (LinkFields).
   It is a full sheet, opened from "add". */
export default function BloomWrite({ state, onClose, preset = null }) {
  const [draft, setDraft] = useState(() => readDraft(preset?.kind))
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState(null)
  const [saved, setSaved] = useState(null)
  const [overlayTab, setOverlayTab] = useState(null) // the text and marks editor, open on 'text' or 'highlight'
  const fileRef = useRef(null)
  const textRef = useRef(null)
  const today = todayKey()
  const slot = currentSlot()

  // Opened from "add to your scroll" (Today's hanging +): what to add and its
  // tags are already chosen. Applied once, through the same chooseKind as the
  // sheet's own buttons, so an image opens the camera or the photos at once
  // (a layout effect: still inside the tap, so the browser allows it).
  const presetDone = useRef(false)
  useLayoutEffect(() => {
    if (!preset || presetDone.current) return
    presetDone.current = true
    set({ onToday: !!preset.onToday, needId: preset.needId || null })
    if (IMAGE_LINK.includes(preset.kind)) chooseKind(preset.kind, preset.source)
  }, [])

  useEffect(() => { writeDraft(draft) }, [draft])
  useEffect(() => { textRef.current?.focus({ preventScroll: true }) }, [])

  const set = patch => { setSaved(null); setError(null); setDraft(d => ({ ...d, ...patch })) }
  const needs = allNeeds().filter(n => state.canvas?.[n.id])

  // the mood of the moment, as the old composer kept it on a free write
  const slotMood = moodForSlot(state.moods, slot, today)
  const moodBand = slotMood ? normalizeBand(slotMood.mood) : null
  const moodFeeling = slotMood?.feeling || null

  // source: 'camera' (straight to the camera) | 'library' | undefined (the
  // device's own choice)
  function chooseKind(kind, source) {
    if (kind === 'photo') {
      if (draft.kind === 'photo' && draft.imageUrl) return
      set({ kind, imageUrl: null })
      pickImage(source)
      return
    }
    set({ kind, ...(draft.kind === 'photo' ? { imageUrl: null } : {}) })
  }
  function pickImage(source) {
    const input = fileRef.current
    if (!input) return
    if (source === 'camera') input.setAttribute('capture', 'environment')
    else input.removeAttribute('capture')
    input.click()
  }

  async function onFile(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !state.userId) return
    setUploading(true); setError(null)
    const { url, width, height, error: err } = await uploadNoteImage(state.userId, file)
    setUploading(false)
    if (!url) { setError(failedWords(err, err?.message || 'couldn’t add that picture. try again.')); return }
    set({ imageUrl: url, imageW: width || null, imageH: height || null, overlay: null })
  }

  async function save() {
    if (saving || uploading || !canSave(draft) || !state.userId) return
    const row = capturePayload(draft, { moodBand, moodFeeling })
    setSaving(true); setError(null)
    const { data, error: err } = await addCapture(state.userId, today, slot, row)
    setSaving(false)
    if (err || !data) { setError(failedWords(err, 'couldn’t save that. try again.')); return }
    window.dispatchEvent(new CustomEvent('maslow:entry-added', { detail: { entry: data, dateKey: today } }))
    // cleared here and now: the sheet closes before its own effect would run
    writeDraft(emptyDraft())
    setDraft(emptyDraft())
    onClose?.()
  }

  function onKeyDown(e) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save() }
    else if (e.key === 'Escape' && !overlayTab) { e.preventDefault(); onClose?.() }
  }

  const kind = draft.kind
  const isImage = kind === 'photo'
  const ready = canSave(draft)

  // words have one screen: this closes and opens it, with the same tags
  function toWords() {
    onClose?.()
    window.dispatchEvent(new CustomEvent('maslow:open-capture', { detail: { kind: 'words', onToday: !!draft.onToday, needId: draft.needId || null } }))
  }

  const imageBlock = isImage && (
    <div className={styles.imageBlock}>
      {draft.imageUrl ? (
        <>
          <div className={styles.imageWrap}>
            <div className={styles.imageBox}>
              <ImageWithOverlay src={draft.imageUrl} overlay={draft.overlay} fit="contain" />
            </div>
            <button type="button" className={styles.addText} onClick={() => setOverlayTab('text')}>{hasOverlay(draft.overlay) ? 'Aa edit text' : 'Aa add text'}</button>
          </div>
          <div className={styles.imageActions}>
            <button type="button" className={styles.textBtn} onClick={() => setOverlayTab('highlight')}>highlight</button>
            <button type="button" className={styles.textBtn} onClick={() => pickImage()}>replace</button>
            <button type="button" className={styles.textBtn} onClick={() => set({ imageUrl: null, overlay: null })}>remove</button>
          </div>
          <p className={styles.untouched}>your original stays untouched. text sits on top and can be edited any time.</p>
        </>
      ) : (
        <button type="button" className={styles.pick} onClick={() => pickImage()} disabled={uploading}>
          {uploading ? 'adding…' : 'choose a photo'}
        </button>
      )}
    </div>
  )

  // a link (phase 47): the address first, then the rest (LinkFields)
  const isLink = kind === 'link'
  const linkSet = isLink && !!draft.linkSet && canSave(draft)
  const linkBlock = isLink && <LinkFields draft={draft} set={set} />
  const head = isImage ? 'a photo' : 'a link'

  const body = (
    <>
      {imageBlock}
      {linkBlock}
      {isImage && (
        <textarea
          ref={textRef}
          className={`${styles.text} ${styles.textSmall}`}
          value={draft.text}
          onChange={e => set({ text: e.target.value })}
          placeholder="your words · optional"
          aria-label="your words"
          rows={2}
          maxLength={20000}
        />
      )}
      {/* (a link: only before there is an address) */}
      {!linkSet && (
        <div className={styles.adds} role="group" aria-label="add something else">
          {KIND_ADDS.filter(a => a.kind !== kind).map(a => (
            <button key={a.kind} type="button" className={styles.add} onClick={() => chooseKind(a.kind)}>{a.label}</button>
          ))}
          <button type="button" className={styles.add} onClick={toWords}>+ words</button>
        </div>
      )}
    </>
  )

  // (a link has nothing but its address until there is one)
  const tags = isLink && !linkSet ? null : <CaptureTags onToday={draft.onToday} needId={draft.needId} custom={draft.custom} needs={needs} userId={state.userId} set={set} withAnchor anchor={draft.anchor} anchorNote={ANCHOR_SHEET_NOTE} />

  const saveButton = (
    <button type="button" className={styles.save} onClick={save} disabled={!ready || saving || uploading}>
      {saving ? 'keeping…' : 'keep it'}
    </button>
  )
  const note = <Label faint as="p" className={styles.note}>everything you save is in threads. tag it on today and it’s on Today too.</Label>
  const status = (
    <>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {saved && <p className={styles.saved} role="status">{saved}</p>}
    </>
  )
  const fileInput = (
    <>
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={onFile} />
      {overlayTab && draft.imageUrl && (
        <OverlayEditor
          src={draft.imageUrl}
          kind="photo"
          overlay={draft.overlay}
          tab={overlayTab}
          onDone={o => { set({ overlay: o }); setOverlayTab(null) }}
          onCancel={() => setOverlayTab(null)}
        />
      )}
    </>
  )

  return (
    <div className={styles.scrim}>
      <div className={styles.sheet} role="dialog" aria-modal="true" aria-label={head} onKeyDown={onKeyDown}>
        {isLink ? (
          <div className={styles.linkTop}>
            <Headline size={46} plain className={styles.linkHeadline}>a link</Headline>
            <button type="button" className={styles.closeWord} onClick={onClose} aria-label="close (what you typed is kept)">close ×</button>
          </div>
        ) : (
          <>
            <div className={styles.sheetTop}>
              <BloomMark />
              <span className={styles.sheetTopRight}>
                <Label faint>{formatClock(new Date()).toLowerCase()}</Label>
                <button type="button" className={styles.close} onClick={onClose} aria-label="close (your draft is kept)">✕</button>
              </span>
            </div>
            <Headline size={84} className={styles.sheetHeadline}>photo</Headline>
          </>
        )}
        <div className={`${styles.editor} ${isLink ? styles.editorLink : ''}`}>{body}</div>
        <div className={styles.sheetFoot}>
          {tags}
          {status}
          {saveButton}
          {note}
        </div>
      </div>
      {fileInput}
    </div>
  )
}
