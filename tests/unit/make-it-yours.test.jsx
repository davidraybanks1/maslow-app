import { describe, it, expect, afterEach, vi } from 'vitest'
import { createRef } from 'react'
import { render, screen, cleanup, within, fireEvent, act } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'

vi.mock('../../src/lib/store', () => ({
  loadMandala: vi.fn(() => Promise.resolve({ mandala: { middle: 'an old line', bench: [] }, ready: true })),
  todayKey: () => '2026-12-21',
  deleteAccount: vi.fn(), wipeLocalData: vi.fn(), signOutEverywhere: vi.fn(),
}))
vi.mock('../../src/lib/supabase', () => ({ supabase: { auth: { signOut: vi.fn() } } }))
vi.mock('../../src/lib/native', () => ({ isNative: () => false, checkNotifPermission: vi.fn(() => Promise.resolve('prompt')), requestNotifPermission: vi.fn() }))
vi.mock('../../src/lib/useIsDesktop', () => ({ useIsDesktop: () => false }))
window.matchMedia = window.matchMedia || (q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))

const { default: MakeItYours, mandalaLine } = await import('../../src/screens/MakeItYours')
const { default: ProfileMenu } = await import('../../src/components/ProfileMenu')
const { BLOOM_TABS, bloomTabFor, isBloomPath } = await import('../../src/lib/bloom')
const { BloomTabBar } = await import('../../src/components/bloom/index.jsx')

afterEach(() => { cleanup(); vi.clearAllMocks() })

const P = (need, n) => Array.from({ length: n }, (_, i) => ({ id: `${need}-${i}`, need_id: need, label: `${need} ${i}`, archived_at: null }))
const state = {
  userId: 'u1',
  profile: { name: 'sam' },
  canvas: {
    beauty: 'exploration', play: 'appreciation', community: 'appreciation',
    money: 'nourishment', dwelling: 'nourishment', reflection: 'nourishment',
    nutrition: 'survival', rest: 'survival', movement: 'survival', information: 'survival',
  },
  practicesDB: [...P('beauty', 7), ...P('play', 6), ...P('community', 4), ...P('money', 3), ...P('dwelling', 5), ...P('reflection', 4), ...P('nutrition', 6), ...P('rest', 5), ...P('movement', 1), ...P('information', 2), { id: 'old', need_id: 'rest', label: 'gone', archived_at: '2026-01-01' }],
  checkins: {},
}

function Where() { const l = useLocation(); return <span data-testid="where">{l.pathname}|{l.state?.returnTo || ''}</span> }
function show(menu = { current: { open: vi.fn() } }) {
  render(
    <MemoryRouter initialEntries={['/you']}>
      <Routes>
        <Route path="/you" element={<MakeItYours state={state} profileMenu={<div />} profileMenuRef={menu} />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )
  return menu
}

describe('make it yours (/you, 24b)', () => {
  it('the giant headline, "← today" above it, and the account button', () => {
    show()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/^make it yours/)
    expect(screen.getByRole('link', { name: '← today' }).getAttribute('href')).toBe('/today')
    expect(screen.getByRole('button', { name: 'your account and settings' })).toBeTruthy()
  })

  it('my mandala: nine cells, each a need’s name, mode and number a day', () => {
    show()
    const cells = within(screen.getByRole('list', { name: 'my mandala' })).getAllByRole('listitem')
    expect(cells).toHaveLength(9)
    expect(cells[0].getAttribute('aria-label')).toBe('beauty, exploration, 3 a day')
    expect(cells.map(c => c.getAttribute('aria-label')?.split(', ')[1])).toEqual([
      'exploration', 'joy', 'joy', 'function', 'function', 'function', 'survival', 'survival', 'survival',
    ])
    expect(screen.getByRole('listitem', { name: 'play, joy, 2 a day' })).toBeTruthy()
    expect(screen.getByRole('listitem', { name: 'money, function, 1 a day' })).toBeTruthy()
    expect(screen.getByRole('listitem', { name: 'movement, survival, 1 a day' })).toBeTruthy()
    // a fourth survive need has no place
    expect(screen.queryByRole('listitem', { name: /^information,/ })).toBeNull()
    expect(screen.queryByText(/middle|an old line/)).toBeNull()
  })

  it('the line counts the modes from the needs placed', () => {
    show()
    expect(screen.getByText('nine needs: 1 exploration, 2 joy, 3 function, 3 survival.')).toBeTruthy()
    const g = mode => ({ mode })
    expect(mandalaLine([g('exploration'), g('survival'), g('survival')])).toBe('three needs: 1 exploration, 2 survival.')
    expect(mandalaLine([])).toBe('no needs.')
  })

  it('a need cell opens its need screen', () => {
    show()
    fireEvent.click(screen.getByRole('listitem', { name: 'play, joy, 2 a day' }))
    expect(screen.getByTestId('where').textContent).toBe('/mandala/play|')
  })

  it('the rows: needs, practices and rewrite open their screens, which come back here', () => {
    show()
    const rows = within(screen.getByRole('navigation', { name: 'make it yours' })).getAllByRole('button')
    expect(rows.map(b => b.textContent)).toEqual(['my nine needs9 of 9', 'my practices43', 'rewrite a need→', 'reminders→', 'account→'])
    fireEvent.click(rows[0])
    expect(screen.getByTestId('where').textContent).toBe('/canvas|/you')
    cleanup(); show()
    fireEvent.click(screen.getByRole('button', { name: /^my practices/ }))
    expect(screen.getByTestId('where').textContent).toBe('/practices|/you')
    cleanup(); show()
    fireEvent.click(screen.getByRole('button', { name: /^rewrite a need/ }))
    expect(screen.getByTestId('where').textContent).toBe('/rewrite|/you')
  })

  it('reminders opens the profile menu on its reminders view; account opens the menu', () => {
    const menu = show()
    fireEvent.click(screen.getByRole('button', { name: /^reminders/ }))
    expect(menu.current.open).toHaveBeenLastCalledWith('reminders')
    fireEvent.click(screen.getByRole('button', { name: /^account/ }))
    expect(menu.current.open).toHaveBeenLastCalledWith(undefined)
  })
})

