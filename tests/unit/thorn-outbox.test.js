import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createOutbox, addOp, outboxKey, TIMEOUT_MS } from '../../src/lib/outbox'

// Phase 52a: thorns and beliefs through the outbox, against a made-up
// server that keeps rows the way the real one does (one row for an id, a
// thorn may only name a rose or a belief that is there). Every person, word
// and number here is made up.

const db = { thorns: [], beliefs: [], journal: [], users: [] }
const net = { mode: 'on', session: null, refuse: null, asked: [] }

const OFFLINE = () => ({ data: null, error: { message: 'TypeError: Failed to fetch', details: '', hint: '', code: '' }, status: 0 })
const fk = name => ({ data: null, error: { code: '23503', message: `insert or update on table "thorns" violates foreign key constraint "thorns_${name}_fkey"`, details: `Key (${name})=(…) is not present in table.` }, status: 409 })

function run(q) {
  net.asked.push(`${q.op} ${q.table}`)
  if (q.signal?.aborted) return OFFLINE()
  if (net.mode === 'off') return OFFLINE()
  if (typeof net.mode === 'number') return { data: null, error: { message: 'no' }, status: net.mode }
  const rows = db[q.table]
  const match = r => q.filters.every(f => f(r))
  if (q.op === 'insert') {
    if (rows.some(r => r.id === q.row.id)) return { data: null, error: { code: '23505', message: `duplicate key value violates unique constraint "${q.table}_pkey"` }, status: 409 }
    rows.push({ ...q.row })
    return { data: null, error: null, status: 201 }
  }
  if (q.op === 'upsert') {
    const row = q.row
    const no = net.refuse?.(q.table, row)
    if (no) return no
    if (q.table === 'thorns') {
      if (row.rose_id && !db.journal.some(r => r.id === row.rose_id)) return fk('rose_id')
      if (row.belief_id && !db.beliefs.some(r => r.id === row.belief_id)) return fk('belief_id')
    }
    const at = rows.findIndex(r => r.id === row.id)
    if (at >= 0) rows[at] = { ...row }
    else rows.push({ ...row })
    return { data: null, error: null, status: at >= 0 ? 200 : 201 }
  }
  if (q.op === 'delete') {
    const gone = rows.filter(match)
    db[q.table] = rows.filter(r => !match(r))
    // as the database does it: a belief that goes is named by no thorn
    if (q.table === 'beliefs') for (const t of db.thorns) if (gone.some(b => b.id === t.belief_id)) t.belief_id = null
    return { data: null, error: null, status: 204 }
  }
  const out = rows.filter(match).map(r => ({ ...r }))
  return { data: out, error: null, status: 200 }
}

