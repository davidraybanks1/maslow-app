import { describe, it, expect, vi, beforeEach } from 'vitest'

// a fake supabase whose journal may not have inspo_need yet (its migration
// not run): reads, updates and inserts that name it fail as Postgres would
const calls = []
let hasInspo = false
const missing = { code: '42703', message: 'column journal.inspo_need does not exist' }
vi.mock('../../src/lib/supabase', () => {
  const chain = (result) => {
    const c = { eq: () => c, order: () => c, limit: () => c, then: (ok, bad) => Promise.resolve(result()).then(ok, bad) }
    return c
  }
  return {
    supabase: {
      from: () => ({
        select: cols => {
          calls.push({ op: 'select', cols })
          return chain(() => (!hasInspo && cols.includes('inspo_need') ? { data: null, error: missing } : { data: [{ id: 'a', cols }], error: null }))
        },
        update: updates => {
          calls.push({ op: 'update', updates })
          return chain(() => (!hasInspo && 'inspo_need' in updates ? { error: missing } : { error: null }))
        },
        insert: row => {
          calls.push({ op: 'insert', row })
          return { select: () => ({ single: async () => (!hasInspo && 'inspo_need' in row ? { data: null, error: missing } : { data: { id: 'new', ...row }, error: null }) }) }
        },
      }),
    },
  }
})
vi.mock('@sentry/capacitor', () => ({ captureException: () => {}, addBreadcrumb: () => {}, withScope: () => {} }))

const { setJournalInspo, updateScrollItem, addCapture, loadScroll, loadKeptForToday } = await import('../../src/lib/store')
const { capturePayload, soundPayload, emptyDraft, inspoMissing } = await import('../../src/lib/capture')
const { scrollChanges, applyChanges } = await import('../../src/lib/scroll')
const { inspoOf, isInspo, inspoFields, withInspo } = await import('../../src/lib/threads')

beforeEach(() => { calls.length = 0; hasInspo = true })

describe('inspo: the meaning', () => {
  it('is on today, or with a need, or not inspo', () => {
    expect(inspoOf({ on_today: true })).toEqual({ where: 'today', needId: null })
    expect(inspoOf({ on_today: false, inspo_need: 'rest' })).toEqual({ where: 'need', needId: 'rest' })
    expect(inspoOf({})).toEqual({ where: null, needId: null })
    expect(isInspo({ inspo_need: 'rest' })).toBe(true)
    expect(isInspo({ on_today: false, inspo_need: null })).toBe(false)
  })
  it('one clears the other', () => {
    expect(inspoFields({ where: 'today', needId: 'rest' })).toEqual({ on_today: true, inspo_need: null })
    expect(inspoFields({ where: 'need', needId: 'rest' })).toEqual({ on_today: false, inspo_need: 'rest' })
    expect(inspoFields({ where: null })).toEqual({ on_today: false, inspo_need: null })
    expect(withInspo([{ id: 'a', on_today: true }, { id: 'b' }], 'a', { where: 'need', needId: 'play' })[0]).toMatchObject({ on_today: false, inspo_need: 'play' })
  })
})

describe('inspo: saving', () => {
  it('setJournalInspo writes both columns', async () => {
    await setJournalInspo('a', { where: 'need', needId: 'rest' })
    expect(calls[0].updates).toEqual({ on_today: false, inspo_need: 'rest' })
    await setJournalInspo('a', { where: 'today' })
    expect(calls[1].updates).toEqual({ on_today: true, inspo_need: null })
    const { error } = await setJournalInspo('a', { where: 'need' })
    expect(error).toBeTruthy() // a need must be chosen
  })

  it('before the migration: on today and off still save; with a need says it couldn’t', async () => {
    hasInspo = false
    expect((await setJournalInspo('a', { where: 'today' })).error).toBe(null)
    expect(calls.at(-1).updates).toEqual({ on_today: true })
    expect((await setJournalInspo('a', { where: null })).error).toBe(null)
    expect((await setJournalInspo('a', { where: 'need', needId: 'rest' })).error).toBeTruthy()
  })

  it('an edit that only clears inspo_need saves before the migration too', async () => {
    hasInspo = false
    expect((await updateScrollItem('a', { text: 'x', inspoNeed: null })).error).toBe(null)
    expect(calls.at(-1).updates).toEqual({ entry: 'x' })
    expect((await updateScrollItem('a', { inspoNeed: 'rest' })).error).toBeTruthy()
  })

  it('a new thing with a need keeps it; before the migration the thing is kept without it', async () => {
    let r = await addCapture('u', '2026-12-21', null, { entry: 'x', inspo_need: 'rest' })
    expect(r.data).toMatchObject({ inspo_need: 'rest' })
    hasInspo = false
    r = await addCapture('u', '2026-12-21', null, { entry: 'x', inspo_need: 'rest' })
    expect(r.error).toBe(null)
    expect(r.data).not.toHaveProperty('inspo_need')
  })

  it('reads ask for inspo_need, and without it before the migration', async () => {
    hasInspo = false
    const { rows, bloom } = await loadScroll('u')
    expect(bloom).toBe(true)
    expect(rows[0].cols).not.toMatch(/inspo_need/)
    expect(calls.some(c => c.op === 'select' && /inspo_need/.test(c.cols))).toBe(true)
    const kept = await loadKeptForToday('u')
    expect(kept.length).toBe(1)
    hasInspo = true
    expect((await loadScroll('u')).rows[0].cols).toMatch(/inspo_need/)
  })
})

describe('inspo: what a capture saves', () => {
  it('on today, or with a need, never both', () => {
    const base = { ...emptyDraft(), text: 'x' }
    expect(capturePayload({ ...base, onToday: true, inspoWhere: 'today' })).toMatchObject({ on_today: true })
    const need = capturePayload({ ...base, onToday: false, inspoWhere: 'need', inspoNeed: 'rest' })
    expect(need).toMatchObject({ inspo_need: 'rest' })
    expect(need).not.toHaveProperty('on_today')
    const off = capturePayload({ ...base, onToday: false, inspoWhere: null })
    expect(off).not.toHaveProperty('on_today')
    expect(off).not.toHaveProperty('inspo_need')
    expect(soundPayload({ audioPath: 'p', ms: 1000, peaks: [], inspoWhere: 'need', inspoNeed: 'play' })).toMatchObject({ inspo_need: 'play' })
  })
  it('with a need waits for its need', () => {
    expect(inspoMissing({ inspoWhere: 'need', inspoNeed: null })).toBe(true)
    expect(inspoMissing({ inspoWhere: 'need', inspoNeed: 'rest' })).toBe(false)
    expect(inspoMissing({ inspoWhere: 'today' })).toBe(false)
  })
  it('an edit changes both, and the row after it', () => {
    const row = { id: 'a', on_today: true, inspo_need: null }
    const c = scrollChanges(row, { onToday: false, inspoNeed: 'rest' })
    expect(c).toEqual({ onToday: false, inspoNeed: 'rest' })
    expect(applyChanges(row, c)).toMatchObject({ on_today: false, inspo_need: 'rest' })
    expect(scrollChanges({ id: 'b', on_today: false }, { onToday: false, inspoNeed: null })).toEqual({})
  })
})
