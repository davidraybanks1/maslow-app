import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

// No network: the page only reads today's entries.
vi.mock('../../src/lib/store', () => ({
  todayKey: () => '2026-12-18',
  addCapture: vi.fn(),
  uploadNoteImage: vi.fn(),
  loadJournalEntries: vi.fn(() => Promise.resolve([])),
}))

const { default: BloomWrite } = await import('../../src/screens/write/BloomWrite')

const STATE = { userId: 'u-1', canvas: { rest: 'function' }, customNeeds: [], moods: [], checkins: {} }

function mount(variant, onClose) {
  return render(
    <MemoryRouter>
      <BloomWrite state={STATE} variant={variant} onClose={onClose} />
    </MemoryRouter>,
  )
}

function listen() {
  const seen = []
  const on = e => seen.push(e.detail)
  window.addEventListener('maslow:open-shapes', on)
  return { seen, stop: () => window.removeEventListener('maslow:open-shapes', on) }
}

describe('the writing rooms from write', () => {
  afterEach(cleanup)

  it('the desktop page has a button that opens the rooms, and no link to /write', () => {
    const { container } = mount('page')
    expect(container.querySelector('a[href="/write"]')).toBeNull()
    expect(screen.queryByText(/old writing page/)).toBeNull()
    const ev = listen()
    const btn = screen.getByRole('button', { name: 'the writing rooms →' })
    fireEvent.click(btn)
    ev.stop()
    expect(ev.seen).toEqual([{}])
  })

  it('the phone sheet still closes itself and opens the rooms, as before', () => {
    const onClose = vi.fn()
    mount('sheet', onClose)
    const ev = listen()
    fireEvent.click(screen.getByRole('button', { name: 'the writing rooms →' }))
    ev.stop()
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(ev.seen).toEqual([{}])
  })

  it('both use the same label and the same look', () => {
    const page = mount('page').container.querySelector('button.roomsBtn, button[class*="roomsBtn"]')
    cleanup()
    const sheet = mount('sheet', () => {}).container.querySelector('button.roomsBtn, button[class*="roomsBtn"]')
    expect(page?.textContent).toBe('the writing rooms →')
    expect(sheet?.textContent).toBe('the writing rooms →')
  })
})
