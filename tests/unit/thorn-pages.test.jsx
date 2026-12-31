import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'

// Phases 52c and 52d: where thorns live, one opened, what keeps coming up
// and a belief, against a made-up server that nothing reaches (the phone
// holds it all). Every word here is made up.

const net = { session: { user: { id: 'u1' } }, asked: [] }
vi.mock('../../src/lib/supabase', () => {
  const from = table => {
    const api = {
      select: () => api, insert: () => api, upsert: () => api, delete: () => api, update: () => api,
      eq: () => api, order: () => api, limit: () => api, abortSignal: () => api, single: () => api, maybeSingle: () => api,
      then: (ok, bad) => { net.asked.push(table); return Promise.resolve({ data: null, error: { message: 'TypeError: Failed to fetch', code: '' }, status: 0 }).then(ok, bad) },
    }
    return api
  }
  return { supabase: { from, auth: { getSession: async () => ({ data: { session: net.session } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) }, storage: { from: () => ({}) } } }
})
vi.mock('@sentry/capacitor', () => {
  const note = vi.fn()
  return { captureException: note, captureMessage: note, addBreadcrumb: note, setContext: note, setExtra: note, setTag: note, withScope: () => {}, setUser: () => {}, init: () => {} }
})

import ThornsPage from '../../src/screens/thorns/ThornsPage'
import ThornOpen from '../../src/screens/thorns/ThornOpen'
import PatternsPage from '../../src/screens/thorns/PatternsPage'
import BeliefPage from '../../src/screens/thorns/BeliefPage'
import Common from '../../src/screens/thorns/Common'
import GrewFrom, { ThornsFor } from '../../src/screens/thorns/GrewFrom'
import { forgetThorns } from '../../src/screens/thorns/useThorns'
import { thornWhen, habitWords, thornPath } from '../../src/screens/thorns/thornWords'
import { saveThorn, saveBelief, waitingThorns, waitingBeliefs } from '../../src/lib/thornStore'
import { outbox } from '../../src/lib/sync'

const ON = { userId: 'u1', thornsOn: true, canvas: {}, profile: { name: 'made up' } }
const OFF = { ...ON, thornsOn: false }
const settle = async () => { await act(async () => { await new Promise(r => setTimeout(r, 5)) }) }
const kinds = () => outbox.waiting('u1').map(o => o.kind)
let n = 0
// a made-up thorn, kept on the phone
const thorn = (more = {}) => {
  n += 1
  const at = more.created_at || `2026-12-${String(10 + n).padStart(2, '0')}T23:10:00`
  return saveThorn('u1', { thought: `made-up thought ${n}`, date_key: at.slice(0, 10), slot: 'night', created_at: new Date(at).toISOString(), ...more }).data
}
let where
function Where() { where = useLocation(); return null }
const show = (path, state = ON, entries = [path]) => render(
  <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
    <Where />
    <ThornsFor.Provider value={state.thornsOn ? state : null}>
      <Routes>
        <Route path="/threads" element={<p>threads</p>} />
        <Route path="/thorn" element={<p>the steps</p>} />
        <Route path="/threads/thorns" element={<ThornsPage state={state} />} />
        <Route path="/threads/thorns/patterns" element={<PatternsPage state={state} />} />
        <Route path="/threads/thorns/belief/:id" element={<BeliefPage state={state} />} />
        <Route path="/threads/thorns/:id" element={<ThornOpen state={state} />} />
        <Route path="/rose" element={<GrewFrom roseId="rose-1" />} />
      </Routes>
    </ThornsFor.Provider>
  </MemoryRouter>,
)

beforeEach(() => {
  localStorage.clear()
  n = 0
  net.asked = []
  forgetThorns()
  outbox.use('u1')
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  outbox.use(null)
  vi.restoreAllMocks()
})

describe('the day and the part of the day', () => {
  const at = (day, hour, slot) => ({ date_key: day, slot, created_at: new Date(`${day}T${String(hour).padStart(2, '0')}:00:00`).toISOString() })
  it('today and yesterday are said in words, anything older by its date', () => {
    expect(thornWhen(at('2026-12-30', 9, 'morning'), '2026-12-30')).toBe('this morning')
    expect(thornWhen(at('2026-12-30', 23, 'night'), '2026-12-30')).toBe('tonight')
    expect(thornWhen(at('2026-12-30', 2, 'night'), '2026-12-30')).toBe('last night')
    expect(thornWhen(at('2026-12-29', 23, 'night'), '2026-12-30')).toBe('last night')
    expect(thornWhen(at('2026-12-29', 15, 'afternoon'), '2026-12-30')).toBe('yesterday afternoon')
    expect(thornWhen(at('2026-12-21', 19, 'evening'), '2026-12-30')).toBe('dec 21 · evening')
    expect(thornWhen({ date_key: '2026-12-21' }, '2026-12-30')).toBe('dec 21')
    // the first of a month has a yesterday too
    expect(thornWhen(at('2026-11-30', 9, 'morning'), '2026-12-01')).toBe('yesterday morning')
  })
  it('habits by their names, and an address that holds an id only', () => {
    expect(habitWords({ habits: ['worst', 'mind_reading', 'not one'] })).toBe('expecting the worst · mind reading')
    expect(habitWords({})).toBe('')
    expect(thornPath('abc-1')).toBe('/threads/thorns/abc-1')
  })
})

describe('the thorns page', () => {
  it('is not there for an account without thorns, and asks for nothing', async () => {
    show('/threads/thorns', OFF)
    await settle()
    expect(screen.getByText('threads')).toBeTruthy()
    expect(net.asked.filter(t => t === 'thorns' || t === 'beliefs')).toEqual([])
    cleanup()
    for (const path of ['/threads/thorns/x1', '/threads/thorns/patterns', '/threads/thorns/belief/b1']) {
      show(path, OFF)
      await settle()
      expect(screen.getByText('threads'), path).toBeTruthy()
      cleanup()
    }
    expect(net.asked.filter(t => t === 'thorns' || t === 'beliefs')).toEqual([])
  })
  it('newest first, each with its day, its habits and its two answers or "not looked at yet"', async () => {
    const a = thorn({ habits: ['worst', 'should'], true_before: 8, true_after: 5, looked_at: '2026-12-11T23:30:00Z' })
    const b = thorn({ true_before: 7 })
    const c = thorn({ true_before: 9, looked_at: '2026-12-13T23:30:00Z' })
    show('/threads/thorns')
    await settle()
    expect(document.querySelector('[data-thorns-count]').textContent).toBe('3, only here. never on today.')
    const items = [...document.querySelectorAll('[data-thorn]')]
    expect(items.map(el => el.dataset.thorn)).toEqual([c.id, b.id, a.id])
    // both answers
    expect(within(items[2]).getByText('8 → 5')).toBeTruthy()
    expect(within(items[2]).getByText('expecting the worst · should')).toBeTruthy()
    expect(within(items[2]).queryByText('not looked at yet')).toBeNull()
    expect(items[2].querySelector('[data-thorn-look]')).toBeNull()
    // kept for later
    expect(within(items[1]).getByText('not looked at yet')).toBeTruthy()
    expect(items[1].querySelector('[data-thorn-change]')).toBeNull()
    // looked at, with one answer: neither is said
    expect(items[0].querySelector('[data-thorn-change]')).toBeNull()
    expect(within(items[0]).queryByText('not looked at yet')).toBeNull()
    // "look at it" goes to the steps from the second, and the address does not say which
    fireEvent.click(items[1].querySelector('[data-thorn-look]'))
    expect(where.pathname).toBe('/thorn')
    expect(where.state).toEqual({ mode: 'again', id: b.id, step: 2 })
  })
  it('with none that could be loaded it does not say there are none, and with one it is "1"', async () => {
    show('/threads/thorns')
    await settle()
    expect(screen.queryByText('no thorns here.')).toBeNull()
    expect(document.querySelector('[data-thorns-count]')).toBeNull()
    cleanup()
    thorn()
    show('/threads/thorns')
    await settle()
    expect(document.querySelector('[data-thorns-count]').textContent).toBe('1, only here. never on today.')
  })
  it('nothing on it praises, counts days or reminds', async () => {
    for (let i = 0; i < 6; i++) thorn({ habits: ['worst'], true_before: 8, true_after: 3, looked_at: '2026-12-20T10:00:00Z' })
    show('/threads/thorns')
    await settle()
    const text = document.body.textContent.toLowerCase()
    for (const word of ['well done', 'great', 'streak', 'score', 'in a row', 'remind', 'goal', 'therapy', 'cbt', 'symptom', 'disorder', 'distortion', 'better']) expect(text, word).not.toContain(word)
  })
})

describe('one opened', () => {
  it('everything it holds, in the order of the steps, and only what was answered', async () => {
    const t = thorn({ situation: 'made-up place', feelings: ['small', 'flat'], true_before: 8, facts_for: [{ text: 'made-up fact for' }], facts_other: [{ text: 'made-up fact against' }], habits: ['all_on_me'], fairer: 'made-up fairer words', fairer_true: 7, true_after: 5, looked_at: '2026-12-11T23:30:00Z' })
    show(thornPath(t.id))
    await settle()
    const page = document.querySelector('[data-thorn-opened]')
    const text = page.textContent
    const order = [t.thought, 'made-up place', 'small', 'flat', '8 of 10', 'made-up fact for', 'made-up fact against', 'all on me', 'made-up fairer words', '7 of 10', '5 of 10']
    let at = -1
    for (const word of order) { const i = text.indexOf(word, at + 1); expect(i, word).toBeGreaterThan(at); at = i }
    expect(document.activeElement).toBe(page.querySelector('[data-thorn-words]'))
    cleanup()
    const bare = thorn()
    show(thornPath(bare.id))
    await settle()
    const words = document.querySelector('[data-thorn-opened]').textContent
    for (const absent of ['what was going on', 'how it felt', 'how true', 'what makes it feel true', 'what doesn’t fit it', 'its habits', 'a fairer way']) expect(words, absent).not.toContain(absent)
    // no way to the next or the last one
    expect(document.querySelector('[data-thorn-opened]').querySelectorAll('button').length).toBe(4)
  })
  it('"look at it again" is the steps from the second, "edit" from the first', async () => {
    const t = thorn({ true_before: 8 })
    show(thornPath(t.id))
    await settle()
    fireEvent.click(document.querySelector('[data-thorn-again]'))
    expect(where.pathname).toBe('/thorn')
    expect(where.state).toEqual({ mode: 'again', id: t.id, step: 2 })
    cleanup()
    show(thornPath(t.id))
    await settle()
    fireEvent.click(document.querySelector('[data-thorn-edit]'))
    expect(where.state).toEqual({ mode: 'edit', id: t.id, step: 1 })
  })
  it('deleting asks first, and "keep it" changes nothing', async () => {
    const t = thorn({ rose_id: 'rose-1', fairer: 'made-up fairer words', looked_at: '2026-12-11T23:30:00Z' })
    show(thornPath(t.id), ON, ['/threads/thorns', thornPath(t.id)])
    await settle()
    fireEvent.click(document.querySelector('[data-thorn-delete]'))
    expect(screen.getByText('delete this thorn? its rose stays where it is.')).toBeTruthy()
    expect(waitingThorns('u1').length).toBe(1)
    fireEvent.click(screen.getByText('keep it'))
    expect(document.querySelector('[data-thorn-ask]')).toBeNull()
    expect(waitingThorns('u1').length).toBe(1)
    // and Escape takes the question away, not the page
    fireEvent.click(document.querySelector('[data-thorn-delete]'))
    fireEvent.keyDown(document.querySelector('[data-thorn-ask]'), { key: 'Escape' })
    expect(document.querySelector('[data-thorn-ask]')).toBeNull()
    expect(where.pathname).toBe(thornPath(t.id))

    fireEvent.click(document.querySelector('[data-thorn-delete]'))
    fireEvent.click(document.querySelector('[data-thorn-delete-yes]'))
    await settle()
    expect(waitingThorns('u1')).toEqual([])
    expect(where.pathname).toBe('/threads/thorns')
    // its rose is not touched: nothing but thorns was put in the queue
    expect(kinds().every(k => k.startsWith('thorn.'))).toBe(true)
  })
  it('one that is not there goes back to the page', async () => {
    thorn()
    show('/threads/thorns/not-one')
    await settle()
    expect(where.pathname).toBe('/threads/thorns')
  })
})

describe('the foot of an opened rose', () => {
  it('says where it grew from only for a rose a thorn names, only where thorns are on', async () => {
    const t = thorn({ rose_id: 'rose-1', date_key: '2026-12-28', created_at: '2026-12-28T23:00:00' })
    show('/rose')
    await settle()
    const foot = document.querySelector('[data-grew-from]')
    expect(foot.textContent).toBe('grew from a thorn, dec 28 · see it →')
    // nothing of the thorn's words
    expect(foot.textContent).not.toContain('made-up')
    fireEvent.click(foot.querySelector('[data-see-thorn]'))
    expect(where.pathname).toBe(thornPath(t.id))
    await settle()
    cleanup()

    net.asked = []
    forgetThorns()
    show('/rose', OFF)
    await settle()
    expect(document.querySelector('[data-grew-from]')).toBeNull()
    expect(net.asked).toEqual([])
    cleanup()

    // another rose
    render(<MemoryRouter><ThornsFor.Provider value={ON}><GrewFrom roseId="rose-2" /></ThornsFor.Provider></MemoryRouter>)
    await settle()
    expect(document.querySelector('[data-grew-from]')).toBeNull()
  })
})

describe('what keeps coming up', () => {
  it('is not there with four', async () => {
    for (let i = 0; i < 4; i++) thorn({ habits: ['worst'] })
    show('/threads/thorns/patterns')
    await settle()
    expect(where.pathname).toBe('/threads/thorns')
  })
  it('with five: a row for each habit marked, most first, a block for each time, and the closing line', async () => {
    for (let i = 0; i < 5; i++) thorn({ habits: i < 3 ? ['should', 'worst'] : ['should'], feelings: ['small'], true_before: 8, true_after: i < 4 ? 4 : 8, looked_at: '2026-12-20T10:00:00Z' })
    show('/threads/thorns/patterns')
    await settle()
    expect(document.querySelector('[data-patterns-from]').textContent).toBe('from 5 thorns since december 11')
    const rows = [...document.querySelectorAll('[data-habit-count]')]
    expect(rows.map(r => r.dataset.habitCount)).toEqual(['should', 'worst'])
    expect(rows.map(r => r.querySelectorAll('span > span').length)).toEqual([5, 3])
    expect(rows.map(r => r.getAttribute('aria-label'))).toEqual(['should, 5', 'expecting the worst, 3'])
    expect(document.querySelector('[data-patterns-when]').textContent).toContain('5 of 5 came at night. you felt small in 5 of them.')
    expect(document.querySelector('[data-patterns-after]').textContent).toContain('you looked at 5. 4 felt less true to you after.')
    expect(document.querySelector('[data-patterns-end]').textContent).toBe('a pattern, not a cause.')
  })
  it('a part with nothing to say is not there', async () => {
    for (let i = 0; i < 5; i++) thorn({ slot: ['morning', 'afternoon', 'evening', 'night', 'morning'][i] })
    show('/threads/thorns/patterns')
    await settle()
    for (const part of ['habits', 'when', 'after']) expect(document.querySelector(`[data-patterns-${part}]`), part).toBeNull()
    expect(document.querySelector('[data-patterns-end]')).toBeTruthy()
  })
})

describe('these have something in common', () => {
  it('needs two ticked and the person’s words, makes a belief and puts those thorns under it', async () => {
    const list = [thorn(), thorn(), thorn()]
    const done = []
    render(<MemoryRouter><Common userId="u1" thorns={list} onDone={b => done.push(b)} /></MemoryRouter>)
    const keep = document.querySelector('[data-common-keep]')
    const box = id => document.querySelector(`[data-common-thorn="${id}"] [role="checkbox"]`)
    // nothing is ticked or written to begin with
    expect(document.querySelectorAll('[aria-checked="true"]').length).toBe(0)
    expect(document.querySelector('[data-common-words]').value).toBe('')
    expect(keep.disabled).toBe(true)
    fireEvent.click(box(list[0].id))
    fireEvent.change(document.querySelector('[data-common-words]'), { target: { value: 'made-up common words' } })
    expect(keep.disabled).toBe(true)
    fireEvent.click(box(list[2].id))
    expect(document.querySelector('[data-common-count]').textContent).toBe('tick two or more. 2 ticked.')
    expect(keep.disabled).toBe(false)
    fireEvent.click(keep)
    const beliefs = waitingBeliefs('u1')
    expect(beliefs.map(b => b.words)).toEqual(['made-up common words'])
    expect(done).toEqual([expect.objectContaining({ id: beliefs[0].id })])
    const under = waitingThorns('u1').filter(t => t.belief_id === beliefs[0].id).map(t => t.id).sort()
    expect(under).toEqual([list[0].id, list[2].id].sort())
    // the belief is sent before the thorns that name it
    expect(kinds().indexOf('belief.put')).toBeLessThan(kinds().lastIndexOf('thorn.put'))
  })
  it('can be left, and then nothing is made', () => {
    const list = [thorn(), thorn()]
    const before = kinds().length
    const done = []
    render(<MemoryRouter><Common userId="u1" thorns={list} onDone={b => done.push(b)} /></MemoryRouter>)
    fireEvent.click(document.querySelector('[data-common-leave]'))
    expect(done).toEqual([null])
    expect(kinds().length).toBe(before)
    expect(waitingBeliefs('u1')).toEqual([])
  })
})

describe('a belief', () => {
  const made = () => {
    const b = saveBelief('u1', { words: 'made-up belief words' }).data
    const one = thorn({ facts_for: [{ text: 'made-up for' }], facts_other: [{ text: 'older against' }], created_at: '2026-12-11T10:00:00' })
    const two = thorn({ facts_other: [{ text: 'newer against' }, { text: 'newer against two' }], created_at: '2026-12-20T10:00:00' })
    const loose = thorn({ facts_other: [{ text: 'not under it' }], created_at: '2026-12-22T10:00:00' })
    saveThorn('u1', { ...one, belief_id: b.id })
    saveThorn('u1', { ...two, belief_id: b.id })
    return { b, one, two, loose }
  }
  const beliefPath = id => `/threads/thorns/belief/${id}`
  it('its words, how many it is over, and every line that does not fit with its day, newest first', async () => {
    const { b } = made()
    show(beliefPath(b.id))
    await settle()
    expect(document.querySelector('[data-belief-words]').textContent).toBe('made-up belief words')
    expect(document.querySelector('[data-belief-under]').textContent).toBe('under 2 thorns →')
    expect(screen.getByText('everything you wrote against those 2, in one place.')).toBeTruthy()
    const lines = [...document.querySelectorAll('[data-belief-lines] > li')].map(li => li.textContent)
    expect(lines).toEqual(['newer againstdec 20', 'newer against twodec 20', 'older againstdec 11'])
    // what makes it feel true is not collected
    expect(document.body.textContent).not.toContain('made-up for')
    expect(document.body.textContent).not.toContain('not under it')
  })
  it('a line can be added when it is noticed, and is kept on the belief', async () => {
    const { b } = made()
    show(beliefPath(b.id))
    await settle()
    fireEvent.click(document.querySelector('[data-belief-add]'))
    const field = document.querySelector('[data-belief-line]')
    fireEvent.change(field, { target: { value: 'noticed just now' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    await settle()
    const kept = waitingBeliefs('u1').find(x => x.id === b.id)
    expect(kept.noticed.map(x => x.text)).toEqual(['noticed just now'])
    expect(kept.noticed[0].date_key).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect([...document.querySelectorAll('[data-belief-lines] > li')].some(li => li.textContent.startsWith('noticed just now'))).toBe(true)
    // no thorn was changed by it
    expect(waitingThorns('u1').flatMap(t => t.facts_other.map(f => f.text))).not.toContain('noticed just now')
  })
  it('its words can be changed, a thorn put under it or taken out', async () => {
    const { b, one, loose } = made()
    show(beliefPath(b.id))
    await settle()
    fireEvent.click(document.querySelector('[data-belief-edit]'))
    fireEvent.change(document.querySelector('[data-belief-field]'), { target: { value: 'made-up words, changed' } })
    fireEvent.click(document.querySelector('[data-belief-save]'))
    await settle()
    expect(waitingBeliefs('u1')[0].words).toBe('made-up words, changed')
    expect(document.querySelector('[data-belief-words]').textContent).toBe('made-up words, changed')

    fireEvent.click(document.querySelector('[data-belief-under]'))
    const box = id => document.querySelector(`[data-belief-thorn="${id}"] [role="checkbox"]`)
    expect(box(one.id).getAttribute('aria-checked')).toBe('true')
    expect(box(loose.id).getAttribute('aria-checked')).toBe('false')
    fireEvent.click(box(loose.id))
    fireEvent.click(box(one.id))
    await settle()
    const now = waitingThorns('u1')
    expect(now.find(t => t.id === loose.id).belief_id).toBe(b.id)
    expect(now.find(t => t.id === one.id).belief_id).toBeNull()
    expect(document.querySelector('[data-belief-under]').textContent).toContain('under 2 thorns')
    expect(document.body.textContent).toContain('not under it')
    expect(document.body.textContent).not.toContain('older against')
  })
  it('deleting it asks first and deletes no thorn', async () => {
    const { b } = made()
    show(beliefPath(b.id), ON, ['/threads/thorns', beliefPath(b.id)])
    await settle()
    fireEvent.click(document.querySelector('[data-belief-delete]'))
    expect(screen.getByText('delete this belief? no thorn is deleted.')).toBeTruthy()
    fireEvent.click(screen.getByText('keep it'))
    expect(waitingBeliefs('u1').length).toBe(1)
    fireEvent.click(document.querySelector('[data-belief-delete]'))
    fireEvent.click(document.querySelector('[data-belief-delete-yes]'))
    await settle()
    expect(waitingBeliefs('u1')).toEqual([])
    const left = waitingThorns('u1')
    expect(left.length).toBe(3)
    expect(left.every(t => t.belief_id == null)).toBe(true)
    expect(where.pathname).toBe('/threads/thorns')
  })
})
