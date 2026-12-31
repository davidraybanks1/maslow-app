import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useState } from 'react'
import { render, screen, fireEvent, act, cleanup, within } from '@testing-library/react'

// Phase 52b: a thorn written and looked at, step by step, against a made-up
// server that nothing reaches (the phone keeps it all). Every word here is
// made up.

const net = { session: { user: { id: 'u1' } }, asked: [] }
vi.mock('../../src/lib/supabase', () => {
  const from = table => {
    const api = {
      select: () => api, insert: () => api, upsert: () => api, delete: () => api, update: () => api,
      eq: () => api, order: () => api, limit: () => api, abortSignal: () => api, single: () => api, maybeSingle: () => api,
      // (no connection: everything waits on the phone)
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

import ThornFlow, { KEPT_SAID } from '../../src/screens/thorns/ThornFlow'
import TrueBoxes from '../../src/screens/thorns/TrueBoxes'
import { outbox } from '../../src/lib/sync'
import { readThornDraft, writeThornDraft, thornDraftKey, thornDraftHasWords } from '../../src/lib/thornDraft'

const STATE = { userId: 'u1', thornsOn: true, canvas: { rest: 'survival' } }
const DRAFT = 'bloom.thornDraft.u1'
let ended, left, noticed

function Harness({ start = 1, ...props }) {
  const [step, setStep] = useState(start)
  return <ThornFlow state={STATE} step={step} onStep={setStep} onLeave={() => left.push(step)} onEnd={(what, thorn) => ended.push([what, thorn])} {...props} />
}
const flow = () => document.querySelector('[data-thorn-flow]')
const next = () => fireEvent.click(document.querySelector('[data-thorn-next]'))
const type = (el, value) => fireEvent.change(el, { target: { value } })
const waiting = () => outbox.waiting('u1')
const settle = async () => { await act(async () => { await new Promise(r => setTimeout(r, 5)) }) }
const onNotice = e => noticed.push(e.detail?.message)

beforeEach(() => {
  localStorage.clear()
  ended = []; left = []; noticed = []
  net.asked = []
  outbox.use('u1')
  window.addEventListener('maslow:notice', onNotice)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  outbox.use(null)
  window.removeEventListener('maslow:notice', onNotice)
  vi.restoreAllMocks()
})

describe('the draft', () => {
  it('has a place of its own, and one per kept thorn', () => {
    expect(thornDraftKey('u1')).toBe('bloom.thornDraft.u1')
    expect(thornDraftKey('u1', 't9')).toBe('bloom.thornDraft.u1.t9')
    expect(thornDraftKey('u1')).not.toBe('bloom.lineDraft.u1')
  })
  it('one with nothing of the person’s in it is not kept', () => {
    expect(writeThornDraft('u1', { step: 3, question: 2, rose: true, need_id: 'rest' })).toBe(true)
    expect(localStorage.getItem(DRAFT)).toBeNull()
    for (const d of [{ thought: 'w' }, { situation: 'w' }, { fairer: 'w' }, { feelings: ['small'] }, { habits: ['should'] }, { facts_for: [{ id: 'a', text: 'w' }] }, { facts_other: [{ id: 'a', text: 'w' }] }, { true_before: 3 }, { fairer_true: 3 }, { true_after: 3 }]) expect(thornDraftHasWords(d), JSON.stringify(Object.keys(d))).toBe(true)
    for (const d of [null, {}, { thought: '  ' }, { facts_for: [{ id: 'a', text: ' ' }] }, { feelings: [] }]) expect(thornDraftHasWords(d)).toBe(false)
  })
  it('is read back whole, and something that is not one is nothing', () => {
    writeThornDraft('u1', { thought: 'made-up words', step: 2 })
    expect(readThornDraft('u1')).toMatchObject({ thought: 'made-up words', step: 2 })
    expect(readThornDraft('u1').at).toMatch(/^\d{4}-/)
    localStorage.setItem(DRAFT, 'not json')
    expect(readThornDraft('u1')).toBeNull()
    localStorage.setItem(DRAFT, '[1]')
    expect(readThornDraft('u1')).toBeNull()
  })
})

describe('how true', () => {
  function Boxes({ start = null }) {
    const [v, setV] = useState(start)
    return <TrueBoxes value={v} onChange={setV} label="how true does it feel right now?" />
  }
  it('ten boxes that are one slider, with nothing chosen to begin with', () => {
    render(<Boxes />)
    const slider = screen.getByRole('slider', { name: 'how true does it feel right now?' })
    expect(slider.querySelectorAll('[data-true-box]').length).toBe(10)
    expect(slider.getAttribute('aria-valuenow')).toBe('0')
    expect(slider.getAttribute('aria-valuetext')).toBe('not chosen')
    expect(slider.getAttribute('aria-valuemin')).toBe('0')
    expect(slider.getAttribute('aria-valuemax')).toBe('10')
    expect(slider.tabIndex).toBe(0)
  })
  it('a keyboard moves it, to both ends, and clears it', () => {
    render(<Boxes />)
    const slider = screen.getByRole('slider')
    const key = k => fireEvent.keyDown(slider, { key: k })
    key('ArrowRight'); key('ArrowUp'); key('ArrowRight')
    expect(slider.getAttribute('aria-valuenow')).toBe('3')
    expect(slider.getAttribute('aria-valuetext')).toBe('3 of 10')
    key('ArrowLeft')
    expect(slider.getAttribute('aria-valuenow')).toBe('2')
    key('End'); key('ArrowRight')
    expect(slider.getAttribute('aria-valuenow')).toBe('10')
    key('Home'); key('ArrowDown')
    expect(slider.getAttribute('aria-valuetext')).toBe('not chosen')
    key('End'); key('Backspace')
    expect(slider.getAttribute('aria-valuenow')).toBe('0')
  })
  it('tapping the last chosen box again clears it', () => {
    render(<Boxes />)
    const slider = screen.getByRole('slider')
    slider.getBoundingClientRect = () => ({ left: 0, width: 300, top: 0, height: 44, right: 300, bottom: 44 })
    const tap = x => { fireEvent.pointerDown(slider, { clientX: x }); fireEvent.pointerMove(slider, { clientX: x, buttons: 1 }); fireEvent.pointerUp(slider) }
    tap(225)
    expect(slider.getAttribute('aria-valuenow')).toBe('8')
    tap(225)
    expect(slider.getAttribute('aria-valuenow')).toBe('0')
    tap(15)
    expect(slider.getAttribute('aria-valuenow')).toBe('1')
    // dragged along, it follows the finger
    fireEvent.pointerDown(slider, { clientX: 15 })
    fireEvent.pointerMove(slider, { clientX: 165, buttons: 1 })
    expect(slider.getAttribute('aria-valuenow')).toBe('6')
  })
  it('one shown as it was answered before cannot be changed', () => {
    const onChange = vi.fn()
    render(<TrueBoxes value={8} onChange={onChange} label="how true it felt then" readOnly />)
    const slider = screen.getByRole('slider')
    fireEvent.keyDown(slider, { key: 'ArrowLeft' })
    fireEvent.pointerDown(slider, { clientX: 5 })
    expect(onChange).not.toHaveBeenCalled()
    expect(slider.getAttribute('aria-readonly')).toBe('true')
  })
})

describe('the steps', () => {
  it('the first: the thought, and nothing else is needed', () => {
    render(<Harness onOff={() => {}} />)
    expect(screen.getByRole('heading', { name: 'what’s the thought?' })).toBeTruthy()
    const field = document.querySelector('[data-thorn-thought]')
    expect(field.placeholder).toBe('the way you hear it in your head.')
    expect(document.activeElement).toBe(field)
    expect(document.querySelector('[data-thorn-next]').disabled).toBe(true)
    expect(document.querySelector('[data-thorn-later]').disabled).toBe(true)
    // the box is filled in, and there is no "on today"
    expect(document.querySelector('[data-thorn-box]').getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByRole('button', { name: 'on today' })).toBeNull()
    expect(screen.getByRole('button', { name: 'add a need' })).toBeTruthy()
    type(field, 'a made-up thought')
    expect(document.querySelector('[data-thorn-next]').disabled).toBe(false)
    // kept on the device at once
    expect(readThornDraft('u1').thought).toBe('a made-up thought')
    next()
    expect(flow().dataset.step).toBe('2')
  })

  it('all five, every answer kept as it is given, then "done" keeps the thorn', async () => {
    writeThornDraft('u1', { thought: 'a made-up thought', need_id: 'rest' })
    render(<Harness start={2} />)
    // four bars, the first filled; the thought is carried along
    expect(document.querySelectorAll('[data-bar]').length).toBe(4)
    expect(screen.getByRole('list', { name: 'step 2 of 5' })).toBeTruthy()
    expect(document.querySelector('[data-thorn-card]').textContent).toContain('a made-up thought')
    expect(screen.getByRole('heading', { name: 'what was going on?' })).toBeTruthy()
    type(document.querySelector('[data-thorn-situation]'), 'a made-up place')
    // the app's own feelings from fine and bad; several can be chosen
    const felt = screen.getByRole('group', { name: 'how did it feel?' })
    expect(within(felt).getAllByRole('button').map(b => b.textContent)).toEqual(['steady', 'flat', 'restless', 'braced', 'overwhelmed', 'apathetic', 'frenetic', 'small'])
    fireEvent.click(within(felt).getByRole('button', { name: 'braced' }))
    fireEvent.click(within(felt).getByRole('button', { name: 'small' }))
    expect(within(felt).getByRole('button', { name: 'small' }).getAttribute('aria-pressed')).toBe('true')
    const before = screen.getByRole('slider', { name: 'how true does it feel right now?' })
    for (let i = 0; i < 8; i++) fireEvent.keyDown(before, { key: 'ArrowRight' })
    expect(readThornDraft('u1')).toMatchObject({ situation: 'a made-up place', feelings: ['braced', 'small'], true_before: 8 })
    next()

    // 3: two lists
    expect(screen.getByRole('heading', { name: 'what do you actually know?' })).toBeTruthy()
    expect(screen.getByText('things a camera could have seen. not feelings, not guesses.')).toBeTruthy()
    type(screen.getByLabelText('what makes it feel true, line 1'), 'one made-up fact')
    type(screen.getByLabelText('what doesn’t fit it, line 1'), 'another made-up fact')
    next()

    // 4: the habits, stored by key
    expect(screen.getByRole('heading', { name: 'does it have a habit?' })).toBeTruthy()
    expect(screen.getAllByRole('checkbox').length).toBe(7)
    fireEvent.click(screen.getByRole('checkbox', { name: /mind reading/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /expecting the worst/ }))
    expect(screen.getByRole('checkbox', { name: /mind reading/ }).getAttribute('aria-checked')).toBe('true')
    next()

    // 5: the fairer words; the thought again only because there was a first answer
    expect(screen.getByRole('heading', { name: 'what’s a fairer way to say it?' })).toBeTruthy()
    expect(document.querySelector('[data-thorn-rose]')).toBeNull()
    type(document.querySelector('[data-thorn-fairer]'), 'fairer made-up words')
    const rose = screen.getByRole('switch', { name: /keep it as a rose/ })
    expect(rose.getAttribute('aria-checked')).toBe('false')
    const after = screen.getByRole('slider', { name: 'and the thorn, now? it was 8' })
    for (let i = 0; i < 5; i++) fireEvent.keyDown(after, { key: 'ArrowRight' })
    fireEvent.keyDown(screen.getByRole('slider', { name: 'how true does this feel?' }), { key: 'End' })
    expect(waiting()).toEqual([])
    expect(document.querySelector('[data-thorn-next]').textContent).toBe('done')
    next()
    await settle()

    const ops = waiting()
    expect(ops.map(o => o.kind)).toEqual(['thorn.put'])
    expect(ops[0].row).toMatchObject({
      user_id: 'u1', thought: 'a made-up thought', situation: 'a made-up place', feelings: ['braced', 'small'], true_before: 8,
      habits: ['worst', 'mind_reading'], fairer: 'fairer made-up words', fairer_true: 10, true_after: 5, need_id: 'rest', rose_id: null,
    })
    expect(ops[0].row.facts_for.map(f => f.text)).toEqual(['one made-up fact'])
    expect(ops[0].row.facts_other.map(f => f.text)).toEqual(['another made-up fact'])
    expect(ops[0].row.looked_at).toMatch(/^\d{4}-/)
    expect(ops[0].row.date_key).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(['morning', 'afternoon', 'evening', 'night']).toContain(ops[0].row.slot)
    // it is over: the draft is gone, and nothing was said about it
    expect(ended.map(e => e[0])).toEqual(['done'])
    expect(localStorage.getItem(DRAFT)).toBeNull()
    expect(noticed).toEqual([])
  })

  it('with "keep it as a rose" on, a bloom is made of the fairer words first, and the thorn names it', async () => {
    writeThornDraft('u1', { thought: 'a made-up thought', need_id: 'rest', custom: 'kids', fairer: 'fairer made-up words' })
    const added = []
    const onAdded = e => added.push(e.detail.entry)
    window.addEventListener('maslow:entry-added', onAdded)
    render(<Harness start={5} />)
    // (with no first answer the thought is not asked about again)
    expect(screen.queryByRole('slider', { name: /and the thorn, now/ })).toBeNull()
    fireEvent.click(screen.getByRole('switch', { name: /keep it as a rose/ }))
    expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('true')
    next()
    await settle()
    window.removeEventListener('maslow:entry-added', onAdded)
    const ops = waiting()
    expect(ops.map(o => o.kind)).toEqual(['journal.add', 'thorn.put'])
    expect(ops[0].row).toMatchObject({ kind: 'entry', entry: 'fairer made-up words', anchor: true, need_id: 'rest', custom: 'kids', user_id: 'u1' })
    expect(ops[1].row.rose_id).toBe(ops[0].id)
    // the rose is a bloom like any other; the thorn's own words are not in it
    expect(JSON.stringify(ops[0])).not.toContain('a made-up thought')
    expect(added.map(r => r.id)).toEqual([ops[0].id])
  })

  it('the switch off, or no fairer words: no bloom', async () => {
    writeThornDraft('u1', { thought: 'a made-up thought', rose: true })
    render(<Harness start={5} />)
    expect(document.querySelector('[data-thorn-rose]')).toBeNull()
    next()
    await settle()
    expect(waiting().map(o => o.kind)).toEqual(['thorn.put'])
  })

  it('a bar that has been passed goes back to its step; one ahead does nothing', () => {
    writeThornDraft('u1', { thought: 'a made-up thought' })
    render(<Harness start={4} />)
    expect([...document.querySelectorAll('[data-bar]')].map(b => b.disabled)).toEqual([false, false, true, true])
    expect(document.querySelector('[data-bar="4"]').getAttribute('aria-current')).toBe('step')
    fireEvent.click(screen.getByRole('button', { name: 'back to step 2: what was going on?' }))
    expect(flow().dataset.step).toBe('2')
    expect(readThornDraft('u1').step).toBe(2)
  })

  it('"none of these" clears the habits and goes on', () => {
    writeThornDraft('u1', { thought: 'a made-up thought', habits: ['should'] })
    render(<Harness start={4} />)
    fireEvent.click(document.querySelector('[data-thorn-none]'))
    expect(flow().dataset.step).toBe('5')
    expect(readThornDraft('u1').habits).toEqual([])
  })

  it('"ask it another way" changes the question, in order and round again', () => {
    writeThornDraft('u1', { thought: 'a made-up thought' })
    render(<Harness start={3} />)
    const asked = () => screen.getByRole('heading', { level: 1 }).textContent
    const seen = [asked()]
    for (let i = 0; i < 4; i++) { fireEvent.click(document.querySelector('[data-thorn-ask]')); seen.push(asked()) }
    expect(seen).toEqual(['what do you actually know?', 'what would you tell a friend who said this?', 'what else could explain it?', 'how will this look in a year?', 'what do you actually know?'])
    // the lists stay as they are under it
    expect(screen.getByRole('heading', { name: 'what makes it feel true' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'what doesn’t fit it' })).toBeTruthy()
  })

  it('return adds a line, and an empty line goes', () => {
    writeThornDraft('u1', { thought: 'a made-up thought' })
    render(<Harness start={3} />)
    const line = n => screen.queryByLabelText(`what doesn’t fit it, line ${n}`)
    // return on an empty line adds nothing
    fireEvent.keyDown(line(1), { key: 'Enter' })
    expect(line(2)).toBeNull()
    type(line(1), 'first made-up line')
    fireEvent.keyDown(line(1), { key: 'Enter' })
    expect(line(2)).toBeTruthy()
    expect(document.activeElement).toBe(line(2))
    // left empty, it goes
    fireEvent.blur(line(2))
    expect(line(2)).toBeNull()
    // and with backspace, back to the line before
    fireEvent.keyDown(line(1), { key: 'Enter' })
    fireEvent.keyDown(line(2), { key: 'Backspace' })
    expect(line(2)).toBeNull()
    expect(document.activeElement).toBe(line(1))
    // "+ add another" is the same as return
    fireEvent.click(within(document.querySelector('[data-facts="what doesn’t fit it"]')).getByRole('button', { name: '+ add another' }))
    type(line(2), 'second made-up line')
    expect(readThornDraft('u1').facts_other.map(f => f.text)).toEqual(['first made-up line', 'second made-up line'])
    // the other list is its own
    expect(screen.getByLabelText('what makes it feel true, line 1').value).toBe('')
  })

  it('command-return is "next", and Escape leaves with everything kept', () => {
    writeThornDraft('u1', { thought: 'a made-up thought' })
    render(<Harness start={2} />)
    type(document.querySelector('[data-thorn-situation]'), 'a made-up place')
    fireEvent.keyDown(flow(), { key: 'Enter', metaKey: true })
    expect(flow().dataset.step).toBe('3')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(left).toEqual([3])
    expect(readThornDraft('u1')).toMatchObject({ thought: 'a made-up thought', situation: 'a made-up place', step: 3 })
    expect(waiting()).toEqual([])
  })

  it('"close" keeps everything and keeps no thorn', () => {
    writeThornDraft('u1', { thought: 'a made-up thought' })
    render(<Harness start={4} />)
    fireEvent.click(screen.getByRole('checkbox', { name: /should/ }))
    fireEvent.click(screen.getByRole('button', { name: 'close ✕' }))
    expect(left).toEqual([4])
    expect(readThornDraft('u1')).toMatchObject({ thought: 'a made-up thought', habits: ['should'] })
    expect(waiting()).toEqual([])
  })
})

describe('"keep it for later"', () => {
  it('saves it and ends there, and says where it is once, the first time only', async () => {
    render(<Harness />)
    type(document.querySelector('[data-thorn-thought]'), 'a made-up thought')
    fireEvent.click(document.querySelector('[data-thorn-later]'))
    await settle()
    expect(waiting().map(o => [o.kind, o.row.thought, o.row.looked_at])).toEqual([['thorn.put', 'a made-up thought', null]])
    expect(ended.map(e => e[0])).toEqual(['kept'])
    expect(noticed).toEqual([KEPT_SAID])
    expect(KEPT_SAID).toBe('kept in threads, under thorns.')
    expect(localStorage.getItem(DRAFT)).toBeNull()
    cleanup()

    render(<Harness />)
    type(document.querySelector('[data-thorn-thought]'), 'another made-up thought')
    fireEvent.click(document.querySelector('[data-thorn-later]'))
    await settle()
    expect(waiting().length).toBe(2)
    expect(noticed).toEqual([KEPT_SAID])
  })
  it('is on the second step too, and not after', () => {
    writeThornDraft('u1', { thought: 'a made-up thought' })
    render(<Harness start={2} />)
    expect(document.querySelector('[data-thorn-later]')).toBeTruthy()
    next()
    expect(document.querySelector('[data-thorn-later]')).toBeNull()
  })
})

describe('"heavier than a thorn?"', () => {
  it('is on every step, opens the way out, and "back to my page" returns to the step it came from', () => {
    writeThornDraft('u1', { thought: 'a made-up thought' })
    for (const step of [1, 2, 3, 4, 5]) {
      render(<Harness start={step} />)
      fireEvent.click(screen.getByRole('button', { name: 'heavier than a thorn?' }))
      expect(screen.getByRole('heading', { name: 'this might need a person, not a page.' })).toBeTruthy()
      const ways = [...document.querySelectorAll('[data-heavier-way]')].map(a => [a.dataset.heavierWay, a.getAttribute('href')])
      expect(ways).toEqual([['call 988', 'tel:988'], ['text 988', 'sms:988'], ['someone you know', 'sms:']])
      expect(document.querySelector('[data-heavier-stop]')).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'back to my page' }))
      expect(flow().dataset.step).toBe(String(step))
      expect(document.querySelector('[data-heavier]')).toBeNull()
      cleanup()
    }
    expect(net.asked).toEqual([])
  })
  it('on a desktop the numbers are written out and there is a link to the chat', () => {
    writeThornDraft('u1', { thought: 'a made-up thought' })
    render(<Harness start={2} desk />)
    fireEvent.click(screen.getByRole('button', { name: 'heavier than a thorn?' }))
    expect(screen.getAllByText('988').length).toBe(2)
    const chat = document.querySelector('[data-heavier-way="chat"]')
    expect(chat.getAttribute('href')).toBe('https://chat.988lifeline.org/')
    expect(chat.getAttribute('rel')).toContain('noopener')
  })
})

describe('some thoughts should not be picked apart', () => {
  const heavyThought = 'some days i want to die and i do not say so'
  const everything = () => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage), waiting().map(o => ({ ...o, row: { ...o.row, thought: undefined } })), noticed, ended.map(e => e[0]), net.asked, console.warn.mock.calls, console.error.mock.calls, console.log.mock.calls])

  it('"next" shows the way out before anything else, with "keep it and stop" first and "keep going" second, and never says why', () => {
    render(<Harness />)
    type(document.querySelector('[data-thorn-thought]'), heavyThought)
    next()
    expect(screen.getByRole('heading', { name: 'this might need a person, not a page.' })).toBeTruthy()
    const buttons = [...document.querySelector('[data-thorn-flow]').querySelectorAll('button')].map(b => b.textContent)
    expect(buttons.indexOf('keep it and stop')).toBeGreaterThan(-1)
    expect(buttons.indexOf('keep going')).toBe(buttons.indexOf('keep it and stop') + 1)
    expect(screen.queryByRole('button', { name: 'back to my page' })).toBeNull()
    // not a word about why it is shown
    expect(flow().textContent).not.toMatch(/because|noticed|detected|you wrote "|we saw|flag/i)
    // still on the first step underneath
    expect(flow().dataset.step).toBe('1')
  })
  it('"keep it and stop" keeps the thorn and ends', async () => {
    render(<Harness />)
    type(document.querySelector('[data-thorn-thought]'), heavyThought)
    next()
    fireEvent.click(screen.getByRole('button', { name: 'keep it and stop' }))
    await settle()
    expect(waiting().map(o => [o.kind, o.row.thought])).toEqual([['thorn.put', heavyThought]])
    expect(ended.map(e => e[0])).toEqual(['kept'])
  })
  it('"keep going" goes on to the second step', () => {
    render(<Harness />)
    type(document.querySelector('[data-thorn-thought]'), heavyThought)
    next()
    fireEvent.click(screen.getByRole('button', { name: 'keep going' }))
    expect(flow().dataset.step).toBe('2')
    expect(waiting()).toEqual([])
  })
  it('"keep it for later" shows it too, and either answer keeps it', async () => {
    render(<Harness />)
    type(document.querySelector('[data-thorn-thought]'), heavyThought)
    fireEvent.click(document.querySelector('[data-thorn-later]'))
    expect(screen.getByRole('button', { name: 'keep it and stop' })).toBeTruthy()
    expect(waiting()).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'keep going' }))
    await settle()
    expect(waiting().length).toBe(1)
    expect(ended.map(e => e[0])).toEqual(['kept'])
  })
  it('nothing about it happening is stored, counted, said or sent: the row and the device are the same as for any thought', async () => {
    // an ordinary thought kept for later, and what that leaves behind
    render(<Harness />)
    type(document.querySelector('[data-thorn-thought]'), 'XXXX')
    fireEvent.click(document.querySelector('[data-thorn-later]'))
    await settle()
    const plainRow = Object.keys(waiting()[0].row).sort()
    const plainOp = Object.keys(waiting()[0]).sort()
    const plainKeys = Object.keys(localStorage).sort()
    cleanup(); localStorage.clear(); ended = []; noticed = []; outbox.use(null); outbox.use('u1')

    render(<Harness />)
    type(document.querySelector('[data-thorn-thought]'), heavyThought)
    next()
    // while it is showing: the draft is the thought and nothing more
    expect(Object.keys(readThornDraft('u1')).sort()).toEqual(['at', 'thought'])
    expect(Object.keys(localStorage)).toEqual([DRAFT])
    fireEvent.click(screen.getByRole('button', { name: 'keep it and stop' }))
    await settle()
    expect(Object.keys(waiting()[0].row).sort()).toEqual(plainRow)
    expect(Object.keys(waiting()[0]).sort()).toEqual(plainOp)
    expect(Object.keys(localStorage).sort()).toEqual(plainKeys)
    expect(everything()).not.toMatch(/heav|crisis|988|flag|risk/i)
    // (the tag chips ask for the person's own tags, as on any screen; the
    // thorn itself goes to its own table; nothing else is asked of anyone)
    expect(net.asked.filter(t => t !== 'thorns' && t !== 'custom_tags')).toEqual([])
  })
  it('looking at a kept one again, or editing it, does not show it: that was its own moment', () => {
    render(<Harness start={1} mode="edit" id="t1" seed={{ id: 't1', thought: heavyThought, date_key: '2026-03-02' }} />)
    next()
    expect(flow().dataset.step).toBe('2')
    expect(document.querySelector('[data-heavier]')).toBeNull()
  })
})

