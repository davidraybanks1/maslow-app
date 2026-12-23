import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup, within, fireEvent } from '@testing-library/react'
import TodayMandala, { NeedCell, NeedView, countText } from '../../src/screens/today/TodayMandala'
import DayProgress from '../../src/screens/today/DayProgress'
import { needProgress, practicePercent, extraPractices } from '../../src/lib/todayBloom'
import { placeNeeds } from '../../src/lib/mandala'

afterEach(cleanup)

const P = (need, label) => ({ id: `${need}-${label}`, need_id: need, label, kind: 'check' })
const G = (id, mode, labels) => ({ need: { id, name: id }, mode, practices: labels.map(l => P(id, l)) })
const nine = [
  G('beauty', 'exploration', ['look', 'gallery', 'jacket', 'record', 'shelf', 'light', 'colour']),
  G('play', 'appreciation', ['game', 'dance']), G('community', 'appreciation', ['call', 'dinner']),
  G('money', 'nourishment', ['budget']), G('dwelling', 'nourishment', ['tidy']), G('reflection', 'nourishment', ['journal']),
  G('nutrition', 'survival', ['water']), G('rest', 'survival', ['lights-out', 'eyes-closed', 'no-screens', 'nap']), G('movement', 'survival', ['walk']),
]
// done: practice id -> first-checked time
const doneFrom = done => (need, p) => p.id in done
const progressFrom = done => g => needProgress(g, doneFrom(done))

describe('a need cell', () => {
  const beauty = nine[0]
  it('shows one segment per required check, not per practice', () => {
    const { container } = render(<NeedCell group={beauty} progress={{ done: 1, total: 3, extra: 0, complete: false }} onOpen={() => {}} />)
    expect(container.querySelectorAll('i')).toHaveLength(3)
    expect(screen.getByText('1/3')).toBeTruthy()
  })
  it('says how many are needed today', () => {
    render(<NeedCell group={beauty} progress={{ done: 2, total: 3, extra: 0, complete: false }} onOpen={() => {}} />)
    expect(screen.getByRole('button', { name: 'beauty, exploration, 2 of 3 needed today' })).toBeTruthy()
  })
  it('inverts when met', () => {
    render(<NeedCell group={nine[7]} progress={{ done: 1, total: 1, extra: 0, complete: true }} onOpen={() => {}} />)
    const b = screen.getByRole('button', { name: 'rest, survival, 1 of 1 needed today, met' })
    expect(b.className).toMatch(/done/)
  })
  it('is not inverted partway', () => {
    render(<NeedCell group={beauty} progress={{ done: 2, total: 3, extra: 0, complete: false }} onOpen={() => {}} />)
    expect(screen.getByRole('button').className).not.toMatch(/done/)
  })
  it('shows checks past the number as "+n"', () => {
    render(<NeedCell group={nine[7]} progress={{ done: 1, total: 1, extra: 2, complete: true }} onOpen={() => {}} />)
    expect(screen.getByText('1/1 +2')).toBeTruthy()
    expect(screen.getByRole('button').getAttribute('aria-label')).toBe('rest, survival, 1 of 1 needed today, met, 2 more')
    expect(countText({ done: 3, total: 3, extra: 1 })).toBe('3/3 +1')
    expect(countText({ done: 0, total: 2, extra: 0 })).toBe('0/2')
  })
})

describe('the mandala on Today', () => {
  it('nine cells by mode, no "me" cell, no middle', () => {
    render(<TodayMandala ring={placeNeeds(nine)} progressOf={progressFrom({})} onOpenNeed={() => {}} />)
    const items = within(screen.getByRole('list', { name: 'your mandala' })).getAllByRole('listitem')
    expect(items.map(li => li.querySelector('button').getAttribute('aria-label').split(',')[0])).toEqual([
      'play', 'community', 'money', 'dwelling', 'beauty', 'reflection', 'nutrition', 'rest', 'movement',
    ])
    expect(screen.queryByText('me')).toBeNull()
    expect(screen.queryByText(/to be written/)).toBeNull()
    expect(screen.queryByText(/middle/)).toBeNull()
  })
  it('the passion cell, not yet met, is drawn like every other cell', () => {
    render(<TodayMandala ring={placeNeeds(nine)} progressOf={progressFrom({})} onOpenNeed={() => {}} />)
    const items = within(screen.getByRole('list', { name: 'your mandala' })).getAllByRole('listitem')
    const classes = items.map(li => li.querySelector('button').className)
    expect(classes[4]).toBe(classes[0])
    expect(classes[4]).not.toMatch(/centre/)
  })
  it('a fourth survive need is not on Today at all: no cell, no bench, no "show"', () => {
    const ring = placeNeeds([...nine, G('money2', 'survival', ['x'])])
    render(<TodayMandala ring={ring} progressOf={progressFrom({})} onOpenNeed={() => {}} />)
    expect(within(screen.getByRole('list', { name: 'your mandala' })).getAllByRole('listitem')).toHaveLength(9)
    expect(screen.queryByText('money2')).toBeNull()
    expect(screen.queryByText(/bench/)).toBeNull()
    expect(screen.queryByRole('button', { name: /show/ })).toBeNull()
    // and not in the percent: still 13 checks
    expect(practicePercent(ring, () => false).total).toBe(13)
  })
})

