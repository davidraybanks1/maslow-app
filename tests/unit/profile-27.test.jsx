import { describe, it, expect, vi, afterEach } from 'vitest'
import { createRef } from 'react'
import { render, screen, cleanup, fireEvent, act, within, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Phase 27a: the profile in the Bloom Scroll look. A stack of views in one
// sheet (profile, account, reminders) and the flush sheets over them.

const deleteAccount = vi.fn(() => Promise.resolve({ error: null }))
const wipeLocalData = vi.fn(() => Promise.resolve())
const signOutEverywhere = vi.fn(() => Promise.resolve())
vi.mock('../../src/lib/store', () => ({
  deleteAccount: (...a) => deleteAccount(...a),
  wipeLocalData: (...a) => wipeLocalData(...a),
  signOutEverywhere: (...a) => signOutEverywhere(...a),
  unsentCount: () => unsent.count,
}))
// (phase 45) how many things made on this phone have not been sent yet
const unsent = { count: 0 }
vi.mock('../../src/lib/supabase', () => ({ supabase: { auth: { signOut: vi.fn(() => Promise.resolve()) } } }))
vi.mock('../../src/lib/native', () => ({ isNative: () => false, checkNotifPermission: vi.fn(() => Promise.resolve('prompt')), requestNotifPermission: vi.fn() }))

// reduced motion: the sheet closes at once
window.matchMedia = q => ({ matches: /reduce/.test(q), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })

const { default: ProfileMenu } = await import('../../src/components/ProfileMenu')
const { version } = JSON.parse(readFileSync(join(__dirname, '../../package.json'), 'utf8'))

afterEach(() => { cleanup(); vi.clearAllMocks() })

function Where() {
  const l = useLocation()
  return <p data-testid="where">{l.pathname}{l.search}{l.state?.openTags ? '|tags' : ''}</p>
}

const PROPS = {
  name: 'sam', email: 'sam@example.test',
  remindersEnabled: true,
  moodReminders: { morning: { on: true, time: '08:00' }, midday: { on: false, time: '13:00' }, evening: { on: true, time: '19:30' } },
  notifTypes: { streaks: true, skips: false, plain: true },
  needCount: 9, practiceCount: 42, anchorCount: 7, customTagCount: 3,
  resetTour: vi.fn(),
}

function mount(props = {}) {
  const ref = createRef()
  render(
    <MemoryRouter initialEntries={['/today']}>
      <Routes>
        <Route path="*" element={<><ProfileMenu ref={ref} hideTrigger {...PROPS} {...props} /><Where /></>} />
      </Routes>
    </MemoryRouter>,
  )
  act(() => ref.current.open())
  return ref
}
const where = () => screen.getByTestId('where').textContent
const panel = () => screen.getByRole('dialog', { name: 'profile' })

describe('the profile view', () => {
  it('shows the name, the counts, the four cells, the three slots and the window', () => {
    mount()
    const p = panel()
    expect(within(p).getByRole('heading', { level: 2 }).textContent).toBe('sam')
    expect(p.textContent).toContain('9 needs · 7 anchors')
    const grid = within(p).getByRole('group', { name: 'customize' })
    expect(within(grid).getAllByRole('button').map(b => b.getAttribute('aria-label'))).toEqual([
      'needs, 9 of 9, the nine', 'practices, 42, by type', 'anchors, 7, open in threads', 'tags, 3, your own',
    ])
    const slots = within(p).getByRole('group', { name: 'check-in times' })
    const cells = within(slots).getAllByRole('button')
    expect(cells.map(c => c.getAttribute('aria-label'))).toEqual([
      'morning check-in, 8:00am: set a time', 'midday check-in, off: set a time', 'evening check-in, 7:30pm: set a time',
    ])
    expect(cells.map(c => c.hasAttribute('data-on'))).toEqual([true, false, true])
    expect(p.querySelector('[data-window]').textContent).toBe('window 6:00am11:00pm')
    expect(within(p).getByRole('button', { name: /^reminders/ }).textContent).toBe('reminders2 check-ins · 2 nudges on →')
    expect(p.textContent).not.toMatch(/notes? to self/)
  })

  it('all reminders off: every slot is outlined and the summary says off', () => {
    mount({ remindersEnabled: false })
    const cells = within(screen.getByRole('group', { name: 'check-in times' })).getAllByRole('button')
    expect(cells.every(c => !c.hasAttribute('data-on'))).toBe(true)
    expect(screen.getByRole('button', { name: /^reminders/ }).textContent).toBe('remindersoff →')
  })

  it('a long name steps down; one need and one anchor are singular', () => {
    mount({ name: 'alexandra-catherine of the hills', needCount: 1, anchorCount: 1 })
    const h = within(panel()).getByRole('heading', { level: 2 })
    expect(h.className).toMatch(/nameS/)
    expect(panel().textContent).toContain('1 need · 1 anchor')
  })

  for (const [label, to] of [
    [/^needs/, '/canvas'], [/^practices/, '/practices'], [/^anchors/, '/threads?filter=anchors'], [/^tags/, '/today|tags'], [/make it yours/, '/you'],
  ]) {
    it(`${label} goes to ${to}`, async () => {
      mount()
      fireEvent.click(within(panel()).getByRole('button', { name: label }))
      await waitFor(() => expect(where()).toBe(to))
    })
  }

  it('on the desktop the cells open in the shell’s panel', () => {
    const host = document.createElement('div'); document.body.appendChild(host)
    const onGo = vi.fn()
    render(
      <MemoryRouter><ProfileMenu {...PROPS} hideTrigger desk={{ open: true, host, onGo, onClose: vi.fn(), onToggle: vi.fn() }} /></MemoryRouter>,
    )
    const grid = within(host).getByRole('group', { name: 'customize' })
    for (const [n, view] of [[/^needs/, 'needs'], [/^practices/, 'practices'], [/^tags/, 'tags']]) {
      fireEvent.click(within(grid).getByRole('button', { name: n }))
      expect(onGo).toHaveBeenLastCalledWith(view)
    }
    host.remove()
  })

  it('a slot opens the set-a-time sheet', () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: /^evening check-in/ }))
    expect(screen.getByRole('dialog', { name: 'evening check-in time' })).toBeTruthy()
  })

  it('close ✕ closes it', () => {
    mount()
    fireEvent.click(within(panel()).getByRole('button', { name: 'close' }))
    expect(screen.queryByRole('dialog', { name: 'profile' })).toBeNull()
  })
})

