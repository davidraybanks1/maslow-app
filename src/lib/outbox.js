/* The outbox (phase 45): what a person logs is kept on the phone first and
   sent when it can be. Nothing here knows about Supabase: the sending is
   passed in (createOutbox({ send })), so all of it can be tested.

   What goes through it (an "op"):
     checkin.add     { id, row }               a check, the row as inserted
     checkin.remove  { id, dateKey, was }      a check taken off
     checkin.count   { id, dateKey, count, was }
     checkin.detail  { id, dateKey, detail, was }
     mood.set        { row, was }              the answer for a day and slot
     mood.clear      { row, was }              that answer taken away (row:
                                               user_id, date_key, prompt_time)
     journal.add     { id, row, local, groups } a written line, or a bloom with no file
     thorn.put       { id, row }               a thorn, the whole row (phase 52):
                                               an upsert by the id the phone made
     thorn.remove    { id }
     belief.put      { id, row }               what some thorns have in common
     belief.remove   { id }
   Every op also has seq (its own name in the list), at (when the person
   acted, ms) and tries (how many times it has been handed to send).

   The rules:
   - It goes in the list, on the device, before anything is sent, and leaves
     only when the server has it.
   - The device makes the id (newId), so sending a row twice cannot make two:
     a row with that id already there counts as sent.
   - One sender at a time, the list in the order it was made. A change that
     cannot be sent now stops the run; it is tried again later.
   - A check added and taken off before it was ever handed to send cancels
     out. A mood keeps only the last answer for its day and slot.
   - Per person: the list is stored under the user's id and only sent while
     that user is signed in.

   Never log or report what is in an op: it is journal text and moods. Counts
   and error codes only. */

export const OUTBOX_PREFIX = 'bloom.outbox.'
export const outboxKey = userId => `${OUTBOX_PREFIX}${userId}`
// a request that hangs counts as failed after this long
export const TIMEOUT_MS = 20000
// while anything waits it is tried again on a timer that slows down
export const DELAYS = [15000, 30000, 60000, 120000, 300000]
export const nextDelay = fails => DELAYS[Math.min(Math.max(fails, 1), DELAYS.length) - 1]
// how long a sent op is remembered, to lay over a load that began before it
// was sent (a load asks for those sent since it began)
export const RECENT_MS = 600000
export const CLASH = 'checkins_user_date_practice_key'

// A real UUID (v4), made on the device.
export function newId() {
  const c = globalThis.crypto
  if (c?.randomUUID) return c.randomUUID()
  const b = new Uint8Array(16)
  if (c?.getRandomValues) c.getRandomValues(b)
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256)
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

const isAdd = op => op.kind === 'checkin.add' || op.kind === 'journal.add'
// an answer for a day and slot, or taking it away (phase 46): each simply
// says what that part of the day is, so only the last one matters
const isMood = op => op.kind === 'mood.set' || op.kind === 'mood.clear'
const sameMood = (a, b) => isMood(a) && isMood(b) && a.row.date_key === b.row.date_key && a.row.prompt_time === b.row.prompt_time

/* The list with one more change in it. busySeq: the op being sent right now
   (it is never touched). An op that has never been handed to send (tries 0)
   is not on the server, so:
     - a check taken off whose add was never sent: both go, with anything
       else waiting for that check;
     - a count or a detail for a check whose add was never sent goes into
       the add itself;
     - an earlier count, detail or mood for the same thing is replaced by
       the newer one (each simply sets a value, so only the last matters);
     - (phase 52) a thorn or a belief is put whole, so a later put for the
       same id replaces one still waiting that was never handed to send. It
       goes to the end of the list: a thorn that names a belief or a rose
       is always after it. Taking one away takes its waiting puts with it
       (the one being sent stays, and the taking away follows it); a belief
       taken away is no longer named by a thorn that waits. */