describe('the percent', () => {
  const ring = placeNeeds(nine)
  it('a fresh day: 0% and 13 segments', () => {
    render(<DayProgress percent={practicePercent(ring, doneFrom({}))} />)
    expect(screen.getByText('0%')).toBeTruthy()
    const bar = screen.getByRole('progressbar')
    expect(bar.getAttribute('aria-label')).toBe('0 of 13 checks needed today')
    expect(bar.querySelectorAll('i')).toHaveLength(13)
  })
  it('no visible label; a screen reader hears what the number is', () => {
    const { container } = render(<DayProgress percent={practicePercent(ring, doneFrom({}))} />)
    const hidden = screen.getByText('practices checked today')
    expect(hidden.className).toMatch(/srOnly/)
    expect(hidden.parentElement.textContent).toBe('practices checked today 0%')
    // the only text besides the number is the hidden label
    expect([...container.querySelectorAll('div, span')].filter(el => !el.children.length && el.textContent.trim()).map(el => el.textContent.trim())).toEqual(['practices checked today', '0%'])
  })
  it('partway: 5 of 13 is 38%', () => {
    const done = { 'beauty-look': 1, 'play-game': 1, 'play-dance': 1, 'reflection-journal': 1, 'movement-walk': 1 }
    render(<DayProgress percent={practicePercent(ring, doneFrom(done))} />)
    expect(screen.getByText('38%')).toBeTruthy()
  })
  it('everything checked, extras and all: 100%, never more', () => {
    render(<DayProgress percent={practicePercent(ring, () => true)} />)
    expect(screen.getByText('100%')).toBeTruthy()
    expect(screen.getByRole('progressbar').getAttribute('aria-label')).toBe('13 of 13 checks needed today')
  })
})

describe('which checks are extra', () => {
  const rest = nine[7]
  it('the ones after the number, by when each was first checked', () => {
    const at = { 'rest-lights-out': '2026-12-20T22:00:00Z', 'rest-eyes-closed': '2026-12-20T13:00:00Z', 'rest-no-screens': '2026-12-20T21:00:00Z' }
    const extras = extraPractices(rest, (n, p) => ({ done: p.id in at, at: at[p.id] || null }))
    // eyes-closed came first and counts; the other two are extra
    expect([...extras].sort()).toEqual([0, 2])
  })
  it('none when at or under the number', () => {
    expect(extraPractices(nine[0], (n, p) => ({ done: p.label === 'look', at: null })).size).toBe(0)
  })
})

describe('a need opened from its cell', () => {
  const fakePractices = done => ({
    expanded: {},
    statusOf: (need, p) => ({ key: p.id, kind: 'check', cfg: {}, entry: null, count: 1, done: p.id in done, firstAt: done[p.id] || null, prog: {} }),
    tap: vi.fn(),
  })
  const view = (group, done) => render(
    <NeedView group={group} ring={nine} practices={fakePractices(done)} progressOf={progressFrom(done)} lastDoneMap={new Map()} onStep={() => {}} onBack={() => {}} onEditPractice={() => {}} onOpenFocus={() => {}} />,
  )
  it('beauty, 2 of 3: three segments, every practice still there', () => {
    view(nine[0], { 'beauty-look': 'a', 'beauty-jacket': 'b' })
    expect(screen.getByText('2 of 3 needed today')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /done today|not done yet/ })).toHaveLength(7)
    expect(screen.queryByText(/check meets|checks meet/)).toBeNull()
    expect(screen.queryByText(/extra/)).toBeNull()
  })
  it('a met need: the line, and later checks tagged extra; nothing locked', () => {
    view(nine[7], { 'rest-lights-out': '2026-12-20T21:00:00Z', 'rest-eyes-closed': '2026-12-20T22:00:00Z', 'rest-no-screens': '2026-12-20T23:00:00Z' })
    expect(screen.getByText('1 of 1 needed today')).toBeTruthy()
    expect(screen.getByText('one check meets rest for the day. more checks are fine; they show in your data, they just do not change the count.')).toBeTruthy()
    expect(screen.getAllByText(/· extra$/)).toHaveLength(2)
    const nap = screen.getByRole('button', { name: 'nap, not done yet' })
    expect(nap.disabled).toBe(false)
    fireEvent.click(nap)
  })
  it('a met need of two says "two checks meet"', () => {
    view(nine[1], { 'play-game': 'a', 'play-dance': 'b' })
    expect(screen.getByText(/^two checks meet play for the day\./)).toBeTruthy()
  })
})
