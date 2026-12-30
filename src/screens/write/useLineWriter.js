import { useEffect, useRef, useState } from 'react'
import { addLine, todayKey } from '../../lib/store'
import { failedWords } from '../../lib/sync'
import { currentSlot } from '../../lib/slots'
import { allNeeds } from '../../lib/constants'
import { moodForSlot, normalizeBand } from '../../lib/frequency'
import { readLineDraft, writeLineDraft, addsDraftId } from '../../lib/dayLines'

const NO_TAGS = { onToday: false, anchor: false, needId: null, custom: null }
const tagsOf = d => ({ onToday: !!d?.onToday, anchor: !!d?.anchor, needId: d?.needId || null, custom: d?.custom || null })

/* Writing a line about your day: the one way a line is written and saved,
   used by the write screen (/line, LineWrite) and by the section at the end
   of Today (TodayWrite). Everything both need lives here: the words and
   their tags, the draft kept on this device as they are typed
   (readLineDraft; about 400ms after the last key), the mood of this part of
   the day and whether to ask for it, the save (addLine, then the
   maslow:entry-added event that "your day" listens for) and its error.
   Nothing is suggested or filled in.

     state, logMood   the app's
     continuing       /line opened to add to a line: { id, entry, ... }. Its
                      draft is that line's own.
     inPlace          Today's section (false: the write screen). It differs
                      in three ways, because that page can sit open for hours
                      and is not the screen that adds to a line:
                      - the time, the part of the day and its mood are read
                        when the line is saved, not when the page opened;
                      - (Today's field and the desktop's page never add to
                        an earlier line; a desktop's right side does, in
                        place, with `continuing`: phase 49c. An addition
                        has its own draft, under that line.)
                      - the draft is written at once when the section goes
                        away, and a save empties the field and the tags
                        rather than leaving the screen.
     onSaved(row)     after a save (the screen navigates; the section scrolls)

   -> { text, setText, tags, setTags, needs, continuesId, initial, slot,
        today, band, feeling, askMood, pickMood, saving, error, ready,
        save(), keepDraft(), round } */
export function useLineWriter({ state, logMood, continuing = null, inPlace = false, onSaved, forDay = null }) {
  const userId = state.userId
  const today = todayKey()
  /* (phase 46) forDay: the write screen opened from a day on Data, to add an
     entry for that day. For a day that has passed:
     - it saves with that day's date (addLine puts its time on that day too);
     - it has no part of the day and no mood: those are now's, not that
       day's, and the mood check is not shown;
     - its draft is kept apart, under that day, so words begun for another
       day never turn up in Today's field and get saved as today's. */
  const past = !!forDay && forDay < today
  /* (phase 49b2) An addition to an earlier line has its own draft too, under
     that line: it never reads, overwrites or clears the page's words, and
     "add to this" on the same line brings its unfinished words back. */
  const continuesId = continuing?.id || null
  const draftId = past ? `${userId}.for.${forDay}` : continuesId ? addsDraftId(userId, continuesId) : userId
  const [openedSlot] = useState(() => currentSlot())
  const slot = past ? null : inPlace ? currentSlot() : openedSlot

  // a draft waiting is restored (its text and tags)
  const [initial] = useState(() => readLineDraft(draftId))
  const [text, putText] = useState(initial?.text || '')
  const [tags, putTags] = useState(() => tagsOf(initial))
  /* Only what was changed here is written to the device. A screen that was
     opened and left untouched writes nothing: it may be holding words from
     before another window changed them, and writing those back (or its own
     emptiness) would delete the other window's. */
  const touched = useRef(false)
  const setText = v => { touched.current = true; putText(v) }
  const setTags = v => { touched.current = true; putTags(v) }
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [round, setRound] = useState(0) // goes up with each save in place: a fresh field and tags
  // the draft's own time is kept until the line it belongs to is saved
  const draftAt = useRef(initial?.at)

  // the mood check shows only if this part of the day had none when it was
  // first seen here; once picked it stays, so it can be changed
  const slotMood = past ? null : moodForSlot(state.moods, slot, today)
  const asked = useRef({})
  if (!(slot in asked.current)) asked.current[slot] = !slotMood
  const askMood = !past && asked.current[slot]
  const band = slotMood ? normalizeBand(slotMood.mood) : null
  const feeling = slotMood?.feeling || null
  const pickMood = b => logMood?.(userId, slot, b, slotMood?.note || null, today, band === b ? feeling : null)

  const putDraft = d => { touched.current = false; writeLineDraft(draftId, d) }

  // words typed stay as the draft; nothing typed, nothing kept
  // (read from the ref: right after a save in place the field is already
  // empty, before the next draw)
  const draft = { text, ...tags, continuesId }
  const draftRef = useRef(draft)
  draftRef.current = draft
  const keepDraft = () => {
    if (!touched.current) return
    putDraft(draftRef.current.text.trim() ? { ...draftRef.current, at: draftAt.current } : null)
  }
  // kept as typed, about 400ms after the last key
  useEffect(() => {
    const t = setTimeout(keepDraft, 400)
    return () => clearTimeout(t)
  }, [text, tags.onToday, tags.anchor, tags.needId, tags.custom, continuesId])
  // in place: leaving the page (or opening the write screen) keeps the last keys too
  useEffect(() => {
    if (!inPlace) return undefined
    return () => keepDraft()
  }, [])

  const needs = allNeeds().filter(n => state.canvas?.[n.id])
  const ready = !!text.trim() && !saving

  async function save() {
    if (!ready || !userId) return
    setSaving(true); setError(null)
    // in place the page may have been open for hours: the day, the part of
    // it and its mood are the ones now
    const day = past ? forDay : inPlace ? todayKey() : today
    const at = past ? null : inPlace ? currentSlot() : slot
    const mood = past ? null : inPlace ? moodForSlot(state.moods, at, day) : slotMood
    const { data, error: err } = await addLine(userId, day, {
      entry: text.trim(),
      slot: at,
      moodBand: mood ? normalizeBand(mood.mood) : null,
      moodFeeling: mood?.feeling || null,
      needId: tags.needId,
      custom: tags.custom,
      onToday: tags.onToday,
      anchor: tags.anchor,
      continuesId,
    })
    setSaving(false)
    if (err || !data) { setError(failedWords(err, 'couldn’t save that. try again.')); return }
    putDraft(null)
    if (inPlace) {
      draftAt.current = undefined
      draftRef.current = { text: '', ...NO_TAGS, continuesId: null }
      putText(''); putTags(NO_TAGS); setRound(r => r + 1)
    }
    window.dispatchEvent(new CustomEvent('maslow:entry-added', { detail: { entry: data, dateKey: day } }))
    onSaved?.(data)
  }

  return { text, setText, tags, setTags, needs, continuesId, initial, slot, today, band, feeling, askMood, pickMood, saving, error, ready, save, keepDraft, round, past }
}
