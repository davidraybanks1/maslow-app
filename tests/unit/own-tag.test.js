import { describe, it, expect, vi, beforeEach } from 'vitest'

// a fake supabase that records what is asked for and written; a label
// called "taken" already exists elsewhere (the table's unique label)
const calls = []
vi.mock('../../src/lib/supabase', () => {
  const chain = (result) => {
    const c = { eq: () => c, order: () => c, limit: () => c, range: () => c, not: () => c, then: (ok, bad) => Promise.resolve(result()).then(ok, bad) }
    return c
  }
  return {
    supabase: {
      from: table => ({
        select: cols => { calls.push({ op: 'select', table, cols }); return chain(() => ({ data: [{ id: 'a', cols }], error: null })) },
        update: updates => { calls.push({ op: 'update', table, updates }); return chain(() => ({ error: null })) },
        insert: row => {
          calls.push({ op: 'insert', table, row })
          return { select: () => ({ single: async () => (row.label === 'taken' ? { data: null, error: { code: '23505', message: 'duplicate key' } } : { data: { id: 't-new', label: row.label }, error: null }) }) }
        },
      }),
    },
  }
})
vi.mock('@sentry/capacitor', () => ({ captureException: () => {}, addBreadcrumb: () => {}, withScope: () => {} }))

const { updateScrollItem, loadKeptForToday, loadScroll, addOwnTag } = await import('../../src/lib/store')
const { capturePayload, soundPayload, emptyDraft, restoreDraft } = await import('../../src/lib/capture')
const { scrollChanges, applyChanges } = await import('../../src/lib/scroll')
const { cleanTagLabel, tagsInUse, withOwnTag, filterRows, OWN_TAG_MAX } = await import('../../src/lib/threads')

beforeEach(() => { calls.length = 0 })

describe('your own tag: what a capture saves', () => {
  const base = { ...emptyDraft(), text: 'x' }
  it('the label goes on the row as custom, beside the other two tags', () => {
    expect(capturePayload({ ...base, custom: 'quotes', needId: 'rest', onToday: true }))
      .toEqual({ entry: 'x', kind: 'entry', on_today: true, need_id: 'rest', custom: 'quotes' })
    expect(soundPayload({ audioPath: 'p', ms: 1000, peaks: [], custom: 'mornings' })).toMatchObject({ custom: 'mornings' })
  })
  it('none chosen: no column', () => {
    expect(capturePayload({ ...base, custom: null })).not.toHaveProperty('custom')
    expect(capturePayload({ ...base, custom: '  ' })).not.toHaveProperty('custom')
  })
  it('a draft keeps it, and an older draft without it loads', () => {
    expect(emptyDraft().custom).toBe(null)
    expect(restoreDraft({ text: 'x', custom: 'quotes' }).custom).toBe('quotes')
    expect(restoreDraft({ text: 'x' }).custom).toBe(null)
    expect(restoreDraft({ text: 'x', custom: 4 }).custom).toBe(null)
  })
})

describe('your own tag: editing', () => {
  const row = { id: 'a', custom: 'quotes', need_id: 'rest', on_today: true }
  it('changes it, clears it, or leaves it', () => {
    expect(scrollChanges(row, { custom: 'mornings' })).toEqual({ custom: 'mornings' })
    expect(scrollChanges(row, { custom: '' })).toEqual({ custom: null })
    expect(scrollChanges(row, { custom: null })).toEqual({ custom: null })
    expect(scrollChanges(row, { custom: 'quotes' })).toEqual({})
    expect(scrollChanges(row, {})).toEqual({})
    expect(applyChanges(row, { custom: null })).toEqual({ ...row, custom: null })
  })
  it('the store writes it; undefined leaves it alone, null clears it', async () => {
    await updateScrollItem('a', { custom: 'mornings' })
    expect(calls.at(-1).updates).toEqual({ custom: 'mornings' })
    await updateScrollItem('a', { custom: null, needId: 'rest' })
    expect(calls.at(-1).updates).toEqual({ custom: null, need_id: 'rest' })
    await updateScrollItem('a', { text: 'y' })
    expect(calls.at(-1).updates).not.toHaveProperty('custom')
  })
})

describe('your own tag: the vocabulary', () => {
  it('a typed tag is cleaned as the tag manager cleans it, and kept short', () => {
    expect(cleanTagLabel('  Morning   Walks ')).toBe('morning walks')
    expect(cleanTagLabel('x'.repeat(40), OWN_TAG_MAX)).toHaveLength(24)
    expect(cleanTagLabel('   ')).toBe('')
  })
  it('a new one is made once; one they have is that one, never a second', async () => {
    const existing = [{ id: 't1', label: 'quotes' }]
    expect(await addOwnTag('u', ' Quotes ', existing)).toEqual({ tag: existing[0], error: null })
    expect(calls.some(c => c.op === 'insert')).toBe(false)
    const made = await addOwnTag('u', 'Mornings', existing)
    expect(made).toEqual({ tag: { id: 't-new', label: 'mornings' }, error: null })
    expect(calls.at(-1)).toMatchObject({ op: 'insert', table: 'custom_tags', row: { user_id: 'u', label: 'mornings' } })
  })
  it('made meanwhile elsewhere: taken as theirs; nothing typed: nothing made', async () => {
    expect(await addOwnTag('u', 'taken', [])).toEqual({ tag: { label: 'taken' }, error: null })
    calls.length = 0
    expect(await addOwnTag('u', '   ', [])).toEqual({ tag: null, error: null })
    expect(calls).toEqual([])
  })
})

describe('your own tag: reading and filtering', () => {
  it('the kept and scroll reads ask for custom', async () => {
    await loadKeptForToday('u')
    await loadScroll('u')
    const asked = calls.filter(c => c.op === 'select' && c.table === 'journal').map(c => c.cols)
    expect(asked.length).toBeGreaterThan(1)
    for (const cols of asked) expect(cols).toMatch(/\bcustom\b/)
  })
  const rows = [
    { id: 'a', kind: 'quote', custom: 'quotes' },
    { id: 'b', kind: 'photo', custom: 'mornings' },
    { id: 'c', kind: 'entry', custom: 'quotes' },
    { id: 'd', kind: 'link' },
    { id: 'l', kind: null, custom: 'mornings' }, // a plain line carries one too
  ]
  it('offers only the tags in use, most used first', () => {
    expect(tagsInUse(rows)).toEqual([{ label: 'quotes', count: 2 }, { label: 'mornings', count: 2 }])
    expect(tagsInUse([{ id: 'x' }])).toEqual([])
  })
  it('filters by tag; none picked is everything', () => {
    expect(withOwnTag(rows, 'quotes').map(r => r.id)).toEqual(['a', 'c'])
    expect(withOwnTag(rows, null)).toBe(rows)
    // everything's own filter (tag type) finds plain lines too
    expect(filterRows(rows, { mood: [], need: [], tag: ['mornings'] }).map(r => r.id)).toEqual(['b', 'l'])
  })
})
