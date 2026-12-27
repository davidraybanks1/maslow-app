import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor, act, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'

// Phase 33b: "your day" is today's lines only and starts fresh each morning;
// a line tagged "on today" is a tile on Today's wall until the tag comes off.

let wallRows = [] // what the wall's load returns (on_today rows, any date)
let dayRowsByDate = {}
let anchorRows = []
const setJournalOnToday = vi.fn(() => Promise.resolve({ error: null }))
const setJournalAnchor = vi.fn(() => Promise.resolve({ error: null }))
const pad = n => String(n).padStart(2, '0')
const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
vi.mock('../../src/lib/store', () => ({
  todayKey: () => keyOf(new Date()),
  loadKeptForToday: vi.fn(() => Promise.resolve(wallRows)),
  loadDayLines: vi.fn((_u, dateKey) => Promise.resolve(dayRowsByDate[dateKey] || [])),
  loadAnchors: vi.fn(() => Promise.resolve(anchorRows)),
  markAnchorRead: vi.fn(() => Promise.resolve({ error: null, changed: true })),
  setJournalOnToday: (...a) => setJournalOnToday(...a),
  setJournalAnchor: (...a) => setJournalAnchor(...a),
  loadCustomTags: vi.fn(() => Promise.resolve([])),
  addOwnTag: vi.fn(),
  loadRewriteFor: vi.fn(() => Promise.resolve(null)),
  updateScrollItem: vi.fn(() => Promise.resolve({ error: null })),
  deleteJournalEntry: vi.fn(() => Promise.resolve({ error: null })),
  signedNoteImageUrl: vi.fn(() => Promise.resolve(null)),
  signedSoundUrl: vi.fn(() => Promise.resolve(null)),
  cachedSoundUrl: vi.fn(() => null),
}))
vi.mock('../../src/lib/native', () => ({ hapticTick: () => {} }))

const { keptForToday, isLine } = await import('../../src/lib/todayBloom')
const { isBloom, MODES } = await import('../../src/lib/threads')
const { default: KeptForToday } = await import('../../src/screens/today/KeptForToday')
const { default: DayLines } = await import('../../src/screens/today/DayLines')
const { useKeptRows } = await import('../../src/screens/today/useKeptRows')
const { useTodayClock } = await import('../../src/screens/today/useTodayClock')
const { useAnchors } = await import('../../src/screens/today/useAnchors')

const TODAY = keyOf(new Date())
const YESTERDAY = keyOf(new Date(Date.now() - 86400000))
const line = (id, over = {}) => ({ id, kind: null, date_key: TODAY, entry: `line ${id} has more words than five`, created_at: `${TODAY}T08:02:00`, on_today: false, anchor: false, ...over })
const bloom = (id, over = {}) => ({ id, kind: 'entry', entry: `bloom ${id}`, on_today: true, created_at: '2026-12-10T08:00:00Z', ...over })

beforeEach(() => { wallRows = []; dayRowsByDate = {}; anchorRows = []; setJournalOnToday.mockClear(); setJournalAnchor.mockClear() })
afterEach(() => { cleanup(); vi.useRealTimers() })

const onWall = () => [...document.querySelectorAll('[data-wall-id]')].map(el => el.dataset.wallId).sort()
const inDay = () => [...document.querySelectorAll('li[data-line-id]')].map(el => el.dataset.lineId)
const wallTile = id => document.querySelector(`[data-wall-id="${id}"]`)

