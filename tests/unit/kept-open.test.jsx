import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react'

const updateScrollItem = vi.fn(() => Promise.resolve({ error: null }))
vi.mock('../../src/lib/store', () => ({
  loadRewriteFor: vi.fn(() => Promise.resolve({ id: 'rw', one_line: 'one quiet hour is enough to start.' })),
  updateScrollItem: (...a) => updateScrollItem(...a),
  signedNoteImageUrl: vi.fn(() => Promise.resolve(null)),
}))

const { default: KeptForToday } = await import('../../src/screens/today/KeptForToday')

afterEach(cleanup)

const LONG = 'i keep saying i need more time. what i think i need is one quiet hour with nothing in it. not a plan, not a list.'
const ROWS = [
  { id: 'a', entry: LONG, lens: 'calm', on_today: true, created_at: '2026-12-19T07:40:00Z', date_key: '2026-12-19' },
  { id: 'b', kind: 'photo', image_url: 'x.jpg', entry: '', on_today: true, created_at: '2026-12-18T07:40:00Z' },
  { id: 'c', kind: 'link', link_url: 'https://example.test/a', link_title: 'my own line', entry: '', on_today: true, created_at: '2026-12-17T07:40:00Z' },
]

function mount() {
  return render(<KeptForToday rows={ROWS} deck={[]} onToggle={() => {}} scroll userId="u-1" />)
}

describe('kept for today: a long entry opens in place', () => {
  it('opens with its whole text, the rewrite line and the lens chips, then folds', async () => {
    mount()
    const tile = document.querySelector('[aria-controls="kept-open-a"]')
    expect(tile.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(tile)
    const region = await screen.findByRole('region', { name: 'the whole entry' })
    expect(region.textContent).toContain(LONG)
    expect(await screen.findByText('one quiet hour is enough to start.')).toBeTruthy()
    expect(within(region).getByRole('button', { name: /calm/ }).getAttribute('aria-pressed')).toBe('true')
    const fold = screen.getByRole('button', { name: 'fold ↑' })
    expect(fold.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(fold)
    expect(screen.queryByRole('region', { name: 'the whole entry' })).toBeNull()
  })

  it('closes when another tile is tapped', async () => {
    mount()
    fireEvent.click(document.querySelector('[aria-controls="kept-open-a"]'))
    await screen.findByRole('region', { name: 'the whole entry' })
    fireEvent.click(screen.getByRole('button', { name: /my own line/ }))
    expect(screen.queryByRole('region', { name: 'the whole entry' })).toBeNull()
  })

  it('saves a lens picked in the open entry', async () => {
    mount()
    fireEvent.click(document.querySelector('[aria-controls="kept-open-a"]'))
    const region = await screen.findByRole('region', { name: 'the whole entry' })
    fireEvent.click(within(region).getByRole('button', { name: /curious/ }))
    await waitFor(() => expect(updateScrollItem).toHaveBeenCalledWith('a', { lens: 'curious' }))
  })

  it('shows a link only as its pointer and the person’s own line', () => {
    mount()
    const link = screen.getByText(/my own line/).parentElement
    expect(link.textContent).toContain('↗')
    expect(link.textContent).not.toContain('example.test')
  })
})

describe('kept for today: the add square', () => {
  it('is the first tile, labelled, and opens the sheet with its box', () => {
    const onAdd = vi.fn()
    render(<KeptForToday rows={ROWS} deck={[]} onToggle={() => {}} scroll userId="u-1" onAdd={onAdd} />)
    const buttons = [...document.querySelectorAll('section button')].filter(b => !b.closest('[role=group]'))
    expect(buttons[0].getAttribute('aria-label')).toBe('add to your scroll')
    fireEvent.click(buttons[0])
    expect(onAdd).toHaveBeenCalledTimes(1)
    expect(onAdd.mock.calls[0][0]).toHaveProperty('top')
  })

  it('stays when nothing is kept, with the one line under it', () => {
    render(<KeptForToday rows={[]} deck={[]} onToggle={() => {}} scroll userId="u-1" onAdd={() => {}} />)
    expect(screen.getByRole('button', { name: 'add to your scroll' })).toBeTruthy()
    expect(screen.getByText('nothing kept for today yet.')).toBeTruthy()
    expect(screen.queryByText(/that’s all/)).toBeNull()
  })
})
