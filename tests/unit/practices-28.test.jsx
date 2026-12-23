import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, within, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Phase 28b: practices, the practice builder and the stretch sheet in the
// Bloom Scroll look. Every behaviour and word stays.

const nat = vi.hoisted(() => ({ on: false, perm: 'granted' }))
vi.mock('../../src/lib/native', () => ({
  isNative: () => nat.on,
  checkNotifPermission: () => Promise.resolve(nat.perm),
  requestNotifPermission: () => Promise.resolve(nat.perm),
  scheduleReminders: () => {},
  hapticTick: () => {},
}))

const { setCustomNeeds } = await import('../../src/lib/constants')
const { default: Practices } = await import('../../src/screens/Practices')
const { default: PracticeSheet } = await import('../../src/components/PracticeSheet')
const { default: StretchSheet } = await import('../../src/components/StretchSheet')

beforeEach(() => { nat.on = false; nat.perm = 'granted'; localStorage.clear() })
afterEach(() => { cleanup(); setCustomNeeds([]) })

const P = (id, need_id, label, extra = {}) => ({ id, need_id, label, kind: 'check', config: null, archived_at: null, reminder_on: false, reminder_time: null, reminder_offered_at: null, ...extra })
const DB = [
  P('p1', 'movement', 'walk'),
  P('p2', 'movement', 'run', { kind: 'timed', config: { minutes: 20, timer: 'up' } }),
  P('p3', 'beauty', 'music'),
]
const CANVAS = { movement: 'survival', beauty: 'exploration', play: 'appreciation' }

function show({ practicesDB = DB, canvas = CANVAS, checkins = {}, backTo = 'profile', extra = {}, ...fns } = {}) {
  const props = {
    addPractice: vi.fn(), updatePractice: vi.fn(), archivePractice: vi.fn(),
    setPracticeReminder: vi.fn(() => Promise.resolve()), stampReminderOffered: vi.fn(), incrementOffersDeclined: vi.fn(),
    completeOnboarding: vi.fn(), updateRemindersEnabled: vi.fn(), onClose: vi.fn(), onNeeds: vi.fn(),
    ...fns,
  }
  const state = { canvas, checkins, moods: {}, practices: {}, practicesDB, onboarded: true, moodReminders: {}, remindersEnabled: true, reminderOffersDeclined: 0, ...extra }
  render(<MemoryRouter><Practices state={state} backTo={backTo} {...props} /></MemoryRouter>)
  return props
}
const block = id => document.querySelector(`[data-need-group="${id}"]`)

describe('the practices page', () => {
  it('the frame: back, "needs →", the headline, its counts and the edit word', () => {
    const { onClose, onNeeds } = show()
    fireEvent.click(screen.getByRole('button', { name: 'back to profile' }))
    expect(onClose).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'needs →' }))
    expect(onNeeds).toHaveBeenCalled()
    expect(screen.getByRole('heading', { level: 1, name: 'practices' })).toBeTruthy()
    expect(document.querySelector('[data-counts]').textContent).toBe('3 practices · 3 needs')
    const edit = screen.getByRole('button', { name: 'edit' })
    expect(edit.getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByRole('heading', { name: 'add a new practice' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'edit your practices' })).toBeTruthy()
  })

  it('the counts are singular for one', () => {
    show({ practicesDB: [DB[0]], canvas: { movement: 'survival' } })
    expect(document.querySelector('[data-counts]').textContent).toBe('1 practice · 1 need')
  })

  it('a block per need: its name, "n/10", and rows with a flat glyph, the name and the kind line', () => {
    show()
    const mv = block('movement')
    expect(within(mv).getByRole('heading', { name: 'movement' })).toBeTruthy()
    expect(within(mv).getByText('2/10')).toBeTruthy()
    expect(mv.textContent).toContain('run20 min')
    // the page's icons are flat ink: no orb lighting
    expect(mv.querySelector('svg radialGradient')).toBeNull()
    expect(mv.querySelectorAll('svg').length).toBe(2)
    // outside the phone: the last-done text
    expect(within(mv).getAllByText('not yet')).toHaveLength(2)
  })

  it('edit turns the rows into buttons that open the builder; done turns it back', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'edit' }))
    expect(screen.getByRole('button', { name: 'done' }).getAttribute('aria-pressed')).toBe('true')
    const row = screen.getByRole('button', { name: 'edit run' })
    expect(row.textContent).toContain('→')
    fireEvent.click(row)
    const sheet = screen.getByRole('dialog', { name: 'Edit timed practice' })
    expect(within(sheet).getByRole('heading', { name: 'edit timed practice.' })).toBeTruthy()
    expect(within(sheet).getByRole('button', { name: 'save changes' })).toBeTruthy()
  })

  it('starters for an empty need with them; "no practices yet." for one without', () => {
    setCustomNeeds([{ id: 'c_garden', name: 'garden' }])
    show({ canvas: { ...CANVAS, c_garden: 'appreciation' } })
    const play = block('play')
    expect(within(play).getByText('starters — tap to start')).toBeTruthy()
    fireEvent.click(within(play).getByRole('button', { name: '+ game night' }))
    expect(screen.getByRole('dialog', { name: 'New practice' }).textContent).toMatch(/^new practice · play/)
    fireEvent.click(screen.getByRole('button', { name: 'not now' }))
    expect(within(block('c_garden')).getByText('no practices yet.')).toBeTruthy()
  })

  it('at ten: the cap line, no add', () => {
    const ten = Array.from({ length: 10 }, (_, i) => P(`m${i}`, 'movement', `move ${i}`))
    show({ practicesDB: ten, canvas: { movement: 'survival' } })
    expect(within(block('movement')).getByText('max 10 practices reached.')).toBeTruthy()
    expect(within(block('movement')).queryByRole('button', { name: '+ add practice' })).toBeNull()
  })

  it('the onboarding button stays for someone mid-setup', () => {
    show({ practicesDB: [], extra: { onboarded: false } })
    expect(screen.getByRole('button', { name: "i'm done adding practices →" })).toBeTruthy()
  })

  it('a page tile opens the builder at that type; "+ add practice" opens the type chooser', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'ritual' }))
    expect(screen.getByRole('dialog', { name: 'New ritual' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'not now' }))
    fireEvent.click(within(block('beauty')).getByRole('button', { name: '+ add practice' }))
    expect(screen.getByRole('heading', { name: 'what type of practice is it?' })).toBeTruthy()
  })
})

