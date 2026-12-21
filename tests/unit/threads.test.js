import { describe, it, expect } from 'vitest'
import { openingMode, rememberedMode, rememberMode, MODE_KEY } from '../../src/lib/threads'
import { BLOOM_TABS, bloomTabFor, isBloomPath } from '../../src/lib/bloom'

const memory = () => {
  const m = new Map()
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }
}

describe('threads: the tab', () => {
  it('is called threads, lives at /threads, and keeps /scroll, /log and /drafts', () => {
    const tab = BLOOM_TABS.find(t => t.key === 'threads')
    expect(tab.label).toBe('threads')
    expect(tab.to).toBe('/threads')
    for (const p of ['/threads', '/scroll', '/log', '/drafts']) expect(bloomTabFor(p)).toBe('threads')
    expect(BLOOM_TABS.some(t => t.label === 'scroll')).toBe(false)
    expect(isBloomPath('/threads')).toBe(true)
  })
})

describe('threads: the mode', () => {
  it('opens on full', () => {
    expect(openingMode('', null)).toBe('full')
    expect(openingMode('?x=1', 'nonsense')).toBe('full')
  })
  it('remembers the last mode', () => {
    const s = memory()
    rememberMode('inspo', s)
    expect(s.getItem(MODE_KEY)).toBe('inspo')
    expect(openingMode('', rememberedMode(s))).toBe('inspo')
  })
  it('?mode=inspo forces inspo, whatever was remembered', () => {
    expect(openingMode('?mode=inspo', 'full')).toBe('inspo')
    expect(openingMode('?mode=full', 'inspo')).toBe('full')
  })
  it('works without storage', () => {
    const broken = { getItem: () => { throw new Error('no') }, setItem: () => { throw new Error('no') } }
    expect(rememberedMode(broken)).toBe(null)
    expect(() => rememberMode('inspo', broken)).not.toThrow()
    expect(rememberedMode(null)).toBe(null)
  })
})
