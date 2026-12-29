import { describe, it, expect, vi } from 'vitest'
import { createOutbox, addOp, classify, overlayState, overlayRows, newId, nextDelay, outboxKey, DELAYS, TIMEOUT_MS, CLASH } from '../../src/lib/outbox'

// Phase 45a: the outbox by itself, with a made-up server, made-up timers and
// a made-up device. Nothing here is real data.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const tick = async (n = 12) => { for (let i = 0; i < n; i++) await Promise.resolve() }

// a device: what it stores, and whether it is full
function device() {
  const mem = new Map()
  const d = {
    mem,
    full: false,
    getItem: k => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => { if (d.full) throw new Error('QuotaExceededError'); mem.set(k, String(v)) },
    removeItem: k => { mem.delete(k) },
  }
  return d
}

// a server with the two tables' rules: one row for an id, one check for a
// practice on a day. net: 'on' | 'off' | 'hang' | a status number
function server() {
  const s = { checkins: new Map(), moods: new Map(), journal: new Map(), net: 'on', seen: [], refuse: null, busy: 0, most: 0 }
  const pkey = t => ({ error: { code: '23505', message: `duplicate key value violates unique constraint "${t}_pkey"` }, status: 409 })
  const moodKey = r => `${r.date_key}|${r.prompt_time}`
  s.send = async op => {
    s.busy++; s.most = Math.max(s.most, s.busy)
    try {
      await Promise.resolve()
      if (s.net === 'hang') return await new Promise(() => {})
      if (s.net === 'off') return { error: { message: 'TypeError: Failed to fetch', code: '' }, status: 0 }
      if (typeof s.net === 'number') return { error: { message: 'no' }, status: s.net }
      s.seen.push(`${op.kind}:${op.id || moodKey(op.row)}`)
      if (s.refuse?.(op)) return s.refuse(op)
      if (op.kind === 'checkin.add') {
        if (s.checkins.has(op.id)) return pkey('checkins')
        const there = [...s.checkins.values()].find(r => r.date_key === op.row.date_key && r.practice_id && r.practice_id === op.row.practice_id)
        if (there) return { error: { code: '23505', message: `duplicate key value violates unique constraint "${CLASH}"` }, status: 409, adopt: there.id }
        s.checkins.set(op.id, { ...op.row })
      } else if (op.kind === 'checkin.remove') s.checkins.delete(op.id)
      else if (op.kind === 'checkin.count') { if (s.checkins.has(op.id)) s.checkins.get(op.id).count = op.count }
      else if (op.kind === 'checkin.detail') { if (s.checkins.has(op.id)) s.checkins.get(op.id).detail = op.detail }
      else if (op.kind === 'mood.set') s.moods.set(moodKey(op.row), { ...op.row })
      else if (op.kind === 'journal.add') {
        if (s.journal.has(op.id)) return pkey('journal')
        s.journal.set(op.id, { ...op.row })
      }
      return { error: null, status: 201 }
    } finally { s.busy-- }
  }
  return s
}

// timers by hand: fire(ms) runs the waiting ones set for that long
function clock() {
  const c = { list: [], id: 0, t: 1000 }
  c.timers = { set: (fn, ms) => { c.list.push({ id: ++c.id, fn, ms }); return c.id }, clear: id => { c.list = c.list.filter(x => x.id !== id) } }
  c.waiting = ms => c.list.filter(x => x.ms === ms).length
  c.retry = () => c.list.find(x => x.ms !== TIMEOUT_MS)?.ms ?? null
  c.fire = async ms => { const due = c.list.filter(x => x.ms === ms); c.list = c.list.filter(x => x.ms !== ms); for (const x of due) x.fn(); await tick() }
  c.now = () => ++c.t
  return c
}

function make({ dev = device(), srv = server(), who = 'u1', use = 'u1', send = null, hold = undefined } = {}) {
  const c = clock()
  const heard = { sent: [], refused: [], full: 0, changes: 0 }
  const state = { who }
  const box = createOutbox({
    storage: () => dev,
    send: send || (op => srv.send(op)),
    hold,
    signedIn: async () => state.who,
    onSent: (op, adopt) => heard.sent.push([op.kind, op.id, adopt]),
    onRefused: (op, why) => heard.refused.push([op.kind, op.id, why]),
    onChange: () => { heard.changes++ },
    onFull: () => { heard.full++ },
    timers: c.timers,
    now: c.now,
  })
  if (use) box.use(use)
  return { box, dev, srv, c, heard, state }
}

