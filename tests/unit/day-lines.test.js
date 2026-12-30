import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// a fake supabase that records what is asked for and written. noContinues:
// the database before migration 20261222000001 (no continues_id column).
const calls = []
const db = { noContinues: false }
const missing = { code: 'PGRST204', message: "Could not find the 'continues_id' column of 'journal' in the schema cache" }
vi.mock('../../src/lib/supabase', () => {
  const chain = (cols, filters) => {
    const c = {
      eq: (k, v) => { filters.push(['eq', k, v]); return c },
      is: (k, v) => { filters.push(['is', k, v]); return c },
      lt: (k, v) => { filters.push(['lt', k, v]); return c },
      order: (k, o) => { filters.push(['order', k, o?.ascending]); return c },
      limit: n => { filters.push(['limit', n]); return c },
      then: (ok, bad) => Promise.resolve(db.noContinues && cols.includes('continues_id')
        ? { data: null, error: { code: '42703', message: 'column journal.continues_id does not exist' } }
        : { data: [{ id: 'l1', cols }], error: null }).then(ok, bad),
    }
    return c
  }
  return {
    supabase: {
      from: table => ({
        select: cols => { const filters = []; calls.push({ op: 'select', table, cols, filters }); return chain(cols, filters) },
        insert: row => {
          calls.push({ op: 'insert', table, row })
          const res = async () => (db.noContinues && 'continues_id' in row ? { data: null, error: missing, status: 400 } : { data: { ...row }, error: null, status: 201 })
          return { then: (ok, bad) => res().then(ok, bad), select: () => ({ single: res }) }
        },
      }),
    },
  }
})
vi.mock('@sentry/capacitor', () => ({ captureException: () => {}, addBreadcrumb: () => {}, withScope: () => {} }))

const store = await import('../../src/lib/store')
const { addLine, loadDayLines } = store
// (phase 45) a line is kept in the outbox and sent later: these send it
const { sendWaiting, UUID } = await import('./helpers/sendWaiting')
const { firstWords, splitDay, continuesLabel, timeLabel, readLineDraft, writeLineDraft, addsDraftId, additionDraftIds } = await import('../../src/lib/dayLines')
const { moodForSlot } = await import('../../src/lib/frequency')

beforeEach(() => { calls.length = 0; db.noContinues = false; localStorage.clear() })
afterEach(() => { vi.restoreAllMocks() })

const at = (h, m) => new Date(2026, 11, 22, h, m).toISOString()

describe('firstWords', () => {
  it('the first five words, then an ellipsis if cut; whitespace collapses', () => {
    expect(firstWords('one two three four five six seven')).toBe('one two three four five…')
    expect(firstWords('  one   two\n three ')).toBe('one two three')
    expect(firstWords('one two three four five')).toBe('one two three four five')
    expect(firstWords('a b c', 2)).toBe('a b…')
    expect(firstWords('lunch at my desk again. i keep saying')).toBe('lunch at my desk again…')
    expect(firstWords('i showed up, i rested', 3)).toBe('i showed up…')
    expect(firstWords('')).toBe('')
    expect(firstWords(null)).toBe('')
  })
})

describe('timeLabel and continuesLabel', () => {
  it('"2:14pm", lowercase', () => {
    expect(timeLabel(at(14, 14))).toBe('2:14pm')
    expect(timeLabel(at(0, 5))).toBe('12:05am')
    expect(timeLabel(at(12, 40))).toBe('12:40pm')
    expect(timeLabel(null)).toBe('')
  })
  it('"added to 12:40pm" for a line continuing one in the list', () => {
    const rows = [{ id: 'a', created_at: at(12, 40) }, { id: 'b', continues_id: 'a', created_at: at(14, 0) }, { id: 'c', continues_id: 'gone' }]
    expect(continuesLabel(rows[1], rows)).toBe('added to 12:40pm')
    expect(continuesLabel(rows[0], rows)).toBe('')
    expect(continuesLabel(rows[2], rows)).toBe('')
  })
  // (phase 47a) a line written afterwards for a day that had passed has no
  // part of the day, and the clock on it is the clock of the typing
  it('a written line with no part of the day has no known time; a bloom, and a line with one, do', async () => {
    const { hasClock, rowClock } = await import('../../src/lib/dayLines')
    const late = { id: 'a', kind: null, slot: null, created_at: at(21, 40) }
    expect(hasClock(late)).toBe(false)
    expect(rowClock(late)).toBe('')
    expect(rowClock({ ...late, slot: 'evening' })).toBe('9:40pm')
    expect(rowClock({ ...late, kind: 'quote' })).toBe('9:40pm')
    // read without its slot at all: nothing is known against its clock
    expect(rowClock({ id: 'x', created_at: at(21, 40) })).toBe('9:40pm')
    expect(hasClock(null)).toBe(false)
    // what was added to it does not name a time either
    expect(continuesLabel({ id: 'b', continues_id: 'a', created_at: at(22, 0) }, [late])).toBe('')
  })
})