describe('reminders on the phone', () => {
  beforeEach(() => { nat.on = true })

  it('on: the time and a flat switch; off: "remind me"', async () => {
    const { setPracticeReminder } = show({ practicesDB: [P('p1', 'movement', 'walk', { reminder_on: true, reminder_time: '07:30' }), P('p2', 'movement', 'run')], canvas: { movement: 'survival' } })
    await act(async () => {})
    const sw = screen.getByRole('switch', { name: 'turn off reminder' })
    expect(sw.getAttribute('aria-checked')).toBe('true')
    expect(document.querySelector('input[type="time"]').value).toBe('07:30')
    expect(screen.getByRole('button', { name: 'remind me' })).toBeTruthy()
    await act(async () => { fireEvent.click(sw) })
    expect(setPracticeReminder).toHaveBeenCalledWith('p1', { on: false })
  })

  it('three on: "3 reminders is the maximum" for the rest', async () => {
    const on = i => P(`r${i}`, 'movement', `r ${i}`, { reminder_on: true, reminder_time: '08:00' })
    show({ practicesDB: [on(1), on(2), on(3), P('p9', 'movement', 'walk')], canvas: { movement: 'survival' } })
    await act(async () => {})
    expect(screen.getByText('3 reminders is the maximum')).toBeTruthy()
  })

  it('an archived practice with its reminder still on is not one of the three (30a)', async () => {
    const on = (i, extra = {}) => P(`r${i}`, 'movement', `r ${i}`, { reminder_on: true, reminder_time: '08:00', ...extra })
    show({ practicesDB: [on(1), on(2), on(3, { archived_at: '2026-12-01T00:00:00Z' }), P('p9', 'movement', 'walk')], canvas: { movement: 'survival' } })
    await act(async () => {})
    expect(screen.queryByText('3 reminders is the maximum')).toBeNull()
    expect(screen.getByRole('button', { name: 'remind me' })).toBeTruthy()
  })

  it('no permission: "enable in ios settings"', async () => {
    nat.perm = 'denied'
    show({ practicesDB: [P('p1', 'movement', 'walk')], canvas: { movement: 'survival' } })
    await act(async () => {})
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'remind me' })) })
    expect(screen.getByText('enable in ios settings')).toBeTruthy()
  })

  it('the once-only offer: "remind me about this?", "set a time" and "not now"', async () => {
    const checkins = { '2026-12-20': [{ practice_id: 'p1' }, { practice_id: 'p1' }], '2026-12-21': [{ practice_id: 'p1' }] }
    const { stampReminderOffered, incrementOffersDeclined } = show({ practicesDB: [P('p1', 'movement', 'walk')], canvas: { movement: 'survival' }, checkins })
    await act(async () => {})
    expect(screen.getByText('remind me about this?')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'set a time' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'not now' }))
    expect(stampReminderOffered).toHaveBeenCalledWith('p1')
    expect(incrementOffersDeclined).toHaveBeenCalled()
  })
})