const PUT = /^(thorn|belief)\.put$/
const PUT_REMOVE = /^(thorn|belief)\.remove$/
export function addOp(list = [], op, busySeq = null) {
  const free = o => o.seq !== busySeq
  const unsent = o => free(o) && !o.tries
  if (PUT.test(op.kind)) return [...list.filter(o => !(o.kind === op.kind && o.id === op.id && unsent(o))), op]
  if (PUT_REMOVE.test(op.kind)) {
    const put = op.kind.replace('remove', 'put')
    let rest = list.filter(o => !((o.kind === put || o.kind === op.kind) && o.id === op.id && free(o)))
    if (op.kind === 'belief.remove') rest = rest.map(o => (o.kind === 'thorn.put' && free(o) && o.row?.belief_id === op.id ? { ...o, row: { ...o.row, belief_id: null } } : o))
    return [...rest, op]
  }
  if (op.kind === 'checkin.remove') {
    const add = list.find(o => o.kind === 'checkin.add' && o.id === op.id)
    if (add && unsent(add)) return list.filter(o => !(o.id === op.id && o.kind.startsWith('checkin.') && free(o)))
    return [...list.filter(o => !((o.kind === 'checkin.count' || o.kind === 'checkin.detail') && o.id === op.id && free(o))), op]
  }
  if (op.kind === 'checkin.count' || op.kind === 'checkin.detail') {
    const field = op.kind === 'checkin.count' ? 'count' : 'detail'
    const rest = list.filter(o => !(o.kind === op.kind && o.id === op.id && free(o)))
    const add = rest.find(o => o.kind === 'checkin.add' && o.id === op.id)
    if (add && unsent(add)) return rest.map(o => (o === add ? { ...o, row: { ...o.row, [field]: op[field] } } : o))
    return [...rest, op]
  }
  if (isMood(op)) return [...list.filter(o => !(sameMood(o, op) && free(o))), op]
  return [...list, op]
}

/* What the answer to a send means:
     sent     the server has it (or already had it: the same id again)
     clash    another device already made this check; with the server's id
              (adopt) it counts as sent. Without it: tried again, unless the
              sender looked and found no such row twice (looked), which is
              refused so it cannot wait for ever
     retry    no connection, a timeout, an expired session, the database
              not ready, and any answer that is not the database's own
     refused  the database itself said no: it will never go, so it must not
              block the rest
   Only the database can refuse something (phase 45c). Its answers carry a
   code: five characters such as 23514, or PGRST and a number from its API.
   An error with no such code (a 402, 403 or 404 from something in between:
   a project over its quota, a gateway, a filter on someone's wifi) is not
   the database saying no, whatever its status: it waits.
   result: { error, status, threw, timedOut, adopt, looked } */
// a code of the database (SQLSTATE) or of its API
export const DB_CODE = /^((?=[0-9A-Z]*[0-9])[0-9A-Z]{5}|PGRST[0-9]+)$/
// codes of its API that pass by themselves: no connection to the database
// (PGRST0xx), its picture of the tables out of date (PGRST2xx, as PGRST204
// and PGRST205), the session (PGRST3xx)
const PASSES = /^PGRST[023]/
export function classify({ error = null, status = 0, threw = false, timedOut = false, adopt = null, looked = false } = {}) {
  if (timedOut || threw) return 'retry'
  if (!error) return 'sent'
  const code = String(error.code || '')
  const text = `${error.message || ''} ${error.details || ''}`
  // (this also covers no answer at all: the data client reports that with
  // no code and status 0)
  if (!DB_CODE.test(code)) return 'retry'
  if (code === '23505') {
    if (/_pkey\b/.test(text)) return 'sent'
    if (text.includes(CLASH)) return adopt ? 'clash' : looked ? 'refused' : 'retry'
    return 'refused'
  }
  if (status === 401 || status === 408 || status === 429 || status >= 500) return 'retry'
  if (PASSES.test(code) || /\bjwt\b/i.test(text)) return 'retry'
  return 'refused'
}

/* ── laying what waits over what was loaded ─────────────────────────────── */

const entryOf = op => ({
  id: op.id,
  need_id: op.row.need_id,
  practice_text: op.row.practice_text || '',
  practice_id: op.row.practice_id || null,
  mode: op.row.mode || null,
  completed_at: op.row.completed_at || null,
  count: op.row.count || 1,
  detail: op.row.detail || null,
})

