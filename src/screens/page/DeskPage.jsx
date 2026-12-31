import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { needName } from '../../lib/constants'
import { ANCHOR_LINE_NOTE, ROSE_CHIP_ON } from '../../lib/anchors'
import { readLineDraft, timeLabel } from '../../lib/dayLines'
import { moveOldPageDraft } from '../../lib/oldPageDraft'
import { useEscapeLayer } from '../../lib/escape'
import { Chip, AnchorMark } from '../../components/bloom/index.jsx'
import { useLineWriter } from '../write/useLineWriter'
import { moodWord } from '../write/LineWrite'
import { useOwnTags, OwnTagPicker } from '../write/OwnTag'
import styles from './DeskPage.module.css'
import { usePageSide } from '../../lib/pageSide'
import { thornsOn } from '../../lib/thorns'
import ThornBox from '../thorns/ThornBox'
import { thornPane } from '../thorns/thornWords'

const MAX = 20000
const draftKey = userId => `bloom.lineDraft.${userId || 'anon'}`
const countWords = text => (text.trim() ? text.trim().split(/\s+/).length : 0)
// "tuesday, december 29"
const dateLine = d => d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).toLowerCase()

// where the cursor was, kept while the page is away (the window went narrow
// and came back): only if the words are still the same
let lastCursor = null

/* The words: a textarea over a mirror. The textarea holds the real text (so
   the browser's undo, spell check and selection are its own) but paints
   nothing; the mirror under it paints the same text in the same type, which
   is what lets every paragraph but the cursor's fade in focus. */
function Words({ text, onText, sel, onSel, fieldRef, caretRef, onKeyDown, onFocus, onBlur }) {
  const at = Math.min(sel, text.length)
  const start = text.lastIndexOf('\n', at - 1) + 1
  const nl = text.indexOf('\n', at)
  const end = nl === -1 ? text.length : nl
  return (
    <div className={styles.paper}>
      <div className={styles.mirror} aria-hidden="true">
        {start > 0 && <span className={styles.other}>{text.slice(0, start)}</span>}
        <span className={styles.current}>{text.slice(start, at)}<i ref={caretRef} className={styles.caretMark} />{text.slice(at, end)}</span>
        {end < text.length && <span className={styles.other}>{text.slice(end)}</span>}
        {'​'}
      </div>
      {!text && <div className={styles.empty} aria-hidden="true">start anywhere.</div>}
      <textarea
        ref={fieldRef}
        id="desk-page-field"
        className={styles.field}
        aria-label="write about your day"
        value={text}
        maxLength={MAX}
        spellCheck
        onChange={e => { onText(e.target.value); onSel(e.target.selectionStart) }}
        onSelect={e => onSel(e.target.selectionStart)}
        onKeyDown={onKeyDown}
        onFocus={onFocus}
        onBlur={onBlur}
      />
    </div>
  )
}

// A long name of the person's own (their tag, a need they made) is cut in
// the foot at about 16 characters. The whole name stays in the chip's label,
// for a screen reader, and in the picker.
const FOOT_NAME = 16
export const short = name => {
  const chars = [...String(name || '')]
  return chars.length > FOOT_NAME ? `${chars.slice(0, FOOT_NAME - 1).join('').trimEnd()}…` : chars.join('')
}

/* The phone's tags, in the foot: anchors, on today, a need, your own tag.
   What is chosen comes first. "+ need" and "+ your tag" open over the foot.
   (phase 49b2) When the window is narrow the word count leaves first; if the
   tags still do not fit, their row scrolls sideways inside itself. The
   button never shrinks or moves. */