const check = (id, practice = 'p1', day = '2026-03-02') => ({ kind: 'checkin.add', id, row: { id, user_id: 'u1', date_key: day, need_id: 'rest', practice_text: 'a walk', practice_id: practice, mode: null, completed_at: `${day}T10:00:00.000Z`, count: 1 } })
const off = (id, day = '2026-03-02') => ({ kind: 'checkin.remove', id, dateKey: day, was: { id } })
const mood = (value, slot = 'morning', day = '2026-03-02') => ({ kind: 'mood.set', row: { user_id: 'u1', date_key: day, prompt_time: slot, mood: value, note: null, feeling: null }, was: null })
const line = (id, entry = 'made-up words') => ({ kind: 'journal.add', id, row: { id, user_id: 'u1', date_key: '2026-03-02', entry, created_at: '2026-03-02T10:00:00.000Z' }, local: { id, kind: null, entry, date_key: '2026-03-02', created_at: '2026-03-02T10:00:00.000Z' } })

describe('an id made on the device', () => {
  it('is a real uuid, and never the same twice', () => {
    const ids = new Set(Array.from({ length: 500 }, newId))
    expect(ids.size).toBe(500)
    for (const id of ids) expect(id).toMatch(UUID)
  })
  it('also where the browser has no randomUUID', () => {
    const real = globalThis.crypto.randomUUID
    try {
      Object.defineProperty(globalThis.crypto, 'randomUUID', { value: undefined, configurable: true })
      expect(newId()).toMatch(UUID)
      expect(newId()).not.toBe(newId())
    } finally {
      Object.defineProperty(globalThis.crypto, 'randomUUID', { value: real, configurable: true })
    }
  })
})

describe('order', () => {
  it('everything is sent in the order it was made, one at a time', async () => {
    const { box, srv } = make()
    srv.net = 'off'
    box.add(check('a', 'p1'))
    box.add(line('j1'))
    box.add(check('b', 'p2'))
    await tick()
    // (the first has been tried by now, so its change of count waits behind it)
    box.add({ kind: 'checkin.count', id: 'a', dateKey: '2026-03-02', count: 2, was: 1 })
    box.add(line('j2'))
    await tick()
    expect(box.count()).toBe(5)
    srv.net = 'on'
    await box.flush()
    await tick(40)
    expect(srv.seen).toEqual(['checkin.add:a', 'journal.add:j1', 'checkin.add:b', 'checkin.count:a', 'journal.add:j2'])
    expect(srv.most).toBe(1)
    expect(box.count()).toBe(0)
    expect(srv.checkins.get('a').count).toBe(2)
  })
  it('it is on the device before anything is sent, and leaves only when the server has it', async () => {
    const { box, dev, srv } = make()
    srv.net = 'off'
    expect(box.add(line('j1'))).toBe(true)
    expect(JSON.parse(dev.getItem(outboxKey('u1')))).toHaveLength(1)
    await tick()
    expect(JSON.parse(dev.getItem(outboxKey('u1')))).toHaveLength(1)
    srv.net = 'on'
    await box.flush()
    expect(dev.getItem(outboxKey('u1'))).toBeNull()
    expect(srv.journal.has('j1')).toBe(true)
  })
  it('two flushes at once still send one at a time, and each thing once', async () => {
    const { box, srv } = make({ use: null })
    box.add(check('a', 'p1'), 'u1')
    box.add(check('b', 'p2'), 'u1')
    box.use('u1')
    box.flush(); box.flush(); box.flush()
    await tick(40)
    expect(srv.seen).toEqual(['checkin.add:a', 'checkin.add:b'])
    expect(srv.most).toBe(1)
  })
})

