import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { allNeeds } from '../../lib/constants'
import { currentSlot } from '../../lib/slots'
import { todayKey, addCapture, uploadSound } from '../../lib/store'
import { noSignal, NEEDS_SIGNAL } from '../../lib/sync'
import { soundPayload, SOUND_LINE_MAX } from '../../lib/capture'
import {
  MAX_SEC, audioContext, clampWindow, decodeAudio, formatTime, makeClip, peaks as peaksOf,
  rangeLabel, recorderType, refuseFile,
} from '../../lib/audio'
import * as player from '../../lib/soundPlayer'
import { WaveBars } from '../../components/bloom/Wave'
import { BgRow } from '../../components/bloom/WordsStyle'
import { PALETTE, onDark } from '../../lib/wordsStyle'
import { Label } from '../../components/bloom/index.jsx'
import CaptureTags from './CaptureTags'
import { ANCHOR_SHEET_NOTE } from '../../lib/anchors'
import ws from './WordsSheet.module.css'
import styles from './SoundSheet.module.css'

const SLOTS = MAX_SEC * 2 // the live waveform: a bar every half second
const DRAFT = 'sound-draft' // the player's id for the clip not kept yet

/* A sound (phase 14): recorded here, up to 30 seconds, or 30 seconds chosen
   from a file. Whatever comes in goes through lib/audio's pipeline and is
   kept as the app's own WAV (journal-audio, {user_id}/{uuid}.wav) with its
   length and waveform on the journal row. Then the person's own line
   (optional), its background (ink unless they choose) and the tags.
   Steps: 'record' | 'denied' (no microphone) | 'pick' (waiting for a file) |
   'trim' (a file longer than 30 s) | 'unreadable' | 'keep'.
   The microphone is on only while 'record' is recording. A failed save keeps
   the clip on screen with "try again"; it is never lost to a failed save.
     preset  { onToday, needId, source: 'record' | 'file' }
     desk    a centred panel (else the full screen) */