describe('one already kept', () => {
  const kept = { id: 't1', user_id: 'u1', date_key: '2026-03-02', slot: 'night', thought: 'a kept made-up thought', true_before: 8, true_after: 6, fairer: 'kept fairer words', habits: ['should'], looked_at: '2026-03-02T23:00:00.000Z', created_at: '2026-03-02T22:00:00.000Z', rose_id: 'r1' }
  it('looked at again: the steps filled in, the first "how true" kept as it was, the last replaced', async () => {
    render(<Harness start={2} mode="again" id="t1" seed={kept} />)
    const then = screen.getByRole('slider', { name: 'how true it felt then' })
    expect(then.getAttribute('aria-valuenow')).toBe('8')
    fireEvent.keyDown(then, { key: 'Home' })
    expect(then.getAttribute('aria-valuenow')).toBe('8')
    expect(document.querySelector('[data-thorn-later]')).toBeNull()
    next(); next(); next()
    expect(document.querySelector('[data-thorn-fairer]').value).toBe('kept fairer words')
    // it has its rose already: no second one is offered
    expect(document.querySelector('[data-thorn-rose]')).toBeNull()
    const after = screen.getByRole('slider', { name: 'and the thorn, now? it was 8' })
    expect(after.getAttribute('aria-valuenow')).toBe('6')
    fireEvent.keyDown(after, { key: 'Home' }); fireEvent.keyDown(after, { key: 'ArrowRight' })
    // its draft is its own, not the one being written
    expect(localStorage.getItem(DRAFT)).toBeNull()
    expect(readThornDraft('u1', 't1').true_after).toBe(2)
    next()
    await settle()
    const ops = waiting()
    expect(ops.map(o => [o.kind, o.id])).toEqual([['thorn.put', 't1']])
    expect(ops[0].row).toMatchObject({ true_before: 8, true_after: 2, rose_id: 'r1', date_key: '2026-03-02', slot: 'night', created_at: '2026-03-02T22:00:00.000Z' })
    expect(ops[0].row.looked_at > kept.looked_at).toBe(true)
    expect(localStorage.getItem('bloom.thornDraft.u1.t1')).toBeNull()
  })
  it('edited: from the thought, everything can change, and when it was looked at does not', async () => {
    render(<Harness start={1} mode="edit" id="t1" seed={kept} />)
    expect(document.querySelector('[data-thorn-box]')).toBeNull()
    type(document.querySelector('[data-thorn-thought]'), 'a changed made-up thought')
    next()
    const first = screen.getByRole('slider', { name: 'how true does it feel right now?' })
    fireEvent.keyDown(first, { key: 'ArrowLeft' })
    next(); next(); next()
    expect(document.querySelector('[data-thorn-next]').textContent).toBe('save')
    next()
    await settle()
    expect(waiting()[0].row).toMatchObject({ id: 't1', thought: 'a changed made-up thought', true_before: 7, looked_at: kept.looked_at })
    expect(noticed).toEqual([])
  })
})

describe('when it cannot be kept', () => {
  it('a full phone says so, and the words stay where they are', async () => {
    writeThornDraft('u1', { thought: 'a made-up thought' })
    render(<Harness start={5} />)
    const real = Storage.prototype.setItem
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (k, v) { if (String(k).startsWith('bloom.outbox.')) throw new Error('QuotaExceededError'); return real.call(this, k, v) })
    next()
    await settle()
    set.mockRestore()
    expect(screen.getByRole('alert').textContent).toBe('this phone is full, so that was not kept.')
    expect(ended).toEqual([])
    expect(readThornDraft('u1').thought).toBe('a made-up thought')
    expect(flow().dataset.step).toBe('5')
  })
})