describe('cancelling out', () => {
  it('a check added and taken off before it was ever sent: neither goes', () => {
    const list = addOp(addOp([], { ...check('a'), seq: 1, tries: 0 }), { ...off('a'), seq: 2, tries: 0 })
    expect(list).toEqual([])
  })
  it('with its count and its detail', () => {
    let list = addOp([], { ...check('a'), seq: 1, tries: 0 })
    list = addOp(list, { ...line('j1'), seq: 2, tries: 0 })
    list = addOp(list, { kind: 'checkin.count', id: 'a', count: 2, seq: 3, tries: 0 })
    list = addOp(list, { ...off('a'), seq: 4, tries: 0 })
    expect(list.map(o => o.seq)).toEqual([2])
  })
  it('once the add has been handed to the server, the take-off waits behind it', () => {
    const list = addOp([{ ...check('a'), seq: 1, tries: 1 }], { ...off('a'), seq: 2, tries: 0 })
    expect(list.map(o => o.kind)).toEqual(['checkin.add', 'checkin.remove'])
  })
  it('nor while it is being sent right now', () => {
    const list = addOp([{ ...check('a'), seq: 1, tries: 0 }], { ...off('a'), seq: 2, tries: 0 }, 1)
    expect(list.map(o => o.kind)).toEqual(['checkin.add', 'checkin.remove'])
  })
  it('a count or a detail for an unsent check goes into the check itself', () => {
    let list = addOp([], { ...check('a'), seq: 1, tries: 0 })
    list = addOp(list, { kind: 'checkin.count', id: 'a', count: 2, seq: 2, tries: 0 })
    list = addOp(list, { kind: 'checkin.detail', id: 'a', detail: { minutes: 20 }, seq: 3, tries: 0 })
    expect(list).toHaveLength(1)
    expect(list[0].row).toMatchObject({ count: 2, detail: { minutes: 20 } })
  })
  it('a later count or detail replaces the earlier one for a check already sent', () => {
    let list = addOp([], { kind: 'checkin.detail', id: 'z', detail: { level: 1 }, seq: 1, tries: 0 })
    list = addOp(list, { kind: 'checkin.detail', id: 'z', detail: { level: 3 }, seq: 2, tries: 0 })
    expect(list).toHaveLength(1)
    expect(list[0].detail).toEqual({ level: 3 })
  })
  it('end to end: tapped on and off with no connection, nothing reaches the server', async () => {
    const { box, srv } = make({ use: null })
    box.add(check('a'), 'u1')
    box.add(off('a'), 'u1')
    box.use('u1')
    await tick(30)
    expect(srv.seen).toEqual([])
    expect(box.count()).toBe(0)
  })
})

describe('a check taken off while its save is out', () => {
  it('is off on the server too', async () => {
    const { box, srv } = make()
    let let_go
    const real = srv.send
    srv.send = async op => { if (op.kind === 'checkin.add') await new Promise(r => { let_go = r }); return real(op) }
    box.add(check('a'))
    await tick()
    // the save is out; the person takes it off
    box.add(off('a'))
    expect(box.waiting().map(o => o.kind)).toEqual(['checkin.add', 'checkin.remove'])
    let_go()
    await tick(40)
    expect(srv.seen).toEqual(['checkin.add:a', 'checkin.remove:a'])
    expect(srv.checkins.size).toBe(0)
    expect(box.count()).toBe(0)
  })
  it('and after a try that failed: both wait, in order', async () => {
    const { box, srv } = make()
    srv.net = 'off'
    box.add(check('a'))
    await tick()
    box.add(off('a'))
    await tick()
    expect(box.waiting().map(o => o.kind)).toEqual(['checkin.add', 'checkin.remove'])
    srv.net = 'on'
    await box.flush()
    await tick(40)
    expect(srv.checkins.size).toBe(0)
    expect(box.count()).toBe(0)
  })
})