export default function SoundSheet({ state, preset = null, onClose, desk = false }) {
  const canRecord = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
  const first = preset?.source === 'file' || !canRecord ? 'pick' : 'record'
  const [step, setStep] = useState(first)
  const [clip, setClip] = useState(null) // { blob, ms, peaks, url, from: 'record' | 'file' }
  const [file, setFile] = useState(null) // { name, buffer, total, peaks }
  const [bad, setBad] = useState(null) // the file name that couldn't be opened
  const fileRef = useRef(null)

  // a file asked for from the add sheet: the picker opens inside that tap
  const asked = useRef(false)
  useLayoutEffect(() => {
    if (asked.current || first !== 'pick') return
    asked.current = true
    fileRef.current?.click()
  }, [])

  // a clip's object URL goes when the clip does
  useEffect(() => () => { if (clip?.url) URL.revokeObjectURL(clip.url) }, [clip])
  useEffect(() => () => player.stop(DRAFT), [])

  const chooseFile = () => { setBad(null); fileRef.current?.click() }
  async function onFile(e) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    const why = refuseFile(f)
    if (why) { setBad(f.name || 'that file'); setStep('unreadable'); return }
    let buffer
    try { buffer = await decodeAudio(f) } catch { setBad(f.name || 'that file'); setStep('unreadable'); return }
    const total = buffer.length / buffer.sampleRate
    if (!(total > 0)) { setBad(f.name || 'that file'); setStep('unreadable'); return }
    if (total <= MAX_SEC + 0.05) { takeClip(makeClip(buffer, 0, total), 'file'); return }
    setFile({ name: f.name || 'sound', buffer, total, peaks: peaksOf(buffer, 120) })
    setStep('trim')
  }
  function takeClip(c, from) {
    setClip(old => { if (old?.url) URL.revokeObjectURL(old.url); return { ...c, url: URL.createObjectURL(c.blob), from } })
    setStep('keep')
  }
  function redo() {
    player.stop(DRAFT)
    if (clip?.from === 'file') { if (file) setStep('trim'); else chooseFile() }
    else setStep(canRecord ? 'record' : 'pick')
  }

  const layer = children => (
    <div className={`${ws.layer} ${desk ? ws.layerDesk : ''}`}>
      {desk && <div className={ws.dim} aria-hidden="true" />}
      <div className={`${ws.sheet} ${desk ? ws.sheetDesk : ''} ${styles.sheet}`} role="dialog" aria-modal="true" aria-labelledby="sound-title">
        {children}
      </div>
      <input ref={fileRef} type="file" accept="audio/*,.mp3,.m4a,.wav" hidden onChange={onFile} data-testid="sound-file" />
    </div>
  )

  if (step === 'record') {
    return layer(<Recorder onCancel={onClose} onDenied={() => setStep('denied')} onClip={c => takeClip(c, 'record')} onUnreadable={() => { setBad('the recording'); setStep('unreadable') }} />)
  }
  if (step === 'denied') {
    return layer(
      <Shell onCancel={onClose}>
        <p className={styles.plain} role="alert">the microphone is off for this app. turn it on in Settings, or choose a file.</p>
        <div className={styles.pair}>
          <button type="button" className={ws.keep} onClick={chooseFile}>choose a file</button>
          <button type="button" className={styles.second} onClick={onClose}>cancel</button>
        </div>
      </Shell>,
    )
  }
  if (step === 'pick') {
    return layer(
      <Shell onCancel={onClose}>
        <p className={styles.plain}>mp3, m4a and wav work. a long one: you choose 30 seconds of it.</p>
        <button type="button" className={ws.keep} onClick={chooseFile}>choose a file</button>
      </Shell>,
    )
  }
  if (step === 'unreadable') {
    return layer(
      <Shell onCancel={onClose}>
        <div className={styles.whiteBox} role="alert">
          <p className={styles.badHead}>that file can’t be opened here.</p>
          <Label faint as="p" className={styles.badName}>{bad}</Label>
          <p className={styles.badHelp}>mp3, m4a and wav work. a voice memo can be shared to Files first, then chosen here.</p>
        </div>
        <div className={styles.pair}>
          <button type="button" className={ws.keep} onClick={chooseFile}>choose another</button>
          {canRecord && <button type="button" className={styles.second} onClick={() => setStep('record')}>record instead</button>}
        </div>
      </Shell>,
    )
  }
  if (step === 'trim' && file) {
    return layer(<Trim file={file} onCancel={onClose} onUse={start => takeClip(makeClip(file.buffer, start, MAX_SEC), 'file')} />)
  }
  if (step === 'keep' && clip) {
    return layer(<Keep state={state} preset={preset} clip={clip} onRedo={redo} onClose={onClose} />)
  }
  return layer(<Shell onCancel={onClose} />)
}

// the title and cancel, over a step
function Shell({ onCancel, children, cancelLabel = 'cancel' }) {
  return (
    <>
      <div className={ws.head}>
        <h2 id="sound-title" className={ws.title}>sound</h2>
        <button type="button" className={ws.close} onClick={onCancel}>{cancelLabel}</button>
      </div>
      {children}
    </>
  )
}

/* Recording: the time large, the waveform as it comes (a bar every half
   second, a dotted line for the time left), a thin track, and the stop
   button. It stops by itself at 30.0 s. The microphone is released the
   moment it stops, or the screen goes. */