describe('the practice builder', () => {
  const NEEDS = [{ id: 'movement', name: 'movement' }, { id: 'beauty', name: 'beauty' }]
  const sheet = (props = {}) => {
    const fns = { onSave: vi.fn(), onClose: vi.fn(), onArchive: vi.fn() }
    render(<PracticeSheet needs={NEEDS} {...fns} {...props} />)
    return fns
  }

  it('the type chooser: label, headline, sub, six rows with their blurbs, not now', () => {
    const { onClose } = sheet({ initial: { needId: 'movement' } })
    const d = screen.getByRole('dialog', { name: 'New practice' })
    expect(d.textContent).toMatch(/^new practice · movement/)
    expect(within(d).getByRole('heading', { name: 'what type of practice is it?' })).toBeTruthy()
    expect(d.textContent).toContain('pick the one that fits. you can change it.')
    const rows = within(d).getAllByRole('button').filter(b => b.querySelector('svg'))
    expect(rows.map(b => b.textContent)).toEqual([
      'checksomething that just needs doing.',
      'timeddo it for a set length of time.',
      'checklista few things that count as one.',
      'ritualsteps, a setting, and a clear start and finish.',
      'stretcha small step outside your comfort zone.',
      'boundarysomething you choose not to do.',
    ])
    fireEvent.click(within(d).getByRole('button', { name: 'not now' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('timed: change type, the need chips, the name, the time chips; save only when complete', () => {
    const { onSave } = sheet()
    fireEvent.click(screen.getByRole('button', { name: /^timed/ }))
    const d = screen.getByRole('dialog', { name: 'New timed practice' })
    expect(within(d).getByRole('heading', { name: 'a new timed practice.' })).toBeTruthy()
    const save = within(d).getByRole('button', { name: 'save' })
    expect(save.disabled).toBe(true)
    fireEvent.click(within(d).getByRole('button', { name: 'beauty' }))
    expect(d.textContent).toMatch(/^new practice · beauty/)
    fireEvent.change(within(d).getByLabelText('name'), { target: { value: 'sketch' } })
    fireEvent.click(within(d).getByRole('button', { name: '20 min' }))
    expect(within(d).getByRole('button', { name: '20 min' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(save)
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ needId: 'beauty', label: 'sketch', kind: 'timed' }))
    expect(onSave.mock.calls[0][0].config.minutes).toBe(20)
  })

  it('a full need says so and blocks save', () => {
    sheet({ initial: { kind: 'check', needId: 'movement', name: 'walk' }, fullNeeds: ['movement'] })
    expect(screen.getByText('that need already has 10 practices.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'save' }).disabled).toBe(true)
  })

  it('change type goes back to the chooser', () => {
    sheet({ initial: { kind: 'boundary' } })
    fireEvent.click(screen.getByRole('button', { name: 'change type' }))
    expect(screen.getByRole('heading', { name: 'what type of practice is it?' })).toBeTruthy()
  })

  it('checklist: items, ideas, "+ add an item" and the stepper-free fields', () => {
    sheet({ initial: { kind: 'checklist', needId: 'movement' } })
    const d = screen.getByRole('dialog', { name: 'New checklist' })
    expect(within(d).getByLabelText('item 1')).toBeTruthy()
    fireEvent.click(within(d).getByRole('button', { name: '+ add an item' }))
    expect(within(d).getAllByLabelText(/^item \d$/).length).toBeGreaterThan(1)
  })

  it('check: the stepper keeps its limits', () => {
    sheet({ initial: { kind: 'check', needId: 'movement' } })
    fireEvent.click(screen.getByRole('button', { name: 'fewer' }))
    expect(document.querySelector('b').textContent).toBe('1')
    fireEvent.click(screen.getByRole('button', { name: 'more' }))
    expect(document.querySelector('b').textContent).toBe('2')
  })

  it('archive: two taps, with the note', () => {
    const { onArchive } = sheet({ initial: { kind: 'check', needId: 'movement', name: 'walk', editing: true, practice: { id: 'p1' } } })
    expect(screen.getByText('it stops appearing on Today. its history is kept.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'archive this practice' }))
    expect(onArchive).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'tap again to archive' }))
    expect(onArchive).toHaveBeenCalled()
  })
})

describe('the stretch sheet', () => {
  it('flush: the label, the question, save once a number is chosen', () => {
    const onSave = vi.fn()
    render(<StretchSheet practice={{ label: 'say hi first' }} onSave={onSave} onClose={() => {}} />)
    const d = screen.getByRole('dialog', { name: 'How far did you stretch' })
    expect(d.textContent).toMatch(/^stretch/)
    expect(within(d).getByRole('heading', { name: 'how far did you stretch?' })).toBeTruthy()
    expect(within(d).getByRole('button', { name: 'save' }).disabled).toBe(true)
    fireEvent.change(within(d).getByLabelText('how far you stretched, 0 to 10'), { target: { value: '7' } })
    fireEvent.click(within(d).getByRole('button', { name: 'save' }))
    expect(onSave).toHaveBeenCalledWith(7)
  })
})

describe('the look', () => {
  it('no red, no radius pills, type never under 12px in the restyled files', () => {
    for (const f of ['src/screens/Practices.module.css', 'src/components/PracticeSheet.module.css', 'src/components/StretchSheet.module.css']) {
      const css = readFileSync(join(__dirname, '../..', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
      expect(css, f).not.toMatch(/--bloom-signal|#FF3B14|\bred\b|999px|--loam-/i)
      for (const m of css.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) expect(Number(m[1]), f).toBeGreaterThanOrEqual(12)
    }
  })
})
