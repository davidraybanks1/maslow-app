import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, act, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'
import { BloomTabBar, BloomDesk } from '../../src/components/bloom/index.jsx'
import AddFlow, { WRITE_PATH } from '../../src/screens/today/AddFlow'
import AddChooser from '../../src/screens/today/AddChooser'

afterEach(cleanup)

const openAdd = () => act(() => { window.dispatchEvent(new CustomEvent('maslow:open-add')) })
function Where() { return <span data-testid="where">{useLocation().pathname}</span> }
const mountFlow = (props = {}) => render(
  <MemoryRouter initialEntries={['/today']}>
    <Routes><Route path="*" element={<Where />} /></Routes>
    <AddFlow {...props} />
  </MemoryRouter>,
)

describe('add in the bottom bar (24a; a round plus since 48, inside the bar at the left since 48c)', () => {
  it('comes before the three words: a button named add that asks first, never current, with no word', () => {
    render(<MemoryRouter initialEntries={['/today']}><BloomTabBar /></MemoryRouter>)
    const bar = screen.getByRole('navigation', { name: 'Primary' })
    const stops = [...bar.querySelectorAll('a, button')]
    expect(stops.map(s => s.tagName)).toEqual(['BUTTON', 'A', 'A', 'A'])
    const add = stops[0]
    expect(add).toBe(bar.firstElementChild)
    expect(add.getAttribute('aria-label')).toBe('add')
    expect(add.getAttribute('aria-haspopup')).toBe('dialog')
    expect(add.hasAttribute('aria-current')).toBe(false)
    expect(add.textContent).toBe('')
    // the plus is drawn: 17px, 2.2px strokes, in the button's own colour
    const svg = add.querySelector('svg')
    expect([svg.getAttribute('width'), svg.getAttribute('height'), svg.getAttribute('aria-hidden')]).toEqual(['17', '17', 'true'])
    expect(svg.querySelector('path').getAttribute('stroke-width')).toBe('2.2')
    expect(svg.querySelector('path').getAttribute('stroke')).toBe('currentColor')
  })
  it('the one you are on is the current page, and each word keeps the room its bold self takes', () => {
    render(<MemoryRouter initialEntries={['/data']}><BloomTabBar /></MemoryRouter>)
    const bar = screen.getByRole('navigation', { name: 'Primary' })
    const links = [...bar.querySelectorAll('a')]
    expect(links.map(a => a.textContent)).toEqual(['today', 'threads', 'data'])
    expect(links.map(a => a.getAttribute('aria-current'))).toEqual([null, null, 'page'])
    expect(links.map(a => a.firstElementChild.dataset.word)).toEqual(['today', 'threads', 'data'])
  })

  it('dispatches maslow:open-add', () => {
    const heard = vi.fn()
    window.addEventListener('maslow:open-add', heard)
    render(<MemoryRouter><BloomTabBar /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: 'add' }))
    expect(heard).toHaveBeenCalledTimes(1)
    window.removeEventListener('maslow:open-add', heard)
  })

  it('on a desktop the side panel’s nav starts with "+ add", which does the same', () => {
    const heard = vi.fn()
    window.addEventListener('maslow:open-add', heard)
    render(<MemoryRouter><BloomDesk current="today" head={null} foot={null}>x</BloomDesk></MemoryRouter>)
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(nav.firstElementChild.textContent).toBe('+ add')
    fireEvent.click(within(nav).getByRole('button', { name: '+ add' }))
    expect(heard).toHaveBeenCalledTimes(1)
    window.removeEventListener('maslow:open-add', heard)
  })
})

describe('the add chooser (24a)', () => {
  it('opens on maslow:open-add, headed "add", with write (ink) and bloom', () => {
    mountFlow()
    expect(screen.queryByRole('dialog')).toBeNull()
    openAdd()
    const dialog = screen.getByRole('dialog', { name: 'add' })
    const tiles = within(within(dialog).getByRole('group', { name: 'write or bloom' })).getAllByRole('button')
    expect(tiles.map(b => b.textContent)).toEqual(['journalwritea line about your day', 'collectbloomsomething to keep in front of you'])
    expect(tiles[0].className).toMatch(/write/)
    expect(document.activeElement.id).toBe('add-chooser-title')
  })

  it('write closes it and goes to the journal screen (/write) on a desktop', () => {
    mountFlow({ desk: true })
    openAdd()
    fireEvent.click(screen.getByRole('button', { name: /^journalwrite/ }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByTestId('where').textContent).toBe(WRITE_PATH)
    expect(WRITE_PATH).toBe('/write')
  })

  it('on a phone write goes to the write screen (/line, 25b)', () => {
    mountFlow()
    openAdd()
    fireEvent.click(screen.getByRole('button', { name: /^journalwrite/ }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByTestId('where').textContent).toBe('/line')
  })

  it('a line draft waiting on this device is mentioned under the tiles (25b)', () => {
    localStorage.setItem('bloom.lineDraft.u1', JSON.stringify({ text: 'half a thought', at: new Date(2026, 11, 22, 13, 58).toISOString() }))
    mountFlow({ userId: 'u1' })
    openAdd()
    expect(screen.getByText('a draft from 1:58pm is waiting in write')).toBeTruthy()
    cleanup()
    localStorage.clear()
    mountFlow({ userId: 'u1' })
    openAdd()
    expect(screen.queryByText(/a draft/)).toBeNull()
  })

  it('bloom closes it and opens the four-tile sheet, which opens the capture', () => {
    const heard = vi.fn()
    window.addEventListener('maslow:open-capture', heard)
    mountFlow()
    openAdd()
    fireEvent.click(screen.getByRole('button', { name: /^collectbloom/ }))
    expect(screen.queryByRole('dialog', { name: 'add' })).toBeNull()
    const sheet = screen.getByRole('dialog', { name: 'add to your scroll' })
    expect(within(sheet).getAllByRole('button').filter(b => b.closest('[role=group]')).length).toBe(4)
    fireEvent.click(within(sheet).getByRole('button', { name: /^words/ }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(heard.mock.calls[0][0].detail).toEqual({ kind: 'words', onToday: true, needId: null })
    window.removeEventListener('maslow:open-capture', heard)
  })

  it('on a desktop a link from the sheet goes to the capture page', () => {
    mountFlow({ desk: true })
    openAdd()
    fireEvent.click(screen.getByRole('button', { name: /^collectbloom/ }))
    fireEvent.click(screen.getByRole('button', { name: /^link/ }))
    expect(screen.getByTestId('where').textContent).toBe('/capture')
  })

  it('Escape, the dim and close each close it', () => {
    mountFlow()
    openAdd()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    openAdd()
    fireEvent.click(document.querySelector('[data-dim]'))
    expect(screen.queryByRole('dialog')).toBeNull()
    openAdd()
    fireEvent.click(screen.getByRole('button', { name: 'close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('does not open while typing', () => {
    mountFlow({ typing: true })
    openAdd()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('gives focus back to what opened it', () => {
    const opener = document.createElement('button')
    document.body.appendChild(opener)
    opener.focus()
    const { unmount } = render(<AddChooser onWrite={() => {}} onBloom={() => {}} onClose={() => {}} />)
    expect(document.activeElement).not.toBe(opener)
    unmount()
    expect(document.activeElement).toBe(opener)
    opener.remove()
  })
})
