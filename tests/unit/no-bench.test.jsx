import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

// a fake supabase holding one users row, to see what saveMandala writes
let stored = null
const writes = []
vi.mock('../../src/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { mandala: stored }, error: null }) }) }),
      update: row => ({ eq: async () => { writes.push(row); return { error: null } } }),
    }),
  },
}))
vi.mock('@sentry/capacitor', () => ({ captureException: () => {}, addBreadcrumb: () => {}, withScope: () => {} }))

const { saveMandala } = await import('../../src/lib/store')
const { default: CanvasScreen } = await import('../../src/screens/CanvasScreen')

afterEach(() => { cleanup(); writes.length = 0 })

const canvas = {
  beauty: 'exploration', play: 'appreciation', community: 'appreciation',
  money: 'nourishment', dwelling: 'nourishment', reflection: 'nourishment',
  nutrition: 'survival', rest: 'survival', movement: 'survival',
}
function show(c) {
  return render(
    <MemoryRouter>
      <CanvasScreen state={{ canvas: c, customNeeds: [], practicesDB: [] }} updateCanvas={() => {}} addCustomNeed={() => ({ ok: true })} renameCustomNeed={() => ({ ok: true })} deleteCustomNeed={() => {}} />
    </MemoryRouter>
  )
}
const LINE = 'only the first 3 show on today. move one out to choose which.'

describe('change your needs: a mode past its places', () => {
  it('a fourth survive need: "4/3" and the line under survival, nowhere else', () => {
    show({ ...canvas, information: 'survival' })
    const survival = screen.getByRole('group', { name: 'survival' })
    expect(within(survival).getByText('4/3')).toBeTruthy()
    expect(within(survival).getByText(LINE)).toBeTruthy()
    expect(screen.getAllByText(/only the first/)).toHaveLength(1)
    // no new controls: still no "+ add need" in a full mode
    expect(within(survival).queryByRole('button', { name: '+ add need' })).toBeNull()
  })
  it('no line when every mode is within its places', () => {
    show(canvas)
    expect(screen.queryByText(/only the first/)).toBeNull()
  })
})

describe('users.mandala.bench is kept when anything saves', () => {
  it('a save merges into the stored object: the old bench (and middle) stay', async () => {
    stored = { bench: ['information'], middle: 'an old line', history: [] }
    await saveMandala('u1', { other: 1 })
    expect(writes).toEqual([{ mandala: { bench: ['information'], middle: 'an old line', history: [], other: 1 } }])
  })
})
