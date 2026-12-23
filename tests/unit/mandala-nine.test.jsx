import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup, within, fireEvent } from '@testing-library/react'
import TodayMandala, { NeedCell, NeedView, cellLabel } from '../../src/screens/today/TodayMandala'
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
  })
  it('shows no count in figures: the mode, the name and the bar, nothing else', () => {
    const { container } = render(<NeedCell group={beauty} progress={{ done: 1, total: 3, extra: 0, complete: false }} onOpen={() => {}} />)
    expect(container.textContent).toBe('explorationbeauty')
    expect(container.textContent).not.toMatch(/\d\s*\/\s*\d/)
    // the bar is the last thing in the tile, straight after the name
    const kids = [...screen.getByRole('button').children]
    expect(kids).toHaveLength(3)
    expect(kids[1].textContent).toBe('beauty')
    expect(kids[2].querySelectorAll('i')).toHaveLength(3)
  })
  it('its name says the progress in words', () => {
    render(<NeedCell group={nine[2]} progress={{ done: 0, total: 2, extra: 0, complete: false }} onOpen={() => {}} />)
    expect(screen.getByRole('button', { name: 'community, joy, 0 of 2 done today' })).toBeTruthy()
    cleanup()
    render(<NeedCell group={beauty} progress={{ done: 2, total: 3, extra: 0, complete: false }} onOpen={() => {}} />)
    expect(screen.getByRole('button', { name: 'beauty, exploration, 2 of 3 done today' })).toBeTruthy()
  })
  it('inverts when met', () => {
    render(<NeedCell group={nine[7]} progress={{ done: 1, total: 1, extra: 0, complete: true }} onOpen={() => {}} />)
    const b = screen.getByRole('button', { name: 'rest, survival, 1 of 1 done today, met' })
    expect(b.className).toMatch(/done/)
  })
  it('is not inverted partway', () => {
    render(<NeedCell group={beauty} progress={{ done: 2, total: 3, extra: 0, complete: false }} onOpen={() => {}} />)
    expect(screen.getByRole('button').className).not.toMatch(/done/)
  })
  it('checks past the number are said, not shown', () => {
    const { container } = render(<NeedCell group={nine[7]} progress={{ done: 1, total: 1, extra: 2, complete: true }} onOpen={() => {}} />)
    expect(container.textContent).toBe('survivalrest')
    expect(screen.getByRole('button').getAttribute('aria-label')).toBe('rest, survival, 1 of 1 done today, met, 2 more')
    expect(cellLabel(nine[3], { done: 0, total: 1, extra: 0, complete: false })).toBe('money, function, 0 of 1 done today')
  })
})

describe('the mandala on Today', () => {
  it('nine cells by mode, no "me" cell, no middle', () => {
    render(<TodayMandala ring={placeNeeds(nine)} progressOf={progressFrom({})} onOpenNeed={() => {}} />)
    const items = within(screen.getByRole('list', { name: 'your mandala' })).getAllByRole('listitem')
    expect(items.map(li => li.querySelector('button').getAttribute('aria-label').split(',')[0])).toEqual([
      'beauty', 'play', 'community', 'money', 'dwelling', 'reflection', 'nutrition', 'rest', 'movement',
    ])
    expect(screen.queryByText('me')).toBeNull()
    expect(screen.queryByText(/to be written/)).toBeNull()
    expect(screen.queryByText(/middle/)).toBeNull()
  })
  it('each tile carries its mode’s word, cascading 1, 2, 3, 3', () => {
    render(<TodayMandala ring={placeNeeds(nine)} progressOf={progressFrom({})} onOpenNeed={() => {}} />)
    const items = within(screen.getByRole('list', { name: 'your mandala' })).getAllByRole('listitem')
    expect(items.map(li => li.querySelector('button').firstElementChild.textContent)).toEqual([
      'exploration', 'joy', 'joy', 'function', 'function', 'function', 'survival', 'survival', 'survival',
    ])
  })
  it('no tile holds an "n/n" count, and each one’s name still says its progress', () => {
    const done = { 'beauty-look': 1, 'play-game': 1, 'play-dance': 1, 'rest-nap': 1 }
    render(<TodayMandala ring={placeNeeds(nine)} progressOf={progressFrom(done)} onOpenNeed={() => {}} />)
    const list = screen.getByRole('list', { name: 'your mandala' })
    expect(list.textContent).not.toMatch(/\d/)
    expect(within(list).getAllByRole('listitem').map(li => li.querySelector('button').getAttribute('aria-label'))).toEqual([
      'beauty, exploration, 1 of 3 done today',
      'play, joy, 2 of 2 done today, met',
      'community, joy, 0 of 2 done today',
      'money, function, 0 of 1 done today',
      'dwelling, function, 0 of 1 done today',
      'reflection, function, 0 of 1 done today',
      'nutrition, survival, 0 of 1 done today',
      'rest, survival, 1 of 1 done today, met',
      'movement, survival, 0 of 1 done today',
    ])
  })
  it('a partly filled canvas: the empty places stay in the cascade', () => {
    const some = [nine[1], nine[3], nine[4], nine[7]]
    render(<TodayMandala ring={placeNeeds(some)} progressOf={progressFrom({})} onOpenNeed={() => {}} />)
    // an empty place is a blank cell, hidden from a screen reader
    const places = [...screen.getByRole('list', { name: 'your mandala' }).children]
    expect(places).toHaveLength(9)
    expect(places.filter(el => el.getAttribute('aria-hidden') === 'true')).toHaveLength(5)
    expect(places.map(el => el.querySelector('button')?.getAttribute('aria-label').split(',')[0] || null)).toEqual([
      null, 'play', null, 'money', 'dwelling', null, 'rest', null, null,
    ])
  })
  it('no cell is special: the first and the centre are drawn like every other', () => {
    render(<TodayMandala ring={placeNeeds(nine)} progressOf={progressFrom({})} onOpenNeed={() => {}} />)
    const items = within(screen.getByRole('list', { name: 'your mandala' })).getAllByRole('listitem')
    const classes = items.map(li => li.querySelector('button').className)
    expect(new Set(classes).size).toBe(1)
    expect(classes[0]).not.toMatch(/centre/)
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