// The app's state with these ops applied to its check-ins and moods, in
// order. Each is safe to apply to a copy that already has it.
export function overlayState(state, ops = []) {
  if (!state || !ops.length) return state
  const checkins = { ...(state.checkins || {}) }
  let moods = state.moods || []
  const day = (key, fn) => { checkins[key] = fn(checkins[key] || []) }
  for (const op of ops) {
    if (op.kind === 'checkin.add') day(op.row.date_key, list => (list.some(e => e.id === op.id) ? list : [...list, entryOf(op)]))
    else if (op.kind === 'checkin.remove') day(op.dateKey, list => list.filter(e => e.id !== op.id))
    else if (op.kind === 'checkin.count') day(op.dateKey, list => list.map(e => (e.id === op.id ? { ...e, count: op.count } : e)))
    else if (op.kind === 'checkin.detail') day(op.dateKey, list => list.map(e => (e.id === op.id ? { ...e, detail: op.detail } : e)))
    else if (op.kind === 'mood.set') {
      const same = m => m.date_key === op.row.date_key && m.prompt_time === op.row.prompt_time
      const before = moods.find(same)
      moods = [{ ...op.row, created_at: before?.created_at || new Date(op.at).toISOString() }, ...moods.filter(m => !same(m))]
    } else if (op.kind === 'mood.clear') {
      moods = moods.filter(m => !(m.date_key === op.row.date_key && m.prompt_time === op.row.prompt_time))
    }
  }
  return { ...state, checkins, moods }
}

// Journal rows with the waiting ones added (those keep() lets through and
// that are not there already). The caller sorts.
export function overlayRows(rows = [], ops = [], keep = () => true) {
  const have = new Set(rows.map(r => r.id))
  const more = ops.filter(op => op.kind === 'journal.add' && !have.has(op.id) && keep(op.local)).map(op => op.local)
  return more.length ? [...rows, ...more] : rows
}

/* ── the outbox ─────────────────────────────────────────────────────────── */

/* createOutbox({ storage, send, signedIn, hold, onSent, onRefused, onChange, onFull, timers, now })
     storage     getItem / setItem / removeItem (localStorage)
     send(op, { signal })  -> { error, status, adopt } ; may throw or never
                 answer. signal is aborted when the send is given up on.
     hold(op)    -> true while this op must not be sent yet (optional)
     signedIn()  -> the id of the user signed in now, or null (may be async)
     onSent(op, adopt)      the server has it (adopt: the server's id for it)
     onRefused(op, why)     it will never go: taken out. why: { code, status }
     onChange()             the list changed, or the sender started or stopped
     onFull()               it could not be written to the device
   -> { use, user, add, waiting, ops, has, count, flush, status } */
