import { useEffect, useRef, useState } from 'react'
import { formatTime } from '../../lib/audio'
import * as player from '../../lib/soundPlayer'
import { signedSoundUrl, cachedSoundUrl } from '../../lib/store'
import { WaveBars } from '../../components/bloom/Wave'
import styles from './SoundOpen.module.css'

// Play a sound row now, inside the tap that opened it (a browser lets sound
// start only from a tap). Its signed URL is used at once if it is ready;
// else the player is woken in this tap and given the URL when it comes.
export function playRow(row) {
  if (!row?.audio_path) return
  const url = cachedSoundUrl(row.audio_path)
  player.play(row.id, url, { duration: (row.audio_ms || 0) / 1000 })
  if (!url) signedSoundUrl(row.audio_path).then(u => { if (u) player.setSource(row.id, u) })
}

// Sign the wall's sounds ahead, so a tap can play at once.
export function warmSounds(rows = []) {
  for (const r of rows) if (r?.kind === 'sound' && r.audio_path) signedSoundUrl(r.audio_path)
}

/* A sound opened in place (phase 14b): its waveform large (about 43 bars,
   4px wide; what has played is ink, the rest faint), the time, "pause" and
   "loop". The waveform is a slider: a tap pauses or plays, a drag moves
   through it, arrow keys move 2 seconds, Space plays or pauses. It stops
   when the card goes (fold, another card, leaving Today). */
// still: only its picture (the card beside the open one while a swipe is
// under way, phase 50): it follows no player, and loads and stops nothing.
export default function SoundOpen({ row, still = false }) {
  const [ps, setPs] = useState(player.getState())
  useEffect(() => (still ? undefined : player.subscribe(setPs)), [still])
  // when the card goes (fold, another card, leaving Today) its sound stops;
  // checked a moment later, so a remount in place (React's dev double
  // mount) doesn't stop the sound its own tap just started
  const live = useRef(false)
  useEffect(() => {
    if (still) return undefined
    live.current = true
    const id = row.id
    return () => { live.current = false; const n = player.getState().n; setTimeout(() => { if (!live.current) player.stop(id, n) }, 0) }
  }, [row.id, still])
  const mine = !still && ps.id === row.id
  const dur = (mine && ps.duration) || (row.audio_ms || 0) / 1000
  const time = mine ? Math.min(ps.time, dur) : 0
  const playing = mine && ps.playing
  const loop = mine ? ps.loop : false
  const waveRef = useRef(null)
  const drag = useRef(null)

  const start = () => playRow(row)
  const toggle = () => (mine ? player.toggle(row.id) : start())
  const seekTo = sec => { if (!mine) start(); player.seek(row.id, Math.max(0, Math.min(dur, sec))) }

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    drag.current = { x0: e.clientX, moved: false }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  function onPointerMove(e) {
    const d = drag.current
    if (!d) return
    if (Math.abs(e.clientX - d.x0) > 4) d.moved = true
    if (d.moved) seekAt(e.clientX)
  }
  function onPointerUp(e) {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (d.moved) seekAt(e.clientX)
    else toggle()
  }
  function seekAt(clientX) {
    const box = waveRef.current?.getBoundingClientRect()
    if (!box) return
    seekTo(player.timeAt(clientX - box.left, box.width, dur))
  }
  function onKeyDown(e) {
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); seekTo(time + 2) }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); seekTo(time - 2) }
    else if (e.key === 'Home') { e.preventDefault(); seekTo(0) }
    else if (e.key === 'End') { e.preventDefault(); seekTo(dur) }
    else if (e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); toggle() }
  }

  return (
    <div className={styles.sound}>
      <div
        ref={waveRef}
        className={styles.wave}
        role="slider"
        tabIndex={0}
        aria-label="the sound"
        aria-valuemin={0}
        aria-valuemax={Math.round(dur)}
        aria-valuenow={Math.round(time)}
        aria-valuetext={`${Math.floor(time)} seconds of ${Math.round(dur)}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => { drag.current = null }}
        onKeyDown={onKeyDown}
      >
        <WaveBars peaks={row.audio_peaks} fit barW={4} gap={4} played={dur ? time / dur : 0} dim={0.22} />
      </div>
      <div className={styles.controls}>
        <span className={styles.time}>{formatTime(time)} / {formatTime(dur)}</span>
        <span className={styles.buttons}>
          <button type="button" className={styles.play} onClick={toggle}>{playing ? 'pause' : 'play'}</button>
          <button type="button" className={styles.loop} aria-pressed={loop} onClick={() => { if (!mine) start(); player.setLoop(row.id, !loop) }}>loop</button>
        </span>
      </div>
    </div>
  )
}