function Recorder({ onCancel, onDenied, onClip, onUnreadable }) {
  const [secs, setSecs] = useState(0)
  const [bars, setBars] = useState([])
  const [live, setLive] = useState(false)
  const rec = useRef({}) // { stream, recorder, chunks, raf, t0, keep, peak }

  useEffect(() => {
    let gone = false
    const r = rec.current
    async function start() {
      let stream
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }) } catch { if (!gone) onDenied(); return }
      if (gone) { stream.getTracks().forEach(t => t.stop()); return }
      r.stream = stream
      const type = recorderType()
      let recorder
      try { recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined) } catch { release(); onDenied(); return }
      r.recorder = recorder
      r.chunks = []
      recorder.ondataavailable = e => { if (e.data?.size) r.chunks.push(e.data) }
      recorder.onstop = async () => {
        release()
        if (!r.keep) return
        const blob = new Blob(r.chunks, { type: recorder.mimeType || type || 'audio/webm' })
        try {
          const buffer = await decodeAudio(blob)
          onClip(makeClip(buffer, 0, MAX_SEC))
        } catch { onUnreadable() }
      }
      // the live waveform: the loudest moment in each half second
      const ac = audioContext()
      let analyser = null
      try {
        if (ac?.state === 'suspended') ac.resume?.()
        const src = ac.createMediaStreamSource(stream)
        analyser = ac.createAnalyser()
        analyser.fftSize = 1024
        src.connect(analyser)
        r.src = src
      } catch { analyser = null }
      const data = analyser ? new Float32Array(analyser.fftSize) : null
      recorder.start(250)
      r.t0 = performance.now()
      r.peak = 0
      r.half = 0
      setLive(true)
      const tick = () => {
        const t = (performance.now() - r.t0) / 1000
        if (analyser) {
          analyser.getFloatTimeDomainData(data)
          for (let i = 0; i < data.length; i++) { const x = Math.abs(data[i]); if (x > r.peak) r.peak = x }
        }
        const half = Math.min(SLOTS, Math.floor(t * 2))
        if (half > r.half) {
          const v = Math.min(100, Math.round(r.peak * 160))
          const more = Array(half - r.half).fill(v) // (counted now: the update runs later)
          setBars(b => [...b, ...more].slice(0, SLOTS))
          r.half = half
          r.peak = 0
        }
        setSecs(Math.min(MAX_SEC, t))
        if (t >= MAX_SEC) { finish(); return }
        r.raf = requestAnimationFrame(tick)
      }
      r.raf = requestAnimationFrame(tick)
    }
    function release() {
      cancelAnimationFrame(r.raf)
      try { r.src?.disconnect() } catch { /* */ }
      r.stream?.getTracks().forEach(t => t.stop())
      r.stream = null
      setLive(false)
    }
    r.release = release
    start()
    return () => {
      gone = true
      r.keep = false
      cancelAnimationFrame(r.raf)
      if (r.recorder?.state === 'recording') r.recorder.stop()
      else release()
    }
  }, [])

  function finish() {
    const r = rec.current
    cancelAnimationFrame(r.raf)
    r.keep = true
    if (r.recorder?.state === 'recording') r.recorder.stop()
  }
  function cancel() {
    const r = rec.current
    r.keep = false
    if (r.recorder?.state === 'recording') r.recorder.stop()
    else r.release?.()
    onCancel()
  }

  return (
    <Shell onCancel={cancel}>
      <div className={styles.timer} role="timer" aria-live="off">{formatTime(secs)}</div>
      <Label faint as="p" className={styles.timerOf}>of 0:30 · it stops by itself</Label>
      <div className={styles.liveWave}>
        <WaveBars peaks={bars} slots={SLOTS} barW={3} gap={3} />
      </div>
      <div className={styles.track} aria-hidden="true"><span style={{ width: `${(secs / MAX_SEC) * 100}%` }} /></div>
      <div className={styles.stopWrap}>
        <button type="button" className={styles.stop} onClick={finish} disabled={!live} aria-label="stop recording">
          <span className={styles.stopSq} aria-hidden="true" />
        </button>
        <Label faint as="span">tap to stop</Label>
      </div>
      <Label faint as="p" className={styles.micNote}>the microphone is on only while this screen is recording</Label>
    </Shell>
  )
}

/* A file longer than 30 seconds: drag the 30-second box along its
   waveform; "play this part" plays just that; "use this part" keeps it. */