describe('moods', () => {
  it('only the last answer for a day and a part of it is kept', async () => {
    const { box, srv } = make()
    srv.net = 'off'
    box.add(mood(2))
    box.add(mood(4))
    box.add(mood(3, 'evening'))
    box.add(mood(5))
    await tick()
    expect(box.waiting().map(o => [o.row.prompt_time, o.row.mood])).toEqual([['evening', 3], ['morning', 5]])
    srv.net = 'on'
    await box.flush()
    await tick(30)
    expect(srv.moods.get('2026-03-02|morning').mood).toBe(5)
    expect(srv.moods.get('2026-03-02|evening').mood).toBe(3)
    expect(srv.seen).toHaveLength(2)
  })
  it('another day or another part is another answer', () => {
    let list = addOp([], { ...mood(2), seq: 1, tries: 0 })
    list = addOp(list, { ...mood(3, 'morning', '2026-03-03'), seq: 2, tries: 0 })
    expect(list).toHaveLength(2)
  })
})

describe('sent twice makes one row', () => {
  it('a crash between sending and removing: sent again, still one row, and it leaves', async () => {
    const dev = device()
    const srv = server()
    // the first app: the server takes the row, and the app dies before it hears
    const first = make({ dev, srv })
    const real = srv.send
    srv.send = async op => { await real(op); return new Promise(() => {}) }
    first.box.add(check('a'))
    first.box.add(line('j1'))
    await tick(20)
    expect(srv.checkins.size).toBe(1)
    expect(JSON.parse(dev.getItem(outboxKey('u1')))).toHaveLength(2)
    // the app opened again, same device
    srv.send = real
    const second = make({ dev, srv })
    await tick(40)
    expect(srv.seen).toEqual(['checkin.add:a', 'checkin.add:a', 'journal.add:j1'])
    expect(srv.checkins.size).toBe(1)
    expect(srv.journal.size).toBe(1)
    expect(second.box.count()).toBe(0)
    expect(second.heard.refused).toEqual([])
  })
  it('a row with that id already there counts as sent', () => {
    expect(classify({ error: { code: '23505', message: 'duplicate key value violates unique constraint "journal_pkey"' }, status: 409 })).toBe('sent')
    expect(classify({ error: { code: '23505', message: 'duplicate key value violates unique constraint "checkins_pkey"' }, status: 409 })).toBe('sent')
  })
})

describe('a clash with another device', () => {
  it('counts as sent; ours takes the server’s id, and so does what waits for it', async () => {
    const { box, srv, heard } = make()
    srv.checkins.set('theirs', { id: 'theirs', date_key: '2026-03-02', practice_id: 'p1', count: 1 })
    srv.net = 'off'
    box.add(check('mine', 'p1'))
    await tick()
    box.add({ kind: 'checkin.count', id: 'mine', dateKey: '2026-03-02', count: 2, was: 1 })
    await tick()
    srv.net = 'on'
    await box.flush()
    await tick(40)
    expect(heard.sent[0]).toEqual(['checkin.add', 'mine', 'theirs'])
    expect(srv.seen).toEqual(['checkin.add:mine', 'checkin.count:theirs'])
    expect(srv.checkins.size).toBe(1)
    expect(srv.checkins.get('theirs').count).toBe(2)
    expect(box.count()).toBe(0)
    expect(heard.refused).toEqual([])
    // a load that began before it was sent sees it under the server's id
    expect(box.ops('u1', 0)[0].id).toBe('theirs')
  })
  it('without the server’s id it is tried again; found gone twice, it is refused', () => {
    const error = { code: '23505', message: `duplicate key value violates unique constraint "${CLASH}"` }
    expect(classify({ error, status: 409, adopt: 'x' })).toBe('clash')
    expect(classify({ error, status: 409 })).toBe('retry')
    expect(classify({ error, status: 409, looked: true })).toBe('refused')
  })
})

