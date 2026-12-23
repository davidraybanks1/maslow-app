import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act, waitFor, cleanup } from '@testing-library/react'

// a fake supabase that notes every update it is asked to make
const updates = [] // [table, values, id]
vi.mock('../../src/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    from: table => ({
      update: values => ({
        eq: (_col, id) => { updates.push([table, values, id]); return Promise.resolve({ error: null }) },
      }),
    }),
  },
}))
vi.mock('@sentry/capacitor', () => ({ captureException: () => {}, addBreadcrumb: () => {}, withScope: () => {}, setUser: () => {} }))

const { useAppState } = await import('../../src/lib/store')
const { groupReminders } = await import('../../src/lib/native')
const { practiceNotifCopy, checklistItemNotifCopy } = await import('../../src/lib/notifCopy')

const P = (id, label, extra = {}) => ({ id, label, need_id: 'movement', kind: 'check', config: null, created_at: '2026-01-01T00:00:00Z', archived_at: null, reminder_on: false, reminder_time: null, reminder_offered_at: null, ...extra })

beforeEach(() => { localStorage.clear(); updates.length = 0 })
afterEach(cleanup)

describe('archived practices go quiet (30a, H3)', () => {
  it('an archived practice with reminder_on still true is not scheduled', () => {
    const groups = groupReminders([
      P('p1', 'walk', { reminder_on: true, reminder_time: '07:30' }),
      P('p2', 'run', { reminder_on: true, reminder_time: '07:40', archived_at: '2026-12-01T00:00:00Z' }),
      P('p3', 'swim', { reminder_on: true, reminder_time: '18:00', archived_at: '2026-12-01T00:00:00Z' }),
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0].practices.map(p => p.label)).toEqual(['walk'])
  })

  it('archiving turns the reminder off, in state and in the row', async () => {
    localStorage.setItem('maslow_state', JSON.stringify({
      _version: 2, onboarded: true, userId: 'u1', canvas: { movement: 'survival' }, customNeeds: [],
      practices: { movement: ['walk'] }, checkins: {}, moods: [],
      practicesDB: [P('p1', 'walk', { reminder_on: true, reminder_time: '07:30' }), P('p2', 'run', { reminder_on: true, reminder_time: '09:00' })],
    }))
    const { result } = renderHook(() => useAppState())
    expect(result.current.state.practicesDB).toHaveLength(2)
    act(() => { result.current.archivePractice('p1') })
    const p1 = result.current.state.practicesDB.find(p => p.id === 'p1')
    expect(p1.archived_at).toBeTruthy()
    expect(p1.reminder_on).toBe(false)
    expect(p1.reminder_time).toBe('07:30') // the time is kept, only the flag goes
    expect(result.current.state.practicesDB.find(p => p.id === 'p2').reminder_on).toBe(true)
    await waitFor(() => expect(updates.some(u => u[0] === 'practices')).toBe(true))
    const row = updates.find(u => u[0] === 'practices')
    expect(row[1]).toEqual({ archived_at: p1.archived_at, reminder_on: false })
    expect(row[2]).toBe('p1')
  })

  it('an archived practice does not hold one of the three places when another is turned on', async () => {
    localStorage.setItem('maslow_state', JSON.stringify({
      _version: 2, onboarded: true, userId: 'u1', canvas: { movement: 'survival' }, customNeeds: [],
      practices: {}, checkins: {}, moods: [],
      practicesDB: [
        P('a', 'one', { reminder_on: true, reminder_time: '07:00' }),
        P('b', 'two', { reminder_on: true, reminder_time: '08:00' }),
        P('c', 'gone', { reminder_on: true, reminder_time: '09:00', archived_at: '2026-12-01T00:00:00Z' }),
        P('d', 'three'),
      ],
    }))
    const { result } = renderHook(() => useAppState())
    await act(async () => { await result.current.setPracticeReminder('d', { on: true, time: '10:00' }) })
    expect(result.current.state.practicesDB.find(p => p.id === 'd').reminder_on).toBe(true)
  })
})

describe('notifications match the reminders screen (30a, H8)', () => {
  it('the title is the practice’s own name in every case', () => {
    expect(practiceNotifCopy({ labels: ['walk'], streak: 5, daysSinceLast: 0 })).toEqual({ title: 'walk', body: 'today too, if you’re up for it.' })
    expect(practiceNotifCopy({ labels: ['walk'], streak: 0, daysSinceLast: 6 })).toEqual({ title: 'walk', body: 'no rush. it’s here when you want it.' })
    expect(practiceNotifCopy({ labels: ['walk'], streak: 1, daysSinceLast: 1 })).toEqual({ title: 'walk', body: 'this is usually about when you do it.' })
    expect(practiceNotifCopy({ labels: ['walk'], streak: 0, daysSinceLast: null })).toEqual({ title: 'walk', body: 'this is usually about when you do it.' })
  })

  it('two or three practices: the joined names, as before', () => {
    expect(practiceNotifCopy({ labels: ['walk', 'read'], streak: 9, daysSinceLast: 0 })).toEqual({ title: 'walk and read', body: 'this is usually about when you do them.' })
    expect(practiceNotifCopy({ labels: ['walk', 'read', 'draw'], streak: 0, daysSinceLast: 9 })).toEqual({ title: 'walk, read and draw', body: 'this is usually about when you do them.' })
  })

  it('the three switches still decide which are sent', () => {
    expect(practiceNotifCopy({ labels: ['walk'], streak: 5, daysSinceLast: 0, types: { streaks: false } })).toBeNull()
    expect(practiceNotifCopy({ labels: ['walk'], streak: 0, daysSinceLast: 5, types: { skips: false } })).toBeNull()
    expect(practiceNotifCopy({ labels: ['walk'], streak: 0, daysSinceLast: 0, types: { plain: false } })).toBeNull()
    expect(practiceNotifCopy({ labels: ['walk', 'read'], streak: 0, daysSinceLast: 0, types: { plain: false } })).toBeNull()
  })

  it('for a plain label, nothing delivered holds a digit, "streak" or "skip"', () => {
    const labelSets = [['walk'], ['walk', 'read'], ['walk', 'read', 'draw']]
    const days = [null, 0, 1, 2, 3, 4, 7, 30, 365]
    let seen = 0
    for (const labels of labelSets) {
      for (const streak of [0, 1, 2, 3, 4, 7, 30, 365]) {
        for (const daysSinceLast of days) {
          const copy = practiceNotifCopy({ labels, streak, daysSinceLast })
          expect(copy).not.toBeNull()
          for (const part of [copy.title, copy.body]) {
            expect(part, `${labels.join('+')} streak ${streak} since ${daysSinceLast}`).not.toMatch(/\d|streak|skip/i)
            seen += 1
          }
          expect(copy.body).toBe(copy.body.toLowerCase())
        }
      }
    }
    expect(seen).toBeGreaterThan(0)
  })

  it('a checklist item’s notification is unchanged', () => {
    expect(checklistItemNotifCopy({ practiceLabel: 'supplements', item: 'vitamin d' })).toEqual({ title: 'supplements', body: 'vitamin d' })
  })
})