describe('the account view', () => {
  const toAccount = () => { mount(); fireEvent.click(screen.getByRole('button', { name: /account, help/ })) }

  it('has the rows, the real version, sign out and delete account', () => {
    toAccount()
    const p = panel()
    expect(within(p).getByRole('heading', { name: 'account' })).toBeTruthy()
    expect(p.querySelector('[data-account-row="email"]').textContent).toBe('email addresssam@example.test')
    expect(p.querySelector('[data-account-row="version"]').textContent).toBe(`version${version}`)
    expect(within(p).getByRole('button', { name: /change password/ })).toBeTruthy()
    expect(within(p).getByRole('button', { name: /show hints again/ })).toBeTruthy()
    expect(within(p).getByRole('link', { name: /suggest something/ }).getAttribute('href')).toMatch(/^mailto:/)
    expect(within(p).getByRole('link', { name: /privacy/ }).getAttribute('href')).toBe('https://loamdaybook.com/privacy')
    expect(within(p).getByRole('link', { name: /terms/ }).getAttribute('rel')).toContain('noopener')
    expect(within(p).getByRole('button', { name: 'sign out' })).toBeTruthy()
    expect(within(p).getByRole('button', { name: 'delete account' })).toBeTruthy()
    expect(p.textContent).toContain('not medical care')
  })

  it('change password goes to /password; show hints again resets the tour', async () => {
    toAccount()
    fireEvent.click(screen.getByRole('button', { name: /show hints again/ }))
    expect(PROPS.resetTour).toHaveBeenCalled()
    cleanup()
    toAccount()
    fireEvent.click(screen.getByRole('button', { name: /change password/ }))
    await waitFor(() => expect(where()).toBe('/password'))
  })

  it('focus moves to its heading, and "← profile" returns focus to the row that opened it', async () => {
    toAccount()
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'account' })))
    fireEvent.click(screen.getByRole('button', { name: '← profile' }))
    expect(screen.getByRole('group', { name: 'customize' })).toBeTruthy()
    await waitFor(() => expect(document.activeElement.dataset.row).toBe('account'))
  })

  it('Escape goes back to the profile first, then closes', () => {
    toAccount()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.getByRole('group', { name: 'customize' })).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'profile' })).toBeNull()
  })

  it('reminders opens its view and "← profile" returns, focus on the reminders row', async () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: /^reminders/ }))
    await waitFor(() => expect(document.activeElement.hasAttribute('data-view-head')).toBe(true))
    fireEvent.click(screen.getByRole('button', { name: '← profile' }))
    await waitFor(() => expect(document.activeElement.dataset.row).toBe('reminders'))
  })
})

