import { describe, it, expect, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'
import { LANDING, afterSignInPath, RootRedirect, UnknownRedirect } from '../../src/lib/landing'

function Where() { return <div data-testid="where">{useLocation().pathname}</div> }

// The same shape as App.jsx's routes, with the real redirect components.
function app(path, onboarded = true) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<RootRedirect onboarded={onboarded} />} />
        <Route path="/today" element={<Where />} />
        <Route path="/onboarding" element={<Where />} />
        <Route path="/write" element={<Where />} />
        <Route path="/log" element={<Where />} />
        <Route path="*" element={<UnknownRedirect />} />
      </Routes>
    </MemoryRouter>,
  )
}

const WIDTHS = { phone: 390, desktop: 1440 }

describe('where a signed-in person lands', () => {
  afterEach(cleanup)

  for (const [name, width] of Object.entries(WIDTHS)) {
    it(`/ goes to /today on a ${name}`, () => {
      window.innerWidth = width
      app('/')
      expect(screen.getByTestId('where').textContent).toBe('/today')
    })
    it(`an unknown path goes to /today on a ${name}`, () => {
      window.innerWidth = width
      app('/no-such-page/at/all')
      expect(screen.getByTestId('where').textContent).toBe('/today')
    })
  }

  it('/ before onboarding still goes to the first-run flow', () => {
    app('/', false)
    expect(screen.getByTestId('where').textContent).toBe('/onboarding')
  })

  it('known old pages are left alone', () => {
    app('/write'); expect(screen.getByTestId('where').textContent).toBe('/write'); cleanup()
    app('/log'); expect(screen.getByTestId('where').textContent).toBe('/log')
  })

  it('after signing in: from the front door to /today, otherwise stay', () => {
    expect(LANDING).toBe('/today')
    for (const p of ['/', '/signin', '/onboarding']) expect(afterSignInPath(p)).toBe('/today')
    for (const p of ['/password', '/write', '/today', '/scroll']) expect(afterSignInPath(p)).toBe(null)
  })

  it('App.jsx uses these for /, sign-in and unknown paths, with no desktop detour to /write', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/App.jsx'), 'utf8')
    expect(src).toContain('<Route path="/" element={<RootRedirect onboarded={state.onboarded} />} />')
    expect(src).toContain('<Route path="*" element={<UnknownRedirect />} />')
    expect(src).toContain('afterSignInPath(location.pathname)')
    expect(src).not.toMatch(/isDesktop \? '\/write'/)
    // the writing rooms open as the overlay on a desktop too
    expect(src).not.toMatch(/navigate\('\/write', \{ state: \{ \.\.\.\(e\.detail/)
    // the catch-all is the last route
    const routes = src.match(/<Route path="[^"]+"/g)
    expect(routes[routes.length - 1]).toBe('<Route path="*"')
  })
})
