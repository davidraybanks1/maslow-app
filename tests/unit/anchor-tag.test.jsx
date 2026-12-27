import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor, within, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const addLine = vi.fn(() => Promise.resolve({ data: { id: 'new-line' }, error: null }))
const setJournalAnchor = vi.fn(() => Promise.resolve({ error: null }))
const updateJournalEntryTags = vi.fn(() => Promise.resolve({ error: null }))
const updateScrollItem = vi.fn(() => Promise.resolve({ error: null }))
let dayRows = []
vi.mock('../../src/lib/store', () => ({
  addLine: (...a) => addLine(...a),
  todayKey: () => '2026-12-22',
  loadCustomTags: vi.fn(() => Promise.resolve([])),
  addOwnTag: vi.fn(),
  setJournalAnchor: (...a) => setJournalAnchor(...a),
  setJournalOnToday: vi.fn(() => Promise.resolve({ error: null })),
  updateJournalEntryTags: (...a) => updateJournalEntryTags(...a),
  updateScrollItem: (...a) => updateScrollItem(...a),
  deleteJournalEntry: vi.fn(() => Promise.resolve({ error: null })),
  loadDayLines: vi.fn(() => Promise.resolve(dayRows)),
  signedSoundUrl: vi.fn(() => Promise.resolve(null)),
  cachedSoundUrl: vi.fn(() => null),
}))
vi.mock('../../src/lib/slots', async orig => ({ ...(await orig()), currentSlot: () => 'midday' }))

const { default: CaptureTags } = await import('../../src/screens/write/CaptureTags')
const { default: LineWrite } = await import('../../src/screens/write/LineWrite')
const { default: RetagSheet } = await import('../../src/screens/threads/RetagSheet')
const { useScrollEdit, ScrollEditForm } = await import('../../src/screens/scroll/ScrollEditForm')
const { default: DayLines } = await import('../../src/screens/today/DayLines')
const { capturePayload, emptyDraft } = await import('../../src/lib/capture')

afterEach(() => { cleanup(); vi.clearAllMocks(); localStorage.clear(); dayRows = [] })

const chipNames = c => within(c).getAllByRole('button').map(b => b.textContent)

