import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Phase 45b: the quiet bar, the words for a save that could not go, and a
// load that failed. The outbox is a made-up one: how many wait, since when.

const box = { count: 0, oldest: null, failing: false, user: 'u1', aside: [] }
vi.mock('../../src/lib/sync', () => ({
  NEEDS_SIGNAL: 'this needs a signal. try again when you have one.',
  outbox: { status: () => ({ count: box.count, oldest: box.oldest, failing: box.failing, sending: false }), user: () => box.user },
  readSetAside: () => box.aside,
  clearSetAside: () => { box.aside = []; window.dispatchEvent(new CustomEvent('maslow:set-aside')) },
}))

const { default: SignalBar, NeedsSignal } = await import('../../src/components/bloom/SignalBar')
const { forgetSignal, signalWords, WAIT_MS, SENT_MS } = await import('../../src/lib/signal')
const { default: SignalNotices, notSavedWords } = await import('../../src/components/bloom/SignalNotices')
const real = await vi.importActual('../../src/lib/sync')

const online = on => Object.defineProperty(window.navigator, 'onLine', { value: on, configurable: true })
const waits = (count, ago = 0) => { box.count = count; box.oldest = count ? Date.now() - ago : null; act(() => { window.dispatchEvent(new CustomEvent('maslow:outbox')) }) }
const pass = ms => act(() => { vi.advanceTimersByTime(ms) })
const bar = () => document.querySelector('[data-signal-bar]')
const said = () => document.querySelector('[data-signal-said]').textContent

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  vi.setSystemTime(new Date(2026, 2, 2, 10, 0))
  Object.assign(box, { count: 0, oldest: null, failing: false, user: 'u1', aside: [] })
  forgetSignal()
  online(true)
})
afterEach(() => { cleanup(); vi.useRealTimers(); online(true) })

