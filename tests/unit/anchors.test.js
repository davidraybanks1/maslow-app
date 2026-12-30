import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// A fake supabase that records what is asked for and written. noAnchor: the
// database before migration 20261223000001 (no anchor columns).
const calls = []
const db = { noAnchor: false, updated: 1 }
const missingErr = { code: '42703', message: 'column journal.anchor does not exist' }
const hasAnchor = v => /anchor/.test(typeof v === 'string' ? v : JSON.stringify(v || {}))
vi.mock('../../src/lib/supabase', () => {
  const chain = (rec, result) => {
    const c = {}
    for (const m of ['eq', 'is', 'lt', 'or', 'order', 'limit']) c[m] = (...a) => { rec.filters.push([m, ...a]); return c }
    c.select = cols => { rec.returning = cols; return c }
    c.single = async () => result()
    c.then = (ok, bad) => Promise.resolve(result()).then(ok, bad)
    return c
  }
  return {
    supabase: {
      from: table => ({
        select: cols => {
          const rec = { op: 'select', table, cols, filters: [] }; calls.push(rec)
          return chain(rec, () => (db.noAnchor && hasAnchor(cols) ? { data: null, error: missingErr } : { data: [{ id: 'a1', anchor: true }], error: null }))
        },
        insert: row => {
          const rec = { op: 'insert', table, row, filters: [] }; calls.push(rec)
          return chain(rec, () => (db.noAnchor && hasAnchor(Object.keys(row)) ? { data: null, error: { code: 'PGRST204', message: "Could not find the 'anchor' column of 'journal' in the schema cache" } } : { data: { id: 'new', ...row }, error: null, status: 201 }))
        },
        update: row => {
          const rec = { op: 'update', table, row, filters: [] }; calls.push(rec)
          return chain(rec, () => (db.noAnchor && hasAnchor(Object.keys(row)) ? { data: null, error: missingErr } : { data: Array.from({ length: db.updated }, () => ({ id: 'x' })), error: null }))
        },
      }),
    },
  }
})
vi.mock('@sentry/capacitor', () => ({ captureException: () => {}, addBreadcrumb: () => {}, withScope: () => {} }))

const { addLine, addCapture, loadAnchors, markAnchorRead, setJournalAnchor, updateScrollItem, loadKeptForToday, todayKey } = await import('../../src/lib/store')
const A = await import('../../src/lib/anchors')
// (phase 45) a line or a bloom with no file is kept in the outbox and sent later
const { sendWaiting } = await import('./helpers/sendWaiting')
const { capturePayload, soundPayload, emptyDraft, restoreDraft } = await import('../../src/lib/capture')

const TZ = process.env.TZ
beforeEach(() => { calls.length = 0; db.noAnchor = false; db.updated = 1 })
afterEach(() => { process.env.TZ = TZ; vi.useRealTimers() })

const local = (y, mo, d, h, mi = 0) => new Date(y, mo - 1, d, h, mi).toISOString()

describe('the word and the numbers', () => {
  it('keeps the word in one place, and five a day', () => {
    expect(A.ANCHOR_WORD).toBe('roses')
    expect(A.ANCHOR_DAILY_MAX).toBe(5)
    expect(A.ANCHOR_PRACTICE_STARTER).toBe('roses')
  })
  it('matches the practice by its label, old name included', () => {
    for (const l of ['anchors', 'Anchor', 'notes to self', 'Note to self', '  anchors ', 'Read notes to self', 'read anchors', 'Read anchors', 'roses', 'rose', 'Read roses', 'read your roses', ' Roses ']) expect(A.isAnchorPractice(l)).toBe(true)
    for (const l of ['read my notes to self', 'anchors daily', 'journal', 'read', '', null]) expect(A.isAnchorPractice(l)).toBe(false)
  })
})

