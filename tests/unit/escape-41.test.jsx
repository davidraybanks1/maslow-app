// Phase 41b: Escape closes one thing, the topmost. Every layer shares
// lib/escape.js: a sheet, what is open on the right side of a desktop, the
// page's focus mode. (The real page and what opens over it are walked in a
// browser, tests/e2e/desktop-side.spec.js; here they are stand-ins built on
// the same hook, under the real Sheet. Phase 49d: the side panel and the old
// write page they once stood for are gone.)
import { describe, it, expect, afterEach, vi } from 'vitest'
import { createContext, useContext, useState } from 'react'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react'
import { useEscapeLayer, escapeLayerCount } from '../../src/lib/escape'
import Sheet from '../../src/components/Sheet'

afterEach(cleanup)

const esc = (target = document.body) => fireEvent.keyDown(target, { key: 'Escape' })

function Layer({ name, on = true, log, children }) {
  useEscapeLayer(() => log(name), on)
  return <div data-layer={name}>{children}</div>
}

describe('the layers', () => {
  it('gives the key to the top layer only, in the order they were opened', () => {
    const log = vi.fn()
    function App() {
      const [n, setN] = useState(1)
      return (
        <>
          <button onClick={() => setN(n + 1)}>more</button>
          <button onClick={() => setN(n - 1)}>less</button>
          <Layer name="one" log={log} />
          <Layer name="two" on={n >= 3} log={log} />
          <Layer name="three" on={n >= 2} log={log} />
        </>
      )
    }
    render(<App />)
    esc()
    expect(log.mock.calls).toEqual([['one']])
    fireEvent.click(screen.getByText('more')) // "three" opens
    esc()
    expect(log.mock.calls.at(-1)).toEqual(['three'])
    fireEvent.click(screen.getByText('more')) // "two" opens after it, so it is on top
    esc()
    expect(log.mock.calls.at(-1)).toEqual(['two'])
    expect(log).toHaveBeenCalledTimes(3)
    fireEvent.click(screen.getByText('less')) // "two" closes
    esc()
    expect(log.mock.calls.at(-1)).toEqual(['three'])
    expect(log).toHaveBeenCalledTimes(4)
  })

  it('a parent that opens with its child in the same pass is under the child', () => {
    const log = vi.fn()
    render(<Layer name="parent" log={log}><Layer name="child" log={log} /></Layer>)
    esc()
    expect(log.mock.calls).toEqual([['child']])
  })

  it('a base layer is under the others even when it mounts after them', () => {
    const log = vi.fn()
    function Base() { useEscapeLayer(() => log('page'), true, true); return null }
    function App() {
      const [page, setPage] = useState(false)
      const [panel, setPanel] = useState(true)
      return (
        <>
          <button onClick={() => setPage(true)}>mount page</button>
          <button onClick={() => setPanel(false)}>close panel</button>
          <Layer name="panel" on={panel} log={log} />
          {page && <Base />}
        </>
      )
    }
    render(<App />)
    fireEvent.click(screen.getByText('mount page'))
    esc()
    expect(log.mock.calls).toEqual([['panel']])
    fireEvent.click(screen.getByText('close panel'))
    esc()
    expect(log.mock.calls.at(-1)).toEqual(['page'])
  })

  it('a handler changing on every render keeps its place', () => {
    const log = vi.fn()
    function Under() {
      const [n, setN] = useState(0)
      useEscapeLayer(() => log(`under ${n}`))
      return <button onClick={() => setN(n + 1)}>again</button>
    }
    render(<><Under /><Layer name="over" log={log} /></>)
    fireEvent.click(screen.getByText('again'))
    esc()
    expect(log.mock.calls).toEqual([['over']])
  })

  it('a press something inside already handled reaches no layer', () => {
    const log = vi.fn()
    render(
      <Layer name="one" log={log}>
        <input aria-label="prevents" onKeyDown={e => { if (e.key === 'Escape') e.preventDefault() }} />
        <input aria-label="stops" onKeyDown={e => { if (e.key === 'Escape') e.stopPropagation() }} />
        <input aria-label="plain" />
      </Layer>,
    )
    esc(screen.getByLabelText('prevents'))
    esc(screen.getByLabelText('stops'))
    expect(log).not.toHaveBeenCalled()
    esc(screen.getByLabelText('plain'))
    expect(log).toHaveBeenCalledTimes(1)
  })

  it('the press is used up: nothing else on window hears it as unhandled', () => {
    const seen = []
    const later = e => { if (e.key === 'Escape') seen.push(e.defaultPrevented) }
    const { unmount } = render(<Layer name="one" log={() => {}} />)
    window.addEventListener('keydown', later)
    esc()
    expect(seen).toEqual([]) // stopped at the layer
    unmount()
    esc()
    expect(seen).toEqual([false]) // no layer: the key is left alone
    window.removeEventListener('keydown', later)
  })

  it('leaves nothing behind when everything closes', () => {
    const { unmount } = render(<><Layer name="a" log={() => {}} /><Layer name="b" log={() => {}} /></>)
    expect(escapeLayerCount()).toBe(2)
    unmount()
    expect(escapeLayerCount()).toBe(0)
  })
})

