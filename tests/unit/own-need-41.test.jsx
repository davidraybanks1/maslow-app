import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, renderHook, screen, cleanup, fireEvent, within, act, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'

// Phase 41a: a need of the person's own is made and placed in one step.
// Made-up data throughout.

vi.mock('../../src/lib/native', () => ({ hapticTick: () => {}, isNative: () => false, checkNotifPermission: async () => 'prompt', requestNotifPermission: async () => 'prompt', scheduleReminders: async () => {} }))

// a fake supabase for the store: every users update is kept, and can be made to fail
const updates = []
let failWith = null
vi.mock('../../src/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    from: table => ({
      update: payload => ({ eq: () => { updates.push({ table, payload }); return Promise.resolve({ error: failWith }) } }),
    }),
  },
}))
vi.mock('@sentry/capacitor', () => ({ captureException: () => {}, addBreadcrumb: () => {}, withScope: () => {}, setUser: () => {} }))

const { setCustomNeeds, allNeeds, MODE_ORDER } = await import('../../src/lib/constants')
const { default: CanvasScreen } = await import('../../src/screens/CanvasScreen')
const { default: Practices } = await import('../../src/screens/Practices')
const { useAppState } = await import('../../src/lib/store')
const { needsWithPractices, practicePercent } = await import('../../src/lib/todayBloom')
const { placeNeeds } = await import('../../src/lib/mandala')
const { dataContext, dayCount, needGrid, needDetail, buildRange } = await import('../../src/lib/dataBloom')

beforeEach(() => { updates.length = 0; failWith = null; localStorage.clear() })
afterEach(() => { cleanup(); setCustomNeeds([]) })

// eight of nine places: exploration 1/1, joy 1/2, function 3/3, survival 3/3
const ONE_FREE = {
  beauty: 'exploration', play: 'appreciation',
  money: 'nourishment', dwelling: 'nourishment', reflection: 'nourishment',
  nutrition: 'survival', rest: 'survival', movement: 'survival',
}
// room in exploration and in joy
const SEVERAL = { ...ONE_FREE, beauty: undefined }
const NONE_FREE = { ...ONE_FREE, community: 'appreciation' }
const clean = c => Object.fromEntries(Object.entries(c).filter(([, v]) => v))

let where = null
function Where() { where = useLocation(); return null }
function show({ canvas = ONE_FREE, customNeeds = [], ...fns } = {}) {
  setCustomNeeds(customNeeds)
  const props = {
    updateCanvas: vi.fn(() => Promise.resolve()),
    createCustomNeed: vi.fn((name, mode) => ({ ok: true, id: 'c_new00001', name: String(name).trim(), mode, saved: Promise.resolve() })),
    renameCustomNeed: vi.fn(() => ({ ok: true })),
    deleteCustomNeed: vi.fn(),
    archivePractice: vi.fn(),
    ...fns,
  }
  render(
    <MemoryRouter initialEntries={['/canvas']}>
      <Where />
      <CanvasScreen state={{ canvas: clean(canvas), customNeeds, practicesDB: [] }} {...props} />
    </MemoryRouter>,
  )
  return props
}
const WORD = { exploration: 'exploration', appreciation: 'joy', nourishment: 'function', survival: 'survival' }
const mode = m => screen.getByRole('group', { name: WORD[m] })
const sheet = () => screen.getByRole('dialog', { name: 'create a need' })
const radios = () => within(sheet()).getAllByRole('radio')
const chosen = () => radios().filter(r => r.getAttribute('aria-checked') === 'true').map(r => r.dataset.where)
const type = v => fireEvent.change(within(sheet()).getByLabelText('need name'), { target: { value: v } })
const create = () => fireEvent.click(within(sheet()).getByRole('button', { name: 'create' }))
const fromTop = () => fireEvent.click(screen.getByRole('button', { name: '+ create your own' }))
const fromMode = m => {
  fireEvent.click(within(mode(m)).getByRole('button', { name: '+ add need' }))
  fireEvent.click(within(screen.getByRole('dialog', { name: `add a need to ${WORD[m]}` })).getByRole('button', { name: /^\+ create your own/ }))
}

