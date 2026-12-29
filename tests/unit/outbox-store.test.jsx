import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// Phase 45a: the app's own writes through the outbox, against a made-up
// server that keeps rows the way the real one does (one row for an id, one
// check for a practice on a day) and a connection that can be cut. Every
// person, word and number here is made up.

const db = { users: [], checkins: [], moods: [], journal: [], practices: [] }
const net = { mode: 'on', session: null, refuse: null, writes: [], gate: null, body: null }
let authListener = null
let made = 0

const OFFLINE = () => ({ data: null, error: { message: 'TypeError: Failed to fetch', details: '', hint: '', code: '' }, status: 0 })
const dup = name => ({ data: null, error: { code: '23505', message: `duplicate key value violates unique constraint "${name}"`, details: '' }, status: 409 })

function run(q) {
  // (phase 45c) a request that was stopped never reaches the server
  if (q.signal?.aborted) return { data: null, error: { message: 'AbortError: stopped', details: '', hint: '', code: '' }, status: 0 }
  if (net.mode === 'off') return OFFLINE()
  if (typeof net.mode === 'number') return { data: null, error: { message: net.body || 'no' }, status: net.mode }
  // something in between answers 404 with nothing in it: the data client
  // makes that "no error, 204", and nothing was saved
  if (net.mode === 'empty404') return { data: null, error: null, status: 204 }
  const rows = db[q.table]
  const match = r => q.filters.every(f => f(r))
  if (q.op === 'insert') {
    const row = q.row
    net.writes.push(`insert ${q.table}`)
    const no = net.refuse?.(q.table, row)
    if (no) return no
    if (row.id && rows.some(r => r.id === row.id)) return dup(`${q.table}_pkey`)
    if (q.table === 'checkins' && row.practice_id && rows.some(r => r.user_id === row.user_id && r.date_key === row.date_key && r.practice_id === row.practice_id)) return dup('checkins_user_date_practice_key')
    const kept = { created_at: new Date().toISOString(), ...row, id: row.id || `srv-${++made}` }
    rows.push(kept)
    return { data: q.single ? { ...kept } : null, error: null, status: 201 }
  }
  if (q.op === 'upsert') {
    net.writes.push(`upsert ${q.table}`)
    const row = q.row
    const no = net.refuse?.(q.table, row)
    if (no) return no
    const at = rows.findIndex(r => r.user_id === row.user_id && r.date_key === row.date_key && r.prompt_time === row.prompt_time)
    if (at >= 0) rows[at] = { ...rows[at], ...row }
    else rows.push({ id: `srv-${++made}`, created_at: new Date().toISOString(), ...row })
    return { data: null, error: null, status: 201 }
  }
  if (q.op === 'update') {
    net.writes.push(`update ${q.table}`)
    for (const r of rows.filter(match)) Object.assign(r, q.row)
    return { data: null, error: null, status: 204 }
  }
  if (q.op === 'delete') {
    net.writes.push(`delete ${q.table}`)
    const gone = rows.filter(match)
    db[q.table] = rows.filter(r => !match(r))
    return { data: gone, error: null, status: 200 }
  }
  let out = rows.filter(match).map(r => ({ ...r }))
  for (const [k, asc] of [...q.orders].reverse()) out.sort((a, b) => (a[k] === b[k] ? 0 : (a[k] < b[k] ? -1 : 1) * (asc ? 1 : -1)))
  if (q.range) out = out.slice(q.range[0], q.range[1] + 1)
  if (q.limit != null) out = out.slice(0, q.limit)
  if (q.single) return out[0] ? { data: out[0], error: null, status: 200 } : { data: null, error: { code: 'PGRST116', message: 'no rows' }, status: 406 }
  return { data: out, error: null, status: 200 }
}

vi.mock('../../src/lib/supabase', () => {
  const from = table => {
    const q = { table, op: 'select', filters: [], orders: [], range: null, limit: null, single: false }
    const api = {
      select: () => api,
      insert: row => { q.op = 'insert'; q.row = row; return api },
      upsert: row => { q.op = 'upsert'; q.row = row; return api },
      update: row => { q.op = 'update'; q.row = row; return api },
      delete: () => { q.op = 'delete'; return api },
      eq: (k, v) => { q.filters.push(r => r[k] === v); return api },
      is: (k, v) => { q.filters.push(r => (v === null ? r[k] == null : r[k] === v)); return api },
      in: (k, vs) => { q.filters.push(r => vs.includes(r[k])); return api },
      order: (k, o) => { q.orders.push([k, o?.ascending !== false]); return api },
      range: (a, b) => { q.range = [a, b]; return api },
      limit: n => { q.limit = n; return api },
      single: () => { q.single = true; return api },
      maybeSingle: () => { q.single = true; return api },
      abortSignal: s => { q.signal = s; return api },
      // net.gate(q): a promise the answer waits for (a slow connection)
      then: (ok, bad) => Promise.resolve().then(() => net.gate?.(q)).then(() => run(q)).then(ok, bad),
    }
    return api
  }
  return {
    supabase: {
      from,
      auth: {
        getSession: async () => ({ data: { session: net.session } }),
        onAuthStateChange: cb => { authListener = cb; return { data: { subscription: { unsubscribe: () => {} } } } },
        signOut: async () => { net.session = null; authListener?.('SIGNED_OUT', null); return { error: null } },
      },
    },
  }
})

// everything that could carry words off the phone is watched
const reported = []
vi.mock('@sentry/capacitor', () => {
  const note = (...a) => { reported.push(a) }
  return { captureException: note, captureMessage: note, addBreadcrumb: note, setContext: note, setExtra: note, setTag: note, withScope: () => {}, setUser: () => {} }
})
vi.mock('@capacitor/core', async orig => {
  const real = await orig()
  return { ...real, Capacitor: { ...real.Capacitor, isNativePlatform: () => false, getPlatform: () => 'web' } }
})

const person = (id, email) => ({ id, email, onboarded: true, canvas: { rest: 'nourishment', movement: 'survival' }, name: 'someone', custom_needs: [], practices: {} })
const session = (id, email) => ({ user: { id, email } })
const KEY = 'bloom.outbox.u1'

