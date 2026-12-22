import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react'

const updateScrollItem = vi.fn(() => Promise.resolve({ error: null }))
const deleteJournalEntry = vi.fn(() => Promise.resolve({ error: null }))
const updateNoteDeckCard = vi.fn((id, { text }) => Promise.resolve({ data: { id, text }, error: null }))
vi.mock('../../src/lib/store', () => ({
  loadRewriteFor: vi.fn(() => Promise.resolve({ id: 'rw', one_line: 'one quiet hour is enough to start.' })),
  updateScrollItem: (...a) => updateScrollItem(...a),
  deleteJournalEntry: (...a) => deleteJournalEntry(...a),
  updateNoteDeckCard: (...a) => updateNoteDeckCard(...a),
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

  it('opens the other card when another tile is tapped', async () => {
    mount()
    fireEvent.click(document.querySelector('[aria-controls="kept-open-a"]'))
    await screen.findByRole('region', { name: 'the whole entry' })
    fireEvent.click(screen.getByRole('button', { name: /my own line/ }))
    expect(screen.queryByRole('region', { name: 'the whole entry' })).toBeNull()
    expect(screen.getByRole('region', { name: 'the link' })).toBeTruthy()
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
    expect(screen.getByText('nothing on today yet.')).toBeTruthy()
    expect(screen.queryByText(/that’s all/)).toBeNull()
  })
})

describe('kept for today: no help text on Today', () => {
  it('no hint under the heading, phone or desktop; the count, "more by need" and lenses stay', () => {
    for (const desk of [false, true]) {
      render(<KeptForToday rows={ROWS} deck={[]} onToggle={() => {}} scroll desk={desk} userId="u-1" onAdd={() => {}} more={<a href="/threads?mode=inspo">more by need →</a>} />)
      expect(screen.queryByText(/tap a card/)).toBeNull()
      expect(screen.queryByText(/mark anything in threads/)).toBeNull()
      expect(screen.getByText('inspo · 3 things')).toBeTruthy()
      expect(screen.getByRole('link', { name: 'more by need →' })).toBeTruthy()
      expect(screen.getByRole('group', { name: 'lens' })).toBeTruthy()
      cleanup()
    }
  })
  it('a hint a screen passes in still shows', () => {
    render(<KeptForToday rows={ROWS} deck={[]} onToggle={() => {}} onlyToday={false} title="kept for rest" hint="everything you’ve tagged rest." userId="u-1" />)
    expect(screen.getByText('everything you’ve tagged rest.')).toBeTruthy()
  })
  it('the empty sentence stays', () => {
    render(<KeptForToday rows={[]} deck={[]} onToggle={() => {}} scroll userId="u-1" onAdd={() => {}} more={<a href="/x">more by need →</a>} />)
    expect(screen.getByText('nothing on today yet.')).toBeTruthy()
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
    // no today dot on any face: the opened card's chip is the control
    expect(container.querySelectorAll('[aria-label="take off inspo"]').length).toBe(0)
    expect(container.querySelectorAll('[class*="dotBtn"]').length).toBe(0)
    // every card is a button that opens in place
    for (const cell of container.querySelectorAll('[data-wall-id]')) {
      const tap = cell.querySelector('button[aria-expanded="false"]')
      expect(tap?.getAttribute('aria-controls')).toBe(`kept-open-${cell.dataset.wallId}`)
    }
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

describe('any card opens in place: everything saved on it', () => {
  it('a photo opens in place first, with "view photo" for the full-screen view', async () => {
    const onImage = vi.fn()
    render(<KeptForToday rows={ROWS} deck={[]} onToggle={() => {}} onImage={onImage} scroll userId="u-1" />)
    fireEvent.click(document.querySelector('[aria-controls="kept-open-b"]'))
    expect(onImage).not.toHaveBeenCalled()
    const region = screen.getByRole('region', { name: 'the photo' })
    fireEvent.click(within(region).getByRole('button', { name: 'view photo' }))
    expect(onImage).toHaveBeenCalledWith('x.jpg')
  })

  it('a link shows its address, the person’s line and "open link →"', () => {
    mount()
    fireEvent.click(document.querySelector('[aria-controls="kept-open-c"]'))
    const region = screen.getByRole('region', { name: 'the link' })
    expect(region.textContent).toContain('my own line')
    expect(region.textContent).toContain('https://example.test/a')
    const a = within(region).getByRole('link', { name: 'open link →' })
    expect(a.getAttribute('href')).toBe('https://example.test/a')
    expect(a.getAttribute('rel')).toContain('noopener')
  })

  it('takes a card off inspo from its "on today" chip', () => {
    const onToggle = vi.fn()
    render(<KeptForToday rows={ROWS} deck={[]} onToggle={onToggle} scroll userId="u-1" />)
    fireEvent.click(document.querySelector('[aria-controls="kept-open-a"]'))
    fireEvent.click(screen.getByRole('button', { name: 'take off inspo' }))
    expect(onToggle).toHaveBeenCalledWith(ROWS[0])
  })
})

describe('edit, on the opened card', () => {
  const open = () => {
    mount()
    fireEvent.click(document.querySelector('[aria-controls="kept-open-a"]'))
    const region = screen.getByRole('region', { name: 'the whole entry' })
    fireEvent.click(within(region).getByRole('button', { name: 'edit' }))
    return region
  }

  it('turns the text into a field and saves it, announcing the new row', async () => {
    updateScrollItem.mockClear()
    const heard = vi.fn()
    window.addEventListener('maslow:entry-updated', heard)
    const region = open()
    const box = within(region).getByRole('textbox')
    expect(box.value).toBe(LONG)
    expect(document.activeElement).toBe(box)
    fireEvent.change(box, { target: { value: 'one quiet hour.' } })
    fireEvent.click(within(region).getByRole('button', { name: 'save' }))
    await waitFor(() => expect(updateScrollItem).toHaveBeenCalledWith('a', expect.objectContaining({ text: 'one quiet hour.' })))
    await waitFor(() => expect(heard).toHaveBeenCalled())
    expect(heard.mock.calls[0][0].detail.entry.entry).toBe('one quiet hour.')
    expect(within(region).queryByRole('textbox')).toBeNull()
    window.removeEventListener('maslow:entry-updated', heard)
  })

  it('cancel and Escape leave it as it was; a second Escape folds', () => {
    updateScrollItem.mockClear()
    let region = open()
    fireEvent.change(within(region).getByRole('textbox'), { target: { value: 'changed' } })
    fireEvent.click(within(region).getByRole('button', { name: 'cancel' }))
    expect(within(region).queryByRole('textbox')).toBeNull()
    expect(region.textContent).toContain(LONG)
    fireEvent.click(within(region).getByRole('button', { name: 'edit' }))
    fireEvent.keyDown(within(region).getByRole('textbox'), { key: 'Escape' })
    expect(within(region).queryByRole('textbox')).toBeNull()
    expect(screen.getByRole('region', { name: 'the whole entry' })).toBeTruthy()
    fireEvent.keyDown(within(region).getByRole('button', { name: 'edit' }), { key: 'Escape' })
    expect(screen.queryByRole('region', { name: 'the whole entry' })).toBeNull()
    expect(updateScrollItem).not.toHaveBeenCalled()
  })

  it('has lens, need and inspo, and delete asks twice', async () => {
    deleteJournalEntry.mockClear()
    const region = open()
    expect(within(region).getByRole('group', { name: 'seen as' })).toBeTruthy()
    expect(within(region).getByRole('group', { name: 'need' })).toBeTruthy()
    const inspo = within(region).getByRole('group', { name: 'inspo' })
    expect(within(inspo).getByRole('button', { name: 'on today' }).getAttribute('aria-pressed')).toBe('true')
    expect(within(inspo).getByRole('button', { name: 'off' })).toBeTruthy()
    expect(within(inspo).getByRole('button', { name: 'with a need' })).toBeTruthy()
    const del = within(region).getByRole('button', { name: 'delete' })
    fireEvent.click(del)
    expect(deleteJournalEntry).not.toHaveBeenCalled()
    fireEvent.click(within(region).getByRole('button', { name: 'delete for good?' }))
    await waitFor(() => expect(deleteJournalEntry).toHaveBeenCalledWith('a', undefined, undefined))
  })

  it('a note edits its text alone, and hands the saved note back', async () => {
    const onSaved = vi.fn()
    const { NoteOpen } = await import('../../src/screens/today/KeptOpen')
    render(<NoteOpen card={{ id: 'n', text: 'take up space.' }} field="pink" id="kept-open-n" userId="u-1" onSaved={onSaved} onFold={() => {}} />)
    const region = screen.getByRole('region', { name: 'the whole note' })
    fireEvent.click(within(region).getByRole('button', { name: 'edit' }))
    expect(within(region).queryByRole('group')).toBeNull() // no colour, no marks
    fireEvent.change(within(region).getByRole('textbox'), { target: { value: 'take up more space.' } })
    fireEvent.click(within(region).getByRole('button', { name: 'save' }))
    await waitFor(() => expect(updateNoteDeckCard).toHaveBeenCalledWith('n', expect.objectContaining({ text: 'take up more space.', previousText: 'take up space.', userId: 'u-1' })))
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ id: 'n', text: 'take up more space.' })))
    await waitFor(() => expect(within(region).queryByRole('textbox')).toBeNull())
  })
})

describe('edit: inspo with a need (15d)', () => {
  it('off, on today, or with one of the mandala’s needs, which must be chosen', async () => {
    updateScrollItem.mockClear()
    render(<KeptForToday rows={ROWS} deck={[]} onToggle={() => {}} scroll userId="u-1" canvas={{ rest: 'nourishment', play: 'appreciation' }} />)
    fireEvent.click(document.querySelector('[aria-controls="kept-open-a"]'))
    const region = screen.getByRole('region', { name: 'the whole entry' })
    fireEvent.click(within(region).getByRole('button', { name: 'edit' }))
    const inspo = within(region).getByRole('group', { name: 'inspo' })
    fireEvent.click(within(inspo).getByRole('button', { name: 'with a need' }))
    expect(within(region).getByRole('button', { name: 'save' }).disabled).toBe(true)
    fireEvent.click(within(within(region).getByRole('group', { name: 'inspo with which need' })).getByRole('button', { name: 'play' }))
    expect(within(inspo).getByRole('button', { name: 'with play' })).toBeTruthy()
    fireEvent.click(within(region).getByRole('button', { name: 'save' }))
    await waitFor(() => expect(updateScrollItem).toHaveBeenCalledWith('a', { onToday: false, inspoNeed: 'play' }))
  })
})

describe('threads inspo mode: an opened thing (15e)', () => {
  it('says what it is inspo for, and has put on today, edit and take off inspo', () => {
    const onInspo = vi.fn()
    const rows = [{ id: 'n', entry: 'start before you feel ready.', on_today: false, inspo_need: 'movement', created_at: '2026-12-14T09:00:00Z', date_key: '2026-12-14' }]
    render(<KeptForToday rows={rows} deck={[]} onlyToday={false} bare scroll userId="u-1" onToggle={() => {}} openProps={{ onInspo }} />)
    fireEvent.click(document.querySelector('[aria-controls="kept-open-n"]'))
    const region = screen.getByRole('region', { name: 'the whole entry' })
    expect(region.textContent).toMatch(/inspo for movement/)
    const group = within(region).getByRole('group', { name: 'inspo' })
    fireEvent.click(within(group).getByRole('button', { name: 'put on today' }))
    expect(onInspo).toHaveBeenLastCalledWith(rows[0], { where: 'today' })
    fireEvent.click(within(group).getByRole('button', { name: 'take off inspo' }))
    expect(onInspo).toHaveBeenLastCalledWith(rows[0], { where: null })
    fireEvent.click(within(group).getByRole('button', { name: 'edit' }))
    expect(within(region).getByRole('textbox')).toBeTruthy()
  })
})
