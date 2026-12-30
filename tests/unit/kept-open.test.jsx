import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react'

const updateScrollItem = vi.fn(() => Promise.resolve({ error: null }))
const deleteJournalEntry = vi.fn(() => Promise.resolve({ error: null }))
vi.mock('../../src/lib/store', () => ({
  loadCustomTags: vi.fn(() => Promise.resolve([{ id: 't1', label: 'quotes' }, { id: 't2', label: 'walks' }])),
  addOwnTag: vi.fn(),
  loadRewriteFor: vi.fn(() => Promise.resolve({ id: 'rw', one_line: 'one quiet hour is enough to start.' })),
  updateScrollItem: (...a) => updateScrollItem(...a),
  deleteJournalEntry: (...a) => deleteJournalEntry(...a),
  signedNoteImageUrl: vi.fn(() => Promise.resolve(null)),
}))

const { default: KeptForToday } = await import('../../src/screens/today/KeptForToday')

afterEach(cleanup)

const LONG = 'i keep saying i need more time. what i think i need is one quiet hour with nothing in it. not a plan, not a list. yesterday i got twenty minutes by accident, on the walk home.'
const ROWS = [
  { id: 'a', kind: 'entry', entry: LONG, on_today: true, created_at: '2026-12-19T07:40:00Z', date_key: '2026-12-19' },
  { id: 'b', kind: 'photo', image_url: 'x.jpg', entry: '', on_today: true, created_at: '2026-12-18T07:40:00Z' },
  { id: 'c', kind: 'link', link_url: 'https://example.test/a', link_title: 'my own line', entry: '', on_today: true, created_at: '2026-12-17T07:40:00Z' },
]

function mount() {
  return render(<KeptForToday rows={ROWS} deck={[]} onToggle={() => {}} scroll userId="u-1" />)
}
// a card's tile on the wall, and the meta line at the opened card's foot
const tileOf = id => document.querySelector(`[data-wall-id="${id}"] button`)
const metaOf = card => card.querySelector('[class*="foot"] > span').textContent