describe('sheet over panel over the page', () => {
  // (the state the two stand-ins share)
  const Desk = createContext(null)
  const useDeskChrome = () => useContext(Desk)
  function DeskChromeProvider({ children }) {
    const [focus, setFocus] = useState(false)
    const [panel, setPanel] = useState(null)
    return <Desk.Provider value={{ focus, setFocus, panel, setPanel }}>{children}</Desk.Provider>
  }
  // the page: the bottom layer, Escape switches focus mode
  // (mounted after the shell, as it is when the panel's own address is opened)
  function Page() {
    const { focus, setFocus } = useDeskChrome()
    useEscapeLayer(() => setFocus(!focus), true, true)
    return <p data-testid="page">{focus ? 'focus' : 'plain'}</p>
  }
  // the panel: a layer while it is open; something in it opens a real Sheet
  // from inside its React tree
  function Shell() {
    const { focus, panel, setPanel } = useDeskChrome()
    const [sheet, setSheet] = useState(false)
    const open = !!panel && !focus
    useEscapeLayer(() => setPanel(null), open)
    return (
      <div>
        <button onClick={() => setPanel('needs')}>open needs</button>
        {open && (
          <div data-testid="panel">
            <button onClick={() => setSheet(true)}>create your own</button>
            {sheet && <Sheet label="create a need" onClose={() => setSheet(false)}><input aria-label="name" /></Sheet>}
          </div>
        )}
      </div>
    )
  }
  const setup = () => render(<DeskChromeProvider><Shell /><Page /></DeskChromeProvider>)
  const page = () => screen.getByTestId('page').textContent

  it('one Escape at a time, each closing one layer', () => {
    setup()
    fireEvent.click(screen.getByText('open needs'))
    fireEvent.click(screen.getByText('create your own'))
    expect(screen.getByRole('dialog', { name: 'create a need' })).toBeTruthy()

    // from the field in the sheet, which sits in the panel's React tree
    esc(screen.getByLabelText('name'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByTestId('panel')).toBeTruthy()
    expect(page()).toBe('plain')

    esc()
    expect(screen.queryByTestId('panel')).toBeNull()
    expect(page()).toBe('plain')

    esc()
    expect(page()).toBe('focus')
  })

  it('focus mode still switches with Escape when nothing is open', () => {
    setup()
    esc()
    expect(page()).toBe('focus')
    esc()
    expect(page()).toBe('plain')
  })

  it('with the panel open and the keys in the page, Escape closes the panel and leaves focus mode alone', () => {
    setup()
    fireEvent.click(screen.getByText('open needs'))
    esc(screen.getByTestId('page'))
    expect(screen.queryByTestId('panel')).toBeNull()
    expect(page()).toBe('plain')
  })

  it('two sheets: the later one closes first', () => {
    const closed = []
    function Two() {
      const [a, setA] = useState(true)
      const [b, setB] = useState(true)
      return (
        <>
          {a && <Sheet label="first" onClose={() => { closed.push('first'); setA(false) }}>one</Sheet>}
          {b && <Sheet label="second" onClose={() => { closed.push('second'); setB(false) }}>two</Sheet>}
        </>
      )
    }
    render(<Two />)
    act(() => { esc() })
    expect(closed).toEqual(['second'])
    act(() => { esc() })
    expect(closed).toEqual(['second', 'first'])
  })
})

describe('the source', () => {
  const walk = dir => readdirSync(dir).flatMap(f => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })
  const files = walk('src').filter(p => /\.(js|jsx)$/.test(p))
  const read = p => readFileSync(p, 'utf8')

  it('only lib/escape.js listens for Escape on document or window', () => {
    const own = []
    for (const f of files) {
      if (f.endsWith(join('lib', 'escape.js'))) continue
      const text = read(f)
      // a keydown listener added to document or window, in a file that
      // also names Escape as a key
      if (/(document|window)\.addEventListener\(\s*'keydown'/.test(text) && /e\.key\s*[!=]==\s*'Escape'/.test(text)) own.push(f)
    }
    expect(own).toEqual([])
  })

  it('the sheet, the page and what opens over it are layers', () => {
    for (const f of ['src/components/Sheet.jsx', 'src/screens/page/DeskPage.jsx', 'src/screens/page/PagePane.jsx', 'src/screens/today/useSheet.js']) {
      expect(read(f), f).toMatch(/useEscapeLayer\(/)
    }
  })
})