describe('the create sheet', () => {
  it('has the label, the close word, the headline, the name field, and a row per mode then "decide later"', () => {
    show()
    fromTop()
    expect(sheet().textContent).toMatch(/^create a needclose ✕create your own/)
    expect(within(sheet()).getByRole('heading', { name: 'create your own' })).toBeTruthy()
    const field = within(sheet()).getByLabelText('need name')
    expect(field.getAttribute('maxlength')).toBe('24')
    expect(field.getAttribute('placeholder')).toBe('e.g. creativity')
    expect(within(sheet()).getByRole('radiogroup', { name: 'where does it go?' })).toBeTruthy()
    expect(radios().map(r => r.textContent)).toEqual(['explorationfull', 'joy1/2', 'functionfull', 'survivalfull', 'decide later'])
    expect(radios().map(r => r.disabled)).toEqual([true, false, true, true, false])
    // the swatch is the mode's own colour; "decide later" has none
    expect(radios().map(r => !!r.querySelector('[class*="swatch"]'))).toEqual([true, true, true, true, false])
    fireEvent.click(within(sheet()).getByRole('button', { name: 'close ✕' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('from a mode: "+ create your own" is the first row of "add to {mode}", and that mode is chosen', () => {
    show({ canvas: SEVERAL })
    fireEvent.click(within(mode('appreciation')).getByRole('button', { name: '+ add need' }))
    const add = screen.getByRole('dialog', { name: 'add a need to joy' })
    const rows = within(add).getAllByRole('button').filter(b => /choice/.test(b.className))
    expect(rows[0].textContent).toBe('+ create your own→')
    fireEvent.click(rows[0])
    expect(screen.queryByRole('dialog', { name: 'add a need to joy' })).toBeNull()
    expect(chosen()).toEqual(['appreciation'])
  })

  it('from a mode with every need already placed: the row is still there, the note under it', () => {
    const all = Object.fromEntries(allNeeds().map(n => [n.id, n.id === 'play' ? 'appreciation' : 'survival']))
    all.beauty = 'exploration'
    show({ canvas: all })
    fireEvent.click(within(mode('appreciation')).getByRole('button', { name: '+ add need' }))
    const add = screen.getByRole('dialog', { name: 'add a need to joy' })
    expect(add.textContent).toMatch(/\+ create your own→every need is in a mode\./)
    fireEvent.click(within(add).getByRole('button', { name: /^\+ create your own/ }))
    expect(chosen()).toEqual(['appreciation'])
  })

  it('from the top: the one mode with room is chosen', () => {
    show({ canvas: ONE_FREE })
    fromTop()
    expect(chosen()).toEqual(['appreciation'])
  })
  it('from the top, several with room: nothing is chosen, and "create" asks for a choice first', () => {
    const { createCustomNeed } = show({ canvas: SEVERAL })
    fromTop()
    expect(chosen()).toEqual([])
    type('creativity')
    create()
    expect(createCustomNeed).not.toHaveBeenCalled()
    expect(within(sheet()).getByRole('alert').textContent).toBe('choose where it goes.')
    fireEvent.click(within(sheet()).getByRole('radio', { name: /^exploration/ }))
    expect(within(sheet()).getByRole('alert').textContent).toBe('')
    create()
    expect(createCustomNeed).toHaveBeenCalledWith('creativity', 'exploration')
  })
  it('from the top, no mode with room: "decide later" is chosen', () => {
    show({ canvas: NONE_FREE })
    fromTop()
    expect(chosen()).toEqual(['later'])
    expect(radios().filter(r => !r.disabled).map(r => r.dataset.where)).toEqual(['later'])
  })

  it('the rows are a radio group: one Tab stop, and the arrow keys move the choice past a full mode', () => {
    show({ canvas: SEVERAL })
    fromTop()
    // nothing chosen: the first open row takes the Tab key
    expect(radios().map(r => r.tabIndex)).toEqual([0, -1, -1, -1, -1])
    const group = within(sheet()).getByRole('radiogroup')
    fireEvent.keyDown(group, { key: 'ArrowDown' })
    expect(chosen()).toEqual(['exploration'])
    fireEvent.keyDown(group, { key: 'ArrowDown' })
    expect(chosen()).toEqual(['appreciation'])
    expect(document.activeElement.dataset.where).toBe('appreciation')
    fireEvent.keyDown(group, { key: 'ArrowDown' }) // function and survival are full
    expect(chosen()).toEqual(['later'])
    fireEvent.keyDown(group, { key: 'ArrowDown' })
    expect(chosen()).toEqual(['exploration'])
    fireEvent.keyDown(group, { key: 'ArrowUp' })
    expect(chosen()).toEqual(['later'])
    expect(radios().map(r => r.tabIndex)).toEqual([-1, -1, -1, -1, 0])
  })

  it('each refusal shows on the error line and keeps the sheet and the name', () => {
    for (const reason of ['give it a name.', 'keep it to 24 characters.', 'you already have that one.', '6 of your own is the most.']) {
      show({ createCustomNeed: vi.fn(() => ({ ok: false, reason })) })
      fromTop()
      type('play')
      create()
      expect(within(sheet()).getByRole('alert').textContent).toBe(reason)
      expect(within(sheet()).getByLabelText('need name').value).toBe('play')
      cleanup()
    }
  })

  it('at six of their own, neither way in is offered', () => {
    const six = Array.from({ length: 6 }, (_, i) => ({ id: `c_own0000${i}`, name: `own ${i}` }))
    show({ canvas: SEVERAL, customNeeds: six })
    expect(screen.queryByRole('button', { name: '+ create your own' })).toBeNull()
    fireEvent.click(within(mode('appreciation')).getByRole('button', { name: '+ add need' }))
    const add = screen.getByRole('dialog', { name: 'add a need to joy' })
    expect(within(add).queryByRole('button', { name: /create your own/ })).toBeNull()
    expect(within(add).getByRole('button', { name: 'own 0' })).toBeTruthy()
  })

  it('it asks to sit above the keyboard; renaming keeps its own simple sheet', () => {
    show({ canvas: { ...ONE_FREE, c_garden: 'appreciation' }, customNeeds: [{ id: 'c_garden', name: 'garden' }] })
    fireEvent.click(within(mode('appreciation')).getByRole('button', { name: /garden/ }))
    fireEvent.click(screen.getByRole('button', { name: 'rename' }))
    const rename = screen.getByRole('dialog', { name: 'rename need' })
    expect(within(rename).queryByRole('radiogroup')).toBeNull()
    expect(within(rename).getByLabelText('need name').value).toBe('garden')
  })
})

describe('after "create"', () => {
  it('placed: "{need} is in {mode}." with "add a practice", which opens the practices page for that need', async () => {
    const { createCustomNeed } = show()
    fromMode('appreciation')
    type('  creativity ')
    create()
    expect(createCustomNeed).toHaveBeenCalledWith('  creativity ', 'appreciation')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('status').textContent).toBe('creativity is in joy.')
    expect(document.body.textContent).not.toContain('drag it into a mode')
    fireEvent.click(screen.getByRole('button', { name: /^add a practice/ }))
    expect(where.pathname).toBe('/practices')
    expect(where.state).toMatchObject({ addFor: 'c_new00001' })
  })

  it('the notice stays until it is dismissed', async () => {
    vi.useFakeTimers()
    try {
      show()
      fromTop()
      type('creativity')
      create()
      await act(async () => { await Promise.resolve(); await Promise.resolve() })
      expect(screen.getByRole('status').textContent).toBe('creativity is in joy.')
      act(() => { vi.advanceTimersByTime(20000) })
      expect(screen.getByRole('status').textContent).toBe('creativity is in joy.')
      // the page leaves room under its last row while it is there
      expect(document.querySelector('[class*="screenNoticed"]')).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: 'dismiss' }))
      expect(screen.getByRole('status').textContent).toBe('')
      expect(document.querySelector('[class*="screenNoticed"]')).toBeNull()
    } finally { vi.useRealTimers() }
  })

  it('on the desktop the action goes to the panel', async () => {
    const onAddPractice = vi.fn()
    show({ onAddPractice })
    fromTop()
    type('creativity')
    create()
    await waitFor(() => expect(screen.getByRole('button', { name: /^add a practice/ })).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: /^add a practice/ }))
    expect(onAddPractice).toHaveBeenCalledWith('c_new00001')
    expect(where.pathname).toBe('/canvas')
    expect(screen.getByRole('status').textContent).toBe('')
  })

  it('"decide later": no mode is sent, and the notice has no action', async () => {
    const { createCustomNeed } = show({ canvas: SEVERAL })
    fromTop()
    type('creativity')
    fireEvent.click(within(sheet()).getByRole('radio', { name: 'decide later' }))
    create()
    expect(createCustomNeed).toHaveBeenCalledWith('creativity', null)
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('added. put it in a mode when you’re ready.'))
    expect(screen.queryByRole('button', { name: /add a practice/ })).toBeNull()
  })

  it('a save that fails: the sheet stays with the typed name and "couldn\'t save that. try again."', async () => {
    let fail
    const createCustomNeed = vi.fn((name, mode) => ({ ok: true, id: 'c_new00001', name, mode, saved: new Promise((_, reject) => { fail = reject }) }))
    show({ createCustomNeed })
    fromTop()
    type('creativity')
    create()
    // while the save is out: no second save, and the sheet cannot be closed out from under it
    expect(within(sheet()).getByRole('button', { name: 'create' }).disabled).toBe(true)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(sheet()).toBeTruthy()
    await act(async () => { fail(new Error('offline')); await Promise.resolve() })
    await waitFor(() => expect(within(sheet()).getByRole('alert').textContent).toBe("couldn't save that. try again."))
    expect(within(sheet()).getByLabelText('need name').value).toBe('creativity')
    expect(chosen()).toEqual(['appreciation'])
    expect(screen.queryByRole('button', { name: /add a practice/ })).toBeNull()
    // and it can be tried again
    expect(within(sheet()).getByRole('button', { name: 'create' }).disabled).toBe(false)
    create()
    expect(createCustomNeed).toHaveBeenCalledTimes(2)
  })
})

