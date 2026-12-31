/**
 * Phase 53b: the launch.
 *
 * Once a day the app opens on its name rolling by: rows of "bloom", "scroll",
 * "bloom", "scroll"… in faint ink, and the same rows in full ink seen only
 * through a window two rows tall. It rolls up by eight rows and stops with
 * "bloom / scroll" in the window. This measures, in both engines:
 *   - stopped, the ink words sit exactly in the window (within half a pixel)
 *     at four sizes, and the letters are inside their rows;
 *   - at the start, the middle and the end no part of the screen is without
 *     a row, and the two layers move together, by transform only;
 *   - it is gone on time, with motion and without;
 *   - reduced motion has no animation;
 *   - it shows once a day.
 *
 * Needs no account. Synthetic data only (tests/e2e/lib/phoneSample.js).
 *
 *   npx playwright test tests/e2e/launch.spec.js
 */

import { test, expect, chromium, webkit } from 'playwright/test'
import { samplePage } from './lib/phoneSample.js'

test.describe.configure({ timeout: 90_000, mode: 'parallel' })

const SIZES = [[320, 568], [393, 852], [430, 932], [1440, 900]]
const PITCH = 0.769 // a row, in ems
const ROLL_MS = 2100
const RITUAL_MS = 2600
const FADE_MS = 350
const GROUND = 'rgb(246, 245, 240)'

/* A page that has not opened today (or last opened on `last`), so the launch shows. */
async function launchPage(browser, baseURL, { width, height, reducedMotion = 'reduce', last = null } = {}) {
  const page = await samplePage(browser, baseURL, { width, height, reducedMotion })
  await page.addInitScript(day => {
    if (sessionStorage.getItem('launch-test')) return
    sessionStorage.setItem('launch-test', '1')
    if (day) localStorage.setItem('maslow_last_ritual', day)
    else localStorage.removeItem('maslow_last_ritual')
  }, last)
  return page
}

/* In the page: everything about the launch as it stands now. */
const read = () => {
  const box = el => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height } }
  const launch = document.querySelector('[data-launch]')
  const win = launch.querySelector('[data-launch-window]')
  const faint = launch.querySelector('[data-launch-faint]')
  const rows = within => [...within.querySelectorAll('[data-row]')].map(el => ({ i: Number(el.dataset.row), word: el.textContent, ...box(el) }))
  const rolls = [...launch.querySelectorAll('[data-launch-roll]')]
  const one = win.querySelector('[data-row]')
  const style = getComputedStyle(one)
  const size = parseFloat(style.fontSize)
  // where the ink of the letters is, from the font itself
  const c = document.createElement('canvas').getContext('2d')
  c.font = `${style.fontWeight} ${size}px ${style.fontFamily}`
  const m = c.measureText('bloom')
  const foot = document.createElement('i')
  foot.style.cssText = 'display: inline-block; width: 0; height: 0'
  one.append(foot)
  const baseline = foot.getBoundingClientRect().bottom - one.getBoundingClientRect().top
  foot.remove()
  return {
    view: { width: window.innerWidth, height: window.innerHeight },
    state: launch.dataset.launch,
    ground: getComputedStyle(launch).backgroundColor,
    window: box(win),
    ink: rows(win),
    faint: rows(faint),
    faintOpacity: getComputedStyle(faint).opacity,
    faintMask: getComputedStyle(faint).maskImage || getComputedStyle(faint).webkitMaskImage,
    transforms: rolls.map(el => getComputedStyle(el).transform),
    animations: rolls.map(el => getComputedStyle(el).animationName),
    size,
    family: style.fontFamily,
    weight: style.fontWeight,
    tracking: parseFloat(style.letterSpacing) / size,
    fontThere: document.fonts.check(`800 ${size}px "Schibsted Grotesk"`, 'bloom scroll'),
    inkUp: m.actualBoundingBoxAscent,
    inkDown: m.actualBoundingBoxDescent,
    baseline,
    hidden: [...launch.querySelectorAll('[data-row]')].every(el => el.closest('[aria-hidden="true"]')),
    heard: launch.innerText === undefined ? '' : [...launch.querySelectorAll('*')].filter(el => !el.closest('[aria-hidden="true"]') && !el.children.length).map(el => el.textContent).join(' '),
    role: launch.getAttribute('role'),
  }
}
const ty = t => (t === 'none' ? 0 : Number(t.match(/matrix\(([^)]+)\)/)[1].split(',')[5]))

