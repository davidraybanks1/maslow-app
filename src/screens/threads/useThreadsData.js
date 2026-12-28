import { useEffect, useState } from 'react'
import { loadScroll, loadCustomTags, setJournalOnToday } from '../../lib/store'
import { withOnToday } from '../../lib/todayBloom'
import { failedWords } from '../../lib/sync'

/* What Threads and its pages (a tag's page, all blooms) read: every row the
   person has, and their own tags. One load for the three pages: the rows
   are kept in memory for the person (not on the device's storage), so going
   to a tag's page and back draws at once, in the same place, and is then
   loaded again behind it. Something written, edited or deleted anywhere
   (the maslow:entry-* events) lands here too.

   -> { rows, loaded, customTags, setCustomTags, error, toggleToday(row) } */
const kept = { userId: null, rows: null, tags: [] }
// (tests start each case with nothing kept)
export function forgetThreadsData() { kept.userId = null; kept.rows = null; kept.tags = [] }

export function useThreadsData(userId) {
  const mine = kept.userId === userId && kept.rows
  const [rows, setRowsState] = useState(() => (mine ? kept.rows : []))
  const [loaded, setLoaded] = useState(!!mine)
  const [customTags, setTagsState] = useState(() => (mine ? kept.tags : []))
  const [error, setError] = useState(null)
  // (phase 45b) failed: the rows could not be loaded, so a page must not
  // say there is nothing; retry asks again
  const [failed, setFailed] = useState(false)
  const [asked, setAsked] = useState(0)
  const retry = () => setAsked(n => n + 1)

  // every change goes to the kept copy too
  const setRows = next => setRowsState(prev => {
    const value = typeof next === 'function' ? next(prev) : next
    if (kept.userId === userId) kept.rows = value
    return value
  })
  const setCustomTags = list => { if (kept.userId === userId) kept.tags = list; setTagsState(list) }

  useEffect(() => {
    if (!userId) return undefined
    let live = true
    if (kept.userId !== userId) { kept.userId = userId; kept.rows = null; kept.tags = [] }
    loadScroll(userId).then(({ rows: r, failed: f }) => {
      if (!live) return
      setFailed(!!f)
      // a failed load brings only what waits to be sent: it never takes
      // away the rows an earlier load brought
      setRows(prev => (f && prev.length ? [...(r || []).filter(x => !prev.some(p => p.id === x.id)), ...prev] : r || []))
      setLoaded(true)
    })
    loadCustomTags(userId).then(list => { if (live) setCustomTags((list || []).map(x => x.label)) })
    return () => { live = false }
  }, [userId, asked])

  useEffect(() => {
    const onAdded = e => { const { entry, dateKey } = e.detail || {}; if (entry) setRows(p => (p.some(x => x.id === entry.id) ? p : [{ ...entry, date_key: entry.date_key || dateKey }, ...p])) }
    const onUpdated = e => { const row = e.detail?.entry; if (row) setRows(p => p.map(x => (x.id === row.id ? { ...x, ...row } : x))) }
    // a deleted entry's answers stay, on their own (the database sets their
    // continues_id to null; here it simply points at nothing loaded)
    const onDeleted = e => { const id = e.detail?.id; if (id) setRows(p => p.filter(x => x.id !== id)) }
    window.addEventListener('maslow:entry-added', onAdded)
    window.addEventListener('maslow:entry-updated', onUpdated)
    window.addEventListener('maslow:entry-deleted', onDeleted)
    return () => {
      window.removeEventListener('maslow:entry-added', onAdded)
      window.removeEventListener('maslow:entry-updated', onUpdated)
      window.removeEventListener('maslow:entry-deleted', onDeleted)
    }
  }, [userId])

  // the "on today" chip on an opened card: on or off today; its need stays
  async function toggleToday(row) {
    const next = !row.on_today
    setError(null)
    setRows(p => withOnToday(p, row.id, next))
    const { error: e } = await setJournalOnToday(row.id, next)
    if (e) {
      setRows(p => p.map(x => (x.id === row.id ? row : x)))
      setError(failedWords(e, 'couldn’t change that. try again.'))
      return
    }
    window.dispatchEvent(new CustomEvent('maslow:entry-updated', { detail: { entry: { ...row, on_today: next } } }))
  }

  return { rows, loaded, customTags, setCustomTags, error, toggleToday, failed, retry }
}

/* What the page remembers while the app is open (in memory only), so that
   coming back from a tag's page or a card finds it as it was: which of the
   three rows is open, how far the page was scrolled, the three blooms and
   how far "another" had gone. Coming to Threads any other way starts fresh. */
const visits = new Map()
export function threadsVisit(userId) {
  const key = userId || 'anon'
  if (!visits.has(key)) visits.set(key, {})
  return visits.get(key)
}
export function forgetThreadsVisit() { visits.clear() }

/* Small things kept on this device (localStorage), per person: the three
   blooms shown on the last visit, and the words being written back to an
   entry. Never sent anywhere until saved. No storage: nothing kept, nothing
   throws. */
const store = () => { try { return globalThis.localStorage || null } catch { return null } }
const read = key => { try { return JSON.parse(store()?.getItem(key) || 'null') } catch { return null } }
const write = (key, value) => { try { const s = store(); if (!s) return; if (value == null) s.removeItem(key); else s.setItem(key, JSON.stringify(value)) } catch { /* full or shut: nothing kept */ } }

const bloomsKey = userId => `bloom.threads.lastBlooms.${userId || 'anon'}`
export const readLastBlooms = userId => { const v = read(bloomsKey(userId)); return Array.isArray(v) ? v : [] }
export const writeLastBlooms = (userId, ids) => write(bloomsKey(userId), ids)

// one draft per entry being answered: { [entry id]: words }
const draftsKey = userId => `bloom.threads.backDrafts.${userId || 'anon'}`
export function readBackDraft(userId, id) {
  const all = read(draftsKey(userId))
  return all && typeof all[id] === 'string' ? all[id] : ''
}
export function writeBackDraft(userId, id, text) {
  const all = { ...(read(draftsKey(userId)) || {}) }
  if (text && text.trim()) all[id] = text
  else delete all[id]
  write(draftsKey(userId), Object.keys(all).length ? all : null)
}
