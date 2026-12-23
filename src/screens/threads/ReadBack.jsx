import { useEffect, useRef, useState } from 'react'
import { needName } from '../../lib/constants'
import { shortDate } from '../../lib/bloom'
import { formatClock } from '../../lib/formatTime'
import { tileKind, tileMarks } from '../../lib/todayBloom'
import { tagOf, isBloom } from '../../lib/threads'
import { setJournalOnToday } from '../../lib/store'
import { PALETTE, shownBg, onDark } from '../../lib/wordsStyle'
import { overlayText } from '../../lib/overlay'
import * as player from '../../lib/soundPlayer'
import ImageWithOverlay from '../../components/bloom/ImageWithOverlay'
import { Chip, Label, markedText } from '../../components/bloom/index.jsx'
import { useScrollEdit, ScrollEditForm, PictureActions } from '../scroll/ScrollEditForm'
import SoundOpen from '../today/SoundOpen'
import RetagSheet from './RetagSheet'
import styles from './Threads.module.css'

const HEX = Object.fromEntries(PALETTE.map(p => [p.key, p.hex]))

/* Read it back (15c): the current result, one thing at a time. "← stop", "3
   of 9 · restless and rest", a dash for each thing, the thing large on a
   white card with its date and tags, then rewrite (the edit form), retag
   (mood, need, your tags) and, for a bloom, "on today" (a toggle); back and
   next. After the last one: if something was rewritten or retagged here, a
   plain count of it (nothing scored) and "back to threads"; if nothing
   was, it closes like "← stop" (31d).
     ids       the things, in order, as they were when it started
     rows      every row (live: a change made here shows here)
     label     what they are ("restless and rest", "december")
     state     the person's (canvas, userId)
     tags      their own tags' labels
     onStop() */
export default function ReadBack({ ids, rows, label, state, tags = [], onStop }) {
  const [at, setAt] = useState(0)
  const [editing, setEditing] = useState(false)
  const [sheet, setSheet] = useState(null) // 'retag' | null
  const [todayError, setTodayError] = useState(null)
  const [rewrote, setRewrote] = useState(() => new Set())
  const [retagged, setRetagged] = useState(() => new Set())
  const top = useRef(null)
  const live = ids.filter(id => rows.some(r => r.id === id)) // a thing deleted here drops out
  const n = live.length
  const done = at >= n
  const row = done ? null : rows.find(r => r.id === live[at])

  // nothing rewritten or retagged: there is no end to show, it just closes (31d)
  const unchanged = rewrote.size === 0 && retagged.size === 0
  const quiet = done && unchanged

  useEffect(() => { top.current?.focus({ preventScroll: true }); window.scrollTo?.(0, 0) }, [at])
  useEffect(() => () => player.stop(), [])
  // the last thing was deleted here, with nothing else changed: close as well
  useEffect(() => { if (quiet) onStop() }, [quiet]) // only when it turns quiet, not each time onStop is a new function

  function go(i) {
    player.stop()
    // past the last one with nothing changed: straight back, never the end screen
    if (i >= n && unchanged) { onStop(); return }
    setEditing(false); setSheet(null); setTodayError(null); setAt(Math.max(0, Math.min(n, i)))
  }
  // a bloom on or off today, at once; its need stays. The row here is live:
  // the saved change comes back through maslow:entry-updated.
  async function toggleToday(r) {
    setTodayError(null)
    const next = !r.on_today
    const { error } = await setJournalOnToday(r.id, next)
    if (error) { setTodayError('couldn’t change that. try again.'); return }
    window.dispatchEvent(new CustomEvent('maslow:entry-updated', { detail: { entry: { ...r, on_today: next } } }))
  }
  function onKeyDown(e) {
    if (editing || sheet) return
    if (e.key === 'Escape') { e.preventDefault(); onStop() }
  }

  if (quiet) return null
  if (done) {
    return (
      <div className={styles.read} onKeyDown={onKeyDown}>
        <div className={styles.readTop}>
          <button ref={top} type="button" className={styles.link} onClick={onStop}>← stop</button>
        </div>
        <div className={styles.readEnd}>
          <p className={styles.readEndLine}>you rewrote {rewrote.size} and retagged {retagged.size}.</p>
          <button type="button" className={styles.solid} onClick={onStop}>back to threads</button>
        </div>
      </div>
    )
  }

  const tagLine = ['mood', 'need', 'tag'].map(t => tagOf(row, t)).map((v, i) => (v && i === 1 ? needName(v) : v)).filter(Boolean).join(' · ')
  const when = [shortDate(row.date_key || row.created_at), row.created_at ? formatClock(row.created_at).toLowerCase() : ''].filter(Boolean).join(' · ')

  return (
    <div className={styles.read} onKeyDown={onKeyDown} aria-label={`read it back: ${label}`} role="region">
      <div className={styles.readTop}>
        <button ref={top} type="button" className={styles.link} onClick={onStop}>← stop</button>
        <Label faint aria-live="polite">{at + 1} of {n} · {label}</Label>
      </div>
      <div className={styles.dashes} aria-hidden="true">
        {live.map((id, i) => <i key={id} className={`${styles.dash} ${i <= at ? styles.dashOn : ''}`} />)}
      </div>

      <div className={styles.readCard}>
        <div className={styles.readHead}>
          <Label faint>{when}</Label>
          <Label faint>{tagLine || 'no tags'}</Label>
        </div>
        {editing
          ? <ReadEdit key={row.id} row={row} canvas={state.canvas} userId={state.userId} onDone={changed => { if (changed) setRewrote(s => new Set(s).add(row.id)); setEditing(false) }} />
          : <ReadThing row={row} />}
      </div>

      {!editing && (
        <>
          <div className={styles.readActions} role="group" aria-label="this thing">
            <Chip small onClick={() => setEditing(true)}>rewrite</Chip>
            <Chip small onClick={() => setSheet('retag')} aria-haspopup="dialog">retag</Chip>
            {isBloom(row) && <Chip small on={!!row.on_today} onClick={() => toggleToday(row)}>on today</Chip>}
          </div>
          <div className={styles.readNav}>
            <button type="button" className={styles.link} onClick={() => go(at - 1)} disabled={at === 0}>back</button>
            <button type="button" className={styles.solid} onClick={() => go(at + 1)}>{at + 1 === n ? 'done →' : 'next →'}</button>
          </div>
        </>
      )}

      {sheet === 'retag' && (
        <RetagSheet row={row} canvas={state.canvas} tags={tags} userId={state.userId} withAnchor onClose={changed => { if (changed) setRetagged(s => new Set(s).add(row.id)); setSheet(null) }} />
      )}
      {todayError && <Label as="p" role="alert">{todayError}</Label>}
    </div>
  )
}

