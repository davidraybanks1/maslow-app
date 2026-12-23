import { describe, it, expect, afterEach } from 'vitest'
import { createRef } from 'react'
import { render, screen, cleanup, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import SectionHead from '../../src/screens/today/SectionHead'
import TodayMandala from '../../src/screens/today/TodayMandala'

afterEach(cleanup)

const read = p => readFileSync(join(process.cwd(), p), 'utf8')

// Phase 36: Today's three sections (needs, blooms, write) are headed by one
// thing, SectionHead: the ink rule, then a small mono label in the gutter.
describe('the section header', () => {
  it('is an h2 in the label style, with its id, alone in its row', () => {
    const { container } = render(<SectionHead id="x-head">needs</SectionHead>)
    const h2 = screen.getByRole('heading', { level: 2, name: 'needs' })
    expect(h2.id).toBe('x-head')
    expect(h2.textContent).toBe('needs') // lowercase in the source; the style uppercases it
    expect(h2.className).toMatch(/label/)
    expect(container.firstElementChild.hasAttribute('data-section-head')).toBe(true)
    expect(container.firstElementChild.children).toHaveLength(1)
  })
  it('takes one control on the right, and hands its row to a ref', () => {
    const ref = createRef()
    const { container } = render(<SectionHead ref={ref} id="w" action={<button type="button">add</button>}>write</SectionHead>)
    const row = container.firstElementChild
    expect(ref.current).toBe(row)
    expect([...row.children].map(el => el.tagName)).toEqual(['H2', 'BUTTON'])
  })
  it('one definition: the rule, the space above it and the row are in its stylesheet, and nowhere else', () => {
    const css = read('src/screens/today/SectionHead.module.css')
    const head = css.match(/\.head \{[^}]*\}/)[0]
    expect(head).toMatch(/border-top: var\(--bloom-rule-open\)/)
    expect(head).toMatch(/margin-top: 28px/)
    expect(head).toMatch(/min-height: 44px/)
    expect(head).toMatch(/padding: 10px 0/)
    expect(css).not.toMatch(/font-size|font: \d/) // the type is the shared label's
    // write no longer has a header of its own, nor the wall a headline
    const write = read('src/screens/today/TodayWrite.module.css')
    expect(write).not.toMatch(/\.head\b|\.title\b|rule-open/)
    const today = read('src/screens/today/TodayBloom.module.css')
    expect(today).not.toMatch(/keptHeadline/)
    expect(today).not.toMatch(/800 36px/)
  })
})

describe('Today’s three headers', () => {
  const src = read('src/screens/Today.jsx')
  it('needs, blooms, write, in that order, on the phone and on the desktop', () => {
    // each layout: the needs header, the grid, the wall (headed "blooms" by
    // KeptForToday), then the write block (headed "write" by TodayWrite)
    const phone = src.slice(src.indexOf('className={bloomStyles.phone}'))
    const order = s => ['id="today-needs"', '{practiceArea}', '{kept}', '<TodayWrite '].map(x => s.indexOf(x))
    const inOrder = list => list.every((n, i) => n >= 0 && (i === 0 || n > list[i - 1]))
    expect(inOrder(order(phone))).toBe(true)
    const desk = src.slice(src.indexOf('className={bloomStyles.deskStack}'), src.indexOf('className={bloomStyles.phone}'))
    expect(inOrder(order(desk))).toBe(true)
    expect(src.match(/<SectionHead\b/g)).toHaveLength(2) // needs: phone and desktop
    expect(src).toMatch(/<SectionHead id="today-needs">needs<\/SectionHead>\s*\{practiceArea\}/)
    expect(src).toMatch(/headline="blooms"/)
    // the desktop's old words are gone; its "edit" stays, in the header's row
    expect(src).not.toMatch(/do · your mandala|do · practices/)
    expect(desk).toMatch(/action=\{<button[^\n]*>edit<\/button>\}/)
    // the wall and the write block head themselves with the same component
    expect(read('src/screens/today/KeptForToday.jsx')).toMatch(/<SectionHead id="bloom-kept"/)
    expect(read('src/screens/today/TodayWrite.jsx')).toMatch(/<SectionHead[\s\S]*?id="today-write-head"/)
  })
  it('the grid of needs is named by its header on Today, and is otherwise as it was', () => {
    const ring = [{ need: { id: 'rest', name: 'rest' }, mode: 'survival', practices: [] }]
    const progressOf = () => ({ done: 0, total: 1, complete: false, extra: 0 })
    render(<><SectionHead id="today-needs">needs</SectionHead><TodayMandala ring={ring} progressOf={progressOf} onOpenNeed={() => {}} labelledBy="today-needs" /></>)
    const grid = screen.getByRole('list', { name: 'needs' })
    expect(grid.getAttribute('aria-labelledby')).toBe('today-needs')
    expect(grid.hasAttribute('aria-label')).toBe(false)
    expect(within(grid).getAllByRole('listitem').length).toBeGreaterThan(0)
    cleanup()
    // on its own (no header given) it keeps its name
    render(<TodayMandala ring={ring} progressOf={progressOf} onOpenNeed={() => {}} />)
    expect(screen.getByRole('list', { name: 'your mandala' })).toBeTruthy()
  })
})