// (phase 37: on a phone every tile opens the full-screen card, drawn into
// <body>; the desktop's in-place card has its own suite at the end)
describe('kept for today: a long entry opens full screen', () => {
  it('is a 3-column tile with a fade and "+ read more", the whole tile the tap target', () => {
    const { container } = mount()
    const cell = container.querySelector('[data-wall-id="a"]')
    expect(cell.hasAttribute('data-long')).toBe(true)
    const tap = cell.querySelector('button')
    expect(tap.textContent).toContain('read more')
    expect(tap.textContent).toContain(LONG)
  })

  it('opens with its whole text, the rewrite line and the today chip, then closes', async () => {
    const { container } = mount()
    const tile = tileOf('a')
    // a dialog of its own: the tile names nothing it expands
    expect(tile.hasAttribute('aria-expanded')).toBe(false)
    expect(tile.hasAttribute('aria-controls')).toBe(false)
    fireEvent.click(tile)
    const card = await screen.findByRole('dialog')
    // into <body>, not inside the wall
    expect(card.parentElement).toBe(document.body)
    expect(container.contains(card)).toBe(false)
    expect(card.getAttribute('aria-modal')).toBe('true')
    expect(card.textContent).toContain(LONG)
    expect(await screen.findByText('one quiet hour is enough to start.')).toBeTruthy()
    expect(within(card).getByRole('button', { name: 'take off today' }).getAttribute('aria-pressed')).toBe('true')
    // the kind alone on top (40b); the date and time at the foot
    expect(card.firstElementChild.textContent).toMatch(/^words · \d of \d←→close ✕$/i)
    expect(metaOf(card)).toMatch(/^dec 19 · \d{1,2}:\d\d[AP]M/i)
    expect(card.textContent).not.toMatch(/[○△□]|calm|confident|curious|lens|seen as|fold/i)
    fireEvent.click(screen.getByRole('button', { name: 'close ✕' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('the wall does not split or move under an open card', () => {
    const { container } = mount()
    const places = () => [...container.querySelectorAll('[data-wall-id]')].map(el => [el.dataset.wallId, el.style.left, el.style.top, el.closest('[data-wall]').dataset.wall])
    const before = places()
    fireEvent.click(tileOf('c'))
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(places()).toEqual(before)
    expect(container.querySelectorAll('[data-wall]')).toHaveLength(1)
    expect(container.querySelector('[class*="openWrap"]')).toBeNull()
  })

  it('opens the other card when another tile is tapped', async () => {
    mount()
    fireEvent.click(tileOf('a'))
    await screen.findByRole('dialog')
    fireEvent.click(tileOf('c'))
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(screen.getByRole('dialog').dataset.openCard).toBe('c')
  })

  it('shows a link as its title, its site and the arrow, never the whole address (47)', () => {
    mount()
    const link = screen.getByText(/my own line/).parentElement
    expect(link.textContent).toBe('my own lineexample.test↗')
    expect(link.textContent).not.toContain('https://')
  })
})

describe('kept for today: no add square (24a: add is in the bottom bar)', () => {
  it('the wall has no add tile; with edit mode a bloom leads and the edit square follows its row (32a)', () => {
    render(<KeptForToday rows={ROWS} deck={[]} onToggle={() => {}} scroll userId="u-1" editMode={false} onEditMode={() => {}} />)
    expect(screen.queryByRole('button', { name: 'add to your scroll' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'add' })).toBeNull()
    const first = document.querySelector('[data-wall="before"] > *')
    expect(first.matches('[data-wall-id]')).toBe(true)
    expect(document.querySelector('[data-wall="before"] > [data-edit-square]').textContent).toBe('edit')
  })

  it('nothing kept: the one line, and no add tile', () => {
    render(<KeptForToday rows={[]} deck={[]} onToggle={() => {}} scroll userId="u-1" />)
    expect(screen.queryByRole('button', { name: 'add to your scroll' })).toBeNull()
    expect(screen.getByText('nothing on today yet.')).toBeTruthy()
    expect(screen.queryByText(/that’s all/)).toBeNull()
  })
})

describe('kept for today: no help text on Today', () => {
  it('Today (32a): one h2, "blooms", that names the section; no count, no anchors progress, no link, no hint', () => {
    const anchors = [{ id: 'z', kind: 'entry', entry: 'an anchor.', is_anchor: true, anchor_read_at: null, created_at: '2026-12-10T07:40:00Z' }]
    for (const desk of [false, true]) {
      const { container } = render(<KeptForToday rows={ROWS} deck={[]} onToggle={() => {}} scroll desk={desk} userId="u-1" headline="blooms" anchors={anchors} editMode={false} onEditMode={() => {}} />)
      const h2 = screen.getByRole('heading', { level: 2, name: 'blooms' })
      expect(h2.textContent).toBe('blooms')
      // 36: the shared section header's small label, not the large headline
      expect(h2.className).not.toMatch(/keptHeadline/)
      expect(h2.className).toMatch(/label/)
      expect(h2.parentElement.hasAttribute('data-section-head')).toBe(true)
      expect(h2.parentElement.children).toHaveLength(1) // nothing beside it
      expect(container.querySelector('section').getAttribute('aria-labelledby')).toBe(h2.id)
      expect(screen.queryByText(/on today ·/)).toBeNull()
      expect(screen.queryByText(/anchors ·/)).toBeNull()
      expect(screen.queryByText(/more by need/)).toBeNull()
      expect(container.querySelector('[data-anchor-count]')).toBeNull()
      expect(within(container.querySelector('section')).queryByRole('link')).toBeNull()
      expect(screen.queryByText(/tap a card/)).toBeNull()
      expect(screen.queryByText(/mark anything in threads/)).toBeNull()
      // the wall follows the header directly, the edit tile still in it
      expect(h2.parentElement.nextElementSibling.querySelector('[data-wall="before"]')).toBeTruthy()
      expect(container.querySelector('[data-wall="before"] [data-edit-square]')).toBeTruthy()
      cleanup()
    }
  })
  it('a need’s page keeps its own header: the title with its count, and its hint', () => {
    const { container } = render(<KeptForToday rows={ROWS} deck={[]} onToggle={() => {}} onlyToday={false} title="kept for rest" hint="everything you’ve tagged rest." userId="u-1" />)
    const h2 = screen.getByRole('heading', { level: 2 })
    expect(h2.textContent).toBe('kept for rest · 3 things')
    expect(h2.className).not.toMatch(/keptHeadline/)
    expect(container.querySelector('section').getAttribute('aria-labelledby')).toBe(h2.id)
    expect(screen.getByText('everything you’ve tagged rest.')).toBeTruthy()
    expect(screen.queryByText('blooms')).toBeNull()
  })
  it('the empty sentence stays', () => {
    render(<KeptForToday rows={[]} deck={[]} onToggle={() => {}} scroll userId="u-1" headline="blooms" />)
    expect(screen.getByText('nothing on today yet.')).toBeTruthy()
  })
})

describe('kept for today: nothing on a card but its content', () => {
  it('prints no date or kind on the tiles', () => {
    const rows = [...ROWS, { id: 'd', kind: 'photo', image_url: 'y.jpg', entry: '', on_today: true, created_at: '2026-12-16T07:40:00Z',
      overlay: { texts: [{ text: 'did it.', style: 'headline', size: 'm', color: 'white', x: 0.1, y: 0.7 }], marks: [] } }]
    const { container } = render(<KeptForToday rows={rows} deck={[{ id: 'n1', text: 'take up space.' }]} onToggle={() => {}} scroll userId="u-1" />)
    const faces = [...container.querySelectorAll('[data-wall]')].map(g => g.textContent).join(' ')
    expect(faces).not.toMatch(/dec \d|note to self|\bentry\b|\bphoto\b|\blink\b/i)
    expect(faces).toContain('my own line')
    // the old notes to self are no longer on the wall (phase 26: anchors)
    expect(faces).not.toContain('take up space.')
    // no today dot on any face: the opened card's chip is the control
    expect(container.querySelectorAll('[aria-label="take off today"]').length).toBe(0)
    expect(container.querySelectorAll('[class*="dotBtn"]').length).toBe(0)
    // every card is one button, which opens it
    for (const cell of container.querySelectorAll('[data-wall-id]')) {
      expect(cell.querySelectorAll('button')).toHaveLength(1)
    }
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

  it('the cards that opened in place are gone; what an opened card still takes from there is kept', async () => {
    const mod = await import('../../src/screens/today/KeptOpen')
    // (26d: notes to self became anchors)
    expect(mod.NoteOpen).toBeUndefined()
    expect(mod.NoteEdit).toBeUndefined()
    // (after phase 50 no wall drew KeptOpen: every tile opens as OpenCard)
    expect(mod.default).toBeUndefined()
    expect(Object.keys(mod).sort()).toEqual(['KeptEdit', 'LineActions'])
    const { readFileSync } = await import('node:fs')
    for (const f of ['screens/today/OpenCard.jsx', 'screens/page/PagePane.jsx', 'screens/today/KeptForToday.jsx']) {
      expect(readFileSync(`${process.cwd()}/src/${f}`, 'utf8'), f).not.toMatch(/<KeptOpen\b|import KeptOpen\b/)
    }
  })
})

describe('any card opens full screen: everything saved on it', () => {
  it('a photo: the whole photo with its own words; no lightbox and no "view photo"', async () => {
    const onImage = vi.fn()
    const rows = [{ ...ROWS[1], entry: 'the long way home.' }]
    render(<KeptForToday rows={rows} deck={[]} onToggle={() => {}} onImage={onImage} scroll userId="u-1" />)
    fireEvent.click(tileOf('b'))
    const card = screen.getByRole('dialog')
    expect(card.firstElementChild.textContent).toMatch(/^photoclose/)
    expect(card.querySelector('figure [class*="photoBox"]')).toBeTruthy()
    expect(card.querySelector('figcaption').textContent).toBe('the long way home.')
    expect(within(card).queryByRole('button', { name: 'view photo' })).toBeNull()
    expect(onImage).not.toHaveBeenCalled()
  })

  it('a link: its title, its site, and "read it", which opens it (47)', () => {
    mount()
    fireEvent.click(tileOf('c'))
    const card = screen.getByRole('dialog')
    expect(card.textContent).toContain('my own line')
    expect(card.textContent).not.toContain('https://')
    const opened = vi.spyOn(window, 'open').mockImplementation(() => null)
    fireEvent.click(within(card).getByRole('button', { name: 'read it, example.test' }))
    expect(opened).toHaveBeenCalledWith('https://example.test/a', '_blank', 'noopener,noreferrer')
    opened.mockRestore()
  })

  it('words and a quote: the whole text on its own background, with the person’s marks', () => {
    const rows = [
      { id: 'w', kind: 'entry', entry: 'slower is not behind.', tile_bg: 'green', marks: [{ s: 0, e: 6, k: 'box', t: 'slower' }], on_today: true, created_at: '2026-12-19T07:40:00Z' },
      { id: 'q', kind: 'quote', entry: 'begin anywhere.', link_title: 'john cage', on_today: true, created_at: '2026-12-18T07:40:00Z' },
    ]
    render(<KeptForToday rows={rows} deck={[]} onToggle={() => {}} scroll userId="u-1" />)
    fireEvent.click(tileOf('w'))
    let card = screen.getByRole('dialog')
    expect(card.className).toMatch(/dark/)
    expect(card.style.background).not.toBe('')
    expect(card.querySelector('[data-mark="box"]').textContent).toBe('slower')
    fireEvent.click(screen.getByRole('button', { name: 'close ✕' }))
    fireEvent.click(tileOf('q'))
    card = screen.getByRole('dialog')
    expect(card.firstElementChild.textContent).toMatch(/^quote · \d of \d←→close/)
    expect(card.textContent).toContain('“begin anywhere.”')
    expect(card.textContent).toContain('john cage')
  })

  it('takes a card off today from its "on today" chip', () => {
    const onToggle = vi.fn()
    render(<KeptForToday rows={ROWS} deck={[]} onToggle={onToggle} scroll userId="u-1" />)
    fireEvent.click(tileOf('a'))
    fireEvent.click(screen.getByRole('button', { name: 'take off today' }))
    expect(onToggle).toHaveBeenCalledWith(ROWS[0])
  })
})

describe('edit, on the opened card', () => {
  const open = () => {
    mount()
    fireEvent.click(tileOf('a'))
    const region = screen.getByRole('dialog')
    fireEvent.click(within(region).getByRole('button', { name: 'edit' }))
    return region
  }

  it('turns the text into a field and saves it, announcing the new row', async () => {
    updateScrollItem.mockClear()
    const heard = vi.fn()
    window.addEventListener('maslow:entry-updated', heard)
    const region = open()
    const box = within(region).getByRole('textbox', { name: 'your words' })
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

  it('cancel and Escape leave it as it was; a second Escape closes', () => {
    updateScrollItem.mockClear()
    let region = open()
    fireEvent.change(within(region).getByRole('textbox', { name: 'your words' }), { target: { value: 'changed' } })
    fireEvent.click(within(region).getByRole('button', { name: 'cancel' }))
    expect(within(region).queryByRole('textbox')).toBeNull()
    expect(region.textContent).toContain(LONG)
    fireEvent.click(within(region).getByRole('button', { name: 'edit' }))
    fireEvent.keyDown(within(region).getByRole('textbox', { name: 'your words' }), { key: 'Escape' })
    expect(within(region).queryByRole('textbox')).toBeNull()
    expect(screen.getByRole('dialog')).toBeTruthy()
    fireEvent.keyDown(within(region).getByRole('button', { name: 'edit' }), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(updateScrollItem).not.toHaveBeenCalled()
  })

  it('has on today and a need, no "seen as" or inspo, and delete asks twice', async () => {
    deleteJournalEntry.mockClear()
    const region = open()
    expect(within(region).queryByRole('group', { name: 'seen as' })).toBeNull()
    expect(within(region).queryByText(/seen as|no lens|inspo|where should it show/)).toBeNull()
    const today = within(region).getByRole('group', { name: 'today' })
    expect(within(today).getByRole('button', { name: 'on today' }).getAttribute('aria-pressed')).toBe('true')
    const need = within(region).getByRole('group', { name: 'need' })
    expect(within(need).getByRole('button', { name: 'no need' }).getAttribute('aria-pressed')).toBe('true')
    const del = within(region).getByRole('button', { name: 'delete' })
    fireEvent.click(del)
    expect(deleteJournalEntry).not.toHaveBeenCalled()
    fireEvent.click(within(region).getByRole('button', { name: 'delete for good?' }))
    await waitFor(() => expect(deleteJournalEntry).toHaveBeenCalledWith('a', undefined, undefined))
  })
})

describe('edit: on today and a need, independent (22)', () => {
  const editA = () => {
    render(<KeptForToday rows={ROWS} deck={[]} onToggle={() => {}} scroll userId="u-1" canvas={{ rest: 'nourishment', play: 'appreciation' }} />)
    fireEvent.click(tileOf('a'))
    const region = screen.getByRole('dialog')
    fireEvent.click(within(region).getByRole('button', { name: 'edit' }))
    return region
  }
  it('a need added keeps it on today: one save writes only the need', async () => {
    updateScrollItem.mockClear()
    const region = editA()
    fireEvent.click(within(within(region).getByRole('group', { name: 'need' })).getByRole('button', { name: 'play' }))
    expect(within(region).getByRole('button', { name: 'save' }).disabled).toBe(false)
    fireEvent.click(within(region).getByRole('button', { name: 'save' }))
    await waitFor(() => expect(updateScrollItem).toHaveBeenCalledWith('a', { needId: 'play' }))
  })
  it('both changed at once are both saved', async () => {
    updateScrollItem.mockClear()
    const region = editA()
    fireEvent.click(within(within(region).getByRole('group', { name: 'today' })).getByRole('button', { name: 'on today' }))
    fireEvent.click(within(within(region).getByRole('group', { name: 'need' })).getByRole('button', { name: 'rest' }))
    fireEvent.click(within(region).getByRole('button', { name: 'save' }))
    await waitFor(() => expect(updateScrollItem).toHaveBeenCalledWith('a', { onToday: false, needId: 'rest' }))
  })
})

describe('edit: your own tag (23)', () => {
  const editTagged = custom => {
    const rows = [{ ...ROWS[0], custom }]
    render(<KeptForToday rows={rows} deck={[]} onToggle={() => {}} scroll userId="u-1" canvas={{ rest: 'nourishment' }} />)
    fireEvent.click(tileOf('a'))
    const region = screen.getByRole('dialog')
    fireEvent.click(within(region).getByRole('button', { name: 'edit' }))
    return region
  }
  it('“no tag” clears it: one save writes custom null and nothing else', async () => {
    updateScrollItem.mockClear()
    const region = editTagged('quotes')
    const group = within(region).getByRole('group', { name: 'your tag' })
    await within(group).findByRole('button', { name: 'walks' })
    expect(within(group).getByRole('button', { name: 'quotes' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(within(group).getByRole('button', { name: 'no tag' }))
    fireEvent.click(within(region).getByRole('button', { name: 'save' }))
    await waitFor(() => expect(updateScrollItem).toHaveBeenCalledWith('a', { custom: null }))
  })
  it('one of their tags chosen is written as its label', async () => {
    updateScrollItem.mockClear()
    const region = editTagged(undefined)
    const group = within(region).getByRole('group', { name: 'your tag' })
    expect(within(group).getByRole('button', { name: 'no tag' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(await within(group).findByRole('button', { name: 'walks' }))
    fireEvent.click(within(region).getByRole('button', { name: 'save' }))
    await waitFor(() => expect(updateScrollItem).toHaveBeenCalledWith('a', { custom: 'walks' }))
  })
})

describe('an opened bloom with a need (22)', () => {
  const rows = [{ id: 'n', kind: 'entry', entry: 'start before you feel ready.', on_today: true, need_id: 'movement', created_at: '2026-12-14T09:00:00Z', date_key: '2026-12-14' }]
  it('names its need beside the date and time; the today chip toggles only on today', () => {
    const onToggle = vi.fn()
    render(<KeptForToday rows={rows} deck={[]} onlyToday={false} bare scroll userId="u-1" onToggle={onToggle} />)
    fireEvent.click(tileOf('n'))
    const region = screen.getByRole('dialog')
    expect(metaOf(region)).toMatch(/^dec 14 · \d{1,2}:\d\d[AP]M · movement/i)
    expect(region.textContent).not.toMatch(/inspo/)
    const group = within(region).getByRole('group', { name: 'today' })
    fireEvent.click(within(group).getByRole('button', { name: 'take off today' }))
    expect(onToggle).toHaveBeenLastCalledWith(rows[0])
    expect(within(region).getByRole('button', { name: 'edit' })).toBeTruthy()
  })
  it('names your own tag after the need (23)', () => {
    render(<KeptForToday rows={[{ ...rows[0], need_id: 'reflection', custom: 'quotes' }]} deck={[]} onlyToday={false} bare scroll userId="u-1" onToggle={() => {}} />)
    fireEvent.click(tileOf('n'))
    const region = screen.getByRole('dialog')
    expect(metaOf(region)).toMatch(/^dec 14 · \d{1,2}:\d\d[AP]M · reflection · quotes/i)
  })
  it('a plain written line has no today chip', () => {
    const line = [{ ...rows[0], id: 'p', kind: null }]
    render(<KeptForToday rows={line} deck={[]} onlyToday={false} bare scroll userId="u-1" onToggle={() => {}} />)
    fireEvent.click(tileOf('p'))
    const region = screen.getByRole('dialog')
    expect(within(region).queryByRole('group', { name: 'today' })).toBeNull()
    expect(metaOf(region)).toMatch(/movement/)
  })
})

// Phase 50: no wall opens a bloom in place any more (that was a desktop
// wall's, and since phase 49 a desktop draws the phone app as its sidebar).
// Whatever the wall is passed, the card is the full-screen one, and the wall
// never splits round it.
describe('no wall opens a bloom in place', () => {
  it('the tile opens the card over the wall, which stays whole', async () => {
    const { container } = render(<KeptForToday rows={ROWS} deck={[]} onToggle={() => {}} scroll desk userId="u-1" />)
    expect(document.querySelector('[aria-controls]')).toBeNull()
    fireEvent.click(document.querySelector('[data-wall-id="c"] button'))
    expect(screen.queryByRole('region', { name: 'the link' })).toBeNull()
    const card = screen.getByRole('dialog')
    expect(container.contains(card)).toBe(false)
    expect(within(card).getByRole('button', { name: 'read it, example.test' })).toBeTruthy()
    expect(container.querySelectorAll('[data-wall]').length).toBe(1)
    fireEvent.click(within(card).getByRole('button', { name: 'close ✕' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    const { readFileSync } = await import('node:fs')
    expect(readFileSync(`${process.cwd()}/src/screens/today/KeptForToday.jsx`, 'utf8')).not.toMatch(/openWrapDesk|<KeptOpen|const split/)
  })
})
