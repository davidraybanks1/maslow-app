import { describe, it, expect, afterEach } from 'vitest'
import { useState } from 'react'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import OverBody from '../../src/components/OverBody'
import { OverHostContext, frameSize } from '../../src/lib/overHost'
import { useFrameFocusTrap, tabStops } from '../../src/lib/frameFocus'

afterEach(cleanup)

// Phase 49a: on a desktop the phone app is a sidebar. What a phone draws into
// <body> is drawn into the sidebar's host; the photo editor into the page's.
function Desk({ children }) {
  const [frame, setFrame] = useState(null)
  const [page, setPage] = useState(null)
  return (
    <OverHostContext.Provider value={{ frame, page }}>
      <div data-frame="" data-testid="frame" style={{ width: 400 }}>
        {children}
        <div ref={setFrame} data-testid="frame-host" />
      </div>
      <main data-page=""><div ref={setPage} data-testid="page-host" /></main>
    </OverHostContext.Provider>
  )
}

describe('where things over the page are drawn', () => {
  it('a phone (no hosts): <body>', () => {
    render(<OverBody><p>over</p></OverBody>)
    expect(screen.getByText('over').parentElement).toBe(document.body)
  })

  it('a desktop: the sidebar’s host, once it is on the page', () => {
    render(<Desk><OverBody><p>over</p></OverBody></Desk>)
    expect(screen.getByText('over').parentElement).toBe(screen.getByTestId('frame-host'))
    expect(screen.getByTestId('frame').contains(screen.getByText('over'))).toBe(true)
  })

  it('a desktop, side="page": the right side’s host (the photo editor needs room)', () => {
    render(<Desk><OverBody side="page"><p>editor</p></OverBody></Desk>)
    expect(screen.getByText('editor').parentElement).toBe(screen.getByTestId('page-host'))
    expect(screen.getByTestId('frame').contains(screen.getByText('editor'))).toBe(false)
  })

  it('a desktop whose host is not there yet draws nothing, never into <body>', () => {
    render(<OverHostContext.Provider value={{ frame: null, page: null }}><OverBody><p>over</p></OverBody></OverHostContext.Provider>)
    expect(screen.queryByText('over')).toBeNull()
  })

  it('nothing in the app draws into <body> on its own any more: one helper', () => {
    const files = []
    const walk = dir => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p); else if (/\.jsx?$/.test(f)) files.push(p) } }
    walk(join(process.cwd(), 'src'))
    const own = files.filter(p => /createPortal\(/.test(readFileSync(p, 'utf8'))).map(p => p.split('/src/')[1]).sort()
    // OverBody is the helper; SignalBar's is one line that is only read
    // aloud; ProfileMenu's is the old desk strip's panel (removed in 49d)
    expect(own).toEqual(['components/OverBody.jsx', 'components/ProfileMenu.jsx', 'components/bloom/SignalBar.jsx'])
    expect(readFileSync(join(process.cwd(), 'src/components/bloom/OverlayEditor.jsx'), 'utf8')).toMatch(/<OverBody side="page">/)
  })

  it('the frame’s size is the sidebar’s on a desktop, the window’s on a phone', () => {
    expect(frameSize()).toEqual({ w: window.innerWidth, h: window.innerHeight })
    render(<div data-frame="" />)
    const el = document.querySelector('[data-frame]')
    Object.defineProperty(el, 'clientWidth', { value: 400 })
    Object.defineProperty(el, 'clientHeight', { value: 900 })
    expect(frameSize()).toEqual({ w: 400, h: 900 })
  })
})

describe('a dialog in the sidebar keeps Tab', () => {
  function Trap({ on = true }) {
    useFrameFocusTrap(on)
    return (
      <>
        <div data-frame="">
          <button type="button">behind</button>
          <div role="dialog" aria-label="open">
            <button type="button">one</button>
            <button type="button" disabled>off</button>
            <button type="button">two</button>
          </div>
        </div>
        <main data-page=""><textarea aria-label="your page" /></main>
      </>
    )
  }
  // (jsdom lays nothing out: every element counts as shown)
  const show = () => { for (const el of document.querySelectorAll('button, textarea, [role="dialog"]')) el.getClientRects = () => [{ width: 1, height: 1 }] }
  const tab = shift => fireEvent.keyDown(document.activeElement || document.body, { key: 'Tab', shiftKey: !!shift })
  const name = () => document.activeElement.textContent || document.activeElement.getAttribute('aria-label')

  it('goes round the dialog, both ways, skipping what is off', () => {
    render(<Trap />)
    show()
    expect(tabStops(screen.getByRole('dialog')).map(b => b.textContent)).toEqual(['one', 'two'])
    screen.getByText('behind').focus()
    tab(); expect(name()).toBe('one')
    tab(); expect(name()).toBe('two')
    tab(); expect(name()).toBe('one')
    tab(true); expect(name()).toBe('two')
  })

  it('leaves Tab alone when the cursor is in the page on the right', () => {
    render(<Trap />)
    show()
    screen.getByLabelText('your page').focus()
    const e = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    document.activeElement.dispatchEvent(e)
    expect(e.defaultPrevented).toBe(false)
    expect(name()).toBe('your page')
  })

  it('is never on for a phone', () => {
    render(<Trap on={false} />)
    show()
    screen.getByText('behind').focus()
    const e = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    document.activeElement.dispatchEvent(e)
    expect(e.defaultPrevented).toBe(false)
  })
})
