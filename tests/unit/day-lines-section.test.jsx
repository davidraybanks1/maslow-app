import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor, act } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'

let dayRows = []
let keptRows = []
const setJournalOnToday = vi.fn(() => Promise.resolve({ error: null }))
vi.mock('../../src/lib/store', () => ({
  loadDayLines: vi.fn(() => Promise.resolve(dayRows)),
  loadKeptLines: vi.fn(() => Promise.resolve(keptRows)),
  setJournalOnToday: (...a) => setJournalOnToday(...a),
}))

const { default: DayLines } = await import('../../src/screens/today/DayLines')

const TODAY = '2026-12-22'
const LONG = 'walked to the river before work and the light was low and gold on the water'
const line = (id, over = {}) => ({ id, date_key: TODAY, kind: null, entry: `line ${id} has more words than five`, created_at: `${TODAY}T08:02:00`, on_today: false, ...over })

beforeEach(() => { dayRows = []; keptRows = []; setJournalOnToday.mockClear() })
afterEach(cleanup)

function Where() { const l = useLocation(); return <span data-testid="where">{l.pathname}|{l.state?.continues?.id || ''}</span> }
function mount() {
  return render(
    <MemoryRouter initialEntries={['/today']}>
      <Routes>
        <Route path="/today" element={<DayLines userId="u1" dateKey={TODAY} />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )
}
const items = c => [...c.querySelectorAll('li[data-line-id]')]

describe('your day on Today', () => {
  it('renders nothing with no lines and no kept ones', async () => {
    const { container } = mount()
    await act(async () => {})
    expect(container.innerHTML).toBe('')
  })

  it('counts today’s lines and kept ones in the heading, and says only you see them', async () => {
    dayRows = [line('a'), line('b')]
    keptRows = [line('k', { date_key: '2026-12-19', on_today: true })]
    mount()
    expect(await screen.findByRole('heading', { name: 'your day · 3 lines' })).toBeTruthy()
    expect(screen.getByText('only you see these')).toBeTruthy()
  })

  it('says one line, not lines, for one', async () => {
    dayRows = [line('a')]
    mount()
    expect(await screen.findByRole('heading', { name: 'your day · 1 line' })).toBeTruthy()
  })

  it('puts kept rows first, marked with their date and need', async () => {
    dayRows = [line('a', { created_at: `${TODAY}T08:02:00`, mood_feeling: 'calm' }), line('b', { created_at: `${TODAY}T12:40:00` })]
    keptRows = [line('k', { date_key: '2026-12-19', on_today: true, need_id: 'reflection' })]
    const { container } = mount()
    await screen.findByRole('heading')
    const rows = items(container)
    expect(rows.map(r => r.dataset.lineId)).toEqual(['k', 'a', 'b'])
    expect(rows[0].hasAttribute('data-kept')).toBe(true)
    expect(rows[1].hasAttribute('data-kept')).toBe(false)
    expect(rows[0].textContent).toMatch(/kept from dec 19 · reflection/)
    expect(rows[1].textContent).toMatch(/8:02am · calm/)
  })

  it('shows "added to" on a line that continues another', async () => {
    dayRows = [line('a', { created_at: `${TODAY}T12:40:00` }), line('b', { created_at: `${TODAY}T15:10:00`, continues_id: 'a' })]
    const { container } = mount()
    await screen.findByRole('heading')
    expect(items(container)[1].textContent).toMatch(/3:10pm · added to 12:40pm/)
  })

  it('shows only the first words until opened, then the full text', async () => {
    dayRows = [line('a', { entry: LONG })]
    mount()
    await screen.findByRole('heading')
    expect(screen.queryByText(LONG)).toBeNull()
    expect(screen.getByText('walked to the river before…')).toBeTruthy()
    const row = screen.getByRole('button', { expanded: false })
    fireEvent.click(row)
    expect(screen.getByText(LONG)).toBeTruthy()
    expect(row.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: /^fold ↑/ }))
    expect(screen.queryByText(LONG)).toBeNull()
  })

  it('opens one at a time', async () => {
    dayRows = [line('a', { entry: 'first line is here and long' }), line('b', { entry: 'second line is here and long' })]
    mount()
    await screen.findByRole('heading')
    const [ra, rb] = screen.getAllByRole('button', { expanded: false })
    fireEvent.click(ra)
    fireEvent.click(rb)
    expect(screen.queryByText('first line is here and long')).toBeNull()
    expect(screen.getByText('second line is here and long')).toBeTruthy()
  })

  it('shows the line’s tags read only when open', async () => {
    dayRows = [line('a', { need_id: 'rest', custom: 'walks' })]
    mount()
    await screen.findByRole('heading')
    fireEvent.click(screen.getByRole('button', { expanded: false }))
    expect(screen.getByText('walks').tagName).toBe('SPAN')
    expect(screen.getByText('rest').tagName).toBe('SPAN')
  })

  it('the on today toggle writes, and the row says so', async () => {
    dayRows = [line('a')]
    const seen = vi.fn()
    window.addEventListener('maslow:entry-updated', seen)
    mount()
    await screen.findByRole('heading')
    fireEvent.click(screen.getByRole('button', { expanded: false }))
    const chip = screen.getByRole('button', { name: 'on today' })
    expect(chip.getAttribute('aria-pressed')).toBe('false')
    await act(async () => { fireEvent.click(chip) })
    expect(setJournalOnToday).toHaveBeenCalledWith('a', true)
    expect(screen.getByRole('button', { name: 'on today' }).getAttribute('aria-pressed')).toBe('true')
    expect(seen.mock.calls[0][0].detail.entry).toMatchObject({ id: 'a', on_today: true })
    window.removeEventListener('maslow:entry-updated', seen)
  })

  it('puts the toggle back when the write fails', async () => {
    dayRows = [line('a')]
    setJournalOnToday.mockImplementationOnce(() => Promise.resolve({ error: { message: 'no' } }))
    mount()
    await screen.findByRole('heading')
    fireEvent.click(screen.getByRole('button', { expanded: false }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'on today' })) })
    expect(screen.getByRole('button', { name: 'on today' }).getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByRole('alert').textContent).toMatch(/couldn’t change that/)
  })

  it('add to this goes to the write screen with the line in state', async () => {
    dayRows = [line('a')]
    mount()
    await screen.findByRole('heading')
    fireEvent.click(screen.getByRole('button', { expanded: false }))
    fireEvent.click(screen.getByRole('button', { name: 'add to this ↓' }))
    expect(screen.getByTestId('where').textContent).toBe('/line|a')
  })

  it('a line saved now joins the day live, and a bloom does not', async () => {
    const { container } = mount()
    await act(async () => {})
    expect(container.innerHTML).toBe('')
    act(() => { window.dispatchEvent(new CustomEvent('maslow:entry-added', { detail: { entry: { id: 'p', kind: 'photo', date_key: TODAY } } })) })
    expect(container.innerHTML).toBe('')
    act(() => { window.dispatchEvent(new CustomEvent('maslow:entry-added', { detail: { entry: line('n', { entry: 'just now' }), dateKey: TODAY } })) })
    await waitFor(() => expect(screen.getByRole('heading', { name: 'your day · 1 line' })).toBeTruthy())
    expect(screen.getByText('just now')).toBeTruthy()
  })

  it('an updated line is replaced live', async () => {
    dayRows = [line('a', { entry: 'old words' })]
    mount()
    await screen.findByText('old words')
    act(() => { window.dispatchEvent(new CustomEvent('maslow:entry-updated', { detail: { entry: { id: 'a', entry: 'new words' } } })) })
    expect(screen.getByText('new words')).toBeTruthy()
  })
})
