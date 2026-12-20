import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { allNeeds, needName } from '../../lib/constants'
import { LENSES } from '../../lib/bloom'
import { currentSlot } from '../../lib/slots'
import { normalizeBand } from '../../lib/frequency'
import { formatClock } from '../../lib/formatTime'
import { todayKey, addCapture, uploadNoteImage, loadJournalEntries } from '../../lib/store'
import { capturePayload, canSave, emptyDraft, restoreDraft, draftIsEmpty } from '../../lib/capture'
import { tileKind, tileText } from '../../lib/todayBloom'
import SignedImg from '../../components/SignedImg'
import ImageWithOverlay from '../../components/bloom/ImageWithOverlay'
import OverlayEditor from '../../components/bloom/OverlayEditor'
import { hasOverlay } from '../../lib/overlay'
import { BloomDesk, BloomMark, Headline, Label, Chip } from '../../components/bloom/index.jsx'
import styles from './BloomWrite.module.css'

const DRAFT_KEY = 'bloom_write_draft'
const OLD_DRAFT_KEY = 'loam_composer_draft' // the old composer's words, carried over once

function readDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY)
    if (raw) return restoreDraft(JSON.parse(raw))
    const old = localStorage.getItem(OLD_DRAFT_KEY)
    if (old) return { ...emptyDraft(), text: old }
  } catch { /* storage unavailable */ }
  return emptyDraft()
}
function writeDraft(d) {
  try {
    if (draftIsEmpty(d)) localStorage.removeItem(DRAFT_KEY)
    else localStorage.setItem(DRAFT_KEY, JSON.stringify(d))
    localStorage.removeItem(OLD_DRAFT_KEY)
  } catch { /* storage unavailable */ }
}

const KIND_ADDS = [
  { kind: 'photo', label: '+ photo' },
  { kind: 'screenshot', label: '+ screenshot' },
  { kind: 'link', label: '+ link' },
  { kind: 'quote', label: '+ quote' },
]
const KIND_WORD = { entry: 'free write', photo: 'photo', screenshot: 'screenshot', link: 'link', quote: 'quote' }

/* Capture and write (Bloom Scroll, phase 3). A free write, or a photo,
   screenshot, link or quote, each tagged (if the person wants) with a lens, a
   need and "today", saved as one journal row (lib/capture.js). Everything
   saved lands on the scroll; tagged "today", it is kept on Today too.
   The draft is kept on this device as it is typed, and closing never loses it.
   A link is only its address, the person's own line and a preview image they
   chose: the app never opens the page.
     variant  'sheet' (phone: full sheet from "+ write") | 'page' (desktop) */