// Today's wall and "your day", wired as Today wires them
function Where() { const l = useLocation(); return <span data-testid="where">{l.pathname}|{l.state?.continues?.id || ''}</span> }
function Page({ withEdit = false, edit = false }) {
  const { today } = useTodayClock()
  const { keptRows, keptError, toggleKept } = useKeptRows('u1')
  const a = useAnchors({ userId: 'u1', today, state: { canvas: {}, practicesDB: [] }, checked: [], checkIn: () => {} })
  return (
    <>
      <span data-testid="day">{today}</span>
      <KeptForToday rows={keptRows} onToggle={toggleKept} error={keptError} scroll userId="u1" canvas={{}} headline="blooms" lines anchors={a.picked} anchorsRead={a.visitRead} onOpenAnchor={a.open} {...(withEdit ? { editMode: edit, onEditMode: () => {} } : {})} />
      <DayLines userId="u1" dateKey={today} />
    </>
  )
}
const mount = props => render(
  <MemoryRouter initialEntries={['/today']}>
    <Routes>
      <Route path="/today" element={<Page {...props} />} />
      <Route path="*" element={<Where />} />
    </Routes>
  </MemoryRouter>,
)
const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve() })

describe('keptForToday: which rows are on Today’s wall', () => {
  const rows = [bloom('b'), line('tagged', { on_today: true, date_key: YESTERDAY }), line('plain'), line('empty', { on_today: true, entry: '  ' })]
  it('with lines: a line tagged on today is there, of any date; an untagged line never', () => {
    expect(keptForToday(rows, null, { lines: true }).map(i => i.id).sort()).toEqual(['b', 'tagged'])
  })
  it('without lines (as before): blooms only', () => {
    expect(keptForToday(rows).map(i => i.id)).toEqual(['b'])
  })
  it('a line is still not a bloom', () => {
    expect(isLine(line('x'))).toBe(true)
    expect(isBloom(line('x', { on_today: true }))).toBe(false)
    expect(isLine(bloom('b'))).toBe(false)
    expect(MODES).toEqual(['full', 'inspo'])
  })
})

describe('a line tagged on today, from another day', () => {
  it('is a tile on the wall, the tile a words entry gets, and is not in your day', async () => {
    wallRows = [bloom('b1'), line('old', { date_key: YESTERDAY, created_at: `${YESTERDAY}T21:00:00`, on_today: true, entry: 'slower is not the same as behind.' })]
    dayRowsByDate[TODAY] = [line('t1')]
    mount()
    await waitFor(() => expect(onWall()).toEqual(['b1', 'old']))
    expect(wallTile('old').textContent).toContain('slower is not the same as behind.')
    expect(wallTile('old').querySelector('[class*="tileEntry"], [class*="tile"]')).toBeTruthy()
    await waitFor(() => expect(inDay()).toEqual(['t1']))
    expect(document.querySelector('#your-day').textContent).not.toMatch(/kept from|slower is not/)
  })

  it('opened: the whole line, and only what a line can do; no edit, in either mode', async () => {
    wallRows = [line('old', { date_key: YESTERDAY, on_today: true, entry: 'slower is not the same as behind.', need_id: 'rest' })]
    for (const props of [{}, { withEdit: true, edit: false }, { withEdit: true, edit: true }]) {
      mount(props)
      await waitFor(() => expect(onWall()).toEqual(['old']))
      fireEvent.click(wallTile('old').querySelector('button'))
      // (phase 37: the full-screen card; its chips and "add to this" at the foot)
      const region = screen.getByRole('dialog')
      expect(region.parentElement).toBe(document.body)
      expect(region.hasAttribute('data-open-line')).toBe(true)
      expect(region.firstElementChild.textContent).toMatch(/^lineclose/)
      expect(region.textContent).toContain('slower is not the same as behind.')
      const names = within(region).getAllByRole('button').map(b => b.getAttribute('aria-label') || b.textContent.trim())
      expect(names.sort()).toEqual(['add to this ↓', 'anchors', 'close ✕', 'take off today'].sort())
      expect(within(region.querySelector('[class*="footTools"]')).getByRole('button', { name: 'add to this ↓' })).toBeTruthy()
      expect(within(region).queryByRole('textbox')).toBeNull()
      expect(within(region).queryByRole('button', { name: 'edit' })).toBeNull()
      expect(within(region).queryByRole('button', { name: /delete/ })).toBeNull()
      cleanup()
    }
  })

  it('a bloom opened beside it keeps its own card (edit, the today chip)', async () => {
    wallRows = [bloom('b1'), line('old', { date_key: YESTERDAY, on_today: true })]
    mount()
    await waitFor(() => expect(onWall()).toEqual(['b1', 'old']))
    fireEvent.click(wallTile('b1').querySelector('button'))
    const region = screen.getByRole('dialog')
    expect(region.hasAttribute('data-open-line')).toBe(false)
    expect(within(region).getByRole('button', { name: 'edit' })).toBeTruthy()
    expect(within(region).queryByRole('button', { name: 'add to this ↓' })).toBeNull()
  })

  it('"take off today" takes it off the wall at once, with one write and no reload', async () => {
    const { loadKeptForToday } = await import('../../src/lib/store')
    loadKeptForToday.mockClear()
    wallRows = [bloom('b1'), line('old', { date_key: YESTERDAY, on_today: true })]
    mount()
    await waitFor(() => expect(onWall()).toEqual(['b1', 'old']))
    fireEvent.click(wallTile('old').querySelector('button'))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'take off today' })) })
    expect(onWall()).toEqual(['b1'])
    expect(setJournalOnToday).toHaveBeenCalledWith('old', false)
    expect(loadKeptForToday).toHaveBeenCalledTimes(1)
  })

  it('the anchors chip writes the tag; "add to this" opens the write screen continuing it', async () => {
    wallRows = [line('old', { date_key: YESTERDAY, on_today: true })]
    mount()
    await waitFor(() => expect(onWall()).toEqual(['old']))
    fireEvent.click(wallTile('old').querySelector('button'))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'anchors' })) })
    expect(setJournalAnchor).toHaveBeenCalledWith('u1', 'old', true)
    expect(screen.getByRole('button', { name: 'anchors' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'add to this ↓' }))
    expect(screen.getByTestId('where').textContent).toBe('/line|old')
  })
})