describe('the quiet bar', () => {
  it('says nothing while nothing waits, and nothing for an ordinary save', () => {
    render(<SignalBar />)
    expect(bar()).toBeNull()
    waits(1)
    pass(1500)
    expect(bar()).toBeNull()
    // gone before three seconds: it was never shown, and "all sent." is not said either
    waits(0)
    pass(5000)
    expect(bar()).toBeNull()
    expect(said()).toBe('')
  })

  it('after about three seconds: "no signal" when the phone says it is offline', () => {
    expect(WAIT_MS).toBe(3000)
    online(false)
    render(<SignalBar />)
    waits(5)
    pass(2900)
    expect(bar()).toBeNull()
    pass(200)
    expect(bar().textContent).toContain('no signal. 5 things kept on this phone.')
    expect(bar().dataset.signalBar).toBe('offline')
  })

  it('"not sent yet" when it says it is online and they still wait', () => {
    render(<SignalBar />)
    waits(5, 4000)
    expect(bar().textContent).toContain('not sent yet. 5 things kept on this phone.')
    // the phone changes its mind: the words follow
    online(false)
    act(() => { window.dispatchEvent(new Event('offline')) })
    expect(bar().textContent).toContain('no signal. 5 things kept on this phone.')
  })

  it('one thing reads as one', () => {
    expect(signalWords({ kind: 'offline', count: 1 })).toBe('no signal. 1 thing kept on this phone.')
    expect(signalWords({ kind: 'unsent', count: 1 })).toBe('not sent yet. 1 thing kept on this phone.')
    expect(signalWords({ kind: 'unsent', count: 12 })).toBe('not sent yet. 12 things kept on this phone.')
    expect(signalWords({ kind: null, count: 0 })).toBe('')
  })

  it('once they have gone: "all sent." for two seconds, then nothing', () => {
    expect(SENT_MS).toBe(2000)
    render(<SignalBar />)
    waits(3, 4000)
    waits(2, 4000)
    waits(0)
    expect(bar().textContent).toBe('all sent.')
    expect(screen.queryByRole('button', { name: 'hide this' })).toBeNull()
    pass(1900)
    expect(bar().textContent).toBe('all sent.')
    pass(200)
    expect(bar()).toBeNull()
  })

  it('✕ hides it until the number goes up', () => {
    render(<SignalBar />)
    waits(5, 4000)
    fireEvent.click(screen.getByRole('button', { name: 'hide this' }))
    expect(bar()).toBeNull()
    // the same number, and a smaller one: still hidden
    waits(5, 6000)
    waits(4, 6000)
    pass(10000)
    expect(bar()).toBeNull()
    // one more thing: it is back
    waits(5, 8000)
    expect(bar().textContent).toContain('5 things kept on this phone.')
  })

  it('hidden and then all sent: nothing is said', () => {
    render(<SignalBar />)
    waits(2, 4000)
    fireEvent.click(screen.getByRole('button', { name: 'hide this' }))
    waits(0)
    expect(bar()).toBeNull()
  })

  it('is read out politely once when it comes, not each time the number changes', () => {
    render(<SignalBar />)
    const live = document.querySelector('[data-signal-said]')
    expect(live.getAttribute('role')).toBe('status')
    expect(live.getAttribute('aria-live')).toBe('polite')
    waits(2, 4000)
    expect(said()).toBe('not sent yet. 2 things kept on this phone.')
    // the strip itself is not a live region
    expect(bar().getAttribute('role')).toBeNull()
    expect(bar().getAttribute('aria-live')).toBeNull()
    waits(3, 4000)
    waits(4, 4000)
    online(false)
    act(() => { window.dispatchEvent(new Event('offline')) })
    expect(bar().textContent).toContain('no signal. 4 things')
    expect(said()).toBe('not sent yet. 2 things kept on this phone.')
    waits(0)
    expect(said()).toBe('all sent.')
    pass(2100)
    expect(said()).toBe('')
  })

  it('does not come or go while a finger is down, or while the page is scrolled away from it', () => {
    const scroller = document.createElement('div')
    scroller.setAttribute('data-scroll', '')
    document.body.appendChild(scroller)
    try {
      render(<SignalBar />)
      // a finger is down when it is due
      act(() => { window.dispatchEvent(Object.assign(new Event('touchstart'), { touches: [{}] })) })
      waits(3, 4000)
      expect(bar()).toBeNull()
      act(() => { window.dispatchEvent(Object.assign(new Event('touchend'), { touches: [] })) })
      expect(bar().textContent).toContain('3 things')
      // its words change at once, whatever the finger is doing
      act(() => { window.dispatchEvent(Object.assign(new Event('touchstart'), { touches: [{}] })) })
      waits(4, 4000)
      expect(bar().textContent).toContain('4 things')
      // and it does not go under a finger either
      waits(0)
      pass(2500)
      expect(bar()).not.toBeNull()
      act(() => { window.dispatchEvent(Object.assign(new Event('touchend'), { touches: [] })) })
      expect(bar()).toBeNull()
      // scrolled down the page: it comes when the page is back at its top
      scroller.scrollTop = 300
      waits(2, 4000)
      expect(bar()).toBeNull()
      scroller.scrollTop = 0
      act(() => { scroller.dispatchEvent(new Event('scroll')) })
      expect(bar().textContent).toContain('2 things')
    } finally {
      scroller.remove()
    }
  })

  it('words the server refused and that are set aside: said, with a way to see them and to be done', () => {
    box.aside = [{ text: 'made-up words one', at: 1 }, { text: 'made-up words two', at: 2 }]
    render(<SignalBar />)
    expect(bar().textContent).toContain('2 things you wrote were not saved.')
    fireEvent.click(screen.getByRole('button', { name: 'see' }))
    const sheet = screen.getByRole('dialog', { name: 'not saved' })
    expect(sheet.textContent).toContain('made-up words one')
    expect(sheet.textContent).toContain('made-up words two')
    expect(screen.getAllByRole('button', { name: 'copy' })).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'i’m done with these' }))
    expect(bar()).toBeNull()
  })
})

describe('a load that failed', () => {
  it('says so, with "try again", and never that there is nothing', () => {
    const again = vi.fn()
    render(<NeedsSignal onRetry={again} />)
    expect(screen.getByRole('status').textContent).toBe('this needs a signal to load. try again')
    fireEvent.click(screen.getByRole('button', { name: 'try again' }))
    expect(again).toHaveBeenCalledTimes(1)
  })
})

