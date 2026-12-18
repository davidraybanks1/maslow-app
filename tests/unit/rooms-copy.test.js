import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

// Every kind of run the streak reader can return, and one finding + one observation.
vi.mock('../../src/lib/streaks', () => ({
  buildStreaks: () => [
    { kind: 'practice', name: 'walk', days: 6, isRecord: true, mode: 'function' },
    { kind: 'need', name: 'rest', days: 5, mode: 'function' },
    { kind: 'mode', name: 'function', days: 4 },
    { kind: 'frequency', name: 'good', days: 4 },
    { kind: 'practice', name: 'stretch', days: 9, quiet: true, mode: 'function' },
  ],
}))
vi.mock('../../src/lib/insights', () => ({
  buildInsights: () => [
    { id: 'find-1', kind: 'finding', text: 'on days you walked, 80% of your check-ins were good. on days you didn\'t, 40%.' },
    { id: 'obs-1', kind: 'obs', text: 'on 4 of the 6 days you did something for rest, you checked in good or fine all day.' },
  ],
}))

const { truthPool, tensionPair, FINDING_LABEL } = await import('../../src/lib/shapeFacts')

const TODAY = '2026-12-18'
const STATE = { canvas: { movement: 'function', rest: 'function' }, checkins: {}, moods: [], practicesDB: [] }

describe('the writing rooms: no streak lines', () => {
  const pool = truthPool(STATE, TODAY)
  const texts = pool.map(f => f.text).join('\n')

  it('drops every run line', () => {
    expect(texts).not.toMatch(/-day run|longest yet|days running/)
    expect(pool.some(f => f.label === 'STREAK')).toBe(false)
  })

  it('keeps the quiet line and the rest of the pool, with no empty slots', () => {
    expect(texts).toContain('"stretch" has been quiet for 9 days')
    expect(pool.every(f => f && f.text && f.label)).toBe(true)
    expect(pool.length).toBeGreaterThanOrEqual(3)
    const [a, b] = tensionPair(STATE, TODAY)
    expect(a.text).toBeTruthy(); expect(b.text).toBeTruthy()
  })
})

describe('the writing rooms: the pattern caption', () => {
  const pool = truthPool(STATE, TODAY)

  it('reads as one pattern, not a conclusion, in lowercase', () => {
    expect(FINDING_LABEL).toBe('one pattern in your own check-ins so far. not a verdict.')
    expect(FINDING_LABEL).toBe(FINDING_LABEL.toLowerCase())
    const finding = pool.find(f => f.id === 'find-1')
    expect(finding.label).toBe(FINDING_LABEL)
    expect(finding.plainLabel).toBe(true) // shown as written, not in capitals
    expect(pool.some(f => f.label === 'FINDING')).toBe(false)
  })

  it('leaves the other captions as they were', () => {
    const obs = pool.find(f => f.id === 'obs-1')
    expect(obs.label).toBe('OBSERVATION')
    expect(obs.plainLabel).toBeUndefined()
  })

  it('both places that draw a caption honour plainLabel', () => {
    for (const f of ['src/components/shapes/Rooms.jsx', 'src/components/JournalSpaces.jsx'])
      expect(readFileSync(resolve(process.cwd(), f), 'utf8')).toMatch(/fact\.plainLabel \?/)
  })
})

describe('the delete-account warning', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/ProfileMenu.jsx'), 'utf8')
  const line = src.match(/<p>this permanently deletes[^<]*<\/p>/)?.[0] || ''

  it('names everything that goes and says it cannot be undone', () => {
    for (const w of ['entries', 'photos', 'links', 'rewrites', 'mandala', 'practices', 'check-ins'])
      expect(line, w).toContain(w)
    expect(line).toContain('it cannot be undone.')
  })

  it('keeps the confirm flow: type DELETE, then the one delete button', () => {
    expect(src).toContain('type <strong>DELETE</strong> to confirm.')
    expect(src.match(/delete my account/g)).toHaveLength(1)
  })
})
