import { describe, it, expect, vi, beforeEach } from 'vitest'

// a fake supabase that records what is asked for and written
const calls = []
vi.mock('../../src/lib/supabase', () => {
  const chain = (result) => {
    const c = { eq: () => c, order: () => c, limit: () => c, range: () => c, then: (ok, bad) => Promise.resolve(result()).then(ok, bad) }
    return c
  }
  return {
    supabase: {
      from: () => ({
        select: cols => { calls.push({ op: 'select', cols }); return chain(() => ({ data: [{ id: 'a', cols }], error: null })) },
        update: updates => { calls.push({ op: 'update', updates }); return chain(() => ({ error: null })) },
        insert: row => { calls.push({ op: 'insert', row }); return { select: () => ({ single: async () => ({ data: { id: 'new', ...row }, error: null }) }) } },
      }),
    },
  }
})
vi.mock('@sentry/capacitor', () => ({ captureException: () => {}, addBreadcrumb: () => {}, withScope: () => {} }))

const { updateScrollItem, loadScroll, loadKeptForToday } = await import('../../src/lib/store')
const { capturePayload, soundPayload, emptyDraft, restoreDraft } = await import('../../src/lib/capture')
const { scrollChanges, applyChanges } = await import('../../src/lib/scroll')
const { isBloom, withNeed, BLOOM_KINDS } = await import('../../src/lib/threads')
const { withOnToday } = await import('../../src/lib/todayBloom')

beforeEach(() => { calls.length = 0 })

describe('a bloom', () => {
  it('is anything the capture flow made: words, photo, quote, link, sound', () => {
    for (const kind of ['entry', 'photo', 'screenshot', 'link', 'quote', 'sound']) expect(isBloom({ kind })).toBe(true)
    expect(BLOOM_KINDS).toHaveLength(6)
  })
  it('a plain written line (no kind) is not, even on today or with a need', () => {
    expect(isBloom({ entry: 'a line', kind: null })).toBe(false)
    expect(isBloom({ entry: 'a line', on_today: true, need_id: 'rest' })).toBe(false)
    expect(isBloom(null)).toBe(false)
  })
  it('words captured now say so: kind entry', () => {
    expect(capturePayload({ ...emptyDraft(), text: 'x' })).toMatchObject({ kind: 'entry' })
    expect(isBloom(capturePayload({ ...emptyDraft(), text: 'x' }))).toBe(true)
  })
})

describe('the two tags are independent', () => {
  const base = { ...emptyDraft(), text: 'x' }
  it('a capture can be on today and with a need at once', () => {
    expect(capturePayload({ ...base, onToday: true, needId: 'rest' })).toEqual({ entry: 'x', kind: 'entry', on_today: true, need_id: 'rest' })
    expect(capturePayload({ ...base, onToday: true })).toEqual({ entry: 'x', kind: 'entry', on_today: true })
    expect(capturePayload({ ...base, needId: 'rest' })).toEqual({ entry: 'x', kind: 'entry', need_id: 'rest' })
    expect(soundPayload({ audioPath: 'p', ms: 1000, peaks: [], onToday: true, needId: 'play' })).toMatchObject({ on_today: true, need_id: 'play' })
  })
  it('never writes inspo_need, whatever an older draft says', () => {
    const row = capturePayload({ ...base, onToday: false, inspoWhere: 'need', inspoNeed: 'rest' })
    expect(row).not.toHaveProperty('inspo_need')
    expect(soundPayload({ audioPath: 'p', ms: 1000, peaks: [], inspoNeed: 'rest' })).not.toHaveProperty('inspo_need')
  })
  it('an edit changes either, both or neither, and the row after it', () => {
    const row = { id: 'a', on_today: true, need_id: null }
    const c = scrollChanges(row, { onToday: true, needId: 'rest' })
    expect(c).toEqual({ needId: 'rest' })
    expect(applyChanges(row, c)).toMatchObject({ on_today: true, need_id: 'rest' })
    expect(scrollChanges(row, { onToday: false, needId: 'rest' })).toEqual({ onToday: false, needId: 'rest' })
    expect(scrollChanges(row, { onToday: true, inspoNeed: 'rest' })).toEqual({})
  })
  it('on a list of rows: one tag changes, the other stays', () => {
    const rows = [{ id: 'a', on_today: true, need_id: 'rest' }, { id: 'b' }]
    expect(withNeed(rows, 'a', 'play')[0]).toEqual({ id: 'a', on_today: true, need_id: 'play' })
    expect(withNeed(rows, 'a', null)[0]).toEqual({ id: 'a', on_today: true, need_id: null })
    expect(withOnToday(rows, 'a', false)[0]).toMatchObject({ on_today: false, need_id: 'rest' })
    expect(withNeed(rows, 'a', 'play')[1]).toBe(rows[1])
  })
})

describe('an older saved draft', () => {
  it('its "inspo with a need" becomes its need, so nothing chosen is lost', () => {
    const back = restoreDraft({ kind: 'entry', text: 'x', onToday: false, inspoWhere: 'need', inspoNeed: 'rest' })
    expect(back).toEqual({ ...emptyDraft(), text: 'x', needId: 'rest' })
    expect(back).not.toHaveProperty('inspoWhere')
    expect(back).not.toHaveProperty('inspoNeed')
  })
  it('a need it already had wins; on today is kept', () => {
    expect(restoreDraft({ text: 'x', needId: 'play', inspoNeed: 'rest' }).needId).toBe('play')
    expect(restoreDraft({ text: 'x', onToday: true, inspoWhere: 'today' })).toEqual({ ...emptyDraft(), text: 'x', onToday: true })
  })
})

describe('the store', () => {
  it('writes the need and on today together, and never inspo_need', async () => {
    await updateScrollItem('a', { needId: 'rest', onToday: true })
    expect(calls.at(-1).updates).toEqual({ need_id: 'rest', on_today: true })
    await updateScrollItem('a', { needId: null, inspoNeed: 'rest' })
    expect(calls.at(-1).updates).toEqual({ need_id: null })
  })
  it('reads never ask for inspo_need', async () => {
    await loadScroll('u')
    await loadKeptForToday('u')
    const asked = calls.filter(c => c.op === 'select').map(c => c.cols)
    expect(asked.length).toBeGreaterThan(1)
    for (const cols of asked) expect(cols).not.toMatch(/inspo_need/)
  })
})