// The thing itself, large: a photo whole, a sound to play, a link's line,
// or the words on their own background with their marks.
function ReadThing({ row }) {
  const kind = tileKind(row)
  const text = (row.entry || '').trim()
  if (kind === 'photo' && row.image_url) {
    return (
      <div className={styles.readImg}>
        <ImageWithOverlay src={row.image_url} overlay={row.overlay} fit="contain" alt={overlayText(row.overlay) || 'photo'} />
      </div>
    )
  }
  if (kind === 'sound') {
    return (
      <>
        <SoundOpen row={row} />
        {text && <p className={styles.readLine}>{text}</p>}
      </>
    )
  }
  if (kind === 'link') {
    return (
      <>
        <p className={styles.readWords}>{row.link_title || row.link_url}</p>
        {row.link_url && <a className={styles.readUrl} href={row.link_url} target="_blank" rel="noopener noreferrer">{row.link_url} ↗</a>}
      </>
    )
  }
  const bg = shownBg(kind, row.tile_bg)
  const words = text || row.quoted_text || ''
  return (
    <div className={styles.readField} style={{ background: HEX[bg] || HEX.white, color: onDark(bg) ? '#FFFFFF' : undefined }}>
      <p className={styles.readWords}>{kind === 'quote' ? <>“{markedText(words, tileMarks(row))}”</> : markedText(words, tileMarks(row))}</p>
      {kind === 'quote' && row.link_title && <Label as="p" className={styles.readSource}>{row.link_title}</Label>}
    </div>
  )
}

// Rewrite: the scroll's own editor, in the card. onDone(changed).
function ReadEdit({ row, canvas, userId, onDone }) {
  const edit = useScrollEdit(row, { bloom: true, onSaved: () => onDone(true), onDeleted: () => onDone(false), onClose: () => onDone(false) })
  const box = useRef(null)
  useEffect(() => { box.current?.querySelector('textarea, input')?.focus({ preventScroll: true }) }, [])
  return (
    <div ref={box} className={styles.readEdit} onKeyDown={e => { if (e.key === 'Escape' && !edit.editing && !edit.marking) { e.stopPropagation(); onDone(false) } }}>
      {row.image_url && edit.kind === 'photo' && (
        <div className={styles.readImg}>
          <ImageWithOverlay src={row.image_url} overlay={edit.overlay} show={!edit.showOriginal} fit="contain" alt="photo" />
        </div>
      )}
      <PictureActions edit={edit} />
      <ScrollEditForm edit={edit} canvas={canvas} userId={userId} idPrefix={`read-${row.id}`} withAnchor />
    </div>
  )
}
