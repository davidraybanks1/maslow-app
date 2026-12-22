import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const loadMandala = vi.fn(() => Promise.resolve({ mandala: { middle: 'an old line', middle_at: '2026-10-02T09:00:00Z', history: [{ text: 'older', at: 'x' }], bench: [] }, ready: true }))
vi.mock('../../src/lib/store', () => ({ loadMandala: (...a) => loadMandala(...a), todayKey: () => '2026-12-21' }))
vi.mock('../../src/lib/useIsDesktop', () => ({ useIsDesktop: () => false }))

const { default: MandalaHome } = await import('../../src/screens/mandala/MandalaHome')

afterEach(() => { cleanup(); vi.clearAllMocks() })

const P = (need, n) => Array.from({ length: n }, (_, i) => ({ id: `${need}-${i}`, need_id: need, label: `${need} ${i}`, archived_at: null }))
const state = {
  userId: 'u1',
  canvas: {
    beauty: 'exploration', play: 'appreciation', community: 'appreciation',
    money: 'nourishment', dwelling: 'nourishment', reflection: 'nourishment',
    nutrition: 'survival', rest: 'survival', movement: 'survival', information: 'survival',
  },
  practicesDB: [...P('beauty', 7), ...P('play', 6), ...P('community', 4), ...P('money', 3), ...P('dwelling', 5), ...P('reflection', 4), ...P('nutrition', 6), ...P('rest', 5), ...P('movement', 1), ...P('information', 2)],
  checkins: {},
}

function show() {
  return render(<MemoryRouter><MandalaHome state={state} profileMenu={<div />} profileMenuRef={{ current: null }} /></MemoryRouter>)
}

describe('the mandala tab', () => {
  it('nine cells: each need with its number a day and its practices', async () => {
    show()
    const cells = within(screen.getByRole('list', { name: 'your mandala' })).getAllByRole('listitem')
    expect(cells).toHaveLength(9)
    expect(cells[4].getAttribute('aria-label')).toBe('beauty, passion, 3 a day, 7 practices')
    expect(screen.getByRole('listitem', { name: /^play, joy, 2 a day, 6 practices$/ })).toBeTruthy()
    expect(screen.getByRole('listitem', { name: /^movement, survive, 1 a day, 1 practice$/ })).toBeTruthy()
  })
  it('a fourth survive need is not placed anywhere, and there is no bench', () => {
    show()
    expect(screen.queryByText(/bench/)).toBeNull()
    expect(screen.queryByText('information')).toBeNull()
    expect(screen.queryByRole('button', { name: 'information' })).toBeNull()
    expect(screen.queryByRole('listitem', { name: /^information,/ })).toBeNull()
  })
  it('an old stored bench is ignored: the need set there still has its place', () => {
    loadMandala.mockImplementation(() => Promise.resolve({ mandala: { bench: ['beauty'] }, ready: true }))
    show()
    expect(screen.getByRole('listitem', { name: /^beauty, passion,/ })).toBeTruthy()
  })
  it('no "me" cell, no middle, no history, even when the old fields are stored', async () => {
    show()
    await Promise.resolve()
    expect(screen.queryByText('me')).toBeNull()
    expect(screen.queryByText(/middle/)).toBeNull()
    expect(screen.queryByText('an old line')).toBeNull()
    expect(screen.queryByText(/since/)).toBeNull()
    expect(screen.getByRole('link', { name: 'change your needs →' })).toBeTruthy()
  })
})