vi.mock('../../src/lib/supabase', () => {
  const from = table => {
    const q = { table, op: 'select', filters: [], signal: null }
    const api = {
      select: () => api,
      insert: row => { q.op = 'insert'; q.row = row; return api },
      upsert: (row, opts) => { q.op = 'upsert'; q.row = row; q.opts = opts; return api },
      delete: () => { q.op = 'delete'; return api },
      eq: (k, v) => { q.filters.push(r => r[k] === v); return api },
      order: () => api,
      limit: () => api,
      abortSignal: s => { q.signal = s; return api },
      then: (ok, bad) => Promise.resolve().then(() => run(q)).then(ok, bad),
    }
    return api
  }
  return { supabase: { from, auth: { getSession: async () => ({ data: { session: net.session } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) } } }
})

const tick = async (n = 12) => { for (let i = 0; i < n; i++) await Promise.resolve() }
const put = (id, over = {}, tries = 0, seq = `${id}-${Math.random()}`) => ({ kind: 'thorn.put', id, row: { id, user_id: 'u1', date_key: '2026-03-02', thought: 'made-up words', ...over }, seq, tries })
const belief = (id, over = {}, tries = 0, seq = `${id}-${Math.random()}`) => ({ kind: 'belief.put', id, row: { id, user_id: 'u1', words: 'made-up words', ...over }, seq, tries })
const gone = (id, name = 'thorn') => ({ kind: `${name}.remove`, id, seq: `${id}-gone-${Math.random()}`, tries: 0 })
const rose = id => ({ kind: 'journal.add', id, row: { id, user_id: 'u1', date_key: '2026-03-02', entry: 'fairer made-up words', anchor: true }, local: { id }, seq: `${id}-rose`, tries: 0 })
const kinds = list => list.map(o => `${o.kind}:${o.id}`)

describe('the list', () => {
  it('a later put for the same id replaces one still waiting that was never handed to send', () => {
    const list = addOp([put('t1', { thought: 'first' })], put('t1', { thought: 'second' }))
    expect(list.length).toBe(1)
    expect(list[0].row.thought).toBe('second')
  })
  it('but not one that has been handed to send, nor the one being sent now', () => {
    const tried = put('t1', { thought: 'first' }, 1)
    expect(addOp([tried], put('t1', { thought: 'second' })).map(o => o.row.thought)).toEqual(['first', 'second'])
    const busy = put('t1', { thought: 'first' }, 0, 'busy')
    expect(addOp([busy], put('t1', { thought: 'second' }), 'busy').map(o => o.row.thought)).toEqual(['first', 'second'])
  })
  it('another thorn, and a belief with the same id, are left alone', () => {
    expect(kinds(addOp([put('t1'), belief('t1')], put('t2')))).toEqual(['thorn.put:t1', 'belief.put:t1', 'thorn.put:t2'])
    expect(kinds(addOp([put('t1'), belief('t1')], belief('t1')))).toEqual(['thorn.put:t1', 'belief.put:t1'])
  })
  it('a thorn that names a rose or a belief goes after it, also when it replaces an earlier put', () => {
    let list = [put('t1', { thought: 'kept for later' })]
    list = addOp(list, belief('b1'))
    list = addOp(list, rose('r1'))
    list = addOp(list, put('t1', { thought: 'done', rose_id: 'r1', belief_id: 'b1' }))
    expect(kinds(list)).toEqual(['belief.put:b1', 'journal.add:r1', 'thorn.put:t1'])
  })
  it('taking one away takes its waiting puts with it, and is sent itself', () => {
    expect(kinds(addOp([put('t1'), put('t2'), put('t1', {}, 2)], gone('t1')))).toEqual(['thorn.put:t2', 'thorn.remove:t1'])
    // the one being sent stays, and the taking away follows it
    const busy = put('t1', {}, 1, 'busy')
    expect(kinds(addOp([busy], gone('t1'), 'busy'))).toEqual(['thorn.put:t1', 'thorn.remove:t1'])
    // twice is once
    expect(kinds(addOp([gone('t1')], gone('t1')))).toEqual(['thorn.remove:t1'])
  })
  it('a belief taken away is no longer named by a thorn that waits', () => {
    const list = addOp([belief('b1'), put('t1', { belief_id: 'b1' }), put('t2', { belief_id: 'b2' })], gone('b1', 'belief'))
    expect(kinds(list)).toEqual(['thorn.put:t1', 'thorn.put:t2', 'belief.remove:b1'])
    expect(list.map(o => o.row?.belief_id)).toEqual([null, 'b2', undefined])
  })
  it('nothing else in the list is touched', () => {
    const others = [
      { kind: 'checkin.add', id: 't1', row: { id: 't1', date_key: '2026-03-02' }, seq: 'a', tries: 0 },
      { kind: 'mood.set', row: { date_key: '2026-03-02', prompt_time: 'morning' }, seq: 'b', tries: 0 },
      rose('t1'),
    ]
    expect(addOp(others, put('t1')).slice(0, 3)).toEqual(others)
    expect(addOp(others, gone('t1')).slice(0, 3)).toEqual(others)
  })
})

describe('an app older than this one', () => {
  // The version before this one has no thorn kinds in its sender: what it
  // does with a kind it does not know is answer "it threw", which the
  // outbox reads as "not now". This is that sender.
  const older = async op => (['checkin.add', 'journal.add', 'mood.set'].includes(op.kind) ? { error: null, status: 201 } : { threw: true })
  function device() {
    const mem = new Map()
    return { mem, getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)) }, removeItem: k => { mem.delete(k) } }
  }
  it('drops nothing it does not know: the op is still there, whole, however often it tries', async () => {
    const dev = device()
    const left = [put('t1', { thought: 'left by the newer one' }, 0, 's1'), { ...gone('t2'), seq: 's2' }, { ...belief('b1'), seq: 's3' }]
    dev.setItem(outboxKey('u1'), JSON.stringify(left))
    const timers = []
    const refused = []
    const box = createOutbox({ storage: () => dev, send: older, signedIn: async () => 'u1', onRefused: op => refused.push(op.kind), timers: { set: (fn, ms) => { timers.push({ fn, ms }); return timers.length }, clear: () => {} } })
    box.use('u1')
    await tick(40)
    for (let i = 0; i < 4; i++) { const t = timers.filter(x => x.ms !== TIMEOUT_MS).pop(); t?.fn(); await tick(40) }
    const now = JSON.parse(dev.getItem(outboxKey('u1')))
    expect(kinds(now)).toEqual(['thorn.put:t1', 'thorn.remove:t2', 'belief.put:b1'])
    expect(now[0].row).toEqual(left[0].row)
    expect(refused).toEqual([])
  })
  it('this build does the same with a kind from a newer one', async () => {
    const { sendOp } = await import('../../src/lib/sync')
    expect(await sendOp({ kind: 'something.later', id: 'x', row: {} })).toEqual({ threw: true })
  })
})