function Trim({ file, onCancel, onUse }) {
  const [start, setStart] = useState(0)
  const [playing, setPlaying] = useState(false)
  const boxRef = useRef(null)
  const drag = useRef(null)
  const node = useRef(null)
  const total = file.total
  const win = Math.min(MAX_SEC, total)
  const s = clampWindow(start, total)

  const stopPart = () => { try { node.current?.stop() } catch { /* */ } node.current = null; setPlaying(false) }
  useEffect(() => stopPart, [])
  function playPart() {
    if (playing) { stopPart(); return }
    player.stop()
    const ac = audioContext()
    if (!ac) return
    ac.resume?.()
    const src = ac.createBufferSource()
    src.buffer = file.buffer
    src.connect(ac.destination)
    src.onended = () => { if (node.current === src) { node.current = null; setPlaying(false) } }
    src.start(0, s, win)
    node.current = src
    setPlaying(true)
  }
  const move = to => { setStart(clampWindow(to, total)); if (playing) stopPart() }

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const w = boxRef.current?.clientWidth || 1
    // a press outside the box moves it there (centred), then drags
    const x = e.clientX - boxRef.current.getBoundingClientRect().left
    const inside = x >= (s / total) * w && x <= ((s + win) / total) * w
    const from = inside ? s : clampWindow((x / w) * total - win / 2, total)
    if (!inside) move(from)
    drag.current = { x0: e.clientX, from, w }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  function onPointerMove(e) {
    const d = drag.current
    if (!d) return
    move(d.from + ((e.clientX - d.x0) / d.w) * total)
  }
  const onPointerUp = () => { drag.current = null }
  function onKeyDown(e) {
    const by = e.shiftKey ? 10 : 1
    if (e.key === 'ArrowLeft') { e.preventDefault(); move(s - by) }
    else if (e.key === 'ArrowRight') { e.preventDefault(); move(s + by) }
    else if (e.key === 'Home') { e.preventDefault(); move(0) }
    else if (e.key === 'End') { e.preventDefault(); move(total) }
  }

  return (
    <Shell onCancel={() => { stopPart(); onCancel() }}>
      <Label faint as="p" className={styles.fileName}>{file.name} · {formatTime(total)}</Label>
      <div className={styles.range}>{rangeLabel(s, total)}</div>
      <Label faint as="p" className={styles.timerOf}>30 seconds · drag the box to choose</Label>
      <div
        ref={boxRef}
        className={styles.trimBox}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <WaveBars peaks={file.peaks} fit barW={3} gap={3} lit={[s / total, (s + win) / total]} dim={0.25} />
        <span
          className={styles.window}
          style={{ left: `${(s / total) * 100}%`, width: `${(win / total) * 100}%` }}
          role="slider"
          tabIndex={0}
          aria-label="the 30 seconds kept"
          aria-valuemin={0}
          aria-valuemax={Math.round(total - win)}
          aria-valuenow={Math.round(s)}
          aria-valuetext={rangeLabel(s, total)}
          onKeyDown={onKeyDown}
        />
      </div>
      <div className={styles.ends}><Label faint as="span">0:00</Label><Label faint as="span">{formatTime(total)}</Label></div>
      <button type="button" className={styles.second} onClick={playPart} aria-pressed={playing}>{playing ? 'stop' : 'play this part'}</button>
      <Label faint as="p" className={styles.micNote}>only these 30 seconds are kept. the original file stays where it is.</Label>
      <button type="button" className={ws.keep} onClick={() => { stopPart(); onUse(s) }}>use this part</button>
    </Shell>
  )
}

/* The clip, ready to keep: played back here if wanted; the person's own line
   (optional, 120 characters); the background (ink unless chosen); the tags;
   "keep it". The WAV goes up first, then the row. A failed save keeps it all
   on screen, says so, and offers "try again" (an upload already done is not
   sent twice). */