describe('isReadToday', () => {
  it('is read on the day it was read, by the local clock, and not across midnight', () => {
    const row = { anchor_read_at: local(2026, 12, 22, 23, 59) }
    expect(A.isReadToday(row, '2026-12-22')).toBe(true)
    expect(A.isReadToday(row, '2026-12-23')).toBe(false)
    expect(A.isReadToday({ anchor_read_at: local(2026, 12, 23, 0, 1) }, '2026-12-22')).toBe(false)
  })
  it('never read is not read', () => {
    expect(A.isReadToday({ anchor_read_at: null }, '2026-12-22')).toBe(false)
    expect(A.isReadToday({}, '2026-12-22')).toBe(false)
    expect(A.isReadToday(null, '2026-12-22')).toBe(false)
    expect(A.isReadToday({ anchor_read_at: 'nonsense' }, '')).toBe(false)
  })
  it('one moment falls on the date of the clock it is seen on', () => {
    const row = { anchor_read_at: '2026-12-22T03:00:00Z' }
    process.env.TZ = 'America/Los_Angeles'
    expect(A.isReadToday(row, '2026-12-21')).toBe(true)
    expect(A.isReadToday(row, '2026-12-22')).toBe(false)
    process.env.TZ = 'Asia/Tokyo'
    expect(A.isReadToday(row, '2026-12-22')).toBe(true)
    process.env.TZ = 'UTC'
    expect(A.isReadToday(row, '2026-12-22')).toBe(true)
  })
  it('todayKey and localDateKey agree', () => {
    expect(A.localDateKey(new Date())).toBe(todayKey())
  })
})

describe('pickAnchors', () => {
  const T = '2026-12-22'
  const r = (id, over = {}) => ({ id, anchor: true, created_at: local(2026, 12, 1, 9), anchor_read_at: null, ...over })
  it('only takes anchors', () => {
    expect(A.pickAnchors([r('a'), { id: 'b', anchor: false }, { id: 'c' }], T).map(x => x.id)).toEqual(['a'])
  })
  it('puts read-today first, then never read, then the longest since read, then oldest made', () => {
    const rows = [
      r('readOld', { anchor_read_at: local(2026, 12, 10, 9) }),
      r('readToday', { anchor_read_at: local(2026, 12, 22, 7) }),
      r('newNever', { created_at: local(2026, 12, 20, 9) }),
      r('oldNever', { created_at: local(2026, 11, 1, 9) }),
      r('readLately', { anchor_read_at: local(2026, 12, 21, 9) }),
    ]
    expect(A.pickAnchors(rows, T).map(x => x.id)).toEqual(['readToday', 'oldNever', 'newNever', 'readOld', 'readLately'])
  })
  it('never more than max', () => {
    const rows = Array.from({ length: 9 }, (_, i) => r(`a${i}`, { created_at: local(2026, 12, 1 + i, 9) }))
    expect(A.pickAnchors(rows, T)).toHaveLength(5)
    expect(A.pickAnchors(rows, T, { max: 2 }).map(x => x.id)).toEqual(['a0', 'a1'])
    expect(A.pickAnchors(rows, T, { max: 0 })).toEqual([])
    expect(A.pickAnchors(null, T)).toEqual([])
  })
  it('stays the same set after one is read', () => {
    const rows = Array.from({ length: 7 }, (_, i) => r(`a${i}`, { created_at: local(2026, 12, 1 + i, 9) }))
    const before = A.pickAnchors(rows, T).map(x => x.id)
    const after = A.pickAnchors(rows.map(x => (x.id === 'a3' ? { ...x, anchor_read_at: local(2026, 12, 22, 10) } : x)), T).map(x => x.id)
    expect(new Set(after)).toEqual(new Set(before))
    expect(after[0]).toBe('a3')
  })
  it('starts over at midnight: yesterday’s reads go to the back', () => {
    const rows = [r('a', { anchor_read_at: local(2026, 12, 22, 10) }), r('b')]
    expect(A.pickAnchors(rows, '2026-12-22', { max: 1 }).map(x => x.id)).toEqual(['a'])
    expect(A.pickAnchors(rows, '2026-12-23', { max: 1 }).map(x => x.id)).toEqual(['b'])
  })
})

describe('anchorProgress', () => {
  const T = '2026-12-22'
  it('counts the read ones, all read only with a set', () => {
    expect(A.anchorProgress([], T)).toEqual({ total: 0, read: 0, allRead: false })
    const read = { anchor_read_at: local(2026, 12, 22, 9) }
    expect(A.anchorProgress([read, {}], T)).toEqual({ total: 2, read: 1, allRead: false })
    expect(A.anchorProgress([read, read], T)).toEqual({ total: 2, read: 2, allRead: true })
    expect(A.anchorProgress([{ anchor_read_at: local(2026, 12, 21, 9) }], T).allRead).toBe(false)
  })
})

