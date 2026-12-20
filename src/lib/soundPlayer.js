// One sound at a time (phase 14b): a single player for the whole app. Opening
// a sound card plays it; opening another stops the first. It stops when its
// card folds, when the person leaves Today, and when the app goes to the
// background. Nothing ever plays on load: play() is only called from a tap.
//
// The state is { id, playing, time, duration, loop, n } (n counts plays); subscribe(fn) hears
// every change. The element is made lazily (and can be swapped in tests with
// setAudioFactory).

const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAIlYAAESsAAACABAAZGF0YQAAAAA='

let makeAudio = () => (typeof Audio === 'function' ? new Audio() : null)
let el = null
let state = { id: null, playing: false, time: 0, duration: 0, loop: false, n: 0 }
const subs = new Set()

function emit(patch) {
  state = { ...state, ...patch }
  for (const fn of subs) fn(state)
}

function audio() {
  if (el) return el
  el = makeAudio()
  if (!el) return null
  el.preload = 'auto'
  el.addEventListener('timeupdate', () => { if (state.id) emit({ time: el.currentTime || 0 }) })
  el.addEventListener('loadedmetadata', () => { if (state.id && Number.isFinite(el.duration)) emit({ duration: el.duration }) })
  el.addEventListener('play', () => { if (state.id) emit({ playing: true }) })
  el.addEventListener('pause', () => { if (state.id) emit({ playing: false }) })
  el.addEventListener('ended', () => { if (state.id && !state.loop) emit({ playing: false, time: state.duration }) })
  return el
}

export function getState() { return state }
export function subscribe(fn) { subs.add(fn); return () => subs.delete(fn) }

// Play sound id from src (a URL), from the start. With no src yet (its URL is
// still being signed), the element is woken inside this tap so the browser
// lets it play when setSource gives it one. A sound starts with loop off.
export function play(id, src, { duration = 0, loop = false } = {}) {
  const a = audio()
  if (!a) return
  if (state.id && state.id !== id) a.pause()
  emit({ id, playing: !!src, time: 0, duration, loop, n: state.n + 1 })
  a.loop = !!loop
  if (src) {
    a.src = src
    try { a.currentTime = 0 } catch { /* not loaded */ }
    a.play()?.catch?.(() => { if (state.id === id) emit({ playing: false }) })
  } else {
    a.src = SILENT
    a.play()?.catch?.(() => {})
  }
}

// The URL for the sound that is waiting for it (ignored if another took over).
export function setSource(id, src) {
  const a = audio()
  if (!a || state.id !== id || !src) return
  a.src = src
  a.loop = !!state.loop
  try { a.currentTime = state.time || 0 } catch { /* not loaded */ }
  a.play()?.then?.(() => emit({ playing: true }))?.catch?.(() => { if (state.id === id) emit({ playing: false }) })
  emit({ playing: true })
}

export function pause(id) {
  if (!el || (id && state.id !== id)) return
  el.pause()
  emit({ playing: false })
}

export function resume(id) {
  if (!el || (id && state.id !== id)) return
  if (state.duration && state.time >= state.duration - 0.05) { try { el.currentTime = 0 } catch { /* */ } emit({ time: 0 }) }
  el.play()?.catch?.(() => emit({ playing: false }))
  emit({ playing: true })
}

export function toggle(id) {
  if (state.id !== id) return
  if (state.playing) pause(id); else resume(id)
}

// Move to sec (clamped to the clip).
export function seek(id, sec) {
  if (!el || state.id !== id) return
  const d = state.duration || el.duration || 0
  const t = Math.max(0, Math.min(Number(sec) || 0, d || Number(sec) || 0))
  try { el.currentTime = t } catch { /* not loaded */ }
  emit({ time: t })
}

export function setLoop(id, on) {
  if (state.id !== id) return
  if (el) el.loop = !!on
  emit({ loop: !!on })
}

// Stop: only sound id if given (a card folding stops its own sound, not one
// that has since taken over), or whatever plays. n: only if nothing has
// been played since that play.
export function stop(id, n) {
  if (id && state.id !== id) return
  if (n != null && state.n !== n) return
  if (el) { el.pause(); el.removeAttribute?.('src'); try { el.load?.() } catch { /* */ } }
  emit({ id: null, playing: false, time: 0, duration: 0 })
}

// the app going to the background stops it
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop() })
}

// Where a tap or a drag lands on the waveform, as a time: x px into a
// width-px wide waveform of duration seconds.
export function timeAt(x, width, duration) {
  if (!width || !duration) return 0
  return Math.max(0, Math.min(duration, (x / width) * duration))
}

// for tests
export function setAudioFactory(fn) { makeAudio = fn; el = null; state = { id: null, playing: false, time: 0, duration: 0, loop: false, n: state.n } }
