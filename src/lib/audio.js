// Sound on the scroll (phase 14): one pipeline for everything recorded or
// chosen. Whatever comes in (a recording as mp4 or webm, an mp3, m4a or wav
// file) is decoded, mixed to one channel, cut to at most 30 seconds and
// written again as the app's own WAV: mono, 16-bit, 22,050 Hz (about 1.3 MB
// for 30 s). So there is one stored format, playback never depends on what
// the phone recorded in, and any tags hidden in a file are left behind.
// The sound itself is never transcribed or read for words.
//
// Pure where it can be: the WAV writer, the resampler, the peaks and the
// trim window's maths take plain numbers and arrays (or anything shaped like
// an AudioBuffer: numberOfChannels, sampleRate, length, getChannelData), so
// they are tested without a browser. decodeAudio needs one.

export const RATE = 22050
export const MAX_SEC = 30
export const MAX_FILE_BYTES = 40 * 1024 * 1024
export const PEAKS = 48

// "0:19", "1:18"; whole seconds, rounded down (a clip of 29.6 s is 0:29).
export function formatTime(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

// A buffer's channels mixed to one, from start for count samples.
export function monoSamples(buffer, start = 0, count = buffer.length - start) {
  const from = Math.max(0, Math.min(buffer.length, Math.floor(start)))
  const n = Math.max(0, Math.min(buffer.length - from, Math.floor(count)))
  const out = new Float32Array(n)
  const chans = Math.max(1, buffer.numberOfChannels || 1)
  for (let c = 0; c < chans; c++) {
    const data = buffer.getChannelData(c)
    for (let i = 0; i < n; i++) out[i] += data[from + i] / chans
  }
  return out
}

// Samples at one rate made into another (linear: plenty for a voice).
export function resample(samples, from, to) {
  if (from === to) return samples
  const n = Math.max(0, Math.round(samples.length * to / from))
  const out = new Float32Array(n)
  const step = from / to
  for (let i = 0; i < n; i++) {
    const x = i * step
    const a = Math.floor(x)
    const b = Math.min(samples.length - 1, a + 1)
    const f = x - a
    out[i] = (samples[a] ?? 0) * (1 - f) + (samples[b] ?? 0) * f
  }
  return out
}

// A mono 16-bit PCM WAV of these samples (-1..1) at rate, as bytes.
export function encodeWav(samples, rate = RATE) {
  const bytes = samples.length * 2
  const buf = new ArrayBuffer(44 + bytes)
  const v = new DataView(buf)
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)) }
  str(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); str(8, 'WAVE')
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true) // PCM
  v.setUint16(22, 1, true) // mono
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true)
  v.setUint16(32, 2, true); v.setUint16(34, 16, true)
  str(36, 'data'); v.setUint32(40, bytes, true)
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]))
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true)
  }
  return buf
}

// Where a slice starts and how long it is, s: inside the sound, at most 30 s.
export function sliceSpan(total, startSec = 0, durationSec = MAX_SEC) {
  const t = Math.max(0, Number(total) || 0)
  const start = Math.max(0, Math.min(Number(startSec) || 0, t))
  const dur = Math.max(0, Math.min(Number(durationSec) || 0, MAX_SEC, t - start))
  return { start, duration: dur }
}

// The part of a buffer from startSec for durationSec (at most 30.0 s) as the
// app's WAV: a Blob of type audio/wav.
export function sliceToWav(buffer, startSec = 0, durationSec = MAX_SEC) {
  return new Blob([sliceBytes(buffer, startSec, durationSec).wav], { type: 'audio/wav' })
}
function sliceBytes(buffer, startSec, durationSec) {
  const { start, duration } = sliceSpan(buffer.length / buffer.sampleRate, startSec, durationSec)
  const mono = monoSamples(buffer, start * buffer.sampleRate, duration * buffer.sampleRate)
  const samples = resample(mono, buffer.sampleRate, RATE).subarray(0, Math.floor(MAX_SEC * RATE))
  return { samples, wav: encodeWav(samples, RATE), ms: Math.round(samples.length / RATE * 1000) }
}

