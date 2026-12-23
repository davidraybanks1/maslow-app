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
}))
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