describe('sent, kept and loaded', () => {
  let sync, store, heard
  const names = ['maslow:not-saved', 'maslow:thorn-refused', 'maslow:set-aside', 'maslow:entry-deleted']
  const listen = e => heard.push([e.type, e.detail])
  const sent = async () => { for (let i = 0; i < 50 && sync.outbox.count('u1'); i++) await new Promise(r => setTimeout(r, 2)) }

  beforeEach(async () => {
    vi.resetModules()
    localStorage.clear()
    for (const k of Object.keys(db)) db[k] = []
    Object.assign(net, { mode: 'on', session: { user: { id: 'u1' } }, refuse: null, asked: [] })
    heard = []
    for (const n of names) window.addEventListener(n, listen)
    sync = await import('../../src/lib/sync')
    store = await import('../../src/lib/thornStore')
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })
  afterEach(() => {
    sync.outbox.use(null)
    for (const n of names) window.removeEventListener(n, listen)
    vi.restoreAllMocks()
  })

  it('for an account without thorns nothing is asked of the new tables', async () => {
    for (const on of [false, undefined, null, 'true', 1]) {
      expect(await store.loadThorns('u1', on)).toEqual({ data: [], error: null })
      expect(await store.loadBeliefs('u1', on)).toEqual({ data: [], error: null })
    }
    expect(await store.loadThorns(null, true)).toEqual({ data: [], error: null })
    expect(net.asked).toEqual([])
  })

  it('a thorn is on the phone first, under an id the phone made, and is one row however often it is sent', async () => {
    net.mode = 'off'
    sync.outbox.use('u1')
    const { data, error } = store.saveThorn('u1', { date_key: '2026-03-02', slot: 'night', thought: 'made-up words' })
    expect(error).toBeNull()
    expect(data.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4/)
    await tick(30)
    expect(db.thorns).toEqual([])
    expect(store.waitingThorns('u1').map(t => t.id)).toEqual([data.id])
    // sent twice by hand (a crash between sending and removing), then for real
    net.mode = 'on'
    const op = sync.outbox.waiting('u1')[0]
    expect((await sync.sendOp(op)).error).toBeNull()
    expect((await sync.sendOp(op)).error).toBeNull()
    sync.outbox.flush()
    await sent()
    expect(db.thorns.length).toBe(1)
    expect(db.thorns[0]).toMatchObject({ id: data.id, user_id: 'u1', thought: 'made-up words', slot: 'night' })
    expect(sync.outbox.count('u1')).toBe(0)
  })

  it('changed while it waits, only the last is sent; changed after it went, the row is replaced', async () => {
    net.mode = 'off'
    sync.outbox.use('u1')
    const first = store.saveThorn('u1', { date_key: '2026-03-02', thought: 'first words' }).data
    await tick(30)
    // (the first has been handed to send by now, so it stays and the next follows it)
    store.saveThorn('u1', { ...first, thought: 'second words' })
    store.saveThorn('u1', { ...first, thought: 'third words', true_before: 8 })
    expect(sync.outbox.waiting('u1').map(o => o.row.thought)).toEqual(['first words', 'third words'])
    net.mode = 'on'
    sync.outbox.flush()
    await sent()
    expect(db.thorns).toHaveLength(1)
    expect(db.thorns[0]).toMatchObject({ thought: 'third words', true_before: 8, created_at: first.created_at })
    store.saveThorn('u1', { ...db.thorns[0], thought: 'fourth words', true_before: null })
    await sent()
    expect(db.thorns).toHaveLength(1)
    expect(db.thorns[0]).toMatchObject({ thought: 'fourth words', true_before: null })
  })

  it('no signal through all of it, its rose and its belief included; then it comes back and nothing is there twice', async () => {
    net.mode = 'off'
    sync.outbox.use('u1')
    const t = store.saveThorn('u1', { date_key: '2026-03-02', thought: 'made-up words' }).data
    const b = store.saveBelief('u1', { words: 'what they share' }).data
    const roseId = '11111111-1111-4111-8111-111111111111'
    sync.outbox.add({ kind: 'journal.add', id: roseId, row: { id: roseId, user_id: 'u1', date_key: '2026-03-02', entry: 'fairer made-up words', anchor: true }, local: { id: roseId } }, 'u1')
    store.saveThorn('u1', { ...t, fairer: 'fairer made-up words', rose_id: roseId, belief_id: b.id, looked_at: '2026-03-02T11:00:00.000Z' })
    // all of it is there to read with nothing sent
    const mine = (await store.loadThorns('u1', true)).data
    expect(mine).toHaveLength(1)
    expect(mine[0]).toMatchObject({ id: t.id, rose_id: roseId, belief_id: b.id, fairer: 'fairer made-up words' })
    expect((await store.loadBeliefs('u1', true)).data.map(x => x.id)).toEqual([b.id])
    expect(db.thorns.length + db.beliefs.length + db.journal.length).toBe(0)

    net.mode = 'on'
    sync.outbox.flush()
    sync.outbox.flush()
    await sent()
    expect(db.thorns).toHaveLength(1)
    expect(db.beliefs).toHaveLength(1)
    expect(db.journal).toHaveLength(1)
    expect(db.thorns[0]).toMatchObject({ rose_id: roseId, belief_id: b.id })
    const after = (await store.loadThorns('u1', true)).data
    expect(after.map(x => x.id)).toEqual([t.id])
    expect(heard).toEqual([])
  })

  it('a thorn whose rose or belief was deleted meanwhile still goes, without that name', async () => {
    net.mode = 'off'
    sync.outbox.use('u1')
    const t = store.saveThorn('u1', { date_key: '2026-03-02', thought: 'made-up words', rose_id: '22222222-2222-4222-8222-222222222222', belief_id: '33333333-3333-4333-8333-333333333333' }).data
    net.mode = 'on'
    sync.outbox.flush()
    await sent()
    expect(db.thorns).toHaveLength(1)
    expect(db.thorns[0]).toMatchObject({ id: t.id, thought: 'made-up words', rose_id: null, belief_id: null })
    expect(heard).toEqual([])
  })

  it('taken away: gone from the phone at once and from the server when it can be; its rose stays', async () => {
    db.journal.push({ id: 'r1', user_id: 'u1' })
    db.thorns.push({ id: 't1', user_id: 'u1', date_key: '2026-03-02', thought: 'made-up words', rose_id: 'r1', created_at: '2026-03-02T10:00:00.000Z' })
    net.mode = 'off'
    sync.outbox.use('u1')
    expect(store.removeThorn('u1', 't1')).toEqual({ error: null })
    await tick(30)
    net.mode = 'on'
    expect((await store.loadThorns('u1', true)).data).toEqual([])
    sync.outbox.flush()
    await sent()
    expect(db.thorns).toEqual([])
    expect(db.journal.map(r => r.id)).toEqual(['r1'])
  })

  it('a belief taken away deletes no thorn', async () => {
    db.beliefs.push({ id: 'b1', user_id: 'u1', words: 'made-up words', noticed: [], created_at: '2026-03-02T10:00:00.000Z' })
    db.thorns.push({ id: 't1', user_id: 'u1', date_key: '2026-03-02', thought: 'made-up words', belief_id: 'b1', created_at: '2026-03-02T10:00:00.000Z' })
    net.mode = 'off'
    sync.outbox.use('u1')
    store.removeBelief('u1', 'b1')
    await tick(30)
    net.mode = 'on'
    const [thorns, beliefs] = [(await store.loadThorns('u1', true)).data, (await store.loadBeliefs('u1', true)).data]
    expect(beliefs).toEqual([])
    expect(thorns.map(t => [t.id, t.belief_id])).toEqual([['t1', null]])
    sync.outbox.flush()
    await sent()
    expect(db.beliefs).toEqual([])
    expect(db.thorns.map(t => [t.id, t.belief_id])).toEqual([['t1', null]])
  })

  it('a load lays what waits over what came, newest first, and another person’s is never there', async () => {
    db.thorns.push(
      { id: 'old', user_id: 'u1', date_key: '2026-03-01', thought: 'older words', created_at: '2026-03-01T10:00:00.000Z' },
      { id: 'mid', user_id: 'u1', date_key: '2026-03-02', thought: 'from the server', created_at: '2026-03-02T10:00:00.000Z' },
      { id: 'theirs', user_id: 'u2', date_key: '2026-03-02', thought: 'someone else', created_at: '2026-03-02T12:00:00.000Z' },
    )
    sync.outbox.add({ kind: 'thorn.put', id: 'theirs-waiting', row: { id: 'theirs-waiting', user_id: 'u2', date_key: '2026-03-02', thought: 'someone else waiting', created_at: '2026-03-03T12:00:00.000Z' } }, 'u2')
    net.mode = 'off'
    sync.outbox.use('u1')
    store.saveThorn('u1', { id: 'mid', date_key: '2026-03-02', thought: 'changed on the phone', created_at: '2026-03-02T10:00:00.000Z' })
    const fresh = store.saveThorn('u1', { date_key: '2026-03-03', thought: 'new on the phone' }).data
    await tick(30)
    // with no answer: what the phone holds, and an error that says the rest did not come
    const dark = await store.loadThorns('u1', true)
    expect(dark.error).toMatchObject({ message: 'not loaded' })
    expect(dark.data.map(t => t.id)).toEqual([fresh.id, 'mid'])
    // (the server answers reads again; the writes still wait)
    const waiting = sync.outbox.waiting('u1')
    net.mode = 'on'
    localStorage.setItem(outboxKey('u1'), JSON.stringify(waiting))
    const lit = await store.loadThorns('u1', true)
    expect(lit.error).toBeNull()
    expect(lit.data.map(t => [t.id, t.thought])).toEqual([[fresh.id, 'new on the phone'], ['mid', 'changed on the phone'], ['old', 'older words']])
  })

  it('a refused put keeps the words on the device and says so where the thorn is, never in "not saved"', async () => {
    net.refuse = table => (table === 'thorns' ? { data: null, error: { code: '23514', message: 'new row violates check constraint "thorns_thought_len"' }, status: 400 } : null)
    sync.outbox.use('u1')
    const t = store.saveThorn('u1', { date_key: '2026-03-02', thought: 'words the server will not take' }).data
    await sent()
    expect(db.thorns).toEqual([])
    // it is where the thorns are, with the code and nothing else
    const mine = (await store.loadThorns('u1', true)).data
    expect(mine.map(x => [x.id, x.thought, x.refused])).toEqual([[t.id, 'words the server will not take', '23514']])
    expect(sync.keptThornsCount('u1')).toBe(1)
    // and nowhere a thorn must not be: not "not saved", not the page's draft, not the words set aside
    expect(heard.map(h => h[0])).toEqual(['maslow:thorn-refused'])
    expect(heard[0][1]).toEqual({ name: 'thorn', what: 'put', id: t.id, code: '23514', kept: true })
    expect(sync.readSetAside('u1')).toEqual([])
    expect(Object.keys(localStorage).filter(k => /draft/i.test(k))).toEqual([])
    // nothing that was said about it carries a word of it
    const said = JSON.stringify([heard, console.warn.mock.calls, console.error.mock.calls, console.log.mock.calls])
    expect(said).not.toContain('words the server')
    // counted before signing out: it is nowhere else
    const app = await import('../../src/lib/store')
    expect(app.unsentCount()).toBe(1)

    // tried again and taken this time: no longer marked, and only once
    net.refuse = null
    store.saveThorn('u1', { ...t, thought: 'words it will take' })
    await sent()
    expect(db.thorns.map(x => x.thought)).toEqual(['words it will take'])
    expect(sync.keptThornsCount('u1')).toBe(0)
    expect((await store.loadThorns('u1', true)).data.map(x => [x.thought, x.refused])).toEqual([['words it will take', undefined]])
  })

  it('a refused thorn does not hold up what comes after it', async () => {
    net.refuse = (table, row) => (table === 'thorns' && row.thought.startsWith('no') ? { data: null, error: { code: '23514', message: 'check' }, status: 400 } : null)
    net.mode = 'off'
    sync.outbox.use('u1')
    store.saveThorn('u1', { date_key: '2026-03-02', thought: 'no, not this one' })
    const ok = store.saveThorn('u1', { date_key: '2026-03-02', thought: 'this one' }).data
    net.mode = 'on'
    sync.outbox.flush()
    await sent()
    expect(db.thorns.map(x => x.id)).toEqual([ok.id])
  })

  it('a thorn taken away after it was refused leaves nothing behind', async () => {
    net.refuse = table => (table === 'thorns' ? { data: null, error: { code: '23514', message: 'check' }, status: 400 } : null)
    sync.outbox.use('u1')
    const t = store.saveThorn('u1', { date_key: '2026-03-02', thought: 'made-up words' }).data
    await sent()
    expect(sync.keptThornsCount('u1')).toBe(1)
    store.removeThorn('u1', t.id)
    await sent()
    expect(sync.keptThornsCount('u1')).toBe(0)
    expect(localStorage.getItem(sync.keptThornsKey('u1'))).toBeNull()
    expect((await store.loadThorns('u1', true)).data).toEqual([])
  })

  it('with no thought there is nothing to keep, and a full phone says so', async () => {
    sync.outbox.use('u1')
    expect(store.saveThorn('u1', { date_key: '2026-03-02', thought: '   ' })).toEqual({ data: null, error: { code: 'empty', message: 'nothing to keep.' } })
    expect(store.saveBelief('u1', { words: '' }).error.code).toBe('empty')
    expect(sync.outbox.count('u1')).toBe(0)
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError') })
    expect(store.saveThorn('u1', { date_key: '2026-03-02', thought: 'made-up words' }).error.code).toBe('not_kept')
    set.mockRestore()
  })

  it('it waits while the session has run out, and is not sent as anyone else', async () => {
    net.session = null
    sync.outbox.use('u1')
    store.saveThorn('u1', { date_key: '2026-03-02', thought: 'made-up words' })
    await tick(40)
    expect(db.thorns).toEqual([])
    net.session = { user: { id: 'u2' } }
    sync.outbox.flush()
    await tick(40)
    expect(db.thorns).toEqual([])
    expect(sync.outbox.count('u1')).toBe(1)
    net.session = { user: { id: 'u1' } }
    sync.outbox.flush()
    await sent()
    expect(db.thorns).toHaveLength(1)
  })
})