describe('tagging and untagging a line written today', () => {
  it('tagged in your day: on the wall at once, and still in your day (both places)', async () => {
    dayRowsByDate[TODAY] = [line('t1'), line('t2')]
    mount()
    await waitFor(() => expect(inDay()).toEqual(['t1', 't2']))
    expect(onWall()).toEqual([])
    fireEvent.click(within(document.querySelector('li[data-line-id="t1"]')).getByRole('button', { expanded: false }))
    await act(async () => { fireEvent.click(within(document.querySelector('#your-day')).getByRole('button', { name: 'on today' })) })
    expect(setJournalOnToday).toHaveBeenCalledWith('t1', true)
    expect(onWall()).toEqual(['t1'])
    expect(inDay()).toEqual(['t1', 't2'])
    // and off again from the same row: off the wall, still in your day
    await act(async () => { fireEvent.click(within(document.querySelector('#your-day')).getByRole('button', { name: 'on today' })) })
    expect(onWall()).toEqual([])
    expect(inDay()).toEqual(['t1', 't2'])
  })

  it('added with "on today" on (the write section or the write screen): in both places; added without: your day only', async () => {
    mount()
    await settle()
    act(() => { window.dispatchEvent(new CustomEvent('maslow:entry-added', { detail: { entry: line('n1', { on_today: true }), dateKey: TODAY } })) })
    act(() => { window.dispatchEvent(new CustomEvent('maslow:entry-added', { detail: { entry: line('n2'), dateKey: TODAY } })) })
    expect(onWall()).toEqual(['n1'])
    expect(inDay()).toEqual(['n2', 'n1']) // 35: the one just added is first
  })

  it('a plain untagged line is never on the wall, whatever its day', async () => {
    wallRows = [bloom('b1'), line('stray', { date_key: YESTERDAY, on_today: false })]
    dayRowsByDate[TODAY] = [line('t1')]
    mount()
    await waitFor(() => expect(inDay()).toEqual(['t1']))
    expect(onWall()).toEqual(['b1'])
  })
})