export default function BloomWrite({ state, variant = 'sheet', onClose, profileAccount, preset = null }) {
  // The writing rooms (three truths, tension...) open as the overlay App
  // renders for `maslow:open-shapes`, from the phone sheet and the desktop page.
  const openRooms = () => { onClose?.(); window.dispatchEvent(new CustomEvent('maslow:open-shapes', { detail: {} })) }
  const navigate = useNavigate()
  const [draft, setDraft] = useState(readDraft)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState(null)
  const [saved, setSaved] = useState(null)
  const [allNeedsOpen, setAllNeedsOpen] = useState(false)
  const [overlayTab, setOverlayTab] = useState(null) // the text and marks editor, open on 'text' or 'highlight'
  const [earlier, setEarlier] = useState([])
  const fileRef = useRef(null)
  const pickFor = useRef('photo') // 'photo' | 'screenshot' | 'preview'
  const textRef = useRef(null)
  const today = todayKey()
  const slot = currentSlot()
  const page = variant === 'page'

  // Opened from "add to your scroll" (Today's hanging +): what to add and its
  // tags are already chosen. Applied once, through the same chooseKind as the
  // sheet's own buttons, so a photo or screenshot opens the picker at once
  // (a layout effect: still inside the tap, so the browser allows it).
  const presetDone = useRef(false)
  useLayoutEffect(() => {
    if (!preset || presetDone.current) return
    presetDone.current = true
    set({ onToday: !!preset.onToday, needId: preset.needId || null })
    if (preset.kind) chooseKind(preset.kind)
  }, [])

  useEffect(() => { writeDraft(draft) }, [draft])
  useEffect(() => { if (variant === 'sheet') textRef.current?.focus({ preventScroll: true }) }, [variant])

  // the page shows what was already written today, under the writing
  useEffect(() => {
    if (!page || !state.userId) return
    let live = true
    loadJournalEntries(state.userId, today).then(rows => { if (live) setEarlier(rows) })
    const onAdded = e => { const { entry, dateKey } = e.detail || {}; if (entry && dateKey === today) setEarlier(p => (p.some(x => x.id === entry.id) ? p : [...p, entry])) }
    window.addEventListener('maslow:entry-added', onAdded)
    return () => { live = false; window.removeEventListener('maslow:entry-added', onAdded) }
  }, [page, state.userId, today])

  const set = patch => { setSaved(null); setError(null); setDraft(d => ({ ...d, ...patch })) }
  const needs = allNeeds().filter(n => state.canvas?.[n.id])
  const shownNeeds = allNeedsOpen || needs.length <= 5 ? needs : needs.slice(0, 4)

  // the mood of the moment, as the old composer kept it on a free write
  const slotMood = (state.moods || []).find(m => m.date_key === today && m.prompt_time === slot)
  const moodBand = slotMood ? normalizeBand(slotMood.mood) : null
  const moodFeeling = slotMood?.feeling || null

  function chooseKind(kind) {
    if (kind === 'photo' || kind === 'screenshot') {
      if (draft.kind === kind && draft.imageUrl) return
      const fromImage = draft.kind === 'photo' || draft.kind === 'screenshot'
      // a photo and a screenshot share the picture; a link's preview is not one
      set({ kind, ...(fromImage ? {} : { imageUrl: null }) })
      if (!fromImage || !draft.imageUrl) { pickFor.current = kind; fileRef.current?.click() }
      return
    }
    set({ kind, ...(draft.kind === 'photo' || draft.kind === 'screenshot' ? { imageUrl: null } : {}) })
  }

  async function onFile(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !state.userId) return
    setUploading(true); setError(null)
    const { url, width, height, error: err } = await uploadNoteImage(state.userId, file)
    setUploading(false)
    if (!url) { setError(err?.message || 'couldn’t add that picture. try again.'); return }
    set({ imageUrl: url, imageW: width || null, imageH: height || null, ...(pickFor.current === 'preview' ? {} : { overlay: null }) })
  }

  async function save() {
    if (saving || uploading || !canSave(draft) || !state.userId) return
    const row = capturePayload(draft, { moodBand, moodFeeling })
    setSaving(true); setError(null)
    const { data, error: err } = await addCapture(state.userId, today, slot, row)
    setSaving(false)
    if (err || !data) { setError('couldn’t save that. try again.'); return }
    window.dispatchEvent(new CustomEvent('maslow:entry-added', { detail: { entry: data, dateKey: today } }))
    // cleared here and now: the sheet closes before its own effect would run
    writeDraft(emptyDraft())
    setDraft(emptyDraft())
    if (page) setSaved(draft.onToday ? 'saved, and kept for today.' : 'saved to your scroll.')
    else onClose?.()
  }

  function onKeyDown(e) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save() }
    else if (e.key === 'Escape' && !page && !overlayTab) { e.preventDefault(); onClose?.() }
  }

  const kind = draft.kind
  const isImage = kind === 'photo' || kind === 'screenshot'
  const ready = canSave(draft)
  const stamp = `${KIND_WORD[kind]} · ${new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }).toLowerCase().replace(',', '')} · ${formatClock(new Date()).toLowerCase()}`

  const modes = (
    <div className={styles.modes} role="group" aria-label="way in">
      <button type="button" className={`${styles.mode} ${styles.modeOn}`} aria-pressed="true">free write</button>
      {/* the other way in: pick a need (or the middle), pin what you gathered, say it again */}
      <button type="button" className={styles.mode} onClick={() => { onClose?.(); navigate('/rewrite') }}>rewrite…</button>
    </div>
  )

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
            <button type="button" className={styles.textBtn} onClick={() => { pickFor.current = kind; fileRef.current?.click() }}>replace</button>
            <button type="button" className={styles.textBtn} onClick={() => set({ imageUrl: null, overlay: null })}>remove</button>
          </div>
          <p className={styles.untouched}>your original stays untouched. text sits on top and can be edited any time.</p>
        </>
      ) : (
        <button type="button" className={styles.pick} onClick={() => { pickFor.current = kind; fileRef.current?.click() }} disabled={uploading}>
          {uploading ? 'adding…' : `choose a ${kind}`}
        </button>
      )}
    </div>
  )

  const linkBlock = kind === 'link' && (
    <div className={styles.fields}>
      <label className={styles.field}>
        <Label faint as="span">the address</Label>
        <input className={styles.input} type="url" inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder="example.com/something" value={draft.linkUrl} maxLength={2048} onChange={e => set({ linkUrl: e.target.value })} />
      </label>
      <label className={styles.field}>
        <Label faint as="span">your line</Label>
        <input className={styles.input} placeholder="what it says to you, in your words" value={draft.linkTitle} maxLength={300} onChange={e => set({ linkTitle: e.target.value })} />
      </label>
      <div className={styles.field}>
        <Label faint as="span">a preview image · optional, your own</Label>
        {draft.imageUrl ? (
          <div className={styles.previewRow}>
            <SignedImg src={draft.imageUrl} alt="" className={styles.previewThumb} />
            <button type="button" className={styles.textBtn} onClick={() => set({ imageUrl: null })}>remove</button>
          </div>
        ) : (
          <button type="button" className={styles.textBtn} onClick={() => { pickFor.current = 'preview'; fileRef.current?.click() }} disabled={uploading}>{uploading ? 'adding…' : '+ choose one'}</button>
        )}
      </div>
      <Label faint as="p" className={styles.linkNote}>only the address and your line are kept. the app never opens the page.</Label>
    </div>
  )

  const body = (
    <>
      {imageBlock}
      {linkBlock}
      {kind !== 'link' && (
        <textarea
          ref={textRef}
          className={`${styles.text} ${isImage ? styles.textSmall : ''}`}
          value={draft.text}
          onChange={e => set({ text: e.target.value })}
          placeholder={kind === 'quote' ? 'the words, as they were said' : isImage ? 'your words · optional' : 'what’s on your mind'}
          aria-label={kind === 'quote' ? 'the quote' : 'your words'}
          rows={isImage ? 2 : page ? 8 : 6}
          maxLength={20000}
        />
      )}
      {kind === 'quote' && (
        <label className={styles.field}>
          <Label faint as="span">source · optional</Label>
          <input className={styles.input} placeholder="who said it, or where it’s from" value={draft.source} maxLength={300} onChange={e => set({ source: e.target.value })} />
        </label>
      )}
      <div className={styles.adds} role="group" aria-label="add something">
        {kind !== 'entry' && <button type="button" className={styles.add} onClick={() => set({ kind: 'entry', imageUrl: null })}>words only</button>}
        {KIND_ADDS.filter(a => a.kind !== kind).map(a => (
          <button key={a.kind} type="button" className={styles.add} onClick={() => chooseKind(a.kind)}>{a.label}</button>
        ))}
      </div>
    </>
  )

  const tags = (
    <div className={styles.tags}>
      <Label faint as="div" className={styles.tagsHead}>tag it if you like · optional</Label>
      <div role="group" aria-label="lens">
        {LENSES.map(l => <Chip key={l.key} on={draft.lens === l.key} onClick={() => set({ lens: draft.lens === l.key ? null : l.key })}>{l.glyph} {l.key}</Chip>)}
      </div>
      <div role="group" aria-label="need">
        {shownNeeds.map(n => <Chip key={n.id} on={draft.needId === n.id} onClick={() => set({ needId: draft.needId === n.id ? null : n.id })}>{n.name}</Chip>)}
        {!allNeedsOpen && needs.length > shownNeeds.length && <Chip onClick={() => setAllNeedsOpen(true)}>+ a need</Chip>}
        {draft.needId && !shownNeeds.some(n => n.id === draft.needId) && <Chip on onClick={() => set({ needId: null })}>{needName(draft.needId)}</Chip>}
      </div>
      <button type="button" className={styles.today} aria-pressed={draft.onToday} onClick={() => set({ onToday: !draft.onToday })}>
        <span className={`${styles.dot} ${draft.onToday ? '' : styles.dotOff}`} aria-hidden="true" />
        {draft.onToday ? 'kept for today' : 'keep it for today'}
      </button>
    </div>
  )

  const saveButton = (
    <button type="button" className={styles.save} onClick={save} disabled={!ready || saving || uploading}>
      {saving ? 'saving…' : page ? 'save →' : 'save'}
    </button>
  )
  const note = <Label faint as="p" className={styles.note}>everything you save is on your scroll. keep it for today and it’s on Today too.</Label>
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
          kind={kind === 'screenshot' ? 'screenshot' : 'photo'}
          overlay={draft.overlay}
          tab={overlayTab}
          onDone={o => { set({ overlay: o }); setOverlayTab(null) }}
          onCancel={() => setOverlayTab(null)}
        />
      )}
    </>
  )

  if (page) {
    return (
      <div className={styles.pageRoot} onKeyDown={onKeyDown}>
        <BloomDesk
          current={null}
          account={profileAccount}
          head={<Headline size={104} className={styles.deskHeadline}>what’s<br />on your<br />mind</Headline>}
          foot={(
            <>
              <Label faint as="div">about tags</Label>
              <dl className={styles.about}>
                <dt>○ △ □</dt><dd>what it made you feel: calm, confident or curious</dd>
                <dt>a need</dt><dd>which part of your life it connects to</dd>
                <dt>today</dt><dd>keeps it on Today, beside your practices</dd>
              </dl>
              {status}
              {saveButton}
              <Link to="/today" className={styles.back}>← back to today</Link>
            </>
          )}
        >
          <div className={styles.pageMain}>
            <div className={styles.pageTop}>
              {modes}
              <Label faint>only you can see this · kept as you type</Label>
            </div>
            <Label faint as="div" className={styles.stamp}>{stamp}</Label>
            <div className={styles.editor}>{body}</div>
            {tags}
            {note}
            {earlier.length > 0 && (
              <section className={styles.earlier} aria-label="earlier today">
                <Label faint as="h2" className={styles.earlierHead}>earlier today</Label>
                {[...earlier].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).map(r => (
                  <div key={r.id} className={styles.earlierRow}>
                    <span className={styles.earlierText}>{tileText(r) || KIND_WORD[tileKind(r)]}</span>
                    <Label faint>{formatClock(r.created_at).toLowerCase()}{r.need_id ? ` · ${needName(r.need_id)}` : ' · no tags'}</Label>
                  </div>
                ))}
              </section>
            )}
            <button type="button" className={`${styles.roomsBtn} ${styles.roomsPage}`} onClick={openRooms}>the writing rooms →</button>
          </div>
        </BloomDesk>
        {fileInput}
      </div>
    )
  }

  return (
    <div className={styles.scrim}>
      <div className={styles.sheet} role="dialog" aria-modal="true" aria-label="write" onKeyDown={onKeyDown}>
        <div className={styles.sheetTop}>
          <BloomMark />
          <span className={styles.sheetTopRight}>
            <Label faint>{formatClock(new Date()).toLowerCase()}</Label>
            <button type="button" className={styles.close} onClick={onClose} aria-label="close (your draft is kept)">✕</button>
          </span>
        </div>
        {modes}
        <Headline size={84} className={styles.sheetHeadline}>write</Headline>
        <div className={styles.editor}>{body}</div>
        <div className={styles.sheetFoot}>
          {tags}
          {status}
          {saveButton}
          {note}
          {/* the writing rooms (three truths, tension...) still open as before */}
          <button type="button" className={styles.roomsBtn} onClick={openRooms}>the writing rooms →</button>
        </div>
      </div>
      {fileInput}
    </div>
  )
}