describe('each kind of error', () => {
  const e = (status, code = '', message = 'x') => ({ error: { code, message }, status })
  it.each([
    ['no connection', { error: { message: 'TypeError: Failed to fetch', code: '' }, status: 0 }, 'retry'],
    ['the request threw', { threw: true }, 'retry'],
    ['a timeout', { timedOut: true }, 'retry'],
    ['408', e(408), 'retry'],
    ['429', e(429), 'retry'],
    ['500', e(500), 'retry'],
    ['502', e(502), 'retry'],
    ['503', e(503), 'retry'],
    ['an expired session (401)', e(401, 'PGRST301', 'JWT expired'), 'retry'],
    ['an expired session by its words', e(400, '', 'jwt expired'), 'retry'],
    ['no error', { error: null, status: 201 }, 'sent'],
    ['a check that failed (400)', e(400, '23514', 'violates check constraint'), 'refused'],
    ['not allowed (403)', e(403, '42501', 'row-level security'), 'refused'],
    ['a parent that is gone (409)', e(409, '23503', 'violates foreign key constraint'), 'refused'],
    ['some other unique clash', e(409, '23505', 'duplicate key value violates unique constraint "something_else"'), 'refused'],
    // (phase 45c) only the database can refuse something
    ['a value of the wrong kind (22P02)', e(400, '22P02', 'invalid input syntax for type uuid'), 'refused'],
    ['a rule of its own (P0001)', e(400, 'P0001', 'raised'), 'refused'],
    ['a row its API cannot read (PGRST102)', e(400, 'PGRST102', 'bad body'), 'refused'],
    ['402 with no code', e(402), 'retry'],
    ['403 with no code', e(403), 'retry'],
    ['404 with no code', e(404), 'retry'],
    ['400 with no code', e(400), 'retry'],
    ['402 with a page for a body', e(402, undefined, '<html><body>over quota</body></html>'), 'retry'],
    ['403 with a page for a body', e(403, undefined, '<!doctype html><title>blocked</title>'), 'retry'],
    ['404 with a page for a body', e(404, undefined, '<html>not found</html>'), 'retry'],
    ['a code that is not the database’s', e(403, 'ERROR', 'blocked'), 'retry'],
    ['another that is not', e(404, 'not_found', 'no such route'), 'retry'],
    ['its tables not read yet (PGRST205)', e(404, 'PGRST205', 'could not find the table in the schema cache'), 'retry'],
    ['a column not read yet (PGRST204)', e(400, 'PGRST204', 'could not find the column in the schema cache'), 'retry'],
    ['its schema cache not loaded (PGRST002)', e(503, 'PGRST002', 'could not query the database for the schema cache'), 'retry'],
    ['no connection to the database (PGRST000)', e(503, 'PGRST000'), 'retry'],
    ['an expired session by its code alone (PGRST303)', e(400, 'PGRST303', 'x'), 'retry'],
  ])('%s', (_, res, what) => { expect(classify(res)).toBe(what) })

  it('what cannot go now stays, and stops the run so the order holds', async () => {
    for (const net of ['off', 408, 429, 500, 503, 401]) {
      const { box, srv, heard } = make()
      srv.net = net
      box.add(check('a', 'p1'))
      box.add(line('j1'))
      await tick(20)
      expect(box.count(), String(net)).toBe(2)
      expect(heard.refused).toEqual([])
      expect(box.status().failing).toBe(true)
      srv.net = 'on'
      await box.flush()
      await tick(30)
      expect(srv.seen, String(net)).toEqual(['checkin.add:a', 'journal.add:j1'])
      expect(box.status()).toMatchObject({ count: 0, failing: false })
    }
  })
  it('a refusal is taken out so it cannot block the rest, and the person can be told what', async () => {
    const { box, srv, heard } = make()
    srv.refuse = op => (op.id === 'j1' ? { error: { code: '23514', message: 'violates check constraint', details: 'Failing row contains (made-up words)' }, status: 400 } : null)
    srv.net = 'off'
    box.add(check('a', 'p1'))
    box.add(line('j1'))
    box.add(check('b', 'p2'))
    await tick()
    srv.net = 'on'
    await box.flush()
    await tick(40)
    expect([...srv.checkins.keys()]).toEqual(['a', 'b'])
    expect(srv.journal.size).toBe(0)
    expect(box.count()).toBe(0)
    // only the kind, the id and the codes are handed on: never the reason's text
    expect(heard.refused).toEqual([['journal.add', 'j1', { code: '23514', status: 400 }]])
  })
  it('what waited for a refused check goes with it', async () => {
    const { box, srv, heard } = make()
    srv.refuse = op => (op.kind === 'checkin.add' ? { error: { code: '23514', message: 'no' }, status: 400 } : null)
    srv.net = 'off'
    box.add(check('a', 'p1'))
    await tick()
    box.add({ kind: 'checkin.detail', id: 'a', dateKey: '2026-03-02', detail: { level: 2 }, was: null })
    box.add(line('j1'))
    await tick()
    srv.net = 'on'
    await box.flush()
    await tick(40)
    expect(srv.seen).toEqual(['checkin.add:a', 'journal.add:j1'])
    expect(heard.refused.map(r => r[1])).toEqual(['a'])
    expect(box.count()).toBe(0)
  })
})

