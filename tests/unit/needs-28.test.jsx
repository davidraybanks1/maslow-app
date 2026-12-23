import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Phase 28a: the needs page in the profile's frame, and the flush sheet.

vi.mock('../../src/lib/native', () => ({ hapticTick: () => {} }))

const { setCustomNeeds, allNeeds } = await import('../../src/lib/constants')
const { default: CanvasScreen } = await import('../../src/screens/CanvasScreen')

afterEach(() => { cleanup(); setCustomNeeds([]) })

// eight of nine places: exploration 1/1, appreciation 1/2, nourishment 3/3, survival 3/3
const CANVAS = {
  beauty: 'exploration', play: 'appreciation',
  money: 'nourishment', dwelling: 'nourishment', reflection: 'nourishment',
  nutrition: 'survival', rest: 'survival', movement: 'survival',
}

function show({ canvas = CANVAS, customNeeds = [], ...fns } = {}) {
  setCustomNeeds(customNeeds)
  const props = {
    updateCanvas: vi.fn(() => Promise.resolve()),
    addCustomNeed: vi.fn(() => ({ ok: true })),
    renameCustomNeed: vi.fn(() => ({ ok: true })),
    deleteCustomNeed: vi.fn(),
    archivePractice: vi.fn(),
    ...fns,
  }
  render(
    <MemoryRouter>
      <CanvasScreen state={{ canvas, customNeeds, practicesDB: [{ id: 'p1', need_id: 'c_garden', archived_at: null }] }} {...props} />
    </MemoryRouter>,
  )
  return props
}
// a mode's block, by its key in code; it is named by its word (38a)
const WORD = { exploration: 'exploration', appreciation: 'joy', nourishment: 'function', survival: 'survival' }
const mode = m => screen.getByRole('group', { name: WORD[m] })
const rows = m => [...mode(m).querySelectorAll('[data-need]')].map(b => b.dataset.need)

describe('the needs page', () => {
  it('has the headline, the places count (from the canvas), the two sections and a block per mode', () => {
    show()
    expect(screen.getByRole('heading', { level: 1, name: 'needs' })).toBeTruthy()
    expect(document.querySelector('[data-places]').textContent).toBe('8 of 9 places filled')
    expect(screen.getByRole('heading', { name: 'add a need' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'edit your modes' })).toBeTruthy()
    // 38a: the four blocks read exploration, joy, function, survival
    expect(screen.getAllByRole('group').map(g => g.querySelector('[class*="modeName"]')?.textContent).filter(Boolean)).toEqual(['exploration', 'joy', 'function', 'survival'])
    expect(within(mode('exploration')).getByText('1/1')).toBeTruthy()
    expect(within(mode('appreciation')).getByText('1/2')).toBeTruthy()
    expect(rows('nourishment').sort()).toEqual(['dwelling', 'money', 'reflection'])
    // room only in appreciation: one "+ add need"
    expect(screen.getAllByRole('button', { name: '+ add need' })).toHaveLength(1)
    expect(within(mode('appreciation')).getByRole('button', { name: '+ add need' })).toBeTruthy()
    // the library and its create chip
    const lib = document.querySelector('[data-drop="library"]')
    expect(lib.getAttribute('aria-label')).toBe('needs not in a mode')
    expect(within(lib).getByRole('button', { name: '+ create your own' })).toBeTruthy()
  })

  it('a need past its mode’s places is not counted twice', () => {
    show({ canvas: { ...CANVAS, information: 'survival' } })
    expect(document.querySelector('[data-places]').textContent).toBe('8 of 9 places filled')
    expect(screen.getByText('only the first 3 show on today. move one out to choose which.')).toBeTruthy()
  })

  it('every need placed: the library says where to drop one', () => {
    const all = Object.fromEntries(allNeeds().map(n => [n.id, 'survival']))
    show({ canvas: all })
    expect(screen.getByText('drop here to remove')).toBeTruthy()
  })
})