describe('the store: createCustomNeed', () => {
  const START = {
    _version: 2, onboarded: true, userId: 'u1', email: 't@example.test',
    canvas: ONE_FREE, customNeeds: [{ id: 'c_garden01', name: 'garden' }],
    practices: {}, practicesDB: [], checkins: {}, moods: [],
  }
  async function store(over = {}) {
    localStorage.setItem('maslow_state', JSON.stringify({ ...START, ...over }))
    const hook = renderHook(() => useAppState())
    await waitFor(() => expect(hook.result.current.authLoading).toBe(false))
    return hook
  }

  it('saves the name and the place in one update of both columns', async () => {
    const { result } = await store()
    expect(result.current.state.userId).toBe('u1')
    updates.length = 0
    let res
    await act(async () => { res = result.current.createCustomNeed('  creativity ', 'appreciation'); await res.saved })
    expect(res).toMatchObject({ ok: true, name: 'creativity', mode: 'appreciation' })
    expect(res.id).toMatch(/^c_[a-z0-9]+$/)
    const mine = updates.filter(u => u.table === 'users')
    expect(mine).toHaveLength(1)
    expect(Object.keys(mine[0].payload).sort()).toEqual(['canvas', 'custom_needs'])
    expect(mine[0].payload.custom_needs).toEqual([{ id: 'c_garden01', name: 'garden' }, { id: res.id, name: 'creativity' }])
    expect(mine[0].payload.canvas).toEqual({ ...ONE_FREE, [res.id]: 'appreciation' })
    expect(result.current.state.customNeeds.at(-1)).toEqual({ id: res.id, name: 'creativity' })
    expect(result.current.state.canvas[res.id]).toBe('appreciation')
  })

  it('"decide later" writes the name only and leaves the canvas alone', async () => {
    const { result } = await store()
    updates.length = 0
    let res
    await act(async () => { res = result.current.createCustomNeed('creativity', null); await res.saved })
    expect(updates).toHaveLength(1)
    expect(Object.keys(updates[0].payload)).toEqual(['custom_needs'])
    expect(result.current.state.canvas).toEqual(ONE_FREE)
    expect(result.current.state.customNeeds).toHaveLength(2)
  })

  it('a failed save puts both back as they were', async () => {
    const { result } = await store()
    failWith = { message: 'no connection' }
    let res, failed = false
    await act(async () => { res = result.current.createCustomNeed('creativity', 'appreciation'); await res.saved.catch(() => { failed = true }) })
    expect(failed).toBe(true)
    expect(result.current.state.customNeeds).toEqual([{ id: 'c_garden01', name: 'garden' }])
    expect(result.current.state.canvas).toEqual(ONE_FREE)
    expect(allNeeds().some(n => n.id === res.id)).toBe(false)
  })

  it('refuses, and saves nothing: a short name, a long one, a name already there, a full mode, a seventh', async () => {
    const { result } = await store()
    updates.length = 0
    const no = (name, m = 'appreciation') => result.current.createCustomNeed(name, m)
    expect(no('a')).toEqual({ ok: false, reason: 'give it a name.' })
    expect(no('x'.repeat(25))).toEqual({ ok: false, reason: 'keep it to 24 characters.' })
    expect(no('Play')).toEqual({ ok: false, reason: 'you already have that one.' })
    expect(no('garden')).toEqual({ ok: false, reason: 'you already have that one.' })
    expect(no('creativity', 'exploration')).toEqual({ ok: false, reason: 'exploration is full. move one out first.' })
    expect(no('creativity', 'nowhere')).toEqual({ ok: false, reason: 'choose where it goes.' })
    expect(updates).toHaveLength(0)
    cleanup()
    const six = await store({ customNeeds: Array.from({ length: 6 }, (_, i) => ({ id: `c_own0000${i}`, name: `own ${i}` })) })
    expect(six.result.current.createCustomNeed('creativity', null)).toEqual({ ok: false, reason: '6 of your own is the most.' })
    expect(updates.filter(u => 'custom_needs' in u.payload)).toHaveLength(0)
  })
})

