import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { MODE_WORDS, modeWord, MODE_ORDER, MODES, MODE_NEED_CAP } from '../../src/lib/constants'
import { ZONE_SHORT, ZONES, MODE_KEYS } from '../../src/screens/Onboarding/flow/data'
import { canPlace } from '../../src/lib/canvasRules'
import { buildInsights } from '../../src/lib/insights'
import { mandalaLine } from '../../src/screens/MakeItYours'
import RecapScreen from '../../src/screens/Onboarding/flow/screens/RecapScreen'

// Phase 38a: one set of words for the four modes, wherever one is named.

afterEach(cleanup)
const read = p => readFileSync(join(process.cwd(), 'src', p), 'utf8')

describe('the four mode words', () => {
  it('are exploration, joy, function, survival, in the modes’ order', () => {
    expect(MODE_ORDER.map(modeWord)).toEqual(['exploration', 'joy', 'function', 'survival'])
    expect(MODE_WORDS).toEqual({ exploration: 'exploration', appreciation: 'joy', nourishment: 'function', survival: 'survival' })
    expect(modeWord(null)).toBe('')
    expect(modeWord('unknown')).toBe('unknown')
  })

  it('change no key: the code, the canvas and the database keep their own', () => {
    expect(MODE_ORDER).toEqual(['exploration', 'appreciation', 'nourishment', 'survival'])
    expect(Object.keys(MODES)).toEqual(MODE_ORDER)
    expect(Object.keys(MODE_NEED_CAP)).toEqual(MODE_ORDER)
    expect(MODE_KEYS).toEqual(MODE_ORDER)
    expect(ZONES.slice(0, 4).map(z => z.key)).toEqual(MODE_ORDER)
    // each colour stays with its mode
    for (const m of MODE_ORDER) expect(MODES[m].color).toBe(`var(--loam-${m})`)
  })

  it('onboarding’s short words are the same four, from the one constant', () => {
    for (const m of MODE_ORDER) expect(ZONE_SHORT[m]).toBe(MODE_WORDS[m])
    expect(ZONE_SHORT.unassigned).toBe('doesn’t matter')
    expect(read('screens/Onboarding/flow/data.js')).toMatch(/\.\.\.MODE_WORDS/)
  })

  it('no file holds a second set: "passion" and "survive" are no mode’s short word', () => {
    expect(Object.values(ZONE_SHORT)).not.toContain('passion')
    expect(Object.values(ZONE_SHORT)).not.toContain('survive')
    // the screens that used the sorter's sentence as a mode's label take the word
    for (const f of ['screens/today/BloomNeeds.jsx', 'screens/mandala/MandalaFocus.jsx', 'screens/today/TodayMandala.jsx', 'screens/MakeItYours.jsx', 'screens/data/DataSheets.jsx']) {
      const s = read(f)
      expect(s, f).toMatch(/modeWord\(/)
      expect(s, f).not.toMatch(/modePhrase|ZONE_BY_KEY|ZONE_SHORT/)
    }
    // the needs page and its sheets print the word, never the key
    const canvas = read('screens/CanvasScreen.jsx')
    expect(canvas).not.toMatch(/>\{(mode|m|filling)\}</)
    expect(canvas).not.toMatch(/\$\{filling\}/)
  })
})

describe('where a mode is named in a sentence', () => {
  const canvas = { beauty: 'exploration', play: 'appreciation', community: 'appreciation', rest: 'survival' }
  it('the needs page’s notices', () => {
    expect(canPlace('thrill', 'exploration', canvas).reason).toBe('exploration is full. move one out first.')
    expect(canPlace('money', 'appreciation', canvas).reason).toBe('joy is full. move one out first.')
    expect(canPlace('rest', 'appreciation', canvas).reason).toBe('rest stays in function or survival.')
  })
  it('the mandala page’s line', () => {
    const g = mode => ({ mode })
    expect(mandalaLine(MODE_ORDER.map(g))).toBe('four needs: 1 exploration, 1 joy, 1 function, 1 survival.')
  })
  it('a finding about a mode', () => {
    const ladder = [{ kind: 'mode', name: 'nourishment', tier: 'significant', hi: 80, lo: 40, children: [] }]
    // (findings show once there are two weeks of check-in days)
    const moods = Array.from({ length: 14 }, (_, i) => ({ date_key: `2026-12-${String(i + 1).padStart(2, '0')}` }))
    const finding = buildInsights({ ladder, moods, checkins: {}, canvas: {} }).find(x => x.kind === 'finding')
    expect(finding.text).toContain('did something for function,')
    expect(JSON.stringify(finding)).not.toMatch(/nourishment(?!")/)
  })
  it('the older onboarding recap', () => {
    render(<RecapScreen placed={{ exploration: ['play'], appreciation: [], nourishment: ['money'], survival: ['rest'] }} onNext={() => {}} />)
    const labels = [...document.querySelectorAll('[class*="doneGroupLabel"]')].map(el => el.textContent)
    expect(labels).toEqual(['exploration', 'joy', 'function', 'survival'])
    expect(screen.queryByText('appreciation')).toBeNull()
  })
})