function Keep({ state, preset, clip, onRedo, onClose }) {
  const [line, setLine] = useState('')
  const [bg, setBg] = useState('ink')
  const [tags, setTags] = useState(() => {
    const onToday = preset ? !!preset.onToday : true
    return { onToday, needId: preset?.needId || null, custom: null }
  })
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const [sure, setSure] = useState(false) // cancel asks once: the clip would go
  const [ps, setPs] = useState(player.getState())
  const uploaded = useRef(null)
  const needs = allNeeds().filter(n => state.canvas?.[n.id])
  useEffect(() => player.subscribe(setPs), [])
  const playingHere = ps.id === DRAFT && ps.playing

  function playBack() {
    if (ps.id === DRAFT) { player.toggle(DRAFT); return }
    player.play(DRAFT, clip.url, { duration: clip.ms / 1000, loop: false })
  }

  async function keep() {
    if (saving || !state.userId) return
    player.stop(DRAFT)
    setSaving(true); setFailed(false)
    if (!uploaded.current) {
      const { path, error } = await uploadSound(state.userId, clip.blob)
      if (error || !path) { setSaving(false); setFailed(noSignal(error) ? 'signal' : true); return }
      uploaded.current = path
    }
    const row = soundPayload({ audioPath: uploaded.current, ms: clip.ms, peaks: clip.peaks, line, tileBg: bg, ...tags })
    const today = todayKey()
    const { data, error } = await addCapture(state.userId, today, currentSlot(), row)
    setSaving(false)
    if (error || !data) { setFailed(noSignal(error) ? 'signal' : true); return }
    window.dispatchEvent(new CustomEvent('maslow:entry-added', { detail: { entry: data, dateKey: today } }))
    onClose?.()
  }
  function cancel() {
    if (!sure) { setSure(true); return }
    player.stop(DRAFT)
    onClose?.()
  }
  const dark = onDark(bg)

  return (
    <Shell onCancel={cancel} cancelLabel={sure ? 'discard it?' : 'cancel'}>
      <div className={`${styles.clip} ${dark ? styles.clipDark : ''}`} style={{ background: BG_HEX[bg] }}>
        <Label as="span" className={styles.clipTime}>{formatTime(clip.ms / 1000)}</Label>
        <div className={styles.clipWave}>
          <WaveBars peaks={clip.peaks} fit barW={3} gap={3} played={ps.id === DRAFT && clip.ms ? Math.min(1, ps.time / (clip.ms / 1000)) : null} dim={0.35} />
        </div>
      </div>
      <div className={styles.pair}>
        <button type="button" className={styles.second} onClick={playBack} aria-pressed={playingHere}>{playingHere ? 'pause' : 'play it back'}</button>
        <button type="button" className={styles.second} onClick={onRedo}>redo</button>
      </div>
      <label className={ws.field}>
        <Label faint as="span">a line in your words · optional</Label>
        <input className={ws.input} value={line} maxLength={SOUND_LINE_MAX} onChange={e => setLine(e.target.value)} />
      </label>
      <div className={ws.block}>
        <Label faint as="div">background</Label>
        <BgRow value={bg} onChange={setBg} label="background" />
      </div>
      <CaptureTags onToday={tags.onToday} needId={tags.needId} custom={tags.custom} needs={needs} userId={state.userId} set={p => setTags(t => ({ ...t, ...p }))} withAnchor anchor={tags.anchor} anchorNote={ANCHOR_SHEET_NOTE} />
      {failed && <p className={ws.error} role="alert">{failed === 'signal' ? `${NEEDS_SIGNAL} your sound is still here.` : 'couldn’t keep that. your sound is still here.'}</p>}
      <button type="button" className={ws.keep} onClick={keep} disabled={saving}>{saving ? 'keeping…' : failed ? 'try again' : 'keep it'}</button>
    </Shell>
  )
}

const BG_HEX = Object.fromEntries(PALETTE.map(p => [p.key, p.hex]))
