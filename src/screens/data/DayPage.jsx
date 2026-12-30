import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import OverBody from '../../components/OverBody'
import { BANDS, BAND_LABEL, FEELINGS } from '../../lib/frequency'
import { dayCount } from '../../lib/dataBloom'
import { dayNeeds, daySlots, dayAnswers, dayNeighbours, dayTitle } from '../../lib/dayPage'
import { answerGroups, isEntry } from '../../lib/lookBack'
import { isBloom } from '../../lib/threads'
import { loadDayRows } from '../../lib/store'
import { useSheet } from '../today/useSheet'
import { NeedsSignal } from '../../components/bloom/SignalBar'
import { Label } from '../../components/bloom/index.jsx'
import SectionHead from '../today/SectionHead'
import { OpenCards } from '../today/OpenCard'
import { useOpenSet } from '../../lib/openSet'
import { EntryItem, SmallBloom } from '../threads/Entries'
import styles from './DayPage.module.css'

/* A day, opened (phase 46): from the chart and from the calendar, on a phone
   and on a desktop. It takes the place of the read-only day sheet. On a
   phone it is a full page over the app and its tab bar; on a desktop a
   panel in the middle. Focus goes to the date and back to what opened it;
   Escape and "close ×" close it (useSheet, the shared sheet behaviour).

   Top: the day before and the day after, stopping at the person's first day
   and at today, and "close ×". Then the date, "7 of 10 practices" and its
   segments, and three parts:

   what you did    every placed need that had started by that day, in Today's
                   order, with all its practices as chips. A tap saves at
                   once, through the functions Today uses with that day's
                   date; a second tap takes it off. A chip is never behind
                   another tap.
   how it felt     optional. Each part of the day (for today, the parts that
                   have begun) with good, fine, bad, and under a chosen one
                   its four feelings. A second tap on the chosen mood clears
                   that part of the day.
   what you wrote  that day's entries whole, and its blooms as small tiles;
                   "+ add an entry" opens the write screen for that day.

   Nothing is suggested or filled in, and a day with nothing is a day with
   nothing: no word for it, and nothing asks for it to be filled.
     state      the app's (userId, canvas, moods)
     ctx, by    dataContext(...), moodsByDay(...)
     dk         the day
     onDay      dk => void: the arrows
     onClose    () => void
     onWrite    dk => void: "+ add an entry"
     actions    { checkIn, clearPracticeCheckins, logMood, clearMood } */