describe('the bar without the mandala (24b)', () => {
  it('add, then today, threads, data (48c); no mandala', () => {
    expect(BLOOM_TABS.map(t => t.key)).toEqual(['today', 'threads', 'data'])
    render(<MemoryRouter initialEntries={['/today']}><BloomTabBar /></MemoryRouter>)
    const bar = screen.getByRole('navigation', { name: 'Primary' })
    expect([...bar.querySelectorAll('a, button')].map(c => c.getAttribute('aria-label') || c.textContent)).toEqual(['add', 'today', 'threads', 'data'])
    expect(within(bar).queryByText('mandala')).toBeNull()
  })

  it('no tab is current on make it yours and the screens it opens', () => {
    for (const p of ['/you', '/mandala', '/mandala/rest', '/canvas', '/practices', '/rewrite']) expect(bloomTabFor(p)).toBeNull()
    render(<MemoryRouter initialEntries={['/you']}><BloomTabBar /></MemoryRouter>)
    expect(document.querySelector('[aria-current="page"]')).toBeNull()
  })

  it('/you gets the bloom frame, as /mandala did', () => {
    expect(isBloomPath('/you')).toBe(true)
    expect(isBloomPath('/mandala/rest')).toBe(true)
  })
})

describe('the profile menu: "make it yours →" (24b)', () => {
  const mount = () => {
    const ref = createRef()
    render(
      <MemoryRouter initialEntries={['/today']}>
        <Routes>
          <Route path="/today" element={<ProfileMenu ref={ref} name="sam" hideTrigger />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    )
    return ref
  }

  it('is the solid row just above the four cells, and goes to /you', async () => {
    vi.useFakeTimers()
    try {
      const ref = mount()
      act(() => ref.current.open())
      const grid = screen.getByRole('group', { name: 'customize' })
      const first = grid.previousElementSibling
      expect(first.tagName).toBe('BUTTON')
      expect(first.textContent).toBe('make it yours→')
      expect(within(grid).getByRole('button', { name: /^needs/ })).toBeTruthy() // the rest stays
      fireEvent.click(first)
      act(() => { vi.runAllTimers() })
      expect(screen.getByTestId('where').textContent).toBe('/you|')
    } finally { vi.useRealTimers() }
  })

  it('open("reminders") opens it on its reminders view', () => {
    const ref = mount()
    act(() => ref.current.open('reminders'))
    expect(screen.getByRole('heading', { name: 'reminders' })).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'customize' })).toBeNull()
  })
})