describe('splitDay', () => {
  const T = '2026-12-22'
  const rows = [
    { id: 'today2', date_key: T, created_at: at(14, 0) },
    { id: 'today1', date_key: T, created_at: at(8, 0), on_today: true },
    { id: 'kept', date_key: '2026-12-21', on_today: true, created_at: '2026-12-21T09:00:00Z' },
    { id: 'keptOlder', date_key: '2026-12-19', on_today: true, created_at: '2026-12-19T09:00:00Z' },
    { id: 'gone', date_key: '2026-12-21', on_today: false, created_at: '2026-12-21T10:00:00Z' },
  ]
  it('a line on today from yesterday is kept; one not on today is neither; today oldest first', () => {
    const { kept, today } = splitDay(rows, T)
    expect(kept.map(r => r.id)).toEqual(['kept', 'keptOlder'])
    expect(today.map(r => r.id)).toEqual(['today1', 'today2'])
    expect([...kept, ...today].some(r => r.id === 'gone')).toBe(false)
  })
})

describe('the line draft (this device only)', () => {
  it('writes, reads and clears; blank text is no draft', () => {
    expect(readLineDraft('u1')).toBeNull()
    writeLineDraft('u1', { text: 'half a thought', onToday: true, needId: 'rest', custom: 'walks', continuesId: 'l0', at: '2026-12-22T13:58:00Z' })
    // (the page's place never holds a continuesId, whatever it is handed)
    expect(readLineDraft('u1')).toEqual({ text: 'half a thought', onToday: true, anchor: false, needId: 'rest', custom: 'walks', continuesId: null, at: '2026-12-22T13:58:00Z' })
    expect(JSON.parse(localStorage.getItem('bloom.lineDraft.u1')).continuesId).toBeNull()
    expect(readLineDraft('u2')).toBeNull() // per person
    writeLineDraft('u1', { text: '   ' })
    expect(readLineDraft('u1')).toBeNull()
    writeLineDraft('u1', { text: 'again' })
    writeLineDraft('u1', null)
    expect(readLineDraft('u1')).toBeNull()
  })
  it('a storage that throws: no draft, and nothing throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('no') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('no') })
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('no') })
    expect(() => writeLineDraft('u1', { text: 'x' })).not.toThrow()
    expect(() => writeLineDraft('u1', null)).not.toThrow()
    expect(readLineDraft('u1')).toBeNull()
  })
  // (phase 49b2) made-up words
  describe('an addition to an earlier line has its own place', () => {
    const OLD = { text: 'and then.', onToday: false, anchor: true, needId: 'rest', custom: null, continuesId: 'l0', at: '2026-12-22T13:58:00Z' }
    it('it is kept under its line, and never touches the page’s', () => {
      writeLineDraft('u1', { text: 'half a page' })
      writeLineDraft(addsDraftId('u1', 'l0'), { text: 'and then.' })
      writeLineDraft(addsDraftId('u1', 'l1'), { text: 'another one' })
      expect(readLineDraft('u1')).toMatchObject({ text: 'half a page', continuesId: null })
      expect(readLineDraft('u1.adds.l0')).toMatchObject({ text: 'and then.', continuesId: 'l0' })
      expect(readLineDraft('u1.adds.l1')).toMatchObject({ text: 'another one', continuesId: 'l1' })
      expect(additionDraftIds('u1').sort()).toEqual(['l0', 'l1'])
      expect(additionDraftIds('u2')).toEqual([])
      writeLineDraft(addsDraftId('u1', 'l0'), null)
      expect(readLineDraft('u1')).toMatchObject({ text: 'half a page' })
      expect(additionDraftIds('u1')).toEqual(['l1'])
      // a past day's place is not an addition's
      writeLineDraft('u1.for.2026-12-10', { text: 'for a day' })
      expect(additionDraftIds('u1')).toEqual(['l1'])
      expect(readLineDraft('u1.for.2026-12-10')).toMatchObject({ text: 'for a day', continuesId: null })
    })
    it('one an older build left in the page’s place moves to its own when the page’s is read', () => {
      localStorage.setItem('bloom.lineDraft.u1', JSON.stringify(OLD))
      expect(readLineDraft('u1')).toBeNull()
      expect(localStorage.getItem('bloom.lineDraft.u1')).toBeNull()
      expect(readLineDraft('u1.adds.l0')).toEqual(OLD)
    })
    it('…and before anything is written there', () => {
      localStorage.setItem('bloom.lineDraft.u1', JSON.stringify(OLD))
      writeLineDraft('u1', { text: 'the page' })
      expect(readLineDraft('u1')).toMatchObject({ text: 'the page', continuesId: null })
      expect(readLineDraft('u1.adds.l0')).toEqual(OLD)
    })
    it('…and before the page’s place is cleared', () => {
      localStorage.setItem('bloom.lineDraft.u1', JSON.stringify(OLD))
      writeLineDraft('u1', null)
      expect(readLineDraft('u1.adds.l0')).toEqual(OLD)
    })
    it('words already under that line are kept, the moved ones after them', () => {
      writeLineDraft(addsDraftId('u1', 'l0'), { text: 'begun here' })
      localStorage.setItem('bloom.lineDraft.u1', JSON.stringify(OLD))
      expect(readLineDraft('u1')).toBeNull()
      expect(readLineDraft('u1.adds.l0').text).toBe('begun here\n\nand then.')
    })
    it('if it cannot be moved it stays where it is, and nothing writes over it', () => {
      localStorage.setItem('bloom.lineDraft.u1', JSON.stringify(OLD))
      const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full') })
      expect(readLineDraft('u1')).toBeNull()
      writeLineDraft('u1', { text: 'the page' })
      writeLineDraft('u1', null)
      set.mockRestore()
      expect(JSON.parse(localStorage.getItem('bloom.lineDraft.u1'))).toEqual(OLD)
      // once there is room it moves
      expect(readLineDraft('u1')).toBeNull()
      expect(readLineDraft('u1.adds.l0')).toEqual(OLD)
    })
  })
  it('garbage stored is no draft', () => {
    localStorage.setItem('bloom.lineDraft.u1', '{nope')
    expect(readLineDraft('u1')).toBeNull()
  })
})