export default function DayPage({ state, ctx, dk, onDay, onClose, onWrite, actions = {}, desk = false }) {
  const userId = state?.userId
  const { checkIn, clearPracticeCheckins, logMood, clearMood } = actions
  const [ask, setAsk] = useState(null) // what is asked before something is taken off: { key, words, go }
  // (while a card is open over it, Escape is the card's)
  const { headRef } = useSheet({ onClose, desk: true })
  const bodyRef = useRef(null)

  const count = dayCount(ctx, dk)
  const needs = useMemo(() => dayNeeds(ctx, dk), [ctx, dk])
  const near = dayNeighbours(ctx, dk)
  const slots = daySlots(dk, ctx.todayKey)
  const answers = dayAnswers(state?.moods, dk, slots)

  // moving to another day starts at its top, with nothing left open
  useLayoutEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0
    setAsk(null)
    card.close()
  }, [dk])

  // ── what you wrote: that day's rows, and what waits to be sent for it ──
  const [written, setWritten] = useState({ dk: null, rows: [], failed: false })
  const [again, setAgain] = useState(0) // "try again" after a load that failed
  useEffect(() => {
    if (!userId) { setWritten({ dk, rows: [], failed: false }); return undefined }
    let live = true
    loadDayRows(userId, dk).then(r => { if (live) setWritten({ dk, rows: r.rows || [], failed: !!r.failed }) })
    const onDeleted = e => { const id = e.detail?.id; if (id) setWritten(w => ({ ...w, rows: w.rows.filter(r => r.id !== id) })) }
    // (phase 49c) an entry added for this day while it is open (a desktop
    // writes it on the right, with this page still beside it)
    const onAdded = e => {
      const row = e.detail?.entry
      if (!row?.id || (e.detail?.dateKey || row.date_key) !== dk) return
      setWritten(w => (w.dk !== dk || w.rows.some(r => r.id === row.id) ? w : { ...w, rows: [...w.rows, { ...row, date_key: row.date_key || dk }] }))
    }
    window.addEventListener('maslow:entry-deleted', onDeleted)
    window.addEventListener('maslow:entry-added', onAdded)
    return () => { live = false; window.removeEventListener('maslow:entry-deleted', onDeleted); window.removeEventListener('maslow:entry-added', onAdded) }
  }, [userId, dk, again])
  const retry = () => { setWritten(w => ({ ...w, dk: null })); setAgain(n => n + 1) }
  const loaded = written.dk === dk
  const rows = loaded ? written.rows : []
  const entries = rows.filter(r => isEntry(r) && String(r.entry || '').trim())
  const blooms = rows.filter(isBloom)
  const { under } = answerGroups(rows)
  // the entry or bloom opened as a card. A bloom is one of the day's blooms
  // (phase 50): the next and the one before are a swipe away. An entry
  // opens alone.
  const card = useOpenSet({ rowOf: id => rows.find(r => r.id === id) || null })
  const bloomIds = blooms.map(r => r.id)
  // an entry that answers another of the day's sits under it, not on its own
  const tops = entries.filter(r => !r.continues_id || !rows.some(p => p.id === r.continues_id))

  // ── what you did ──
  function tapChip(need, mode, chip) {
    setAsk(null)
    if (!chip.on) {
      if (chip.gone) return
      // one row for a practice on a day, with that day's date, and no detail:
      // done, as Today counts a practice that has a check
      checkIn?.(need.id, chip.label, mode, dk, chip.practice.id || null)
      return
    }
    const off = () => {
      // (by the words each check was made with: a practice renamed since
      // then still has its checks under the old name)
      for (const text of new Set(chip.entries.map(e => e.practice_text))) clearPracticeCheckins?.(need.id, text, dk)
      setAsk(null)
    }
    if (chip.ask) setAsk({ key: `${need.id}:${chip.key}`, need: need.id, words: chip.ask, go: off })
    else off()
  }

  // ── how it felt ──
  function tapBand(slot, band) {
    setAsk(null)
    const now = answers[slot]
    if (now?.band === band) {
      const clear = () => { clearMood?.(userId, slot, dk); setAsk(null) }
      // its note goes with it: asked once
      if (now.note) setAsk({ key: `mood:${slot}`, slot, words: `clear ${slot}, and its note?`, yes: 'clear', go: clear })
      else clear()
      return
    }
    // (a note already on that part of the day stays)
    logMood?.(userId, slot, band, now?.note || null, dk, null)
  }
  function tapFeeling(slot, feeling) {
    const now = answers[slot]
    if (!now) return
    logMood?.(userId, slot, now.band, now.note || null, dk, now.feeling === feeling ? null : feeling)
  }

  // asked once, in place, under what it is about
  const asked = a => (
    <div className={styles.ask} role="group" aria-label={a.words} data-ask="">
      <span className={styles.askWords}>{a.words}</span>
      <span className={styles.askGo}>
        <button type="button" className={styles.askBtn} onClick={a.go} autoFocus data-ask-yes="">{a.yes || 'take off'}</button>
        <button type="button" className={styles.askBtn} onClick={() => setAsk(null)} data-ask-no="">keep</button>
      </span>
    </div>
  )
  const segs = (done, total, small = false) => (
    <span className={`${styles.segs} ${small ? styles.segsSmall : ''}`} aria-hidden="true" data-segs={`${done}/${total}`}>
      {Array.from({ length: total }, (_, i) => <i key={i} className={i < done ? styles.segOn : ''} />)}
    </span>
  )
  // a day from before any need began asks for nothing: its count is left unsaid
  const counted = count.total > 0

  return (
    <OverBody>
    <div className={`${styles.layer} ${desk ? styles.layerDesk : ''}`} data-day-page={dk}>
      {desk && <div className={styles.dim} onClick={onClose} aria-hidden="true" />}
      <div className={`${styles.page} ${desk ? styles.pageDesk : ''}`} role="dialog" aria-modal="true" aria-labelledby="day-page-title">
        <div className={styles.top}>
          <span className={styles.steps}>
            <button type="button" className={styles.step} onClick={() => near.before && onDay(near.before.dk)} disabled={!near.before} aria-label={near.before ? `the day before, ${near.before.label}` : 'the day before'} data-step="before">
              <span aria-hidden="true">← </span>{near.before ? near.before.label : ''}
            </button>
            <button type="button" className={styles.step} onClick={() => near.after && onDay(near.after.dk)} disabled={!near.after} aria-label={near.after ? `the day after, ${near.after.label}` : 'the day after'} data-step="after">
              {near.after ? near.after.label : ''}<span aria-hidden="true"> →</span>
            </button>
          </span>
          <button type="button" className={styles.close} onClick={onClose}>close ×</button>
        </div>
        <div className={styles.body} ref={bodyRef} data-day-body="">
          <h2 id="day-page-title" ref={headRef} tabIndex={-1} className={styles.title}>{dayTitle(dk)}</h2>
          {counted && (
            <div className={styles.count}>
              <Label className={styles.lower} data-day-count="">{count.done} of {count.total} practices</Label>
              {segs(count.done, count.total)}
            </div>
          )}

          <section aria-labelledby="day-did">
            <SectionHead id="day-did" desk={desk}>what you did</SectionHead>
            {needs.length === 0 ? (
              <p className={styles.quiet}>no needs had begun that day.</p>
            ) : needs.map(n => (
              <div key={n.need.id} className={styles.need} role="group" aria-label={`${n.need.name}, ${n.done} of ${n.total}`} data-need={n.need.id}>
                <div className={styles.needTop}>
                  <span className={styles.needName}>{n.need.name}</span>
                  {segs(n.done, n.total, true)}
                </div>
                <div className={styles.chips}>
                  {n.chips.map(c => (
                    <button
                      key={c.key}
                      type="button"
                      className={`${styles.chip} ${c.on ? styles.chipOn : ''}`}
                      aria-pressed={c.on}
                      onClick={() => tapChip(n.need, n.mode, c)}
                      data-chip={c.key}
                    >
                      <span className={styles.chipName}>{c.label}</span>
                      {c.small && <span className={styles.chipSmall}>{c.small}</span>}
                    </button>
                  ))}
                </div>
                {n.chips.length === 0 && <p className={styles.quiet}>no practices for {n.need.name} yet.</p>}
                {ask?.need === n.need.id && asked(ask)}
              </div>
            ))}
          </section>

          {slots.length > 0 && (
            <section aria-labelledby="day-felt">
              <SectionHead id="day-felt" desk={desk} action={<Label faint className={styles.lower}>optional</Label>}>how it felt</SectionHead>
              {slots.map(slot => {
                const now = answers[slot]
                return (
                  <div key={slot} className={styles.slot} data-slot={slot}>
                    <div className={styles.slotRow} role="group" aria-label={`${slot}, how it felt`}>
                      <Label faint className={`${styles.lower} ${styles.slotName}`}>{slot}</Label>
                      <span className={styles.bands}>
                        {BANDS.map(b => (
                          <button key={b} type="button" className={`${styles.chip} ${now?.band === b ? styles.chipOn : ''}`} aria-pressed={now?.band === b} onClick={() => tapBand(slot, b)} data-band={b}>{BAND_LABEL[b]}</button>
                        ))}
                      </span>
                    </div>
                    {now && (
                      <div className={styles.feelings} role="group" aria-label={`${slot}, ${BAND_LABEL[now.band]}, in a word (optional)`}>
                        {FEELINGS[now.band].map(f => (
                          <button key={f} type="button" className={`${styles.chip} ${styles.chipS} ${now.feeling === f ? styles.chipOn : ''}`} aria-pressed={now.feeling === f} onClick={() => tapFeeling(slot, f)} data-feeling={f}>{f}</button>
                        ))}
                      </div>
                    )}
                    {ask?.slot === slot && asked(ask)}
                  </div>
                )
              })}
            </section>
          )}

          <section aria-labelledby="day-wrote">
            <SectionHead
              id="day-wrote"
              desk={desk}
              action={onWrite && <button type="button" className={styles.add} onClick={() => onWrite(dk)} data-add-entry=""><span aria-hidden="true">+ </span>add an entry</button>}
            >what you wrote</SectionHead>
            {!loaded ? (
              <p className={styles.quiet} aria-live="polite">loading…</p>
            ) : (
              <>
                {written.failed && <NeedsSignal onRetry={retry} />}
                {tops.length > 0 && <div className={styles.entries}>{tops.map(r => <EntryItem key={r.id} row={r} answers={under.get(r.id)} todayKey={ctx.todayKey} onOpen={r2 => card.openAt(r2.id)} />)}</div>}
                {blooms.length > 0 && <div className={styles.blooms}>{blooms.map(r => <SmallBloom key={r.id} row={r} onOpen={r2 => card.openAt(r2.id, bloomIds)} />)}</div>}
                {!written.failed && tops.length === 0 && blooms.length === 0 && <p className={styles.quiet}>nothing written that day.</p>}
              </>
            )}
          </section>
        </div>
      </div>
      <OpenCards set={card} card={(row, id) => ({ desk, userId, canvas: state?.canvas, answers: under.get(id), todayKey: ctx.todayKey })} />

    </div>
    </OverBody>
  )
}