describe('the practices page, sent from the notice', () => {
  const OWN = [{ id: 'c_new00001', name: 'creativity' }]
  const state = { canvas: { ...ONE_FREE, c_new00001: 'appreciation' }, customNeeds: OWN, practices: {}, practicesDB: [], checkins: {}, moods: [] }
  const page = entry => {
    setCustomNeeds(OWN)
    return render(
      <MemoryRouter initialEntries={[entry]}>
        <Where />
        <Routes><Route path="/practices" element={<Practices state={state} addPractice={vi.fn()} updatePractice={vi.fn()} archivePractice={vi.fn()} setPracticeReminder={vi.fn()} />} /></Routes>
      </MemoryRouter>,
    )
  }
  it('opens its add sheet with the need already picked, once', () => {
    page({ pathname: '/practices', state: { addFor: 'c_new00001', returnTo: '/today' } })
    const dialog = screen.getByRole('dialog')
    // the type comes first, as ever; the need is already on the label row
    expect(dialog.textContent).toMatch(/^new practice · creativity/)
    fireEvent.click(dialog.querySelector('[class*="typeRow"]'))
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'creativity', pressed: true })).toBeTruthy()
    // the request is used up; the way back is kept
    expect(where.state).toEqual({ returnTo: '/today' })
  })
  it('a need of their own has no starters: "no practices yet."', () => {
    page('/practices')
    expect(screen.queryByRole('dialog')).toBeNull()
    const group = document.querySelector('[data-need-group="c_new00001"]')
    expect(group.textContent).toContain('no practices yet.')
    expect(group.textContent).not.toContain('starters')
    expect(document.querySelector('[data-need-group="play"]').textContent).toContain('starters')
  })
})