let app = null
// time moves a little, so what was started gets done; never far enough for a retry timer
async function settle(n = 6) {
  for (let i = 0; i < n; i++) await app.rtl.act(async () => { await vi.advanceTimersByTimeAsync(1) })
}
// the app, opened: fresh modules, as after it was closed
async function openApp() {
  vi.resetModules()
  const rtl = await import('@testing-library/react')
  const store = await import('../../src/lib/store')
  const sync = await import('../../src/lib/sync')
  const lines = await import('../../src/lib/dayLines')
  const hook = rtl.renderHook(() => store.useAppState())
  app = { rtl, store, sync, lines, hook, get s() { return hook.result.current.state }, get do() { return hook.result.current } }
  await settle()
  return app
}
async function closeApp() {
  if (!app) return
  app.sync.outbox.use(null)
  app.hook.unmount()
  app = null
}
const flush = async () => { await app.rtl.act(async () => { await app.sync.outbox.flush() }); await settle() }
const waitingKinds = () => JSON.parse(localStorage.getItem(KEY) || '[]').map(o => o.kind)
const at = (y, m, d, h, min) => vi.setSystemTime(new Date(y, m - 1, d, h, min))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  at(2026, 3, 2, 10, 0)
  for (const t of Object.keys(db)) db[t] = []
  db.users = [person('u1', 'one@example.test'), person('u2', 'two@example.test')]
  net.mode = 'on'; net.session = session('u1', 'one@example.test'); net.refuse = null; net.writes = []; net.gate = null; net.body = null
  made = 0
  reported.length = 0
  localStorage.clear(); sessionStorage.clear()
})
afterEach(async () => {
  await closeApp()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('a check, with no connection', () => {
  it('stays on; nothing takes it off; it arrives when the connection is back, once', async () => {
    await openApp()
    net.mode = 'off'
    app.rtl.act(() => { app.do.checkIn('rest', 'a walk', 'nourishment', '2026-03-02', 'p1') })
    await settle()
    const [mine] = app.s.checkins['2026-03-02']
    expect(mine.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(db.checkins).toHaveLength(0)
    expect(waitingKinds()).toEqual(['checkin.add'])
    // the timer tries again and fails: it is still on
    await app.rtl.act(async () => { await vi.advanceTimersByTimeAsync(16000) })
    expect(app.s.checkins['2026-03-02']).toHaveLength(1)
    net.mode = 'on'
    await flush()
    expect(db.checkins).toHaveLength(1)
    expect(db.checkins[0]).toMatchObject({ id: mine.id, user_id: 'u1', date_key: '2026-03-02', practice_id: 'p1', completed_at: mine.completed_at })
    expect(waitingKinds()).toEqual([])
    expect(app.s.checkins['2026-03-02']).toHaveLength(1)
    await flush()
    expect(db.checkins).toHaveLength(1)
  })

  it('tapped on and off before it was sent: nothing goes; tapped off after a failed try: off on the server too', async () => {
    await openApp()
    net.mode = 'off'
    app.rtl.act(() => { app.do.checkIn('rest', 'a walk', 'nourishment', '2026-03-02', 'p1') })
    await settle()
    // (its first try has failed by now)
    app.rtl.act(() => { app.do.removeCheckin('rest', '2026-03-02') })
    await settle()
    expect(app.s.checkins['2026-03-02']).toEqual([])
    expect(waitingKinds()).toEqual(['checkin.add', 'checkin.remove'])
    net.mode = 'on'
    await flush()
    expect(db.checkins).toEqual([])
    expect(net.writes).toEqual(['insert checkins', 'delete checkins'])
    expect(waitingKinds()).toEqual([])
  })

  it('a check taken off while its save is out is off on the server too (it once stayed there)', async () => {
    await openApp()
    app.rtl.act(() => {
      app.do.checkIn('rest', 'a walk', 'nourishment', '2026-03-02', 'p1')
    })
    // the save has not come back yet
    app.rtl.act(() => { app.do.removeCheckin('rest', '2026-03-02') })
    await settle(12)
    expect(app.s.checkins['2026-03-02']).toEqual([])
    expect(db.checkins).toEqual([])
    expect(waitingKinds()).toEqual([])
  })

  it('its count and its detail wait with it', async () => {
    await openApp()
    net.mode = 'off'
    app.rtl.act(() => { app.do.checkIn('rest', 'a walk', 'nourishment', '2026-03-02', 'p1') })
    await settle()
    const id = app.s.checkins['2026-03-02'][0].id
    app.rtl.act(() => { app.do.incrementCheckinCount(id, '2026-03-02') })
    app.rtl.act(() => { app.do.setCheckinDetail(id, { minutes: 20 }, '2026-03-02') })
    await settle()
    expect(app.s.checkins['2026-03-02'][0]).toMatchObject({ count: 2, detail: { minutes: 20 } })
    net.mode = 'on'
    await flush()
    expect(db.checkins[0]).toMatchObject({ id, count: 2, detail: { minutes: 20 } })
    expect(waitingKinds()).toEqual([])
  })

  it('tapped at 11:58pm and sent at 12:10am, it stays on the first day', async () => {
    at(2026, 3, 2, 23, 58)
    await openApp()
    net.mode = 'off'
    app.rtl.act(() => { app.do.checkIn('rest', 'a walk', 'nourishment', undefined, 'p1') })
    await app.rtl.act(async () => { await app.do.logMood('u1', 'evening', 4, null, app.store.todayKey(), 'calm') })
    await app.store.addLine('u1', app.store.todayKey(), { entry: 'made-up late words', slot: 'evening' })
    const tapped = new Date().toISOString()
    await settle()
    at(2026, 3, 3, 0, 10)
    net.mode = 'on'
    await flush()
    expect(db.checkins[0].date_key).toBe('2026-03-02')
    expect(db.checkins[0].completed_at.slice(0, 16)).toBe(tapped.slice(0, 16))
    expect(db.moods[0]).toMatchObject({ date_key: '2026-03-02', prompt_time: 'evening', mood: 4 })
    expect(db.journal[0]).toMatchObject({ date_key: '2026-03-02', slot: 'evening' })
    expect(db.journal[0].created_at.slice(0, 16)).toBe(tapped.slice(0, 16))
    expect(app.s.checkins['2026-03-02']).toHaveLength(1)
    expect(app.s.checkins['2026-03-03'] || []).toEqual([])
  })
})

describe('a clash with another device', () => {
  it('counts as sent: one row on the server, and ours takes its id', async () => {
    await openApp()
    net.mode = 'off'
    app.rtl.act(() => { app.do.checkIn('rest', 'a walk', 'nourishment', '2026-03-02', 'p1') })
    await settle()
    const mine = app.s.checkins['2026-03-02'][0].id
    // meanwhile the other phone made the same check
    db.checkins.push({ id: 'theirs', user_id: 'u1', date_key: '2026-03-02', need_id: 'rest', practice_text: 'a walk', practice_id: 'p1', count: 1, created_at: '2026-03-02T09:00:00.000Z' })
    net.mode = 'on'
    await flush()
    expect(db.checkins.map(r => r.id)).toEqual(['theirs'])
    expect(app.s.checkins['2026-03-02'].map(e => e.id)).toEqual(['theirs'])
    expect(waitingKinds()).toEqual([])
    // and taking it off now takes the server's row off
    app.rtl.act(() => { app.do.removeCheckin('rest', '2026-03-02') })
    await settle(12)
    expect(db.checkins).toEqual([])
    expect(mine).not.toBe('theirs')
  })
})

describe('moods', () => {
  it('the last answer for the day and part is the one that is sent', async () => {
    await openApp()
    net.mode = 'off'
    for (const m of [2, 5, 3]) await app.rtl.act(async () => { expect((await app.do.logMood('u1', 'morning', m, null, '2026-03-02', null)).error).toBeNull() })
    await settle()
    expect(app.s.moods.filter(m => m.date_key === '2026-03-02')).toHaveLength(1)
    expect(app.s.moods[0].mood).toBe(3)
    net.mode = 'on'
    await flush()
    expect(db.moods).toHaveLength(1)
    expect(db.moods[0].mood).toBe(3)
    expect(net.writes.filter(w => w === 'upsert moods')).toHaveLength(1)
  })
})

describe('three days with no connection, the app closed and opened twice', () => {
  it('everything arrives once, on the right days, and Today, Data and Threads agree', async () => {
    // some history already on the server
    db.checkins.push({ id: 'h1', user_id: 'u1', date_key: '2026-03-01', need_id: 'rest', practice_text: 'a walk', practice_id: 'p1', count: 1, created_at: '2026-03-01T09:00:00.000Z' })
    db.journal.push({ id: 'old', user_id: 'u1', date_key: '2026-03-01', entry: 'made-up older words', kind: null, created_at: '2026-03-01T09:00:00.000Z' })
    await openApp()
    expect(app.s.userId).toBe('u1')
    net.mode = 'off'

    // day one
    at(2026, 3, 2, 8, 0)
    app.rtl.act(() => { app.do.checkIn('rest', 'a walk', 'nourishment', undefined, 'p1') })
    await app.rtl.act(async () => { await app.do.logMood('u1', 'morning', 4, null, '2026-03-02', 'calm') })
    const one = (await app.store.addLine('u1', '2026-03-02', { entry: 'made-up day one', slot: 'morning' })).data
    await settle()
    await closeApp()

    // day two: opened with no connection
    at(2026, 3, 3, 9, 0)
    await openApp()
    expect(app.s.userId).toBe('u1')
    expect(app.s.checkins['2026-03-02']).toHaveLength(1)
    app.rtl.act(() => { app.do.checkIn('movement', 'stretch', 'survival', undefined, 'p2') })
    app.rtl.act(() => { app.do.checkIn('rest', 'a walk', 'nourishment', undefined, 'p1') })
    await app.rtl.act(async () => { await app.do.logMood('u1', 'morning', 2, null, '2026-03-03', 'tired') })
    await app.store.addLine('u1', '2026-03-03', { entry: 'made-up answer', slot: 'morning', continuesId: one.id })
    await app.store.addCapture('u1', '2026-03-03', 'morning', { kind: 'quote', entry: 'made-up quote', on_today: true })
    await settle()
    await closeApp()

    // day three: opened again, still nothing
    at(2026, 3, 4, 21, 0)
    await openApp()
    app.rtl.act(() => { app.do.removeCheckin('movement', '2026-03-03') })
    await app.rtl.act(async () => { await app.do.logMood('u1', 'evening', 5, null, '2026-03-04', 'glad') })
    await app.store.addLine('u1', '2026-03-04', { entry: 'made-up day three', slot: 'evening' })
    await settle()
    expect(db.checkins).toHaveLength(1)
    expect(db.journal).toHaveLength(1)
    const shown = { checkins: app.s.checkins, moods: app.s.moods.map(m => [m.date_key, m.prompt_time, m.mood]).sort() }
    const threads = (await app.store.loadScroll('u1')).rows.map(r => r.id)
    expect(threads).toHaveLength(4)

    // the connection is back
    net.mode = 'on'
    await flush()
    expect(waitingKinds()).toEqual([])
    expect(db.checkins.map(r => [r.date_key, r.practice_id]).sort()).toEqual([['2026-03-01', 'p1'], ['2026-03-02', 'p1'], ['2026-03-03', 'p1']])
    expect(db.moods.map(r => [r.date_key, r.prompt_time, r.mood]).sort()).toEqual([['2026-03-02', 'morning', 4], ['2026-03-03', 'morning', 2], ['2026-03-04', 'evening', 5]])
    expect(db.journal.map(r => [r.date_key, r.entry]).sort()).toEqual([
      ['2026-03-01', 'made-up older words'], ['2026-03-02', 'made-up day one'], ['2026-03-03', 'made-up answer'], ['2026-03-03', 'made-up quote'], ['2026-03-04', 'made-up day three'],
    ])
    expect(db.journal.find(r => r.entry === 'made-up answer').continues_id).toBe(one.id)
    // each on the day and at the moment it was made, not when it was sent
    for (const r of db.journal.filter(x => x.id !== 'old')) expect(new Date(r.created_at).toLocaleDateString('en-CA'), r.entry).toBe(r.date_key)
    expect(new Set(db.journal.map(r => r.id)).size).toBe(5)

    // a second try sends nothing more
    const writes = net.writes.length
    await flush()
    expect(net.writes).toHaveLength(writes)

    // opened fresh from the server: the same as the phone was showing
    await closeApp()
    await openApp()
    const days = c => Object.fromEntries(Object.entries(c).filter(([, v]) => v.length).map(([k, v]) => [k, v.map(e => e.id).sort()]))
    expect(days(app.s.checkins)).toEqual({ ...days(shown.checkins), '2026-03-01': ['h1'] })
    expect(app.s.moods.map(m => [m.date_key, m.prompt_time, m.mood]).sort()).toEqual(shown.moods)
    const scroll = (await app.store.loadScroll('u1')).rows
    expect(scroll.map(r => r.id).sort()).toEqual([...threads, 'old'].sort())
    expect((await app.store.loadDayLines('u1', '2026-03-03')).map(r => r.entry)).toEqual(['made-up answer'])
    expect((await app.store.loadKeptForToday('u1')).map(r => r.entry)).toEqual(['made-up quote'])
  })
})

describe('loading while things wait', () => {
  it('the server’s copy is laid under what waits: nothing disappears', async () => {
    db.checkins.push({ id: 'h1', user_id: 'u1', date_key: '2026-03-02', need_id: 'movement', practice_text: 'stretch', practice_id: 'p2', count: 1, created_at: '2026-03-02T07:00:00.000Z' })
    db.checkins.push({ id: 'h2', user_id: 'u1', date_key: '2026-03-02', need_id: 'rest', practice_text: 'a nap', practice_id: 'p3', count: 1, created_at: '2026-03-02T07:30:00.000Z' })
    db.moods.push({ id: 'm1', user_id: 'u1', date_key: '2026-03-02', prompt_time: 'morning', mood: 2, created_at: '2026-03-02T07:00:00.000Z' })
    await openApp()
    net.mode = 'off'
    app.rtl.act(() => { app.do.checkIn('rest', 'a walk', 'nourishment', '2026-03-02', 'p1') })
    app.rtl.act(() => { app.do.clearPracticeCheckins('movement', 'stretch', '2026-03-02') })
    app.rtl.act(() => { app.do.incrementCheckinCount('h2', '2026-03-02') })
    await app.rtl.act(async () => { await app.do.logMood('u1', 'morning', 5, null, '2026-03-02', null) })
    const mine = (await app.store.addLine('u1', '2026-03-02', { entry: 'made-up waiting words', slot: 'morning', onToday: true })).data
    await settle()

    // the app is opened again on a connection that only half works: the
    // load comes back, and the writes still fail
    await closeApp()
    net.mode = 'on'
    net.refuse = () => OFFLINE()
    await openApp()
    expect(waitingKinds()).toHaveLength(5)
    const day = app.s.checkins['2026-03-02']
    expect(day.map(e => e.practice_id).sort()).toEqual(['p1', 'p3'])
    expect(day.find(e => e.id === 'h2').count).toBe(2)
    expect(app.s.moods.find(m => m.prompt_time === 'morning').mood).toBe(5)
    expect((await app.store.loadDayLines('u1', '2026-03-02')).map(r => r.id)).toEqual([mine.id])
    expect((await app.store.loadKeptForToday('u1')).map(r => r.id)).toEqual([mine.id])
    expect((await app.store.loadScroll('u1')).rows.map(r => r.id)).toEqual([mine.id])
    // and with nothing loaded at all, what waits still shows
    net.mode = 'off'
    expect((await app.store.loadDayLines('u1', '2026-03-02')).map(r => r.id)).toEqual([mine.id])
    const scroll = await app.store.loadScroll('u1')
    expect(scroll.rows.map(r => r.id)).toEqual([mine.id])
    expect(scroll.failed).toBe(true)
  })

  it('a row that is still waiting cannot be changed or deleted yet, and says so', async () => {
    await openApp()
    net.mode = 'off'
    const { data } = await app.store.addLine('u1', '2026-03-02', { entry: 'made-up waiting words', slot: 'morning' })
    await settle()
    const said = 'this needs a signal. try again when you have one.'
    expect((await app.store.updateScrollItem(data.id, { text: 'changed' })).error.message).toBe(said)
    expect((await app.store.deleteJournalEntry(data.id)).error.message).toBe(said)
    expect((await app.store.setJournalOnToday(data.id, true)).error.message).toBe(said)
    expect((await app.store.setJournalAnchor('u1', data.id, true)).error.message).toBe(said)
    // nothing was lost by asking
    expect(waitingKinds()).toEqual(['journal.add'])
    net.mode = 'on'
    await flush()
    expect((await app.store.updateScrollItem(data.id, { text: 'changed' })).error).toBeNull()
    expect(db.journal[0].entry).toBe('changed')
  })
})

describe('signing out with things waiting', () => {
  const leave = async () => {
    await openApp()
    net.mode = 'off'
    app.rtl.act(() => { app.do.checkIn('rest', 'a walk', 'nourishment', '2026-03-02', 'p1') })
    await app.store.addLine('u1', '2026-03-02', { entry: 'made-up unsent words', slot: 'morning' })
    await app.rtl.act(async () => { await app.do.logMood('u1', 'morning', 4, null, '2026-03-02', null) })
    await settle()
    localStorage.setItem('bloom_words_draft', JSON.stringify({ text: 'a made-up draft' }))
  }

  it('the number to ask about is the number waiting', async () => {
    await leave()
    expect(app.store.unsentCount()).toBe(3)
  })

  it('"sign out": they are gone with everything else, and are never sent', async () => {
    await leave()
    await app.rtl.act(async () => { await app.store.signOutEverywhere() })
    await settle()
    // (the saved copy is written again at once, empty: nobody is signed in)
    expect(Object.keys(localStorage).filter(k => !k.startsWith('sb-'))).toEqual(['maslow_state'])
    expect(JSON.parse(localStorage.getItem('maslow_state'))).toMatchObject({ userId: null, checkins: {}, moods: [] })
    expect(app.s.userId).toBeNull()
    net.mode = 'on'
    net.session = session('u1', 'one@example.test')
    await app.rtl.act(async () => { authListener('SIGNED_IN', net.session) })
    await settle(10)
    expect(app.s.userId).toBe('u1')
    expect(db.checkins).toEqual([])
    expect(db.journal).toEqual([])
    expect(db.moods).toEqual([])
  })

  it('"stay" is nothing happening: they are still there, and go when they can', async () => {
    await leave()
    expect(waitingKinds()).toEqual(['checkin.add', 'journal.add', 'mood.set'])
    net.mode = 'on'
    await flush()
    expect([db.checkins.length, db.journal.length, db.moods.length]).toEqual([1, 1, 1])
  })

  it('the session ends by itself: that person’s outbox is kept, and nothing else', async () => {
    await leave()
    net.session = null
    await app.rtl.act(async () => { authListener('SIGNED_OUT', null) })
    await settle()
    // (the saved copy is written again at once, empty: nobody is signed in)
    expect(Object.keys(localStorage).sort()).toEqual([KEY, 'maslow_state'])
    expect(JSON.parse(localStorage.getItem('maslow_state'))).toMatchObject({ userId: null, checkins: {}, moods: [] })
    expect(JSON.parse(localStorage.getItem(KEY))).toHaveLength(3)
    expect(app.s.userId).toBeNull()
    expect(app.s.checkins).toEqual({})
    // nobody signed in: nothing goes, whatever the connection
    net.mode = 'on'
    await flush()
    await app.rtl.act(async () => { await vi.advanceTimersByTimeAsync(400000) })
    expect(net.writes).toEqual([])

    // the same person signs in again: it all goes, once
    net.session = session('u1', 'one@example.test')
    await app.rtl.act(async () => { authListener('SIGNED_IN', net.session) })
    await settle(12)
    expect(app.s.userId).toBe('u1')
    expect(app.s.checkins['2026-03-02']).toHaveLength(1)
    expect([db.checkins.length, db.journal.length, db.moods.length]).toEqual([1, 1, 1])
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('then a different person: they never see it and never send it', async () => {
    await leave()
    net.session = null
    await app.rtl.act(async () => { authListener('SIGNED_OUT', null) })
    await settle()
    net.mode = 'on'
    net.session = session('u2', 'two@example.test')
    await app.rtl.act(async () => { authListener('SIGNED_IN', net.session) })
    await settle(12)
    expect(app.s.userId).toBe('u2')
    expect(app.s.checkins).toEqual({})
    expect(app.s.moods).toEqual([])
    expect((await app.store.loadScroll('u2')).rows).toEqual([])
    expect((await app.store.loadDayLines('u2', '2026-03-02'))).toEqual([])
    expect(app.store.unsentCount()).toBe(0)
    await flush()
    await app.rtl.act(async () => { await vi.advanceTimersByTimeAsync(400000) })
    expect(net.writes).toEqual([])
    // the second person's own things go as usual, and the first one's still wait
    app.rtl.act(() => { app.do.checkIn('rest', 'a walk', 'nourishment', '2026-03-02', 'p9') })
    await settle(12)
    expect(db.checkins.map(r => r.user_id)).toEqual(['u2'])
    expect(JSON.parse(localStorage.getItem(KEY))).toHaveLength(3)
  })

  it('deleting the account deletes it', async () => {
    await leave()
    await app.rtl.act(async () => { await app.store.wipeLocalData() })
    expect(localStorage.length).toBe(0)
    net.mode = 'on'
    await flush()
    expect(net.writes).toEqual([])
  })
})

describe('a refusal', () => {
  const refuseWords = () => {
    net.refuse = (table, row) => (table === 'journal' ? { data: null, error: { code: '23514', message: 'new row violates check constraint', details: `Failing row contains (${row.entry})` }, status: 400 } : null)
  }
  it('a refused line comes back as a draft, leaves the page, and does not block the rest', async () => {
    await openApp()
    net.mode = 'off'
    const { data } = await app.store.addLine('u1', '2026-03-02', { entry: 'made-up refused words', slot: 'morning', needId: 'rest', onToday: true })
    app.rtl.act(() => { app.do.checkIn('rest', 'a walk', 'nourishment', '2026-03-02', 'p1') })
    await settle()
    const heard = []
    for (const name of ['maslow:not-saved', 'maslow:entry-deleted']) window.addEventListener(name, e => heard.push([name, e.detail]))
    refuseWords()
    net.mode = 'on'
    await flush()
    expect(db.journal).toEqual([])
    expect(db.checkins).toHaveLength(1)
    expect(waitingKinds()).toEqual([])
    expect(app.lines.readLineDraft('u1')).toMatchObject({ text: 'made-up refused words', needId: 'rest', onToday: true })
    expect(heard).toEqual([['maslow:entry-deleted', { id: data.id }], ['maslow:not-saved', { kind: 'journal.add', words: 'draft' }]])
    expect((await app.store.loadScroll('u1')).rows).toEqual([])
  })
  it('with a draft already there the refused words are set aside, not written over it', async () => {
    await openApp()
    net.mode = 'off'
    await app.store.addLine('u1', '2026-03-02', { entry: 'made-up refused words', slot: 'morning' })
    await app.store.addCapture('u1', '2026-03-02', 'morning', { kind: 'link', link_url: 'example.test/a', entry: 'a made-up link' })
    await settle()
    app.lines.writeLineDraft('u1', { text: 'what i am writing now' })
    refuseWords()
    net.mode = 'on'
    await flush()
    expect(app.lines.readLineDraft('u1').text).toBe('what i am writing now')
    expect(app.sync.readSetAside('u1').map(x => x.text)).toEqual(['made-up refused words', 'a made-up link\nexample.test/a'])
  })
  it('a refused check comes off again, and a refused answer goes back to the one before', async () => {
    db.moods.push({ id: 'm1', user_id: 'u1', date_key: '2026-03-02', prompt_time: 'morning', mood: 2, created_at: '2026-03-02T07:00:00.000Z' })
    await openApp()
    net.mode = 'off'
    app.rtl.act(() => { app.do.checkIn('rest', 'a walk', 'nourishment', '2026-03-02', 'p1') })
    await app.rtl.act(async () => { await app.do.logMood('u1', 'morning', 5, null, '2026-03-02', null) })
    await settle()
    const told = []
    window.addEventListener('maslow:not-saved', e => told.push(e.detail.kind))
    net.refuse = () => ({ data: null, error: { code: '42501', message: 'new row violates row-level security policy' }, status: 403 })
    net.mode = 'on'
    await flush()
    expect(app.s.checkins['2026-03-02']).toEqual([])
    expect(db.checkins).toEqual([])
    expect(app.s.moods.filter(m => m.prompt_time === 'morning').map(m => m.mood)).toEqual([2])
    expect(db.moods[0].mood).toBe(2)
    expect(told).toEqual(['checkin.add', 'mood.set'])
    expect(waitingKinds()).toEqual([])
  })
})

describe('the session runs out while something is being sent', () => {
  it('"not allowed" is then not a refusal: it waits, and goes when the person is signed in again', async () => {
    await openApp()
    net.mode = 'off'
    await app.store.addLine('u1', '2026-03-02', { entry: 'made-up words', slot: 'morning' })
    app.rtl.act(() => { app.do.checkIn('rest', 'a walk', 'nourishment', '2026-03-02', 'p1') })
    await settle()
    // the request goes out without the person, and the server says no
    net.refuse = () => { const who = net.session; net.session = null; return who ? { data: null, error: { code: '42501', message: 'new row violates row-level security policy' }, status: 403 } : OFFLINE() }
    net.mode = 'on'
    await flush()
    expect(waitingKinds()).toEqual(['journal.add', 'checkin.add'])
    expect(app.lines.readLineDraft('u1')).toBeNull()
    expect(app.s.checkins['2026-03-02']).toHaveLength(1)
    net.refuse = null
    net.session = session('u1', 'one@example.test')
    await flush()
    expect(waitingKinds()).toEqual([])
    expect([db.journal.length, db.checkins.length]).toEqual([1, 1])
  })
})

describe('the phone is full', () => {
  it('the person is told, the tap does not pretend, and nothing already waiting is lost', async () => {
    await openApp()
    net.mode = 'off'
    app.rtl.act(() => { app.do.checkIn('rest', 'a walk', 'nourishment', '2026-03-02', 'p1') })
    await app.store.addLine('u1', '2026-03-02', { entry: 'made-up kept words', slot: 'morning' })
    await settle()
    const before = localStorage.getItem(KEY)
    const told = vi.fn()
    window.addEventListener('maslow:outbox-full', told)
    const real = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (k, v) {
      if (String(k).startsWith('bloom.outbox.')) throw new DOMException('full', 'QuotaExceededError')
      return real.call(this, k, v)
    })
    app.rtl.act(() => { app.do.checkIn('movement', 'stretch', 'survival', '2026-03-02', 'p2') })
    const line = await app.store.addLine('u1', '2026-03-02', { entry: 'made-up second words', slot: 'morning' })
    const mood = await app.do.logMood('u1', 'morning', 4, null, '2026-03-02', null)
    await settle()
    expect(told).toHaveBeenCalledTimes(3)
    expect(app.s.checkins['2026-03-02'].map(e => e.practice_id)).toEqual(['p1'])
    expect(line).toMatchObject({ data: null, error: { code: 'not_kept' } })
    expect(mood.error.code).toBe('not_kept')
    expect(app.s.moods).toEqual([])
    expect(localStorage.getItem(KEY)).toBe(before)
    Storage.prototype.setItem.mockRestore()
    net.mode = 'on'
    await flush()
    expect([db.checkins.length, db.journal.length]).toEqual([1, 1])
  })
})

describe('nothing from the outbox reaches the console or Sentry', () => {
  it('whatever happens to it: waiting, failing, refused, sent', async () => {
    const said = []
    for (const m of ['log', 'info', 'warn', 'error', 'debug']) vi.spyOn(console, m).mockImplementation((...a) => { said.push(a) })
    const SECRET = 'plum-colored-secret'
    await openApp()
    net.mode = 'off'
    app.rtl.act(() => { app.do.checkIn('rest', `${SECRET} practice`, 'nourishment', '2026-03-02', 'p1', { note: SECRET }) })
    await app.rtl.act(async () => { await app.do.logMood('u1', 'morning', 4, `${SECRET} note`, '2026-03-02', `${SECRET} feeling`) })
    await app.store.addLine('u1', '2026-03-02', { entry: `${SECRET} line`, slot: 'morning' })
    await app.store.addCapture('u1', '2026-03-02', 'morning', { kind: 'quote', entry: `${SECRET} quote` })
    await settle()
    await app.rtl.act(async () => { await vi.advanceTimersByTimeAsync(50000) })
    for (const mode of [503, 401, 429]) { net.mode = mode; await flush() }
    // then the server answers, and refuses the words with the row in its reason
    net.mode = 'on'
    net.refuse = (table, row) => (table === 'journal' ? { data: null, error: { code: '23514', message: `violates check constraint: ${row.entry}`, details: `Failing row contains (${JSON.stringify(row)})`, hint: row.entry }, status: 400 } : null)
    await flush()
    expect(db.checkins).toHaveLength(1)
    expect(waitingKinds()).toEqual([])
    const all = JSON.stringify([said, reported], (k, v) => (v instanceof Error ? `${v.message} ${v.stack}` : v))
    expect(all).not.toContain(SECRET)
    expect(all).not.toContain('plum')
    // what is said is a kind and codes
    expect(said.some(a => a[0] === '[outbox] refused' && a[1] === 'journal.add' && a[2] === '23514' && a[3] === 400)).toBe(true)
  })
})

// ── phase 45c ────────────────────────────────────────────────────────────────
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const waitingOps = () => JSON.parse(localStorage.getItem(KEY) || '[]')
const count = what => net.writes.filter(w => w === what).length

describe('a practice only just added, checked at once', () => {
  // the practice's save is out on a slow connection: open() lets it land
  const slow = () => {
    let open = () => {}
    net.gate = q => (q.table === 'practices' && q.op === 'insert' ? new Promise(resolve => { open = resolve; q.signal?.addEventListener('abort', resolve) }) : null)
    return () => open()
  }
  const addAndCheck = async () => {
    app.rtl.act(() => { app.do.addPractice('rest', 'a made-up practice') })
    const practice = app.s.practicesDB.at(-1)
    app.rtl.act(() => { app.do.checkIn('rest', practice.label, 'nourishment', '2026-03-02', practice.id) })
    await settle()
    return practice
  }

  it('the practice and the check are both on the server, once, linked', async () => {
    await openApp()
    const open = slow()
    const practice = await addAndCheck()
    // its id is a real one from the first moment, and so is the check's link
    expect(practice.id).toMatch(UUID)
    expect(app.s.checkins['2026-03-02'].map(e => e.practice_id)).toEqual([practice.id])
    // the check waits, not handed to send, until the practice is saved
    expect(db.practices).toEqual([])
    expect(count('insert checkins')).toBe(0)
    expect(waitingOps().map(o => [o.kind, o.tries, o.row.practice_id])).toEqual([['checkin.add', 0, practice.id]])
    open()
    await settle(12)
    expect(db.practices.map(p => [p.id, p.user_id, p.label, p.need_id])).toEqual([[practice.id, 'u1', 'a made-up practice', 'rest']])
    expect(db.checkins.map(c => [c.practice_id, c.practice_text, c.date_key])).toEqual([[practice.id, 'a made-up practice', '2026-03-02']])
    expect([count('insert practices'), count('insert checkins')]).toEqual([1, 1])
    expect(waitingOps()).toEqual([])
    expect(app.s.practicesDB.filter(p => p.id === practice.id)).toHaveLength(1)
    expect(app.s.checkins['2026-03-02']).toHaveLength(1)
    await flush()
    expect([db.practices.length, db.checkins.length]).toEqual([1, 1])
  })

  it('no id of the old kind is made any more, for the practice or the check', async () => {
    await openApp()
    const open = slow()
    await addAndCheck()
    expect(JSON.stringify([app.s.practicesDB, app.s.checkins, waitingOps()])).not.toContain('pending_')
    open()
    await settle(12)
    expect(JSON.stringify(db)).not.toContain('pending_')
  })

  it('the practice’s save fails: both are gone, and nothing waits', async () => {
    await openApp()
    const open = slow()
    const practice = await addAndCheck()
    const told = vi.fn()
    window.addEventListener('maslow:needs-signal', told)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    net.refuse = table => (table === 'practices' ? OFFLINE() : null)
    open()
    await settle(12)
    expect(app.s.practicesDB.some(p => p.id === practice.id)).toBe(false)
    expect(app.s.practices.rest || []).not.toContain('a made-up practice')
    expect(app.s.checkins['2026-03-02']).toEqual([])
    expect(waitingOps()).toEqual([])
    expect(told).toHaveBeenCalledTimes(1)
    // the check was never sent, then or later
    net.refuse = null
    await flush()
    await app.rtl.act(async () => { await vi.advanceTimersByTimeAsync(400000) })
    expect(count('insert checkins')).toBe(0)
    expect([db.practices, db.checkins]).toEqual([[], []])
  })

  it('the practice’s save never answers: given up on after 20 seconds, stopped, and both are gone', async () => {
    await openApp()
    slow()
    const practice = await addAndCheck()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    // other things made meanwhile wait behind the check, in order
    await app.store.addLine('u1', '2026-03-02', { entry: 'made-up words', slot: 'morning' })
    await app.rtl.act(async () => { await vi.advanceTimersByTimeAsync(19000) })
    expect(app.s.practicesDB.some(p => p.id === practice.id)).toBe(true)
    expect(db.journal).toEqual([])
    await app.rtl.act(async () => { await vi.advanceTimersByTimeAsync(1100) })
    await settle(12)
    expect(app.s.practicesDB.some(p => p.id === practice.id)).toBe(false)
    expect(app.s.checkins['2026-03-02']).toEqual([])
    // the practice never landed, the check never went, the line did
    expect([db.practices, db.checkins]).toEqual([[], []])
    expect(db.journal.map(r => r.entry)).toEqual(['made-up words'])
    expect(waitingOps()).toEqual([])
  })

  it('other checks made meanwhile are not taken off with it', async () => {
    await openApp()
    const open = slow()
    await addAndCheck()
    app.rtl.act(() => { app.do.checkIn('movement', 'a walk', 'survival', '2026-03-02', 'p1') })
    await settle()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    net.refuse = table => (table === 'practices' ? OFFLINE() : null)
    open()
    await settle(12)
    expect(app.s.checkins['2026-03-02'].map(e => e.practice_id)).toEqual(['p1'])
    expect(db.checkins.map(c => c.practice_id)).toEqual(['p1'])
    expect(waitingOps()).toEqual([])
  })
})

describe('only the database can refuse something', () => {
  const PAGE = '<!doctype html><html><body>not here</body></html>'
  const make3 = async () => {
    app.rtl.act(() => { app.do.checkIn('rest', 'a walk', 'nourishment', '2026-03-02', 'p1') })
    await app.store.addLine('u1', '2026-03-02', { entry: 'made-up kept words', slot: 'morning' })
    await app.rtl.act(async () => { await app.do.logMood('u1', 'morning', 4, null, '2026-03-02', null) })
    await settle()
  }
  it.each([
    [402, null], [403, null], [404, null],
    [402, PAGE], [403, PAGE], [404, PAGE],
  ])('%i from something in between (body: %s): kept, then sent when the server is back', async (status, body) => {
    await openApp()
    const told = vi.fn()
    window.addEventListener('maslow:not-saved', told)
    net.mode = status
    net.body = body
    await make3()
    await flush()
    expect(waitingKinds()).toEqual(['checkin.add', 'journal.add', 'mood.set'])
    expect(told).not.toHaveBeenCalled()
    expect(app.s.checkins['2026-03-02']).toHaveLength(1)
    expect(app.lines.readLineDraft('u1')).toBeNull()
    net.mode = 'on'
    await flush()
    expect([db.checkins.length, db.journal.length, db.moods.length]).toEqual([1, 1, 1])
    expect(waitingKinds()).toEqual([])
    window.removeEventListener('maslow:not-saved', told)
  })

  it.each([['23514', 400], ['22P02', 400], ['42501', 403]])('%s from the database, while signed in: refused', async (code, status) => {
    await openApp()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    net.mode = 'off'
    await make3()
    const told = []
    const hear = e => told.push(e.detail.kind)
    window.addEventListener('maslow:not-saved', hear)
    net.refuse = () => ({ data: null, error: { code, message: 'the database says no', details: '' }, status })
    net.mode = 'on'
    await flush()
    expect(told).toEqual(['checkin.add', 'journal.add', 'mood.set'])
    expect(waitingKinds()).toEqual([])
    expect(app.s.checkins['2026-03-02']).toEqual([])
    expect(app.s.moods).toEqual([])
    expect([db.checkins, db.journal, db.moods]).toEqual([[], [], []])
    window.removeEventListener('maslow:not-saved', hear)
  })

  it('an empty 404 on an insert or on the answer is not "sent": kept, then sent', async () => {
    await openApp()
    const told = vi.fn()
    window.addEventListener('maslow:not-saved', told)
    net.mode = 'empty404'
    await make3()
    await flush()
    expect(waitingKinds()).toEqual(['checkin.add', 'journal.add', 'mood.set'])
    expect(app.sync.outbox.status().failing).toBe(true)
    expect([db.checkins, db.journal, db.moods]).toEqual([[], [], []])
    net.mode = 'on'
    await flush()
    expect([db.checkins.length, db.journal.length, db.moods.length]).toEqual([1, 1, 1])
    expect(waitingKinds()).toEqual([])
    expect(told).not.toHaveBeenCalled()
    window.removeEventListener('maslow:not-saved', told)
  })
})

describe('words that were set aside', () => {
  const ASIDE = 'bloom.setAside.u1'
  const setAside = async () => {
    await openApp()
    localStorage.setItem(ASIDE, JSON.stringify([{ text: 'made-up set-aside words', at: 1 }, { text: 'more of them', at: 2 }]))
  }
  it('are counted in what signing out would lose, with what waits', async () => {
    await setAside()
    expect(app.store.unsentCount()).toBe(2)
    net.mode = 'off'
    app.rtl.act(() => { app.do.checkIn('rest', 'a walk', 'nourishment', '2026-03-02', 'p1') })
    await settle()
    expect(app.store.unsentCount()).toBe(3)
  })
  it('the session ends by itself: they are kept for that person, with their outbox', async () => {
    await setAside()
    net.mode = 'off'
    app.rtl.act(() => { app.do.checkIn('rest', 'a walk', 'nourishment', '2026-03-02', 'p1') })
    await settle()
    net.session = null
    await app.rtl.act(async () => { authListener('SIGNED_OUT', null) })
    await settle()
    expect(Object.keys(localStorage).sort()).toEqual([KEY, ASIDE, 'maslow_state'].sort())
    expect(app.sync.readSetAside('u1').map(x => x.text)).toEqual(['made-up set-aside words', 'more of them'])
    // another person never sees them
    expect(app.sync.readSetAside('u2')).toEqual([])
  })
  it('a sign-out the person asked for takes them too', async () => {
    await setAside()
    await app.rtl.act(async () => { await app.store.signOutEverywhere() })
    await settle()
    expect(localStorage.getItem(ASIDE)).toBeNull()
    expect(app.store.unsentCount()).toBe(0)
  })
})

describe('an answer to an entry that has been deleted', () => {
  // the journal's rule: what a line continues must be there
  const rule = () => {
    net.refuse = (table, row) => (table === 'journal' && row.continues_id && !db.journal.some(r => r.id === row.continues_id)
      ? { data: null, error: { code: '23503', message: 'insert or update on table "journal" violates foreign key constraint "journal_continues_id_fkey"', details: 'Key (continues_id)=(gone) is not present in table "journal".' }, status: 409 }
      : null)
  }
  it('is saved as an ordinary entry, not refused for ever', async () => {
    await openApp()
    rule()
    const { data: one } = await app.store.addLine('u1', '2026-03-02', { entry: 'made-up first line', slot: 'morning' })
    await flush()
    expect(db.journal).toHaveLength(1)
    net.mode = 'off'
    await app.store.addLine('u1', '2026-03-02', { entry: 'made-up answer', slot: 'morning', continuesId: one.id })
    await settle()
    // meanwhile the first line is deleted (on another phone)
    db.journal = []
    const told = vi.fn()
    window.addEventListener('maslow:not-saved', told)
    net.mode = 'on'
    await flush()
    expect(db.journal.map(r => [r.entry, 'continues_id' in r])).toEqual([['made-up answer', false]])
    expect(waitingKinds()).toEqual([])
    expect(told).not.toHaveBeenCalled()
    expect(app.lines.readLineDraft('u1')).toBeNull()
    // sent twice: with what it answers, then without
    expect(count('insert journal')).toBe(3)
    window.removeEventListener('maslow:not-saved', told)
  })
  it('an answer whose entry is there keeps what it answers', async () => {
    await openApp()
    rule()
    const { data: one } = await app.store.addLine('u1', '2026-03-02', { entry: 'made-up first line', slot: 'morning' })
    await app.store.addLine('u1', '2026-03-02', { entry: 'made-up answer', slot: 'morning', continuesId: one.id })
    await flush()
    expect(db.journal.find(r => r.entry === 'made-up answer').continues_id).toBe(one.id)
  })
})

describe('a reminder setting whose save fails goes back', () => {
  const failing = async change => {
    await openApp()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const told = vi.fn()
    window.addEventListener('maslow:needs-signal', told)
    net.mode = 'off'
    app.rtl.act(() => { change() })
    await settle()
    window.removeEventListener('maslow:needs-signal', told)
    expect(told).toHaveBeenCalledTimes(1)
  }
  it('reminders on or off', async () => {
    await failing(() => app.do.updateRemindersEnabled(true))
    expect(app.s.remindersEnabled).toBeNull()
  })
  it('a part of the day’s reminder, and only that one', async () => {
    await failing(() => app.do.updateMoodReminder('midday', { on: false, time: '14:30' }))
    expect(app.s.moodReminders).toEqual({ morning: { on: true, time: '09:00' }, midday: { on: true, time: '13:00' }, evening: { on: true, time: '19:00' } })
  })
  it('a kind of notice, and only that one', async () => {
    await failing(() => app.do.updateNotifType('skips', false))
    expect(app.s.notifTypes).toEqual({ streaks: true, skips: true, plain: true })
  })
  it('saved, each stays as it was set', async () => {
    await openApp()
    app.rtl.act(() => {
      app.do.updateRemindersEnabled(true)
      app.do.updateMoodReminder('midday', { on: false, time: '14:30' })
      app.do.updateNotifType('skips', false)
    })
    await settle()
    expect(app.s.remindersEnabled).toBe(true)
    expect(app.s.moodReminders.midday).toEqual({ on: false, time: '14:30' })
    expect(app.s.notifTypes.skips).toBe(false)
    expect(db.users[0]).toMatchObject({ reminders_enabled: true, practice_notif_types: { streaks: true, skips: false, plain: true } })
  })
})
