import { describe, it, expect, vi, beforeEach } from 'vitest'

// a fake supabase: the journal table has no image_w / image_h yet
const inserts = []
let hasDims = false
vi.mock('../../src/lib/supabase', () => {
  const query = row => ({
    select: () => ({
      single: async () => {
        inserts.push(row)
        if (!hasDims && ('image_w' in row || 'image_h' in row)) {
          return { data: null, error: { code: 'PGRST204', message: "Could not find the 'image_w' column of 'journal' in the schema cache" } }
        }
        return { data: { id: 'new', ...row }, error: null }
      },
    }),
  })
  return { supabase: { from: () => ({ insert: query }) } }
})
vi.mock('@sentry/capacitor', () => ({ captureException: () => {}, addBreadcrumb: () => {}, withScope: () => {} }))

const { addCapture, missingColumn } = await import('../../src/lib/store')
const { capturePayload, emptyDraft, restoreDraft } = await import('../../src/lib/capture')
const { storedRatio, knownRatio, noteRatio } = await import('../../src/lib/imageRatio')

beforeEach(() => { inserts.length = 0 })

describe('a photo’s own size', () => {
  it('goes into the row when the picture was measured', () => {
    const row = capturePayload({ ...emptyDraft(), kind: 'photo', imageUrl: 'https://x/a.jpg', imageW: 1200, imageH: 900 })
    expect(row).toMatchObject({ image_w: 1200, image_h: 900 })
    const none = capturePayload({ ...emptyDraft(), kind: 'photo', imageUrl: 'https://x/a.jpg' })
    expect(none).not.toHaveProperty('image_w')
    const link = capturePayload({ ...emptyDraft(), kind: 'link', linkUrl: 'example.test', imageUrl: 'https://x/a.jpg', imageW: 10, imageH: 10 })
    expect(link).not.toHaveProperty('image_w')
  })

  it('survives a saved draft only with its picture', () => {
    expect(restoreDraft({ kind: 'photo', imageUrl: 'u', imageW: 4, imageH: 3 })).toMatchObject({ imageW: 4, imageH: 3 })
    expect(restoreDraft({ kind: 'photo', imageW: 4, imageH: 3 })).toMatchObject({ imageW: null, imageH: null })
    expect(restoreDraft({ kind: 'photo', imageUrl: 'u', imageW: -1, imageH: 'x' })).toMatchObject({ imageW: null, imageH: null })
  })

  it('is saved again without the size before the migration has run', async () => {
    hasDims = false
    const { data, error } = await addCapture('u-1', '2026-12-19', null, { kind: 'photo', image_url: 'u', entry: '', image_w: 4, image_h: 3 })
    expect(error).toBeFalsy()
    expect(data.image_url).toBe('u')
    expect(inserts).toHaveLength(2)
    expect(inserts[1]).not.toHaveProperty('image_w')
  })

  it('is saved once, with the size, after it', async () => {
    hasDims = true
    await addCapture('u-1', '2026-12-19', null, { kind: 'photo', image_url: 'u', entry: '', image_w: 4, image_h: 3 })
    expect(inserts).toHaveLength(1)
    expect(inserts[0]).toMatchObject({ image_w: 4, image_h: 3 })
  })

  it('knows a missing-column error', () => {
    expect(missingColumn({ code: '42703', message: 'column journal.image_w does not exist' }, ['image_w'])).toBe(true)
    expect(missingColumn({ code: '23505', message: 'duplicate key' }, ['image_w'])).toBe(false)
  })

  it('reads a stored ratio', () => {
    expect(storedRatio({ image_w: 1200, image_h: 900 })).toBeCloseTo(4 / 3)
    expect(storedRatio({ image_w: null, image_h: 900 })).toBeNull()
  })
  it('takes the size a tile’s own picture loaded at, for a row without one', () => {
    const row = { id: 'r', image_url: 'https://x/old.jpg' }
    expect(knownRatio(row)).toBeNull()
    noteRatio(row.image_url, 1, 1) // the blank placeholder: not a size
    expect(knownRatio(row)).toBeNull()
    noteRatio(row.image_url, 900, 1200)
    expect(knownRatio(row)).toBeCloseTo(0.75)
    expect(knownRatio({ ...row, image_w: 1600, image_h: 900 })).toBeCloseTo(16 / 9) // a stored size wins
  })
})