describe('the move sheet', () => {
  it('a tap opens it: the need as the headline, the four modes with the code’s hints; a free mode moves it', () => {
    const { updateCanvas } = show()
    fireEvent.click(within(mode('appreciation')).getByRole('button', { name: /play/ }))
    const sheet = screen.getByRole('dialog', { name: 'move play' })
    expect(sheet.textContent).toMatch(/^move/)
    expect(within(sheet).getByRole('heading', { name: 'play' })).toBeTruthy()
    const choices = within(sheet).getAllByRole('button').filter(b => /exploration|joy|function|survival|remove/.test(b.textContent))
    expect(choices.map(b => [b.textContent, b.disabled, b.getAttribute('aria-pressed')])).toEqual([
      ['explorationfull', true, 'false'],
      ['joyhere', false, 'true'],
      ['functionfull', true, 'false'],
      ['survivalfull', true, 'false'],
      ['remove from modes', false, null],
    ])
    fireEvent.click(within(sheet).getByRole('button', { name: 'remove from modes' }))
    expect(updateCanvas).toHaveBeenCalledWith('play', null)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('rest: "not for rest" above nourishment, and "always on" to remove', () => {
    show()
    fireEvent.click(within(mode('survival')).getByRole('button', { name: /rest/ }))
    const sheet = screen.getByRole('dialog', { name: 'move rest' })
    expect(within(sheet).getByRole('button', { name: /^exploration/ }).textContent).toBe('explorationnot for rest')
    expect(within(sheet).getByRole('button', { name: /^joy/ }).textContent).toBe('joynot for rest')
    // 38a: the four words, in order, and none of the old ones
    expect([...sheet.querySelectorAll('[class*="choiceName"]')].slice(0, 4).map(el => el.textContent)).toEqual(['exploration', 'joy', 'function', 'survival'])
    expect(sheet.textContent).not.toMatch(/appreciation|nourishment|passion|survive\b/)
    const remove = within(sheet).getByRole('button', { name: /remove from modes/ })
    expect(remove.disabled).toBe(true)
    expect(remove.textContent).toBe('remove from modesalways on')
  })

  it('cancel closes it, nothing moved', () => {
    const { updateCanvas } = show()
    fireEvent.click(within(mode('appreciation')).getByRole('button', { name: /play/ }))
    fireEvent.click(screen.getByRole('button', { name: 'cancel' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(updateCanvas).not.toHaveBeenCalled()
  })
})

describe('drag still moves a need', () => {
  it('a mouse drag from the library onto a mode with room places it there', () => {
    const { updateCanvas } = show()
    const chip = document.querySelector('[data-drop="library"] [data-need="community"]')
    const target = mode('appreciation')
    const real = document.elementFromPoint
    document.elementFromPoint = () => target
    try {
      fireEvent.pointerDown(chip, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 10, clientY: 10 })
      fireEvent.pointerMove(window, { pointerId: 1, clientX: 40, clientY: 60 })
      expect(document.body.querySelector('[class*="ghost"]').textContent).toBe('community')
      fireEvent.pointerUp(window, { pointerId: 1, clientX: 40, clientY: 60 })
    } finally { document.elementFromPoint = real }
    expect(updateCanvas).toHaveBeenCalledWith('community', 'appreciation')
  })

  it('onto a full mode it bounces back with the code’s words', () => {
    const { updateCanvas } = show()
    const chip = document.querySelector('[data-drop="library"] [data-need="community"]')
    const real = document.elementFromPoint
    document.elementFromPoint = () => mode('survival')
    try {
      fireEvent.pointerDown(chip, { pointerId: 2, pointerType: 'mouse', button: 0, clientX: 10, clientY: 10 })
      fireEvent.pointerMove(window, { pointerId: 2, clientX: 40, clientY: 60 })
      fireEvent.pointerUp(window, { pointerId: 2, clientX: 40, clientY: 60 })
    } finally { document.elementFromPoint = real }
    expect(updateCanvas).not.toHaveBeenCalled()
    expect(screen.getByRole('status').textContent).toBe('survival is full. move one out first.')
  })
})

describe('your own needs', () => {
  const OWN = [{ id: 'c_garden', name: 'garden' }]

  it('rename and delete in the move sheet; delete arms, then archives its practices, with the note', () => {
    const { deleteCustomNeed, archivePractice } = show({ canvas: { ...CANVAS, c_garden: 'appreciation' }, customNeeds: OWN })
    fireEvent.click(within(mode('appreciation')).getByRole('button', { name: /garden/ }))
    const sheet = screen.getByRole('dialog', { name: 'move garden' })
    expect(within(sheet).getByRole('button', { name: 'rename' })).toBeTruthy()
    fireEvent.click(within(sheet).getByRole('button', { name: 'delete' }))
    expect(deleteCustomNeed).not.toHaveBeenCalled()
    expect(sheet.textContent).toContain('its practices are archived. history is kept.')
    fireEvent.click(within(sheet).getByRole('button', { name: 'tap again to delete' }))
    expect(archivePractice).toHaveBeenCalledWith('p1')
    expect(deleteCustomNeed).toHaveBeenCalledWith('c_garden')
  })

  it('rename opens the name sheet filled in, and saves', () => {
    const { renameCustomNeed } = show({ canvas: { ...CANVAS, c_garden: 'appreciation' }, customNeeds: OWN })
    fireEvent.click(within(mode('appreciation')).getByRole('button', { name: /garden/ }))
    fireEvent.click(screen.getByRole('button', { name: 'rename' }))
    const sheet = screen.getByRole('dialog', { name: 'rename need' })
    expect(within(sheet).getByRole('heading', { name: 'rename' })).toBeTruthy()
    const field = within(sheet).getByLabelText('need name')
    expect(field.value).toBe('garden')
    fireEvent.change(field, { target: { value: 'the garden' } })
    fireEvent.click(within(sheet).getByRole('button', { name: 'save' }))
    expect(renameCustomNeed).toHaveBeenCalledWith('c_garden', 'the garden')
  })

  it('create: the field, the error line on a refusal, then create', () => {
    const addCustomNeed = vi.fn()
      .mockReturnValueOnce({ ok: false, reason: 'you already have that one.' })
      .mockReturnValueOnce({ ok: true })
    show({ addCustomNeed })
    fireEvent.click(screen.getByRole('button', { name: '+ create your own' }))
    const sheet = screen.getByRole('dialog', { name: 'create a need' })
    expect(sheet.textContent).toMatch(/^create a need/)
    expect(within(sheet).getByRole('heading', { name: 'create your own' })).toBeTruthy()
    const field = within(sheet).getByLabelText('need name')
    expect(field.getAttribute('placeholder')).toBe('e.g. creativity')
    expect(field.getAttribute('maxlength')).toBe('24')
    fireEvent.change(field, { target: { value: 'play' } })
    fireEvent.click(within(sheet).getByRole('button', { name: 'create' }))
    expect(within(sheet).getByRole('alert').textContent).toBe('you already have that one.')
    fireEvent.click(within(sheet).getByRole('button', { name: 'create' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('status').textContent).toBe('added. drag it into a mode.')
  })

  it('not now closes the name sheet', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: '+ create your own' }))
    fireEvent.click(screen.getByRole('button', { name: 'not now' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('the add sheet', () => {
  it('lists the library, dimming what cannot go there with "not for {mode}"', () => {
    const { updateCanvas } = show({ canvas: { ...CANVAS, rest: undefined, nutrition: 'survival', movement: 'survival', information: 'survival' } })
    fireEvent.click(within(mode('appreciation')).getByRole('button', { name: '+ add need' }))
    const sheet = screen.getByRole('dialog', { name: 'add a need to joy' })
    expect(within(sheet).getByRole('heading', { name: 'add to joy' })).toBeTruthy()
    const rest = within(sheet).getByRole('button', { name: /^rest/ })
    expect(rest.disabled).toBe(true)
    expect(rest.textContent).toBe('restnot for joy')
    fireEvent.click(within(sheet).getByRole('button', { name: 'community' }))
    expect(updateCanvas).toHaveBeenCalledWith('community', 'appreciation')
  })

  it('every need in a mode: the note', () => {
    const all = Object.fromEntries(allNeeds().map(n => [n.id, n.id === 'play' ? 'appreciation' : 'survival']))
    all.beauty = 'exploration'
    // appreciation has room (1/2) and the library is empty
    show({ canvas: all })
    fireEvent.click(within(mode('appreciation')).getByRole('button', { name: '+ add need' }))
    expect(screen.getByRole('dialog', { name: 'add a need to joy' }).textContent).toContain('every need is in a mode.')
  })
})

describe('the flush sheet look', () => {
  it('Sheet takes kicker and close text; its parts name no red', () => {
    const css = readFileSync(join(__dirname, '../../src/components/Sheet.module.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    for (const c of ['.kicker', '.head', '.choice', '.solid', '.plain', '.field', '.swatch']) expect(css).toContain(c)
    expect(css).not.toMatch(/--bloom-signal|#FF3B14|\bred\b/i)
    const page = readFileSync(join(__dirname, '../../src/screens/CanvasScreen.module.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    expect(page).not.toMatch(/--bloom-signal|#FF3B14|\bred\b|--loam-leader/i)
  })
})