describe('slow, then back', () => {
  it('a request that hangs fails after 20 seconds and is tried again', async () => {
    const { box, srv, c } = make()
    srv.net = 'hang'
    box.add(line('j1'))
    await tick()
    expect(TIMEOUT_MS).toBe(20000)
    expect(c.waiting(TIMEOUT_MS)).toBe(1)
    expect(box.status().sending).toBe(true)
    await c.fire(TIMEOUT_MS)
    expect(box.count()).toBe(1)
    expect(box.status()).toMatchObject({ sending: false, failing: true })
    expect(c.retry()).toBe(15000)
    srv.net = 'on'
    await c.fire(15000)
    await tick(20)
    expect(srv.journal.has('j1')).toBe(true)
    expect(box.count()).toBe(0)
    expect(c.retry()).toBeNull()
  })
  it('while anything waits the timer slows from 15 seconds to 5 minutes, and stays there', async () => {
    expect(DELAYS).toEqual([15000, 30000, 60000, 120000, 300000])
    expect([1, 2, 3, 4, 5, 6, 40].map(nextDelay)).toEqual([15000, 30000, 60000, 120000, 300000, 300000, 300000])
    const { box, srv, c } = make()
    srv.net = 'off'
    box.add(line('j1'))
    await tick()
    const seen = []
    for (let i = 0; i < 7; i++) { const ms = c.retry(); seen.push(ms); await c.fire(ms) }
    expect(seen).toEqual([15000, 30000, 60000, 120000, 300000, 300000, 300000])
    expect(c.list.filter(x => x.ms !== TIMEOUT_MS)).toHaveLength(1)
    // something new made: it is tried at once, and the timer starts short again
    box.add(line('j2'))
    await tick()
    expect(c.retry()).toBe(15000)
    srv.net = 'on'
    await c.fire(15000)
    await tick(30)
    expect(box.count()).toBe(0)
    expect(c.retry()).toBeNull()
  })
  // (phase 45c) given up on means stopped: it cannot land later
  it('a mood that hangs for 20 seconds, then a newer mood: the newer one is what the server ends with', async () => {
    const moods = new Map()
    const out = [] // every request made: { op, signal, land }
    // a server that takes a request whenever it lands, unless it was stopped
    const send = (op, { signal } = {}) => new Promise(resolve => {
      const land = () => {
        if (signal?.aborted) return resolve({ error: { message: 'AbortError: stopped', code: '' }, status: 0 })
        moods.set(`${op.row.date_key}|${op.row.prompt_time}`, op.row.mood)
        resolve({ error: null, status: 201 })
      }
      out.push({ op, signal, land })
    })
    const { box, c } = make({ send })
    box.add(mood(2))
    await tick()
    expect(out).toHaveLength(1)
    expect(out[0].signal.aborted).toBe(false)
    // a newer answer while the first is still out
    box.add(mood(5))
    await tick()
    expect(out).toHaveLength(1)
    await c.fire(TIMEOUT_MS)
    // the first was stopped, not left running
    expect(out[0].signal.aborted).toBe(true)
    expect(box.count()).toBe(2)
    // tried again in order, each landing at once
    await c.fire(15000)
    out[1].land(); await tick(20)
    out[2].land(); await tick(20)
    expect(out.map(o => o.op.row.mood)).toEqual([2, 2, 5])
    expect(box.count()).toBe(0)
    // and now the first request, 20 seconds late, gets through to the server
    out[0].land(); await tick(20)
    expect(moods.get('2026-03-02|morning')).toBe(5)
  })
  it('a check given up on and then taken off does not land afterwards', async () => {
    const rows = new Set()
    const out = []
    const send = (op, { signal } = {}) => new Promise(resolve => {
      out.push({ op, signal, land: () => {
        if (signal?.aborted) return resolve({ threw: true })
        if (op.kind === 'checkin.add') rows.add(op.id); else rows.delete(op.id)
        resolve({ error: null, status: op.kind === 'checkin.add' ? 201 : 204 })
      } })
    })
    const { box, c } = make({ send })
    box.add(check('a'))
    await tick()
    await c.fire(TIMEOUT_MS)
    box.add(off('a'))
    await tick()
    // (the add had been tried, so both are sent, in order)
    out[1].land(); await tick(20)
    out[2].land(); await tick(20)
    expect(box.count()).toBe(0)
    out[0].land(); await tick(20)
    expect([...rows]).toEqual([])
  })
  it('every send is handed its own signal, and one that answers in time is never stopped', async () => {
    const signals = []
    const { box } = make({ send: async (op, { signal }) => { signals.push(signal); return { error: null, status: 201 } } })
    box.add(line('j1'))
    box.add(line('j2'))
    await tick(30)
    expect(signals).toHaveLength(2)
    expect(signals[0]).not.toBe(signals[1])
    expect(signals.map(s => s.aborted)).toEqual([false, false])
  })

  // (phase 45c) a check on a practice whose own save has not come back
  it('what is held is not handed to send, so it can still be taken out whole; let go, it goes', async () => {
    const holding = new Set(['p-new'])
    const { box, srv, c } = make({ hold: op => op.kind === 'checkin.add' && holding.has(op.row.practice_id) })
    box.add(check('a', 'p-new'))
    await tick(20)
    expect(srv.seen).toEqual([])
    expect(box.waiting()[0].tries).toBe(0)
    // taken off again: both are gone, and nothing was ever sent
    box.add(off('a'))
    await tick(20)
    expect(box.count()).toBe(0)
    expect(srv.seen).toEqual([])
    // held again, then let go
    box.add(check('b', 'p-new'))
    box.add(line('j1'))
    await tick(20)
    expect(srv.seen).toEqual([])
    holding.clear()
    await box.flush()
    await tick(30)
    expect(srv.seen).toEqual(['checkin.add:b', 'journal.add:j1'])
    expect(box.count()).toBe(0)
    expect(c.retry()).toBeNull()
  })
  it('what is held is looked at again on the timer, in case nobody says it is over', async () => {
    let on = true
    const { box, srv, c } = make({ hold: () => on })
    box.add(check('a'))
    await tick(20)
    expect(c.retry()).toBe(15000)
    expect(box.status().failing).toBe(false)
    on = false
    await c.fire(15000)
    await tick(20)
    expect(srv.seen).toEqual(['checkin.add:a'])
  })

  it('no timer runs when nothing waits', async () => {
    const { box, c } = make()
    box.add(line('j1'))
    await tick(20)
    expect(box.count()).toBe(0)
    expect(c.list).toEqual([])
  })
})