describe('the store', () => {
  it('markAnchorRead stamps now, only on a row not yet read today', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 22, 14, 0), toFake: ['Date'] })
    const res = await markAnchorRead('u1', 'a1')
    const u = calls.find(c => c.op === 'update')
    expect(Object.keys(u.row)).toEqual(['anchor_read_at'])
    expect(u.row.anchor_read_at).toBe(new Date(2026, 11, 22, 14, 0).toISOString())
    expect(u.filters).toContainEqual(['eq', 'id', 'a1'])
    expect(u.filters).toContainEqual(['eq', 'user_id', 'u1'])
    expect(u.filters).toContainEqual(['or', `anchor_read_at.is.null,anchor_read_at.lt."${new Date(2026, 11, 22).toISOString()}"`])
    expect(res).toMatchObject({ error: null, changed: true, readAt: u.row.anchor_read_at })
  })
  it('markAnchorRead writes nothing when the caller knows it was read today', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 22, 14, 0), toFake: ['Date'] })
    const readAt = new Date(2026, 11, 22, 9, 0).toISOString()
    expect(await markAnchorRead('u1', 'a1', { readAt })).toEqual({ error: null, readAt, changed: false })
    expect(calls).toHaveLength(0)
  })
  it('markAnchorRead reports no change when the database had it read today already', async () => {
    db.updated = 0
    const res = await markAnchorRead('u1', 'a1')
    expect(res.changed).toBe(false)
  })
  it('setJournalAnchor writes only the tag', async () => {
    await setJournalAnchor('u1', 'a1', true)
    await setJournalAnchor('u1', 'a1', false)
    const ups = calls.filter(c => c.op === 'update')
    expect(ups.map(c => c.row)).toEqual([{ anchor: true }, { anchor: false }])
    expect(ups[0].filters).toContainEqual(['eq', 'id', 'a1'])
  })
  it('loadAnchors asks for every anchor, newest first', async () => {
    const rows = await loadAnchors('u1')
    const s = calls[0]
    expect(s.cols).toMatch(/anchor, anchor_read_at/)
    expect(s.filters).toContainEqual(['eq', 'anchor', true])
    expect(s.filters).toContainEqual(['order', 'created_at', { ascending: false }])
    expect(s.filters.some(f => f[1] === 'kind')).toBe(false)
    expect(rows).toEqual([{ id: 'a1', anchor: true }])
  })
  it('the capture payload carries the tag only when set', () => {
    expect(capturePayload({ ...emptyDraft(), text: 'hi', anchor: true }).anchor).toBe(true)
    expect('anchor' in capturePayload({ ...emptyDraft(), text: 'hi' })).toBe(false)
    expect(soundPayload({ audioPath: 'p', ms: 900, anchor: true }).anchor).toBe(true)
    expect(restoreDraft({ anchor: 1 }).anchor).toBe(true)
  })
})

describe('before the migration', () => {
  beforeEach(() => { db.noAnchor = true })
  it('loadAnchors is empty, not an error', async () => {
    expect(await loadAnchors('u1')).toEqual([])
  })
  it('reads drop the anchor columns', async () => {
    const rows = await loadKeptForToday('u1')
    expect(rows).toHaveLength(1)
    expect(calls.at(-1).cols).not.toMatch(/anchor/)
  })
  it('a line tagged an anchor saves as a plain line', async () => {
    const { data, error } = await addLine('u1', '2026-12-22', { entry: 'x', anchor: true })
    expect(error).toBeNull()
    await sendWaiting('u1')
    const ins = calls.filter(c => c.op === 'insert')
    expect(ins[0].row.anchor).toBe(true)
    expect('anchor' in ins[1].row).toBe(false)
    expect(data.entry).toBe('x')
  })
  it('a bloom tagged an anchor saves as a plain bloom', async () => {
    const { error } = await addCapture('u1', '2026-12-22', 'morning', { kind: 'quote', entry: 'x', anchor: true })
    expect(error).toBeNull()
    const [answer] = await sendWaiting('u1')
    expect(answer.error).toBeNull()
    expect('anchor' in calls.filter(c => c.op === 'insert').at(-1).row).toBe(false)
  })
  it('an edit with the tag saves the rest', async () => {
    const { error } = await updateScrollItem('a1', { text: 'y', anchor: true })
    expect(error).toBeNull()
    expect(calls.filter(c => c.op === 'update').map(c => c.row)).toEqual([{ anchor: true, entry: 'y' }, { entry: 'y' }])
  })
})
