import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Headline } from '../../src/components/bloom/index.jsx'

afterEach(cleanup)

describe('the Today greeting', () => {
  it('is one heading read "welcome to today", the small label inside it', () => {
    render(<MemoryRouter><Headline size="phone" kicker="welcome to">today</Headline></MemoryRouter>)
    const h = screen.getByRole('heading', { level: 1 })
    expect(h.textContent.replace(/\.+$/, '')).toBe('welcome to today')
    expect(screen.getByRole('heading', { name: /^welcome to today/i })).toBe(h)
    const label = h.querySelector('span')
    expect(label.textContent).toBe('welcome to')
    expect(label.className).toMatch(/label/)
    expect(label.className).toMatch(/faint/)
  })

  it('stays a plain headline without one', () => {
    render(<Headline>today</Headline>)
    expect(screen.getByRole('heading', { level: 1 }).textContent.replace(/\.+$/, '')).toBe('today')
  })
})