describe('per person', () => {
  it('is stored under the person’s id', () => {
    const { box, dev } = make()
    box.add(line('j1'))
    expect([...dev.mem.keys()]).toEqual(['bloom.outbox.u1'])
  })
  it('is only sent while that person is signed in', async () => {
    const { box, srv, state } = make({ who: null })
    box.add(line('j1'))
    await tick(20)
    expect(srv.seen).toEqual([])
    expect(box.count()).toBe(1)
    state.who = 'u2'
    await box.flush()
    await tick(20)
    expect(srv.seen).toEqual([])
    state.who = 'u1'
    await box.flush()
    await tick(20)
    expect(srv.seen).toEqual(['journal.add:j1'])
  })
  it('another person never sees or sends it', async () => {
    const { box, srv, state, dev } = make({ who: null })
    box.add(line('j1'))
    await tick()
    box.use(null)
    state.who = 'u2'
    box.use('u2')
    await tick(20)
    expect(box.count()).toBe(0)
    expect(box.waiting()).toEqual([])
    expect(box.ops()).toEqual([])
    expect(box.has('j1')).toBe(false)
    expect(srv.seen).toEqual([])
    expect(dev.mem.has('bloom.outbox.u1')).toBe(true)
    // the first person back: it goes
    box.use(null)
    state.who = 'u1'
    box.use('u1')
    await tick(20)
    expect(srv.seen).toEqual(['journal.add:j1'])
  })
  it('with nobody signed in nothing is kept or sent', () => {
    const { box } = make({ use: null })
    expect(box.add(line('j1'))).toBe(false)
  })
})