describe('a line that is an anchor and on today', () => {
  it('is on the wall once, as the anchor', async () => {
    const both = line('a1', { date_key: YESTERDAY, on_today: true, anchor: true, anchor_read_at: null, entry: 'keep this one close, every day.' })
    wallRows = [bloom('b1'), both]
    anchorRows = [both]
    mount()
    await waitFor(() => expect(onWall()).toEqual(['a1', 'b1']))
    expect(document.querySelectorAll('[data-wall-id="a1"]')).toHaveLength(1)
    expect(wallTile('a1').querySelector('[data-bloom-mark]')).toBeTruthy()
  })
})

describe('what does not change', () => {
  const rows = [bloom('b1'), line('l1', { on_today: true })]
  it('a need’s page: the rows it is given, as given', () => {
    render(<KeptForToday rows={rows} onToggle={() => {}} onlyToday={false} title="kept for rest" userId="u1" />)
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('kept for rest · 2 things')
  })
  it('threads’ wall (bare): a line opens with the card it always had, not the line’s limited one', () => {
    render(<KeptForToday rows={rows} onToggle={() => {}} onlyToday={false} bare scroll userId="u1" />)
    expect(onWall()).toEqual(['b1', 'l1'])
    fireEvent.click(wallTile('l1').querySelector('button'))
    const card = screen.getByRole('dialog')
    expect(card.hasAttribute('data-open-line')).toBe(false)
    expect(within(card).getByRole('button', { name: 'edit' })).toBeTruthy()
    expect(within(card).queryByRole('button', { name: 'add to this ↓' })).toBeNull()
  })
  it('Today’s wall without the lines rule (as a caller that does not ask for it): blooms only', () => {
    render(<KeptForToday rows={rows} onToggle={() => {}} scroll userId="u1" />)
    expect(onWall()).toEqual(['b1'])
  })
})

describe('a new day (the date rolls over while the app is open or in the background)', () => {
  it('past midnight and visible again: your day is empty, the day’s checks start again, the tagged line stays on the wall', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date(2026, 11, 22, 23, 50, 0))
    const d1 = '2026-12-22', d2 = '2026-12-23'
    const checkins = { [d1]: [{ id: 'c1', need_id: 'rest' }, { id: 'c2', need_id: 'play' }] }
    dayRowsByDate[d1] = [line('y1', { date_key: d1 }), line('y2', { date_key: d1, on_today: true })]
    wallRows = [bloom('b1'), line('y2', { date_key: d1, on_today: true })]
    function Needs() { const { today } = useTodayClock(); return <span data-testid="checks">{(checkins[today] || []).length}</span> }
    render(<MemoryRouter initialEntries={['/today']}><Routes><Route path="/today" element={<><Page /><Needs /></>} /></Routes></MemoryRouter>)
    await settle()
    expect(screen.getByTestId('day').textContent).toBe(d1)
    expect(inDay()).toEqual(['y1', 'y2'])
    expect(screen.getByTestId('checks').textContent).toBe('2')
    expect(onWall()).toEqual(['b1', 'y2'])

    // overnight in the background: no timer ran; then the app is opened
    vi.setSystemTime(new Date(2026, 11, 23, 7, 5, 0))
    expect(screen.getByTestId('day').textContent).toBe(d1)
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(screen.getByTestId('day').textContent).toBe(d2)
    expect(inDay()).toEqual([]) // at once, before the new day's load
    await settle()
    expect(document.querySelector('#your-day')).toBeNull()
    expect(screen.getByTestId('checks').textContent).toBe('0')
    expect(onWall()).toEqual(['b1', 'y2'])
  })

  it('the minute’s check does the same with the app left open', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date(2026, 11, 22, 23, 59, 30))
    dayRowsByDate['2026-12-22'] = [line('y1', { date_key: '2026-12-22' })]
    mount()
    await settle()
    expect(inDay()).toEqual(['y1'])
    await act(async () => { vi.advanceTimersByTime(60_000) })
    expect(screen.getByTestId('day').textContent).toBe('2026-12-23')
    await settle()
    expect(inDay()).toEqual([])
  })
})