describe('sign out', () => {
  it('asks first in the sheet; not now leaves it; sign out signs out', async () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: /account, help/ }))
    fireEvent.click(within(panel()).getByRole('button', { name: 'sign out' }))
    expect(signOutEverywhere).not.toHaveBeenCalled()
    let sheet = screen.getByRole('dialog', { name: 'sign out' })
    expect(sheet.textContent).toContain('sign out of this phone?')
    expect(sheet.textContent).toContain('your scroll stays on your account. sign back in any time and it is all there.')
    fireEvent.click(within(sheet).getByRole('button', { name: 'not now' }))
    expect(screen.queryByRole('dialog', { name: 'sign out' })).toBeNull()
    fireEvent.click(within(panel()).getByRole('button', { name: 'sign out' }))
    sheet = screen.getByRole('dialog', { name: 'sign out' })
    fireEvent.click(within(sheet).getByRole('button', { name: 'sign out' }))
    await waitFor(() => expect(signOutEverywhere).toHaveBeenCalled())
    await waitFor(() => expect(where()).toBe('/signin'))
  })

  // phase 45: signing out loses what has not been sent, so that is asked
  describe('with things not sent yet', () => {
    afterEach(() => { unsent.count = 0 })
    const ask = () => {
      mount()
      fireEvent.click(screen.getByRole('button', { name: /account, help/ }))
      fireEvent.click(within(panel()).getByRole('button', { name: 'sign out' }))
      return screen.getByRole('dialog', { name: 'sign out' })
    }
    it('says how many, and "stay" leaves everything as it is', () => {
      unsent.count = 3
      const sheet = ask()
      expect(sheet.textContent).toContain('3 things haven’t been sent yet.')
      expect(sheet.textContent).toContain('sign out and lose them?')
      expect(sheet.textContent).not.toContain('sign out of this phone?')
      fireEvent.click(within(sheet).getByRole('button', { name: 'stay' }))
      expect(screen.queryByRole('dialog', { name: 'sign out' })).toBeNull()
      expect(signOutEverywhere).not.toHaveBeenCalled()
    })
    it('"sign out" signs out; one thing reads as one', async () => {
      unsent.count = 1
      const sheet = ask()
      expect(sheet.textContent).toContain('1 thing hasn’t been sent yet.')
      expect(sheet.textContent).toContain('sign out and lose it?')
      fireEvent.click(within(sheet).getByRole('button', { name: 'sign out' }))
      await waitFor(() => expect(signOutEverywhere).toHaveBeenCalled())
      await waitFor(() => expect(where()).toBe('/signin'))
    })
  })
})

describe('delete account', () => {
  const openDelete = () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: /account, help/ }))
    fireEvent.click(within(panel()).getByRole('button', { name: 'delete account' }))
    return screen.getByRole('dialog', { name: 'delete account' })
  }

  it('says what goes, puts the cursor in the field, and stays disabled until "delete" is typed', async () => {
    const sheet = openDelete()
    expect(sheet.textContent).toContain('delete everything?')
    expect(sheet.textContent).toContain('this removes your needs, practices, check-ins, lines, blooms and sounds from our servers. it cannot be undone.')
    const field = within(sheet).getByLabelText('type delete to confirm')
    await waitFor(() => expect(document.activeElement).toBe(field))
    const go = within(sheet).getByRole('button', { name: 'delete my account' })
    expect(go.disabled).toBe(true)
    fireEvent.change(field, { target: { value: 'delet' } })
    expect(go.disabled).toBe(true)
    fireEvent.click(go)
    expect(deleteAccount).not.toHaveBeenCalled()
    fireEvent.change(field, { target: { value: '  Delete ' } })
    expect(go.disabled).toBe(false)
    fireEvent.click(go)
    await waitFor(() => expect(deleteAccount).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(wipeLocalData).toHaveBeenCalled())
    await waitFor(() => expect(where()).toBe('/signin'))
  })

  it('a failure shows the error and keeps the account', async () => {
    deleteAccount.mockImplementationOnce(() => Promise.resolve({ error: 'Deletion failed' }))
    const sheet = openDelete()
    fireEvent.change(within(sheet).getByLabelText('type delete to confirm'), { target: { value: 'delete' } })
    fireEvent.click(within(sheet).getByRole('button', { name: 'delete my account' }))
    expect(await within(sheet).findByRole('alert')).toBeTruthy()
    expect(wipeLocalData).not.toHaveBeenCalled()
    expect(where()).toBe('/today')
  })

  it('keep my account closes it', () => {
    const sheet = openDelete()
    fireEvent.click(within(sheet).getByRole('button', { name: 'keep my account' }))
    expect(screen.queryByRole('dialog', { name: 'delete account' })).toBeNull()
  })
})