// A clip ready to keep: the WAV, its length in ms and its waveform (peaks).
export function makeClip(buffer, startSec = 0, durationSec = MAX_SEC) {
  const { samples, wav, ms } = sliceBytes(buffer, startSec, durationSec)
  return { blob: new Blob([wav], { type: 'audio/wav' }), ms, peaks: peaksOf(samples, PEAKS), samples }
}

// The loudest moment in each of n equal parts, 0 to 100 (scaled to the
// loudest part, so a quiet voice still draws a waveform; silence is all 0).
export function peaks(buffer, n = PEAKS) {
  return peaksOf(monoSamples(buffer), n)
}
export function peaksOf(samples, n = PEAKS) {
  const count = Math.max(1, Math.floor(n))
  const raw = new Array(count).fill(0)
  const len = samples.length
  if (!len) return raw
  for (let k = 0; k < count; k++) {
    const a = Math.floor(k * len / count)
    const b = Math.max(a + 1, Math.floor((k + 1) * len / count))
    let m = 0
    for (let i = a; i < b && i < len; i++) { const x = Math.abs(samples[i]); if (x > m) m = x }
    raw[k] = m
  }
  const top = Math.max(...raw)
  if (top < 1e-4) return raw.map(() => 0)
  return raw.map(x => Math.max(0, Math.min(100, Math.round(x / top * 100))))
}

// Stored peaks drawn at another count of bars (each bar the loudest it covers).
export function resamplePeaks(list, n) {
  const src = Array.isArray(list) ? list.map(x => Math.max(0, Math.min(100, Number(x) || 0))) : []
  const count = Math.max(0, Math.floor(n))
  if (!count) return []
  if (!src.length) return new Array(count).fill(0)
  const out = []
  for (let k = 0; k < count; k++) {
    const a = Math.floor(k * src.length / count)
    const b = Math.max(a + 1, Math.floor((k + 1) * src.length / count))
    let m = 0
    for (let i = a; i < b && i < src.length; i++) m = Math.max(m, src[i])
    out.push(m)
  }
  return out
}

// How many bars fit a width, each w px wide with gap px between.
export function barsFor(width, w = 3, gap = 3) {
  return Math.max(1, Math.floor((Math.max(0, width) + gap) / (w + gap)))
}

// The trim window: 30 s (or the whole, if shorter) inside a sound of total
// seconds, its start clamped to the ends.
export function clampWindow(start, total, win = MAX_SEC) {
  const t = Math.max(0, Number(total) || 0)
  const w = Math.min(win, t)
  return Math.max(0, Math.min(Number(start) || 0, t - w))
}
// "0:48–1:18"
export function rangeLabel(start, total, win = MAX_SEC) {
  const s = clampWindow(start, total, win)
  return `${formatTime(s)}–${formatTime(s + Math.min(win, total))}`
}

// A file the app won't try to open: over 40 MB, or not a sound by its type
// or name. -> null (fine) | 'large' | 'type'
const SOUND_EXT = /\.(mp3|m4a|wav|aac|mp4|caf|aif|aiff|ogg|oga|webm|flac)$/i
export function refuseFile(file) {
  if (!file) return 'type'
  if (file.size > MAX_FILE_BYTES) return 'large'
  const type = String(file.type || '')
  if (type && !type.startsWith('audio/') && !(type === 'video/mp4' && SOUND_EXT.test(file.name || ''))) return 'type'
  if (!type && !SOUND_EXT.test(file.name || '')) return 'type'
  return null
}

// A recording's container: mp4 where the browser records it (Safari), else
// webm. Either way it goes through the pipeline.
export function recorderType(isSupported = t => (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(t))) {
  for (const t of ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm']) if (isSupported(t)) return t
  return ''
}

// One AudioContext for decoding and for "play this part".
let ctx = null
export function audioContext() {
  if (ctx) return ctx
  const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext)
  if (!AC) return null
  ctx = new AC()
  return ctx
}

// A Blob or File decoded to an AudioBuffer (rejects when it can't be read).
export async function decodeAudio(blobOrFile) {
  const ac = audioContext()
  if (!ac) throw new Error('no audio here')
  const bytes = await blobOrFile.arrayBuffer()
  // the older WebKit form takes callbacks only
  return new Promise((resolve, reject) => {
    const p = ac.decodeAudioData(bytes, resolve, reject)
    if (p && typeof p.then === 'function') p.then(resolve, reject)
  })
}