describe('a need of their own counts like any other', () => {
  const TODAY = '2026-12-17'
  const own = m => ({ id: `c_own_${m}`, name: `own ${m}` })
  // each mode in turn: its own need takes a free place there
  const base = {
    exploration: { play: 'appreciation', community: 'appreciation', money: 'nourishment', dwelling: 'nourishment', reflection: 'nourishment', nutrition: 'survival', rest: 'survival', movement: 'survival' },
    appreciation: { beauty: 'exploration', play: 'appreciation', money: 'nourishment', dwelling: 'nourishment', reflection: 'nourishment', nutrition: 'survival', rest: 'survival', movement: 'survival' },
    nourishment: { beauty: 'exploration', play: 'appreciation', community: 'appreciation', money: 'nourishment', dwelling: 'nourishment', nutrition: 'survival', rest: 'survival', movement: 'survival' },
    survival: { beauty: 'exploration', play: 'appreciation', community: 'appreciation', money: 'nourishment', dwelling: 'nourishment', reflection: 'nourishment', nutrition: 'survival', movement: 'survival' },
  }
  const ASKS = { exploration: 3, appreciation: 2, nourishment: 1, survival: 1 }

  for (const m of MODE_ORDER) {
    it(`in ${WORD[m]}: Today's percent and the Data counts take it in`, () => {
      const need = own(m)
      setCustomNeeds([need])
      const practicesDB = ['a', 'b', 'c'].map(l => ({ id: `${need.id}-${l}`, need_id: need.id, label: `${need.name} ${l}`, archived_at: null }))
      const checks = n => practicesDB.slice(0, n).map(p => ({ need_id: need.id, practice_id: p.id, practice_text: p.label }))
      const state = { canvas: { ...base[m], [need.id]: m }, practicesDB, checkins: { [TODAY]: checks(ASKS[m]), '2026-12-16': checks(1) }, moods: [] }
      // Today: it has a place, and its checks are in the 13
      const groups = placeNeeds(needsWithPractices(state))
      expect(groups.map(g => g.need.id)).toContain(need.id)
      const done = new Set(state.checkins[TODAY].map(c => c.practice_id))
      const today = practicePercent(groups, (_need, p) => done.has(p.id))
      expect(today).toMatchObject({ done: ASKS[m], total: 13 })
      // Data: the same day, the same count
      const ctx = dataContext(state, TODAY)
      expect(dayCount(ctx, TODAY)).toMatchObject({ done: today.done, total: today.total, pct: today.pct })
      const row = needGrid(ctx, buildRange('week', 0, new Date(2026, 11, 17, 10)).keys).find(r => r?.need.id === need.id)
      expect(row.need.name).toBe(need.name)
      expect(row.target).toBe(ASKS[m])
      expect(row.cells.slice(2, 4).map(c => c.state)).toEqual([ASKS[m] > 1 ? 'part' : 'met', 'met'])
      const opened = needDetail(ctx, buildRange('week', 0, new Date(2026, 11, 17, 10)), need.id)
      expect(opened.practices[0]).toMatchObject({ label: `${need.name} a`, days: 2 })
    })
  }

  it('deleted: its old days read "removed need", and nothing breaks', async () => {
    const { needName } = await import('../../src/lib/constants')
    setCustomNeeds([])
    expect(needName('c_own_gone')).toBe('removed need')
    const ctx = dataContext({ canvas: base.survival, practicesDB: [], checkins: { '2026-12-16': [{ need_id: 'c_own_gone', practice_id: 'x', practice_text: 'old' }] }, moods: [] }, TODAY)
    expect(dayCount(ctx, '2026-12-16').done).toBe(0)
  })
})