describe('a save that did not go', () => {
  const own = 'couldn’t save that. try again.'
  const SIGNAL = 'this needs a signal. try again when you have one.'
  it('with no connection: "this needs a signal. try again when you have one."', () => {
    expect(real.NEEDS_SIGNAL).toBe(SIGNAL)
    expect(real.failedWords({ message: 'TypeError: Failed to fetch' }, own)).toBe(SIGNAL)
    expect(real.failedWords({ message: 'TypeError: Load failed' }, own)).toBe(SIGNAL)
    expect(real.failedWords({ message: 'NetworkError when attempting to fetch resource.' }, own)).toBe(SIGNAL)
    expect(real.failedWords(real.needsSignal(), own)).toBe(SIGNAL)
    online(false)
    expect(real.failedWords(null, own)).toBe(SIGNAL)
    expect(real.failedWords({ code: '23514', message: 'no' }, own)).toBe(SIGNAL)
  })
  it('any other failure keeps the screen’s own words; a full phone says that', () => {
    expect(real.failedWords({ code: '23514', message: 'violates check constraint' }, own)).toBe(own)
    expect(real.failedWords(null, own)).toBe(own)
    expect(real.failedWords(real.notKept(), own)).toBe('this phone is full, so that was not kept.')
  })
  it('the app’s notice says what was not saved, never what it said', () => {
    expect(notSavedWords({ kind: 'journal.add', words: 'draft' })).toBe('a line was not saved. it is back as your draft.')
    expect(notSavedWords({ kind: 'journal.add', words: 'aside' })).toBe('something you wrote was not saved. it is kept on this phone.')
    expect(notSavedWords({ kind: 'journal.add', words: null })).toBe('something you wrote was not saved.')
    expect(notSavedWords({ kind: 'mood.set' })).toBe('how you felt was not saved.')
    expect(notSavedWords({ kind: 'checkin.add' })).toBe('a check was not saved.')
    render(<SignalNotices />)
    act(() => { window.dispatchEvent(new CustomEvent('maslow:needs-signal')) })
    expect(screen.getByRole('status').textContent).toBe(SIGNAL)
    act(() => { window.dispatchEvent(new CustomEvent('maslow:outbox-full')) })
    expect(screen.getByRole('status').textContent).toBe('this phone is full, so that was not kept.')
    act(() => { window.dispatchEvent(new CustomEvent('maslow:not-saved', { detail: { kind: 'checkin.add', words: null } })) })
    expect(screen.getByRole('status').textContent).toBe('a check was not saved.')
    pass(5100)
    expect(screen.getByRole('status').textContent).toBe('')
  })
})

describe('the copy and the styling', () => {
  const src = p => readFileSync(join(__dirname, '../..', p), 'utf8')
  it('is lowercase and plain, and promises nothing', () => {
    const copy = [
      signalWords({ kind: 'offline', count: 5 }), signalWords({ kind: 'unsent', count: 5 }), signalWords({ kind: 'sent', count: 0 }), signalWords({ kind: 'aside', count: 2 }),
      real.NEEDS_SIGNAL, real.notKept().message, 'this needs a signal to load.', 'try again',
      ...['draft', 'aside', null].map(words => notSavedWords({ kind: 'journal.add', words })), notSavedWords({ kind: 'mood.set' }), notSavedWords({ kind: 'checkin.add' }),
    ]
    for (const line of copy) {
      expect(line, line).toBe(line.toLowerCase())
      expect(line, line).not.toMatch(/anxi|streak|sorry|oops|!|\bfail|error/i)
    }
  })
  it('bloom tokens only, and no type under 12px', () => {
    const css = src('src/components/bloom/SignalBar.module.css').replace(/\/\*[\s\S]*?\*\//g, '')
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i)
    expect(css).not.toMatch(/--loam-/)
    for (const m of css.matchAll(/font(?:-size)?:[^;]*?(\d+(?:\.\d+)?)px/g)) expect(Number(m[1]), m[0]).toBeGreaterThanOrEqual(12)
    expect(css).toMatch(/var\(--bloom-ink\)/)
    expect(css).toMatch(/var\(--bloom-label\)/)
  })
  // (phase 49: a desktop draws these same screens in its sidebar, so the bar
  // is there too; the old desktop frame and its own copy of the bar are gone)
  it('the bar is on today, threads and data', () => {
    for (const f of ['src/screens/Today.jsx', 'src/screens/Threads.jsx', 'src/screens/threads/ThreadsFrame.jsx', 'src/screens/data/DataBloom.jsx']) {
      expect(src(f), f).toMatch(/phoneTop[\s\S]{0,400}?<SignalBar \/>/)
    }
    expect(src('src/components/bloom/index.jsx')).not.toMatch(/SIGNAL_SCREENS|BloomDesk/)
  })
})