describe('the anchors tag', () => {
  it('is not in the tag row unless asked for: nothing else changed', () => {
    const { container } = render(<CaptureTags onToday needId={null} set={() => {}} />)
    expect(chipNames(container)).toEqual(['on today', '+ need', '+ your tag'])
    expect(screen.queryByText(/each time you open/)).toBeNull()
  })

  it('comes first in a capture’s tags, with its line, and saves on the bloom', () => {
    let draft = { ...emptyDraft(), text: 'take up space.' }
    const set = p => { draft = { ...draft, ...p } }
    const { container, rerender } = render(<CaptureTags onToday={false} needId={null} set={set} withAnchor anchor={draft.anchor} anchorNote="shows on today each time you open the app" />)
    expect(chipNames(container)[0]).toBe('anchors')
    // 40a: the note shows only while the anchors chip is on
    expect(screen.queryByText('shows on today each time you open the app')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'anchors' }))
    rerender(<CaptureTags onToday={false} needId={null} set={set} withAnchor anchor={draft.anchor} anchorNote="shows on today each time you open the app" />)
    expect(screen.getByRole('button', { name: 'anchors' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('shows on today each time you open the app')).toBeTruthy()
    // "on today" on a bloom has no note of its own, on or off
    rerender(<CaptureTags onToday needId={null} set={set} withAnchor anchor={false} anchorNote="shows on today each time you open the app" />)
    expect(container.querySelector('[data-note]')).toBeNull()
    expect(capturePayload(draft).anchor).toBe(true)
  })

  it('shows and saves on the write screen', async () => {
    render(<MemoryRouter initialEntries={['/today', '/line']} initialIndex={1}><LineWrite state={{ userId: 'u1', canvas: {}, moods: [] }} logMood={() => Promise.resolve({})} /></MemoryRouter>)
    // 33b: each note shows only while its own chip is on
    const ANCHOR_NOTE = 'shows on today each time you open the app'
    const TODAY_NOTE = 'also shows in your blooms on today, until you take it off'
    expect(screen.queryByText(ANCHOR_NOTE)).toBeNull()
    expect(screen.queryByText(TODAY_NOTE)).toBeNull()
    fireEvent.change(screen.getByLabelText('write a line about your day'), { target: { value: 'keep this one close.' } })
    fireEvent.click(screen.getByRole('button', { name: 'on today' }))
    expect(screen.getByText(TODAY_NOTE)).toBeTruthy()
    expect(screen.queryByText(ANCHOR_NOTE)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'on today' }))
    expect(screen.queryByText(TODAY_NOTE)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'anchors' }))
    expect(screen.getByText(ANCHOR_NOTE)).toBeTruthy()
    expect(screen.queryByText(TODAY_NOTE)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'add' }))
    await waitFor(() => expect(addLine).toHaveBeenCalled())
    expect(addLine.mock.calls[0][2]).toMatchObject({ entry: 'keep this one close.', anchor: true })
  })

  it('the retag sheet has it first as a switch, and saves only the tag', async () => {
    const onClose = vi.fn()
    const row = { id: 'a', kind: 'quote', entry: 'x', anchor: true, anchor_read_at: '2026-12-21T09:00:00Z' }
    render(<RetagSheet row={row} canvas={{}} userId="u1" withAnchor onClose={onClose} />)
    const dialog = screen.getByRole('dialog', { name: 'retag' })
    const sw = within(dialog).getAllByRole('switch')[0]
    expect(sw.textContent).toBe('anchors')
    expect(sw.getAttribute('aria-checked')).toBe('true')
    expect(within(dialog).getByText('shows on today each time you open the app')).toBeTruthy()
    const heard = vi.fn()
    window.addEventListener('maslow:entry-updated', heard)
    fireEvent.click(sw)
    fireEvent.click(within(dialog).getByRole('button', { name: 'save' }))
    await waitFor(() => expect(onClose).toHaveBeenCalledWith(true))
    expect(setJournalAnchor).toHaveBeenCalledWith('u1', 'a', false)
    expect(updateJournalEntryTags).not.toHaveBeenCalled()
    // untagging leaves when it was read alone
    expect(heard.mock.calls[0][0].detail.entry).toMatchObject({ anchor: false, anchor_read_at: '2026-12-21T09:00:00Z' })
    window.removeEventListener('maslow:entry-updated', heard)
  })

  it('the retag sheet without it is as it was', () => {
    render(<RetagSheet row={{ id: 'a', entry: 'x' }} canvas={{}} onClose={() => {}} />)
    expect(screen.queryByRole('switch')).toBeNull()
  })

  it('the open card’s edit form flips it', async () => {
    function Form() {
      const edit = useScrollEdit({ id: 'b', kind: 'photo', image_url: 'x.jpg', entry: '', anchor: false }, { bloom: true, onSaved: () => {}, onDeleted: () => {}, onClose: () => {} })
      return <><ScrollEditForm edit={edit} canvas={{}} withAnchor idPrefix="t" /><button type="button" onClick={edit.save}>go</button></>
    }
    render(<Form />)
    fireEvent.click(within(screen.getByRole('group', { name: 'anchors' })).getByRole('button', { name: 'anchors' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'go' })) })
    expect(updateScrollItem).toHaveBeenCalledWith('b', { anchor: true })
  })

  it('the day line’s open row flips it beside on today', async () => {
    dayRows = [{ id: 'l1', date_key: '2026-12-22', kind: null, entry: 'a line about today', created_at: '2026-12-22T08:00:00', anchor: false }]
    render(<MemoryRouter><DayLines userId="u1" dateKey="2026-12-22" /></MemoryRouter>)
    fireEvent.click(await screen.findByRole('button', { expanded: false }))
    const chip = screen.getByRole('button', { name: 'anchors' })
    expect(chip.previousElementSibling.textContent).toBe('on today')
    await act(async () => { fireEvent.click(chip) })
    expect(setJournalAnchor).toHaveBeenCalledWith('u1', 'l1', true)
    expect(screen.getByRole('button', { name: 'anchors' }).getAttribute('aria-pressed')).toBe('true')
  })
})