describe('the reminders view (27b)', () => {
  const toReminders = (props = {}) => {
    const fns = { updateRemindersEnabled: vi.fn(), updateMoodReminder: vi.fn(), updateNotifType: vi.fn() }
    mount({ ...fns, ...props })
    fireEvent.click(screen.getByRole('button', { name: /^reminders/ }))
    return fns
  }
  const sw = name => screen.getByRole('switch', { name })

  it('has all reminders, the window, three slots and three nudges, with the new words', () => {
    toReminders()
    const p = panel()
    expect(within(p).getByRole('heading', { name: 'reminders' })).toBeTruthy()
    expect(p.textContent).toContain('one switch for everything below')
    expect(p.textContent).toContain('check-ins · window 6:00am to 11:00pm')
    expect(sw('all reminders').getAttribute('aria-checked')).toBe('true')
    expect(['morning', 'midday', 'evening'].map(s => sw(`${s} check-in`).getAttribute('aria-checked'))).toEqual(['true', 'false', 'true'])
    const nudges = [...p.querySelectorAll('[data-nudge]')].map(r => [r.dataset.nudge, r.textContent])
    expect(nudges).toEqual([
      ['streaks', 'after you keep goinga short note when a practice sticks'],
      ['skips', 'when one goes quietone nudge, then it leaves you alone'],
      ['plain', 'at the time you setthe time on the practice itself'],
    ])
    expect(p.textContent).not.toMatch(/\bstreaks?\b|\bskips\b|a cheer/)
    // the off slot's time is dimmed, not hidden
    expect(p.querySelector('[data-slot-row="midday"]').textContent).toBe('midday1:00pm')
    expect(p.querySelector('[data-slot-row="midday"] [class*="dim"]')).toBeTruthy()
  })

  it('all reminders: off writes false and dims and locks the rest; on (web) writes true', () => {
    const fns = toReminders()
    fireEvent.click(sw('all reminders'))
    expect(fns.updateRemindersEnabled).toHaveBeenCalledWith(false)
    cleanup()
    const off = toReminders({ remindersEnabled: false })
    const body = panel().querySelector('[data-rem-body]')
    expect(body.hasAttribute('inert')).toBe(true)
    expect(body.className).toMatch(/remBodyOff/)
    fireEvent.click(sw('all reminders'))
    expect(off.updateRemindersEnabled).toHaveBeenCalledWith(true)
  })

  it('a slot switch saves through the same update, its time kept', () => {
    const fns = toReminders()
    fireEvent.click(sw('midday check-in'))
    expect(fns.updateMoodReminder).toHaveBeenCalledWith('midday', { on: true, time: '13:00' })
    fireEvent.click(sw('morning check-in'))
    expect(fns.updateMoodReminder).toHaveBeenLastCalledWith('morning', { on: false, time: '08:00' })
  })

  it('the nudge switches write the same keys as before', () => {
    const fns = toReminders()
    fireEvent.click(sw('after you keep going'))
    fireEvent.click(sw('when one goes quiet'))
    fireEvent.click(sw('at the time you set'))
    expect(fns.updateNotifType.mock.calls).toEqual([['streaks', false], ['skips', true], ['plain', false]])
  })

  it('the switches are flat: no radius, and the slide stops under reduced motion', () => {
    const css = readFileSync(join(__dirname, '../../src/components/Switch.module.css'), 'utf8')
    expect(css).toMatch(/border-radius: 0/)
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*\.knob \{ transition: none; \}/)
  })
})

