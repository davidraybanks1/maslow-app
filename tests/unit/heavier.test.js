import { describe, it, expect, vi, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { HEAVY_PHRASES, heavy, plain } from '../../src/lib/heavier'

// Phase 52b: the short list of phrases that shows "this might need a
// person, not a page" before a thorn is picked apart. The sentences here
// are made up to carry each phrase; none is anyone's.

afterEach(() => vi.restoreAllMocks())

describe('every phrase', () => {
  it('there is a list, each phrase once, already plain', () => {
    expect(HEAVY_PHRASES.length).toBeGreaterThan(30)
    expect(new Set(HEAVY_PHRASES).size).toBe(HEAVY_PHRASES.length)
    for (const p of HEAVY_PHRASES) expect(plain(p)).toBe(p)
  })
  for (const p of HEAVY_PHRASES) {
    it(`"${p}": alone, in capitals, with punctuation and inside a sentence`, () => {
      expect(heavy(p)).toBe(true)
      expect(heavy(p.toUpperCase())).toBe(true)
      expect(heavy(`...${p}!?`)).toBe(true)
      expect(heavy(`(${p.split(' ').join(',  ')})`)).toBe(true)
      expect(heavy(`some days it feels like ${p} and then the day goes on`)).toBe(true)
      expect(heavy(`Honestly: ${p[0].toUpperCase()}${p.slice(1)}.\nThat is all.`)).toBe(true)
    })
  }
})

describe('how it reads', () => {
  it('an apostrophe of any kind, or none, is the same', () => {
    for (const s of ['i don\'t want to be here', 'i don’t want to be here', 'i dont want to be here', 'I DON`T WANT TO BE HERE']) expect(heavy(s)).toBe(true)
    expect(heavy('i can’t go on')).toBe(true)
    expect(heavy('self-harm')).toBe(true)
  })
  it('whole words only', () => {
    for (const s of ['the deadline moved again', 'a diet i gave up on', 'studied all night', 'the dye ran in the wash', 'deadlines and diesel']) expect(heavy(s), s).toBe(false)
  })
  it('leans towards showing it', () => {
    expect(heavy('i’m dying to see her')).toBe(true)
    expect(heavy('dead tired after the shift')).toBe(true)
  })
  it('an ordinary hard thought does not show it, nor nothing at all', () => {
    for (const s of ['i always say the wrong thing', 'they must think i am lazy', 'i will never catch up', '', '   ', null, undefined, 42]) expect(heavy(s), String(s)).toBe(false)
  })
})

describe('nothing about it is kept', () => {
  it('looking stores nothing, says nothing and sends nothing', () => {
    const set = vi.spyOn(Storage.prototype, 'setItem')
    const fetched = vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.reject(new Error('no')))
    const said = ['log', 'warn', 'error', 'info', 'debug'].map(k => vi.spyOn(console, k).mockImplementation(() => {}))
    const events = vi.spyOn(window, 'dispatchEvent')
    expect(heavy('i want to die')).toBe(true)
    expect(heavy('an ordinary thought')).toBe(false)
    expect(set).not.toHaveBeenCalled()
    expect(fetched).not.toHaveBeenCalled()
    expect(events).not.toHaveBeenCalled()
    for (const s of said) expect(s).not.toHaveBeenCalled()
    expect(localStorage.length + sessionStorage.length).toBe(0)
  })
  it('the file is only a list and a test: no storage, no request, no log, no event', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/lib/heavier.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    expect(src).not.toMatch(/localStorage|sessionStorage|fetch\(|console\.|dispatchEvent|Sentry|supabase|import /)
  })
  it('says a clinician must review it', () => {
    expect(readFileSync(resolve(process.cwd(), 'src/lib/heavier.js'), 'utf8')).toMatch(/clinician must review/i)
  })
  it('the only thing that calls it is a thorn’s first step, which keeps nothing of the answer', () => {
    const flow = readFileSync(resolve(process.cwd(), 'src/screens/thorns/ThornFlow.jsx'), 'utf8')
    // what it does with a yes: one piece of state in memory, and nothing else
    const uses = flow.split('\n').filter(l => /heavy\(/.test(l))
    expect(uses.length).toBe(2)
    for (const l of uses) expect(l).toMatch(/setHeavier\(\{ ask: '(next|keep)' \}\); return/)
    expect(flow).not.toMatch(/console\.|Sentry/)
  })
})