export function PageTags({ tags, setTags, needs, userId }) {
  const [open, setOpen] = useState(null) // 'need' | 'tag' | null
  const own = useOwnTags(userId)
  const boxRef = useRef(null)
  const set = patch => setTags(t => ({ ...t, ...patch }))
  useEscapeLayer(() => setOpen(null), !!open)
  useEffect(() => {
    if (!open) return undefined
    const away = e => { if (!boxRef.current?.contains(e.target)) setOpen(null) }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [open])
  const chips = [
    { key: 'today', on: tags.onToday, el: <Chip key="today" small on={tags.onToday} onClick={() => set({ onToday: !tags.onToday })}>on today</Chip> },
    { key: 'need', on: !!tags.needId, el: (
      <Chip key="need" small on={!!tags.needId} aria-expanded={open === 'need'} onClick={() => setOpen(open === 'need' ? null : 'need')} aria-label={tags.needId ? `need: ${needName(tags.needId)}, change it` : 'add a need'}>
        {tags.needId ? short(needName(tags.needId)) : '+ need'}
      </Chip>
    ) },
    { key: 'tag', on: !!tags.custom, el: (
      <Chip key="tag" small on={!!tags.custom} aria-expanded={open === 'tag'} onClick={() => setOpen(open === 'tag' ? null : 'tag')} aria-label={tags.custom ? `your tag: ${tags.custom}, change it` : 'add your tag'}>
        {tags.custom ? short(tags.custom) : '+ your tag'}
      </Chip>
    ) },
  ]
  return (
    <div
      ref={boxRef}
      className={styles.tags}
      role="group"
      aria-label="tags (optional)"
    >
      {/* (51e) a line is made a rose from the line itself, not here. A draft
          that already has it on keeps it, and this says so. */}
      {tags.anchor && <span className={styles.roseNote} data-note="anchor" title={ANCHOR_LINE_NOTE}><AnchorMark size={20} />{ROSE_CHIP_ON}</span>}
      {[...chips.filter(c => c.on), ...chips.filter(c => !c.on)].map(c => c.el)}
      {open === 'need' && (
        <div className={styles.over} role="group" aria-label="your needs">
          {needs.length === 0 && <p className={styles.overNote}>no needs on your mandala yet.</p>}
          {needs.map(n => (
            <Chip key={n.id} small on={tags.needId === n.id} onClick={() => { set({ needId: tags.needId === n.id ? null : n.id }); setOpen(null) }}>{n.name}</Chip>
          ))}
        </div>
      )}
      {open === 'tag' && (
        <div className={styles.over}>
          <OwnTagPicker tags={own.tags} add={own.add} value={tags.custom} onPick={label => { set({ custom: label }); setOpen(null) }} />
        </div>
      )}
    </div>
  )
}

/* Your page (phase 49b): the right side of a desktop, always there. It is the
   phone's writer (useLineWriter, as the section at the end of Today on a
   phone): the same draft, tags, feeling, day, outbox and events, so what is
   added shows in "your day" at once. Just a page: no prompts, no rooms, no
   timer, nothing suggested or filled in.

   The top line (level with the sidebar's): the date, the time and how this
   part of the day feels, from the check-in; "focus" at the right. The foot
   (level with the bottom bar): the tags, the word count and "add to your
   day". While typing both fade; moving the pointer brings them back.

   Focus (⌘. or the word): the sidebar, the top line and the foot leave, the
   column widens, and every paragraph but the cursor's fades. Escape or ⌘.
   brings it all back. Escape never turns focus on. ⌘↵ adds, in or out of it.

     focus, setFocus   App's: it is the one that moves the sidebar away
     covered           something is open over the page (phase 49c: an entry,
                       a past day's page, a bloom). The page stays as it is
                       underneath, words, tags and the place of the cursor,
                       but takes no keys; when it is uncovered the cursor is
                       back where it was.
     children          what is over the page, and the host for what a screen
                       draws on this side */
export default function DeskPage({ state, logMood, focus, setFocus, covered = false, children }) {
  const side = usePageSide()
  const userId = state.userId
  // words left on the old desktop page come along, once, before the draft is read
  useState(() => moveOldPageDraft(userId))

  const fieldRef = useRef(null)
  const caretRef = useRef(null)
  const w = useLineWriter({
    state,
    logMood,
    inPlace: true,
    // the page empties and the cursor stays
    onSaved: () => { setSel(0); setQuiet(false); fieldRef.current?.focus({ preventScroll: true }) },
  })
  const { text, setText, tags, setTags } = w
  const [sel, setSel] = useState(() => (lastCursor && lastCursor.text === text ? lastCursor.start : text.length))
  const [quiet, setQuiet] = useState(false)

  // the time moves on while the page sits open
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 20_000)
    return () => clearInterval(t)
  }, [])

  // Kept as it is typed: at once here, not 400ms later, so the words are on
  // the device before anything else can read the draft (the window going
  // narrow puts the phone's own field in this one's place).
  const first = useRef(true)
  useLayoutEffect(() => {
    if (first.current) { first.current = false; return }
    w.keepDraft()
  }, [text, tags.onToday, tags.anchor, tags.needId, tags.custom])

  // The window came from narrow: the phone's field wrote its last keys as it
  // left, after this page had read the draft. Read it once more.
  useEffect(() => {
    const d = readLineDraft(userId)
    if (d && d.text !== text) {
      setText(d.text)
      setTags({ onToday: d.onToday, anchor: d.anchor, needId: d.needId, custom: d.custom })
      setSel(d.text.length)
    }
  }, [])

  // Another window of the app on this device changed the draft: this page
  // takes it, unless it is the one being typed in (a key in the last few
  // seconds). So two windows never hold two different pages for long, and
  // the one in use is never changed under the cursor.
  const typedAt = useRef(0)
  useEffect(() => {
    const onStorage = e => {
      if (e.key !== draftKey(userId) || Date.now() - typedAt.current < 3000) return
      const d = readLineDraft(userId)
      setText(d?.text || '')
      setTags({ onToday: !!d?.onToday, anchor: !!d?.anchor, needId: d?.needId || null, custom: d?.custom || null })
      setSel((d?.text || '').length)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [userId])

  // ready to type when the app opens (unless something else already has the cursor)
  useEffect(() => {
    const el = fieldRef.current
    const at = document.activeElement
    if (!el || (at && at !== document.body)) return
    el.focus({ preventScroll: true })
    const same = lastCursor && lastCursor.text === el.value
    try { el.setSelectionRange(same ? lastCursor.start : el.value.length, same ? lastCursor.end : el.value.length) } catch { /* not a text field */ }
  }, [])
  // where the cursor is, for when the page comes back (read off the field
  // itself as the page goes)
  useLayoutEffect(() => {
    const el = fieldRef.current
    return () => { if (el) lastCursor = { text: el.value, start: el.selectionStart, end: el.selectionEnd } }
  }, [])

  // "write" from the add sheet, on a desktop, is this page
  useEffect(() => {
    const onAsk = () => fieldRef.current?.focus({ preventScroll: true })
    window.addEventListener('maslow:focus-page', onAsk)
    return () => window.removeEventListener('maslow:focus-page', onAsk)
  }, [])

  // the cursor's line stays in view as the page grows
  useLayoutEffect(() => {
    if (document.activeElement !== fieldRef.current) return
    try { caretRef.current?.scrollIntoView({ block: 'nearest' }) } catch { /* nowhere to scroll */ }
  }, [text, sel, focus])

  // ⌘. turns focus on and off; Escape only ever turns it off
  const focusRef = useRef(focus)
  focusRef.current = focus
  const coveredRef = useRef(covered)
  coveredRef.current = covered
  // covered: focus goes (the sidebar comes back). Uncovered: the cursor is
  // in the page again, where it was (the field was never taken away).
  const wasCovered = useRef(false)
  useEffect(() => {
    if (covered) setFocus(false)
    else if (wasCovered.current) fieldRef.current?.focus({ preventScroll: true })
    wasCovered.current = covered
  }, [covered, setFocus])
  useEffect(() => {
    const onKey = e => {
      if (e.key === '.' && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) {
        if (coveredRef.current) return
        e.preventDefault()
        setFocus(!focusRef.current)
        fieldRef.current?.focus({ preventScroll: true })
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [setFocus])
  // (a layer only while focus is on, so Escape can never turn it on; anything
  // opened since is over it and closes first: lib/escape)
  useEscapeLayer(() => setFocus(false), focus)
  // (the page going away takes focus with it: the sidebar must come back)
  useEffect(() => () => setFocus(false), [setFocus])

  function onKeyDown(e) {
    // (not a key from what is over the page: that is its own to add)
    if (covered || e.target.closest?.('[data-page-pane], [data-page-host]')) return
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); w.save() }
  }
  const away = covered ? { inert: '' } : {}
  // a click anywhere on the white is a click on the page
  function onPaperDown(e) {
    if (e.target.closest('textarea, button, input, a, [role="group"]')) return
    e.preventDefault()
    const el = fieldRef.current
    if (!el) return
    el.focus({ preventScroll: true })
    try { el.setSelectionRange(el.value.length, el.value.length) } catch { /* not a text field */ }
    setSel(el.value.length)
  }

  const words = countWords(text)
  const feeling = moodWord(w.band, w.feeling)
  const stamp = [dateLine(now), timeLabel(now), feeling].filter(Boolean).join(' · ')

  const focusWord = (
    <button type="button" className={styles.word} aria-pressed={focus} onClick={() => { setFocus(true); fieldRef.current?.focus({ preventScroll: true }) }}>
      focus <kbd className={styles.kbd}>⌘.</kbd>
    </button>
  )

  return (
    <div
      className={styles.page}
      data-desk-page=""
      data-focus={focus ? '' : undefined}
      data-quiet={quiet && !focus ? '' : undefined}
      onPointerMove={() => { if (quiet) setQuiet(false) }}
      onKeyDown={onKeyDown}
    >
      <div className={styles.top} data-page-top="" {...away}>
        <span className={styles.stamp} data-page-stamp="">{stamp}</span>
        {/* (phase 52e) the thorn box, before "focus": only for an account
            with thorns switched on. It turns this whole side to ink; the
            page and its draft stay underneath, as they are. */}
        {thornsOn(state) && side
          ? <span className={styles.topRight}><ThornBox onClick={() => side.openPane(thornPane('new'))} />{focusWord}</span>
          : focusWord}
      </div>
      {focus && (
        <button type="button" className={styles.esc} onClick={() => { setFocus(false); fieldRef.current?.focus({ preventScroll: true }) }} aria-label="leave focus">esc</button>
      )}
      <div className={styles.scroll} onMouseDown={onPaperDown} data-page-scroll="" {...away}>
        <div className={styles.column} data-page-column="">
          <Words
            text={text}
            onText={v => { typedAt.current = Date.now(); setText(v); if (!quiet) setQuiet(true) }}
            sel={sel}
            onSel={setSel}
            fieldRef={fieldRef}
            caretRef={caretRef}
            onBlur={() => setQuiet(false)}
          />
        </div>
      </div>
      <div className={styles.foot} data-page-foot="" {...away}>
        <PageTags key={w.round} tags={tags} setTags={setTags} needs={w.needs} userId={userId} />
        {/* the count takes what room is left, and is not drawn when it does not fit */}
        <div className={styles.room} data-page-room="">
          <span className={styles.count} data-page-count="">{words === 0 ? 'kept as you type' : `${words} ${words === 1 ? 'word' : 'words'}`}</span>
        </div>
        <button type="button" className={styles.add} data-page-add="" onClick={() => w.save()} disabled={!w.ready}>
          {w.saving ? 'adding…' : words === 0 ? 'add' : 'add to your day'} <kbd className={styles.kbd}>⌘↵</kbd>
        </button>
        {w.error && <p className={styles.error} role="alert">{w.error}</p>}
      </div>
      {children}
    </div>
  )
}