for (const [engineName, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  test.describe(`the launch (${engineName})`, () => {
    let browser
    let page
    test.beforeAll(async () => { browser = await engine.launch() })
    test.afterAll(async () => { await browser?.close() })
    test.afterEach(async () => { await page?.context().close() })

    for (const [width, height] of SIZES) {
      test(`stopped, "bloom / scroll" sits exactly in the window (${width} × ${height})`, async ({ baseURL }) => {
        page = await launchPage(browser, baseURL, { width, height })
        await page.goto('/today')
        await page.waitForSelector('[data-launch="rolling"]')
        const got = await page.evaluate(read)
        const tag = `${width}x${height}`
        const row = got.size * PITCH

        // the ground, and the app's own headline letters, there before it shows
        expect(got.ground, tag).toBe(GROUND)
        expect(got.family, tag).toContain('Schibsted Grotesk')
        expect(got.weight, tag).toBe('800')
        expect(got.tracking, tag).toBeCloseTo(-0.07, 3)
        expect(got.fontThere, tag).toBe(true)

        // the window: two rows tall, its top at about 36% of the screen, clear of the safe areas
        expect(got.window.height, tag).toBeCloseTo(2 * row, 1)
        expect(got.window.top / height, tag).toBeGreaterThan(0.34)
        expect(got.window.top / height, tag).toBeLessThan(0.38)
        expect(got.window.top, tag).toBeGreaterThanOrEqual(59)
        expect(got.window.bottom, tag).toBeLessThanOrEqual(height - 34)
        expect(got.window.left, tag).toBe(0)
        expect(got.window.width, tag).toBe(width)

        // the ink words in it: "bloom" then "scroll", within half a pixel
        const [bloom, scroll] = [got.ink.find(r => r.i === 0), got.ink.find(r => r.i === 1)]
        expect([bloom.word, scroll.word], tag).toEqual(['bloom', 'scroll'])
        expect(Math.abs(bloom.top - got.window.top), tag).toBeLessThanOrEqual(0.5)
        expect(Math.abs(scroll.bottom - got.window.bottom), tag).toBeLessThanOrEqual(0.5)
        expect(Math.abs(scroll.top - bloom.bottom), tag).toBeLessThanOrEqual(0.5)
        expect(bloom.height, tag).toBeCloseTo(row, 1)
        // the letters themselves are inside their row, so none touches the row above or is cut by the window
        expect(got.baseline - got.inkUp, tag).toBeGreaterThanOrEqual(0)
        expect(got.baseline + got.inkDown, tag).toBeLessThanOrEqual(row)

        // the faint rows are the same rows, in the same places
        for (const r of got.ink) {
          const under = got.faint.find(f => f.i === r.i)
          expect(under.word, tag).toBe(r.word)
          expect(Math.abs(under.top - r.top), tag).toBeLessThanOrEqual(0.5)
          expect(Math.abs(under.left - r.left), tag).toBeLessThanOrEqual(0.5)
        }
        for (const r of got.faint) expect(r.word, tag).toBe(Math.abs(r.i) % 2 === 0 ? 'bloom' : 'scroll')
        expect(Number(got.faintOpacity), tag).toBeCloseTo(0.13, 2)
        expect(got.faintMask, tag).toContain('linear-gradient')

        // every row starts at the same left edge: 20px on a phone; on a desktop
        // "bloom" is at most 560px wide and the block is centred
        const lefts = [...new Set([...got.ink, ...got.faint].map(r => Math.round(r.left * 10) / 10))]
        expect(lefts, tag).toHaveLength(1)
        if (width < 600) {
          expect(lefts[0], tag).toBe(20)
          expect(got.size / width, tag).toBeCloseTo(0.31, 2)
          expect(bloom.width, tag).toBeLessThanOrEqual(width - 20)
          expect(bloom.width, tag).toBeGreaterThan(width * 0.8)
        } else {
          expect(bloom.width, tag).toBeLessThanOrEqual(560)
          expect(bloom.width, tag).toBeGreaterThan(550)
          expect(lefts[0], tag).toBeCloseTo((width - 560) / 2, 0)
        }

        // no row is without a neighbour, and the rows cover the screen
        const tops = got.faint.map(r => r.top).sort((a, b) => a - b)
        for (let k = 1; k < tops.length; k++) expect(tops[k] - tops[k - 1], tag).toBeCloseTo(row, 1)
        expect(tops[0], tag).toBeLessThanOrEqual(0)
        expect(tops[tops.length - 1] + row, tag).toBeGreaterThanOrEqual(height)

        // reduced motion: it is there, stopped
        expect(got.animations, tag).toEqual(['none', 'none'])
        expect(got.transforms.map(ty), tag).toEqual([0, 0])

        // a screen reader hears the greeting, never the rows
        expect(got.hidden, tag).toBe(true)
        expect(got.role, tag).toBe('status')
        expect(got.heard, tag).toContain('welcome to The Bloom Scroll')
        expect(got.heard, tag).not.toMatch(/bloom\s*scroll\s*bloom/)
      })
    }

    for (const [width, height] of [...SIZES, [320, 1400], [2560, 1440]]) {
      test(`rolling, no part of the screen is without a row at the start, the middle or the end (${width} × ${height})`, async ({ baseURL }) => {
        page = await launchPage(browser, baseURL, { width, height, reducedMotion: 'no-preference' })
        await page.goto('/today')
        await page.waitForSelector('[data-launch="rolling"]')
        // hold the animation, and look at three moments of it
        const about = await page.evaluate(() => {
          const rolls = [...document.querySelectorAll('[data-launch-roll]')]
          const anims = rolls.map(el => el.getAnimations()[0])
          anims.forEach(a => a.pause())
          window.__anims = anims
          return anims.map(a => {
            const t = a.effect.getComputedTiming()
            return { ms: t.duration, easing: a.effect.getKeyframes()[0].easing /* a CSS animation's easing is on its keyframes */, fill: t.fill, times: t.iterations, props: [...new Set(a.effect.getKeyframes().flatMap(k => Object.keys(k)))].filter(k => !['offset', 'easing', 'composite', 'computedOffset'].includes(k)) }
          })
        })
        const tag = `${width}x${height}`
        expect(about, tag).toHaveLength(2)
        for (const a of about) {
          expect(a.ms, tag).toBe(ROLL_MS)
          expect(a.easing.replace(/\s/g, ''), tag).toBe('cubic-bezier(0.16,0.84,0.24,1)')
          expect(a.times, tag).toBe(1)
          // transform only
          expect(a.props, tag).toEqual(['transform'])
        }
        const seen = []
        for (const at of [0, ROLL_MS / 2, ROLL_MS]) {
          await page.evaluate(t => { window.__anims.forEach(a => { a.currentTime = t }) }, at)
          const got = await page.evaluate(read)
          const row = got.size * PITCH
          const tops = got.faint.map(r => r.top).sort((a, b) => a - b)
          expect(tops[0], `${tag} at ${at}`).toBeLessThanOrEqual(0)
          expect(tops[tops.length - 1] + row, `${tag} at ${at}`).toBeGreaterThanOrEqual(height)
          for (let k = 1; k < tops.length; k++) expect(tops[k] - tops[k - 1], `${tag} at ${at}`).toBeCloseTo(row, 1)
          // the window is full of ink rows too
          const inkTops = got.ink.map(r => r.top).sort((a, b) => a - b)
          expect(inkTops[0], `${tag} at ${at}`).toBeLessThanOrEqual(got.window.top + 0.5)
          expect(inkTops[inkTops.length - 1] + row, `${tag} at ${at}`).toBeGreaterThanOrEqual(got.window.bottom - 0.5)
          // the two layers move together, and the window stays where it is
          const moved = got.transforms.map(ty)
          expect(moved[0], `${tag} at ${at}`).toBeCloseTo(moved[1], 2)
          for (const r of got.ink) expect(Math.abs(got.faint.find(f => f.i === r.i).top - r.top), `${tag} at ${at}`).toBeLessThanOrEqual(0.5)
          seen.push({ moved: moved[0], row, windowTop: got.window.top })
        }
        // from eight rows down, fast first (well past half way at half time), to rest; never past it
        expect(seen[0].moved, tag).toBeCloseTo(8 * seen[0].row, 0)
        expect(seen[1].moved, tag).toBeLessThan(0.2 * 8 * seen[0].row)
        expect(seen[1].moved, tag).toBeGreaterThan(0)
        expect(seen[2].moved, tag).toBe(0)
        expect(new Set(seen.map(s => s.windowTop)).size, tag).toBe(1)
      })
    }

    test('it is gone on time: the roll, half a second still, then the fade', async ({ baseURL }) => {
      page = await launchPage(browser, baseURL, { width: 393, height: 852, reducedMotion: 'no-preference' })
      await page.goto('/today')
      await page.waitForSelector('[data-launch="rolling"]')
      const from = Date.now()
      await page.waitForSelector('[data-launch]', { state: 'detached', timeout: 10_000 })
      const took = Date.now() - from
      expect(took).toBeGreaterThanOrEqual(RITUAL_MS + FADE_MS - 150)
      expect(took).toBeLessThanOrEqual(RITUAL_MS + FADE_MS + 900)
      await expect(page.locator('[data-wordmark]').first()).toBeVisible()
    })

    test('with reduced motion it is there, stopped, for a second', async ({ baseURL }) => {
      page = await launchPage(browser, baseURL, { width: 393, height: 852, reducedMotion: 'reduce' })
      await page.goto('/today')
      await page.waitForSelector('[data-launch="rolling"]')
      const from = Date.now()
      // no animation on the rows, and they are at rest. (Counted by kind: showing
      // the rows is a change of visibility, which reduced motion's 0.01ms
      // transition can be caught in the middle of.)
      const still = await page.evaluate(() => [...document.querySelectorAll('[data-launch-roll]')].map(el => ({
        animations: el.getAnimations().filter(a => a instanceof CSSAnimation).length,
        name: getComputedStyle(el).animationName,
        transform: getComputedStyle(el).transform,
      })))
      expect(still).toEqual([{ animations: 0, name: 'none', transform: 'none' }, { animations: 0, name: 'none', transform: 'none' }])
      await page.waitForSelector('[data-launch]', { state: 'detached', timeout: 10_000 })
      const took = Date.now() - from
      expect(took).toBeGreaterThanOrEqual(1000 + FADE_MS - 150)
      expect(took).toBeLessThanOrEqual(1000 + FADE_MS + 900)
    })

    test('it shows once a day', async ({ baseURL }) => {
      // yesterday's opening does not count for today
      page = await launchPage(browser, baseURL, { width: 393, height: 852, last: 'Mon Dec 28 2026' })
      await page.goto('/today')
      await page.waitForSelector('[data-launch]')
      await page.waitForSelector('[data-launch]', { state: 'detached', timeout: 10_000 })
      const today = await page.evaluate(() => [localStorage.getItem('maslow_last_ritual'), new Date().toDateString()])
      expect(today[0]).toBe(today[1])
      // the same day again: straight to the app
      await page.reload()
      await expect(page.locator('[data-wordmark]').first()).toBeVisible()
      expect(await page.locator('[data-launch]').count()).toBe(0)
    })
  })
}
