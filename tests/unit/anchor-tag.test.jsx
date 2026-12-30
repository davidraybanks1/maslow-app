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
const { useScrollEdit, ScrollEditForm } = await import('../../src/screens/scroll/ScrollEditForm')
const { default: DayLines } = await import('../../src/screens/today/DayLines')
const { capturePayload, emptyDraft } = await import('../../src/lib/capture')
const { writeLineDraft } = await import('../../src/lib/dayLines')

afterEach(() => { cleanup(); vi.clearAllMocks(); localStorage.clear(); dayRows = [] })

const chipNames = c => within(c).getAllByRole('button').map(b => b.textContent)

describe('the anchors tag', () => {
  it('is not in the tag row unless asked for: nothing else changed', () => {
    const { container } = render(<CaptureTags onToday needId={null} set={() => {}} />)
    expect(chipNames(container)).toEqual(['on today', '+ need', '+ your tag'])
    expect(screen.queryByText(/each time you open/)).toBeNull()
  })

  it('51e: on a capture it is a switch in a row above the tags, and saves on the bloom', () => {
    let draft = { ...emptyDraft(), text: 'take up space.' }
    const set = p => { draft = { ...draft, ...p } }
    const ui = () => <CaptureTags onToday={draft.onToday} needId={null} set={set} withAnchor anchor={draft.anchor} />
    const { container, rerender } = render(ui())
    const sw = () => screen.getByRole('switch', { name: /make it a rose/ })
    // a real switch, off, with both lines, before every tag; no chip of that name
    expect(sw().tagName).toBe('BUTTON')
    expect(sw().getAttribute('aria-checked')).toBe('false')
    expect(sw().textContent).toBe('make it a roseto read again each day')
    expect(sw().querySelector('svg[data-bloom-mark]')).toBeTruthy()
    expect(sw().compareDocumentPosition(screen.getByRole('button', { name: 'add a need' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(chipNames(container)).toEqual(['on today', '+ need', '+ your tag'])
    expect(container.querySelector('[data-note]')).toBeNull()
    fireEvent.click(sw())
    rerender(ui())
    expect(sw().getAttribute('aria-checked')).toBe('true')
    expect(capturePayload(draft).anchor).toBe(true)
    // no note: the row says what it does
    expect(container.querySelector('[data-note]')).toBeNull()
  })

  it('51e: while it is on, "on today" is not shown; its value is kept and comes back when it is off', () => {
    let draft = { ...emptyDraft(), text: 'take up space.', onToday: true }
    const set = p => { draft = { ...draft, ...p } }
    const ui = () => <CaptureTags onToday={draft.onToday} needId={null} set={set} withAnchor anchor={draft.anchor} />
    const { rerender } = render(ui())
    expect(screen.getByRole('button', { name: 'on today' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('switch'))
    rerender(ui())
    expect(screen.queryByRole('button', { name: 'on today' })).toBeNull()
    expect(draft.onToday).toBe(true)
    expect(capturePayload(draft).anchor).toBe(true)
    fireEvent.click(screen.getByRole('switch'))
    rerender(ui())
    expect(draft.anchor).toBe(false)
    expect(screen.getByRole('button', { name: 'on today' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('51e: the write screen has no chip and no switch for it; "on today" keeps its note', async () => {
    render(<MemoryRouter initialEntries={['/today', '/line']} initialIndex={1}><LineWrite state={{ userId: 'u1', canvas: {}, moods: [] }} logMood={() => Promise.resolve({})} /></MemoryRouter>)
    const TODAY_NOTE = 'also shows in your blooms on today, until you take it off'
    expect(screen.queryByRole('switch')).toBeNull()
    expect(screen.queryByRole('button', { name: /rose/ })).toBeNull()
    expect(screen.queryByText(/each time you open/)).toBeNull()
    fireEvent.change(screen.getByLabelText('write a line about your day'), { target: { value: 'keep this one close.' } })
    fireEvent.click(screen.getByRole('button', { name: 'on today' }))
    expect(screen.getByText(TODAY_NOTE)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'add' }))
    await waitFor(() => expect(addLine).toHaveBeenCalled())
    expect(addLine.mock.calls[0][2]).toMatchObject({ entry: 'keep this one close.', anchor: false, onToday: true })
  })

  it('51e: a draft that already has it on keeps it on the write screen, says so under the field, and saves as a rose', async () => {
    writeLineDraft('u1', { text: 'keep this one close.', onToday: false, anchor: true, needId: null, custom: null, at: '2026-12-22T09:00:00Z' })
    render(<MemoryRouter initialEntries={['/today', '/line']} initialIndex={1}><LineWrite state={{ userId: 'u1', canvas: {}, moods: [] }} logMood={() => Promise.resolve({})} /></MemoryRouter>)
    const note = document.querySelector('[data-note="anchor"]')
    expect(note.textContent).toBe('this line is a rose: it shows on today each time you open the app')
    const field = screen.getByLabelText('write a line about your day')
    expect(field.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'add' }))
    await waitFor(() => expect(addLine).toHaveBeenCalled())
    expect(addLine.mock.calls[0][2]).toMatchObject({ entry: 'keep this one close.', anchor: true })
  })

  it('51e: the open card’s edit form has the same switch; on, "on today" is not shown', async () => {
    function Form() {
      const edit = useScrollEdit({ id: 'b', kind: 'photo', image_url: 'x.jpg', entry: '', anchor: false, on_today: true }, { bloom: true, onSaved: () => {}, onDeleted: () => {}, onClose: () => {} })
      return <><ScrollEditForm edit={edit} canvas={{}} withAnchor idPrefix="t" /><button type="button" onClick={edit.save}>go</button></>
    }
    render(<Form />)
    const sw = screen.getByRole('switch', { name: /make it a rose/ })
    expect(sw.getAttribute('aria-checked')).toBe('false')
    expect(screen.queryByRole('group', { name: 'roses' })).toBeNull()
    fireEvent.click(sw)
    expect(sw.getAttribute('aria-checked')).toBe('true')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'go' })) })
    expect(updateScrollItem).toHaveBeenCalledWith('b', { anchor: true })
  })

  it('51e: a line becomes a rose from the line: its chip says "make it a rose", then "a rose"', async () => {
    dayRows = [{ id: 'l1', date_key: '2026-12-22', kind: null, entry: 'a line about today', created_at: '2026-12-22T08:00:00', anchor: false }]
    render(<MemoryRouter><DayLines userId="u1" dateKey="2026-12-22" /></MemoryRouter>)
    fireEvent.click(await screen.findByRole('button', { expanded: false }))
    const chip = screen.getByRole('button', { name: 'make it a rose' })
    expect(chip.getAttribute('aria-pressed')).toBe('false')
    expect(chip.previousElementSibling.textContent).toBe('on today')
    await act(async () => { fireEvent.click(chip) })
    expect(setJournalAnchor).toHaveBeenCalledWith('u1', 'l1', true)
    expect(screen.getByRole('button', { name: 'a rose' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByRole('button', { name: 'make it a rose' })).toBeNull()
  })
})