describe('addLine', () => {
  it('a plain line: kind null, the stamp, no on_today or continues_id', async () => {
    const { data, error } = await addLine('u1', '2026-12-22', { entry: 'a quiet morning.', slot: 'morning', moodBand: 'good', moodFeeling: null })
    // it is answered at once, before anything is sent, with an id made here
    expect(error).toBeNull()
    expect(calls.filter(c => c.op === 'insert')).toHaveLength(0)
    expect(data.id).toMatch(UUID)
    expect(data).toMatchObject({ entry: 'a quiet morning.', kind: null, on_today: false })
    await sendWaiting('u1')
    const { row } = calls.find(c => c.op === 'insert')
    expect(row.id).toBe(data.id)
    expect(row.created_at).toBe(data.created_at)
    expect(row).toMatchObject({ user_id: 'u1', date_key: '2026-12-22', entry: 'a quiet morning.', slot: 'morning', mood_band: 'good', mood_feeling: null, need_id: null, custom: null })
    expect(row).not.toHaveProperty('kind')
    expect(row).not.toHaveProperty('on_today')
    expect(row).not.toHaveProperty('continues_id')
  })
  it('the tags and continues_id when set', async () => {
    await addLine('u1', '2026-12-22', { entry: 'more.', slot: 'midday', needId: 'rest', custom: 'walks', onToday: true, continuesId: 'l0' })
    await sendWaiting('u1')
    expect(calls.find(c => c.op === 'insert').row).toMatchObject({ need_id: 'rest', custom: 'walks', on_today: true, continues_id: 'l0' })
  })
  it('before the migration: saved again as a plain line without continues_id', async () => {
    db.noContinues = true
    const { data, error } = await addLine('u1', '2026-12-22', { entry: 'more.', slot: 'midday', continuesId: 'l0' })
    const [answer] = await sendWaiting('u1')
    const inserts = calls.filter(c => c.op === 'insert')
    expect(inserts).toHaveLength(2)
    expect(inserts[1].row).not.toHaveProperty('continues_id')
    expect(inserts[1].row.entry).toBe('more.')
    expect(inserts[1].row.id).toBe(data.id)
    expect(answer.error).toBeNull()
    expect(error).toBeNull()
  })
})

describe('loadDayLines', () => {
  it('the day’s lines: kind null, this date, oldest first, with continues_id', async () => {
    await loadDayLines('u1', '2026-12-22')
    const sel = calls.find(c => c.op === 'select')
    expect(sel.cols).toMatch(/continues_id/)
    expect(sel.filters).toEqual(expect.arrayContaining([['eq', 'date_key', '2026-12-22'], ['is', 'kind', null], ['order', 'created_at', true]]))
  })
  it('33b: there is no load of earlier days’ lines for your day any more', () => {
    expect(store.loadKeptLines).toBeUndefined()
  })
  it('before the migration: asked again without continues_id', async () => {
    db.noContinues = true
    const rows = await loadDayLines('u1', '2026-12-22')
    const sels = calls.filter(c => c.op === 'select')
    expect(sels).toHaveLength(2)
    expect(sels[1].cols).not.toMatch(/continues_id/)
    expect(rows).toHaveLength(1)
  })
})

describe('moodForSlot', () => {
  const moods = [
    { date_key: '2026-12-22', prompt_time: 'morning', mood: 'good' },
    { date_key: '2026-12-21', prompt_time: 'midday', mood: 'bad' },
  ]
  it('the mood record for this part of the day, or null', () => {
    expect(moodForSlot(moods, 'morning', '2026-12-22')).toEqual(moods[0])
    expect(moodForSlot(moods, 'midday', '2026-12-22')).toBeNull()
    expect(moodForSlot(moods, 'midday')).toEqual(moods[1]) // no day given: the list is that day's
    expect(moodForSlot(null, 'morning')).toBeNull()
  })
})