describe('the device is full', () => {
  it('the person can be told, and nothing already waiting is lost', async () => {
    const { box, dev, srv, heard } = make()
    srv.net = 'off'
    box.add(line('j1'))
    box.add(check('a'))
    await tick()
    const before = dev.getItem(outboxKey('u1'))
    dev.full = true
    expect(box.add(line('j2'))).toBe(false)
    expect(heard.full).toBe(1)
    expect(dev.getItem(outboxKey('u1'))).toBe(before)
    expect(box.count()).toBe(2)
    dev.full = false
    srv.net = 'on'
    await box.flush()
    await tick(30)
    expect(srv.seen).toEqual(['journal.add:j1', 'checkin.add:a'])
  })
  it('a list that cannot be read is an empty one, not a crash', () => {
    const { box, dev } = make()
    dev.mem.set(outboxKey('u1'), '{nope')
    expect(box.waiting()).toEqual([])
    dev.mem.set(outboxKey('u1'), '"words"')
    expect(box.count()).toBe(0)
  })
})

describe('laid over what was loaded', () => {
  const state = { checkins: { '2026-03-02': [{ id: 'old', need_id: 'rest', practice_text: 'a walk', practice_id: 'p1', count: 1, detail: null }] }, moods: [{ date_key: '2026-03-02', prompt_time: 'morning', mood: 2, created_at: 't0' }] }
  const stamp = o => ({ ...o, at: 5000 })
  it('what waits shows on the server’s copy: added, taken off, changed, answered', () => {
    const out = overlayState(state, [
      stamp(check('new', 'p2')),
      stamp(check('later', 'p3', '2026-03-03')),
      stamp({ kind: 'checkin.count', id: 'old', dateKey: '2026-03-02', count: 2 }),
      stamp({ kind: 'checkin.detail', id: 'new', dateKey: '2026-03-02', detail: { minutes: 5 } }),
      stamp(mood(4)),
      stamp(mood(3, 'evening')),
    ])
    expect(out.checkins['2026-03-02'].map(e => [e.id, e.count, e.detail])).toEqual([['old', 2, null], ['new', 1, { minutes: 5 }]])
    expect(out.checkins['2026-03-03'].map(e => e.id)).toEqual(['later'])
    expect(out.moods.map(m => [m.prompt_time, m.mood])).toEqual([['evening', 3], ['morning', 4]])
    // the first answer's moment is kept
    expect(out.moods[1].created_at).toBe('t0')
    expect(overlayState(state, [stamp(off('old'))]).checkins['2026-03-02']).toEqual([])
  })
  it('laying it over twice changes nothing more, and the copy itself is not touched', () => {
    const ops = [stamp(check('new', 'p2')), stamp(mood(4))]
    const once = overlayState(state, ops)
    expect(overlayState(once, ops)).toEqual(once)
    expect(state.checkins['2026-03-02']).toHaveLength(1)
    expect(overlayState(state, [])).toBe(state)
  })
  it('written rows that wait join the loaded ones, once, where they belong', () => {
    const rows = [{ id: 'r1', date_key: '2026-03-02' }]
    const ops = [line('j1'), line('r1'), check('a')]
    expect(overlayRows(rows, ops).map(r => r.id)).toEqual(['r1', 'j1'])
    expect(overlayRows(rows, ops, r => r.date_key === 'another day')).toBe(rows)
    expect(overlayRows(rows, [])).toBe(rows)
  })
  it('a load that began before something was sent still gets it', async () => {
    const { box, c } = make()
    const began = c.now()
    box.add(line('j1'))
    await tick(20)
    expect(box.count()).toBe(0)
    expect(box.ops('u1', began).map(o => o.id)).toEqual(['j1'])
    // one that began after it was sent has it from the server
    expect(box.ops('u1', c.now())).toEqual([])
  })
})
