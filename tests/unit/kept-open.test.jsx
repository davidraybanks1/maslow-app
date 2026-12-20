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

const LONG = 'i keep saying i need more time. what i think i need is one quiet hour with nothing in it. not a plan, not a list. yesterday i got twenty minutes by accident, on the walk home.'
const ROWS = [
  { id: 'a', entry: LONG, lens: 'calm', on_today: true, created_at: '2026-12-19T07:40:00Z', date_key: '2026-12-19' },
  { id: 'b', kind: 'photo', image_url: 'x.jpg', entry: '', on_today: true, created_at: '2026-12-18T07:40:00Z' },
  { id: 'c', kind: 'link', link_url: 'https://example.test/a', link_title: 'my own line', entry: '', on_today: true, created_at: '2026-12-17T07:40:00Z' },
]

function mount() {
  return render(<KeptForToday rows={ROWS} deck={[]} onToggle={() => {}} scroll userId="u-1" />)
}

describe('kept for today: a long entry opens in place', () => {
  it('is a 3-column tile with a fade and "+ read more", the whole tile the tap target', () => {
    const { container } = mount()
    const cell = container.querySelector('[data-wall-id="a"]')
    expect(cell.hasAttribute('data-long')).toBe(true)
    const tap = cell.querySelector('[aria-controls="kept-open-a"]')
    expect(tap.textContent).toContain('read more')
    expect(tap.textContent).toContain(LONG)
  })

  it('opens with its whole text, the rewrite line and the lens chips, then folds', async () => {
    mount()
    const tile = document.querySelector('[aria-controls="kept-open-a"]')
    expect(tile.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(tile)
    const region = await screen.findByRole('region', { name: 'the whole entry' })
    expect(region.textContent).toContain(LONG)
    expect(await screen.findByText('one quiet hour is enough to start.')).toBeTruthy()
    expect(within(region).getByRole('button', { name: /calm/ }).getAttribute('aria-pressed')).toBe('true')
    // the date, time and lens at the top: the only place they show
    expect(region.firstElementChild.textContent).toMatch(/^dec 19 · \d{1,2}:\d\d[AP]M · ○ calm/i)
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

describe('kept for today: nothing on a card but its content', () => {
  it('prints no date, lens or kind on the tiles', () => {
    const rows = [...ROWS, { id: 'd', kind: 'photo', image_url: 'y.jpg', entry: '', lens: 'curious', on_today: true, created_at: '2026-12-16T07:40:00Z',
      overlay: { texts: [{ text: 'did it.', style: 'headline', size: 'm', color: 'white', x: 0.1, y: 0.7 }], marks: [] } }]
    const { container } = render(<KeptForToday rows={rows} deck={[{ id: 'n1', text: 'take up space.' }]} onToggle={() => {}} scroll userId="u-1" />)
    const faces = [...container.querySelectorAll('[data-wall]')].map(g => g.textContent).join(' ')
    expect(faces).not.toMatch(/dec \d|calm|curious|note to self|\bentry\b|\bphoto\b|\blink\b/i)
    expect(faces).toContain('my own line')
    expect(faces).toContain('take up space.')
    // the today dots stay
    expect(container.querySelectorAll('[aria-label="take this off today"]').length).toBe(4)
  })

  it('sets a note as type on its field, with its own marks and no label', () => {
    const deck = [
      { id: 'n1', text: 'take up space.' },
      { id: 'n2', text: 'Slower is not the same as behind.', field: 'pink', parts: [{ t: 'Slower', mark: 'underline' }, ' is not the same as behind.'] },
    ]
    const { container } = render(<KeptForToday rows={[]} deck={deck} onToggle={() => {}} scroll userId="u-1" />)
    const tileOf = id => container.querySelector(`[data-wall-id="note-${id}"]`).firstElementChild
    // the picked field wins; otherwise the id picks one, the same each time
    expect(tileOf('n2').className).toMatch(/fieldPink/)
    expect(tileOf('n1').className).toMatch(/field(White|Pink|Blue)/)
    expect(tileOf('n1').className).toBe(render(<KeptForToday rows={[]} deck={deck} onToggle={() => {}} scroll userId="u-1" />).container.querySelector('[data-wall-id="note-n1"]').firstElementChild.className)
    // the person's mark, on their own words
    const mark = tileOf('n2').querySelector('[class*="markUnderline"]')
    expect(mark?.textContent).toBe('Slower')
    expect(tileOf('n2').textContent).toBe('Slower is not the same as behind.')
    expect(container.textContent).not.toMatch(/note to self/i)
  })
})

describe('a long entry tile whose words all fit', () => {
  it('shows them in full, with no fade and no "read more"', async () => {
    const { Tile } = await import('../../src/components/bloom/index.jsx')
    const { container, rerender } = render(<Tile kind="entry" text={'one\ntwo'} fit="long" bare onOpen={() => {}} />)
    expect(container.textContent).toContain('read more')
    rerender(<Tile kind="entry" text={'one\ntwo'} fit="long" bare whole onOpen={() => {}} />)
    expect(container.textContent).not.toContain('read more')
    expect(container.textContent).toContain('one\ntwo')
  })
})

describe('a note whose words don’t all fit its tile', () => {
  it('fades its last lines and keeps its words in the tile’s shape', async () => {
    const { Tile } = await import('../../src/components/bloom/index.jsx')
    const { container } = render(<Tile kind="note" text="Look discomfort in the eyes long enough." bare field="pink" fitType={[18, 26]} cut onOpen={() => {}} />)
    expect(container.querySelector('[class*="tileFade"]')).not.toBeNull()
    expect(container.querySelector('[class*="tileFit"]')).not.toBeNull()
    expect(container.textContent).not.toMatch(/read more|note to self/)
  })

  it('opens in place: its whole text in large type on its field, and fold', async () => {
    const { NoteOpen } = await import('../../src/screens/today/KeptOpen')
    const onFold = vi.fn()
    render(<NoteOpen card={{ id: 'n', text: 'Slower is not the same as behind.', parts: [{ t: 'Slower', mark: 'underline' }, ' is not the same as behind.'] }} field="blue" id="kept-open-n" onFold={onFold} />)
    const region = screen.getByRole('region', { name: 'the whole note' })
    expect(region.className).toMatch(/noteOpenBlue/)
    expect(region.textContent).toMatch(/Slower is not the same as behind\./)
    expect(region.querySelector('[class*="markUnderline"]').textContent).toBe('Slower')
    fireEvent.click(within(region).getByRole('button', { name: /fold/ }))
    expect(onFold).toHaveBeenCalled()
  })

  it('takes its colour and shape from the wall', () => {
    const deck = [{ id: 'n1', text: 'BANKS' }, { id: 'n2', text: 'Take up space.' }]
    const { container } = render(<KeptForToday rows={[]} deck={deck} onToggle={() => {}} scroll onAdd={() => {}} />)
    for (const id of ['note-n1', 'note-n2']) {
      const cell = container.querySelector(`[data-wall-id="${id}"]`)
      expect(['S', 'W', 'T', 'M']).toContain(cell.dataset.shape)
      expect(cell.querySelector('[class*="field"]')).not.toBeNull()
    }
  })
})