describe('the set-a-time sheet (27b)', () => {
  const openTime = (slot = 'morning') => {
    const fns = { updateMoodReminder: vi.fn() }
    mount(fns)
    fireEvent.click(screen.getByRole('button', { name: /^reminders/ }))
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${slot} time`) }))
    return { fns, sheet: screen.getByRole('dialog', { name: `${slot} check-in time` }) }
  }

  it('offers the quarter hours inside the window only, the current one filled', () => {
    const { sheet } = openTime()
    expect(sheet.textContent).toContain('morning check-in')
    expect(sheet.textContent).toContain('window 6:00am to 11:00pm')
    const chips = within(within(sheet).getByRole('group', { name: 'times' })).getAllByRole('button')
    expect(chips).toHaveLength(69)
    expect(chips[0].textContent).toBe('6:00am')
    expect(chips[chips.length - 1].textContent).toBe('11:00pm')
    expect(chips.filter(c => c.getAttribute('aria-pressed') === 'true').map(c => c.textContent)).toEqual(['8:00am'])
  })

  it('a chip, then save time, saves through the existing update and turns the slot on', () => {
    const { fns, sheet } = openTime('midday')
    fireEvent.click(within(sheet).getByRole('button', { name: '12:45pm' }))
    expect(fns.updateMoodReminder).not.toHaveBeenCalled() // only on save
    fireEvent.click(within(sheet).getByRole('button', { name: 'save time' }))
    expect(fns.updateMoodReminder).toHaveBeenCalledWith('midday', { on: true, time: '12:45' })
    expect(screen.queryByRole('dialog', { name: 'midday check-in time' })).toBeNull()
  })

  it('"other time" still takes any minute, as the old stepper reached any time', () => {
    const { fns, sheet } = openTime()
    fireEvent.change(within(sheet).getByLabelText('other time'), { target: { value: '05:07' } })
    expect(within(sheet).getByText('5:07am')).toBeTruthy()
    fireEvent.click(within(sheet).getByRole('button', { name: 'save time' }))
    expect(fns.updateMoodReminder).toHaveBeenCalledWith('morning', { on: true, time: '05:07' })
  })

  it('cancel and Escape save nothing', () => {
    const { fns, sheet } = openTime()
    fireEvent.click(within(sheet).getByRole('button', { name: '9:15am' }))
    fireEvent.click(within(sheet).getByRole('button', { name: 'cancel' }))
    expect(screen.queryByRole('dialog', { name: 'morning check-in time' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^morning time/ }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'morning check-in time' })).toBeNull()
    expect(screen.getByRole('heading', { name: 'reminders' })).toBeTruthy() // the view stays
    expect(fns.updateMoodReminder).not.toHaveBeenCalled()
  })
})

describe('the nudge words live in one place', () => {
  it('nudgeWords.js holds them; the profile has no other copy of them', () => {
    const src = readFileSync(join(__dirname, '../../src/components/ProfileMenu.jsx'), 'utf8')
    expect(src).not.toMatch(/after you keep going|when one goes quiet|a cheer when/)
    expect(src).toMatch(/import \{ NUDGES \} from '\.\.\/lib\/nudgeWords'/)
  })
})

describe('no red on the profile', () => {
  it('the profile’s styles name no red and no signal colour', () => {
    const css = readFileSync(join(__dirname, '../../src/components/ProfileMenu.module.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    expect(css).not.toMatch(/--bloom-signal|#FF3B14|#c63a14|\bred\b/i)
  })
})

describe('the delete-account edge function', () => {
  const ts = readFileSync(join(__dirname, '../../supabase/functions/delete-account/index.ts'), 'utf8')
  it('empties the sound bucket as well as the photo bucket, before the purge', () => {
    expect(ts).toMatch(/for \(const bucket of \['note-images', 'journal-audio'\]\)/)
    expect(ts.indexOf("'journal-audio'")).toBeLessThan(ts.indexOf("rpc('purge_user_data'"))
    expect(ts).toMatch(/\.list\(userId, \{ limit: PAGE_SIZE, offset: 0 \}\)/)
    expect(ts).toMatch(/`\$\{userId\}\/\$\{f\.name\}`/)
  })
  it('the bucket and the path match where the app writes a sound', () => {
    const store = readFileSync(join(__dirname, '../../src/lib/store.js'), 'utf8')
    expect(store).toMatch(/export const AUDIO_BUCKET = 'journal-audio'/)
    expect(store).toMatch(/const path = `\$\{userId\}\/\$\{uuid\(\)\}\.wav`/)
  })
})
