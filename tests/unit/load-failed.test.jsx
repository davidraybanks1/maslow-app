import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act, waitFor, cleanup } from '@testing-library/react'

// Phase 45b: a load that failed is not an empty account. The hooks Threads
// and Today's wall read from say that it failed, keep what an earlier load
// brought, still show what waits to be sent, and can ask again.

const answers = { scroll: [], kept: [] }
vi.mock('../../src/lib/store', () => ({
  loadScroll: vi.fn(async () => answers.scroll.shift()),
  loadCustomTags: vi.fn(async () => []),
  loadKeptForToday: vi.fn(async () => answers.kept.shift()),
  setJournalOnToday: vi.fn(async () => ({ error: { code: 'needs_signal', message: 'this needs a signal. try again when you have one.' } })),
}))

const { useThreadsData, forgetThreadsData } = await import('../../src/screens/threads/useThreadsData')
const { useKeptRows } = await import('../../src/screens/today/useKeptRows')

const row = (id, more = {}) => ({ id, entry: `made-up ${id}`, date_key: '2026-03-02', created_at: '2026-03-02T10:00:00.000Z', on_today: true, ...more })
const failedList = rows => Object.assign([...rows], { failed: true })

beforeEach(() => { answers.scroll = []; answers.kept = []; forgetThreadsData() })
afterEach(cleanup)

describe('threads', () => {
  it('a failed load says so; "try again" asks again, and then it is as usual', async () => {
    answers.scroll = [{ rows: [], bloom: false, failed: true }, { rows: [row('a'), row('b')], bloom: true }]
    const { result } = renderHook(() => useThreadsData('u1'))
    await waitFor(() => expect(result.current.loaded).toBe(true))
    expect(result.current.failed).toBe(true)
    expect(result.current.rows).toEqual([])
    act(() => { result.current.retry() })
    await waitFor(() => expect(result.current.failed).toBe(false))
    expect(result.current.rows.map(r => r.id)).toEqual(['a', 'b'])
  })
  it('what waits to be sent still shows when the load failed', async () => {
    answers.scroll = [{ rows: [row('waiting')], bloom: false, failed: true }]
    const { result } = renderHook(() => useThreadsData('u1'))
    await waitFor(() => expect(result.current.loaded).toBe(true))
    expect(result.current.failed).toBe(true)
    expect(result.current.rows.map(r => r.id)).toEqual(['waiting'])
  })
  it('a failed load never takes away what an earlier one brought', async () => {
    answers.scroll = [{ rows: [row('a'), row('b')], bloom: true }, { rows: [row('waiting')], bloom: false, failed: true }]
    const first = renderHook(() => useThreadsData('u1'))
    await waitFor(() => expect(first.result.current.rows).toHaveLength(2))
    first.unmount()
    // back on the page with no connection: drawn from memory, the load fails
    const { result } = renderHook(() => useThreadsData('u1'))
    expect(result.current.rows.map(r => r.id)).toEqual(['a', 'b'])
    await waitFor(() => expect(result.current.failed).toBe(true))
    expect(result.current.rows.map(r => r.id)).toEqual(['waiting', 'a', 'b'])
  })
  it('a change that cannot be made yet says it needs a signal, and is put back', async () => {
    answers.scroll = [{ rows: [row('a')], bloom: true }]
    const { result } = renderHook(() => useThreadsData('u1'))
    await waitFor(() => expect(result.current.rows).toHaveLength(1))
    await act(async () => { await result.current.toggleToday(result.current.rows[0]) })
    expect(result.current.error).toBe('this needs a signal. try again when you have one.')
    expect(result.current.rows[0].on_today).toBe(true)
  })
})

describe('today’s wall', () => {
  it('a failed load says so, shows what waits, and can ask again', async () => {
    answers.kept = [failedList([row('waiting')]), [row('a'), row('waiting')]]
    const { result } = renderHook(() => useKeptRows('u1'))
    await waitFor(() => expect(result.current.keptRows).toHaveLength(1))
    expect(result.current.keptFailed).toBe(true)
    act(() => { result.current.retryKept() })
    await waitFor(() => expect(result.current.keptFailed).toBe(false))
    expect(result.current.keptRows.map(r => r.id)).toEqual(['a', 'waiting'])
  })
  it('nothing loaded and nothing waiting: failed, not empty', async () => {
    answers.kept = [failedList([])]
    const { result } = renderHook(() => useKeptRows('u1'))
    await waitFor(() => expect(result.current.keptFailed).toBe(true))
    expect(result.current.keptRows).toEqual([])
  })
  it('taking something off today with no connection says it needs a signal, and puts it back', async () => {
    answers.kept = [[row('a')]]
    const { result } = renderHook(() => useKeptRows('u1'))
    await waitFor(() => expect(result.current.keptRows).toHaveLength(1))
    await act(async () => { await result.current.toggleKept(result.current.keptRows[0]) })
    expect(result.current.keptError).toBe('this needs a signal. try again when you have one.')
    expect(result.current.keptRows[0].on_today).toBe(true)
  })
})