export function createOutbox({ storage, send, signedIn, hold, onSent, onRefused, onChange, onFull, timers = { set: (fn, ms) => setTimeout(fn, ms), clear: id => clearTimeout(id) }, now = () => Date.now() }) {
  let userId = null
  let running = false
  let again = false
  let busySeq = null
  let fails = 0 // tries in a row that could not go: how slow the timer is
  let failing = false // the last try could not go
  let timer = null
  let n = 0
  let recent = [] // [{ op, at, userId }]: sent a moment ago

  const store = () => { try { return storage() } catch { return null } }
  function read(id) {
    if (!id) return []
    try { const list = JSON.parse(store()?.getItem(outboxKey(id)) || '[]'); return Array.isArray(list) ? list : [] } catch { return [] }
  }
  // false when the device would not take it (full): what was there stays
  function write(id, list) {
    try {
      const s = store()
      if (!s) return false
      if (list.length) s.setItem(outboxKey(id), JSON.stringify(list))
      else s.removeItem(outboxKey(id))
      return true
    } catch { return false }
  }
  const changed = () => { try { onChange?.() } catch { /* a listener's own trouble */ } }
  const stopTimer = () => { if (timer != null) { timers.clear(timer); timer = null } }
  const later = () => { stopTimer(); timer = timers.set(() => { timer = null; flush() }, nextDelay(fails)) }

  // whose outbox this is now (null: nobody is signed in, nothing is sent)
  function use(id) {
    if ((id || null) === userId) return
    userId = id || null
    fails = 0
    failing = false
    stopTimer()
    changed()
    if (userId) flush()
  }
  const user = () => userId

  // Put one change in the list of this person (the one in use, unless
  // named). -> true, or false when the device would not take it (then
  // nothing changed, and the caller must not show it as kept).
  function add(op, id = userId) {
    if (!id) return false
    const full = { ...op, seq: `${now()}-${++n}-${Math.random().toString(36).slice(2, 8)}`, at: op.at || now(), tries: 0 }
    if (!write(id, addOp(read(id), full, id === userId ? busySeq : null))) { try { onFull?.() } catch { /* a listener's own trouble */ } return false }
    changed()
    if (id === userId) { fails = 0; flush() }
    return true
  }

  const waiting = (id = userId) => read(id)
  // what to lay over a load that began at `since`: what was sent after it
  // began (the load may not have it), then what waits
  function ops(id = userId, since = 0) {
    const t = now()
    recent = recent.filter(r => t - r.at < RECENT_MS)
    return [...recent.filter(r => r.userId === id && r.at >= since).map(r => r.op), ...read(id)]
  }
  const has = (rowId, id = userId) => read(id).some(o => isAdd(o) && o.id === rowId)
  const count = (id = userId) => read(id).length
  const status = () => { const list = read(userId); return { count: list.length, oldest: list[0]?.at || null, failing, sending: running } }

  // One send, given up on after TIMEOUT_MS. Giving up stops the request
  // too (phase 45c: send is handed a signal and must pass it on), so it
  // cannot land later, over something newer.
  const timed = op => new Promise(resolve => {
    let stop = null
    try { stop = new AbortController() } catch { /* none here: it is only given up on */ }
    const t = timers.set(() => { try { stop?.abort() } catch { /* already over */ } resolve({ timedOut: true }) }, TIMEOUT_MS)
    let sending
    try { sending = Promise.resolve(send(op, { signal: stop?.signal })) } catch { sending = Promise.reject(new Error('send')) }
    sending.then(r => { timers.clear(t); resolve(r || {}) }, () => { timers.clear(t); resolve({ threw: true }) })
  })

  // Send what waits, oldest first, one at a time, until the list is empty or
  // something cannot go now.
  async function flush() {
    if (!userId) return
    if (running) { again = true; return }
    running = true
    stopTimer()
    const mine = userId
    try {
      for (;;) {
        if (userId !== mine) break
        if (!read(mine).length) { fails = 0; failing = false; break }
        let who = null
        try { who = await signedIn() } catch { who = null }
        if (userId !== mine) break
        // read again: the list may have changed (or been cleared) meanwhile
        const op = read(mine)[0]
        if (!op) { fails = 0; failing = false; break }
        if (who !== mine) { fails++; failing = true; later(); break }
        // not yet: it waits for something else to be saved first (a check
        // on a practice whose own save has not come back). It has not been
        // handed to send, so it can still be taken out whole. Whoever holds
        // it calls flush() when that is over; the timer is only in case.
        let held = false
        try { held = !!hold?.(op) } catch { held = false }
        if (held) { later(); break }
        busySeq = op.seq
        // counted before it goes, so it is never taken for unsent afterwards
        write(mine, read(mine).map(o => (o.seq === op.seq ? { ...o, tries: (o.tries || 0) + 1 } : o)))
        let res
        try { res = await timed(op) } catch { res = { threw: true } }
        busySeq = null
        const what = classify(res)
        if (what === 'retry') { fails++; failing = true; if (userId === mine) later(); break }
        fails = 0
        failing = false
        let rest = read(mine).filter(o => o.seq !== op.seq)
        if (what === 'refused') {
          // what waited for a row that will never exist goes with it
          if (isAdd(op)) rest = rest.filter(o => o.id !== op.id)
          write(mine, rest)
          try { onRefused?.(op, { code: String(res.error?.code || ''), status: res.status || 0 }) } catch { /* a listener's own trouble */ }
        } else {
          const adopt = what === 'clash' ? res.adopt : null
          if (adopt) rest = rest.map(o => (o.id === op.id ? { ...o, id: adopt } : o))
          write(mine, rest)
          // (remembered under the id the server knows it by)
          recent.push({ op: adopt ? { ...op, id: adopt } : op, at: now(), userId: mine })
          try { onSent?.(op, adopt) } catch { /* a listener's own trouble */ }
        }
        changed()
      }
    } finally {
      running = false
      busySeq = null
      changed()
      if (again) { again = false; flush() }
    }
  }

  return { use, user, add, waiting, ops, has, count, flush, status }
}
