/**
 * Phase 49b2: fitted type lands on the same size every time.
 *
 * A tile's words are set at the largest size that fits its box (useFitText,
 * useLinkFit in components/bloom). For someone who has asked for less motion
 * every element has a 0.01ms transition on every property, so a size that
 * had just been set was measured before it took effect: the words landed on
 * the wrong size until something resized the tile, and the same screen gave
 * two pictures. While it is measured a tile now has no transitions.
 *
 * Here: with reduced motion the sizes are the ones without it, and a resize
 * does not move them.
 *
 * Needs no account. Synthetic data only (tests/e2e/lib/phoneSample.js).
 * Only sizes are read, never words.
 */

import { test, expect, chromium, webkit } from 'playwright/test'
import { samplePage } from './lib/phoneSample.js'
import { go } from './lib/phoneScenes.js'

test.describe.configure({ timeout: 90_000, mode: 'parallel' })

// every size set by a fitter, in the order of the page
const sizes = page => page.evaluate(() => [...document.querySelectorAll('[style*="font-size"]')].map(el => el.style.fontSize))
const leftOver = page => page.evaluate(() => document.querySelectorAll('[data-fit]').length)

for (const [engineName, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  test.describe(`fitted type (${engineName})`, () => {
    let browser
    test.beforeAll(async () => { browser = await engine.launch() })
    test.afterAll(async () => { await browser?.close() })

    for (const [width, height] of [[393, 852], [320, 568]]) {
      for (const path of ['/today', '/threads', '/threads/blooms']) {
        test(`${width}px ${path}: the same with reduced motion as without, and a resize moves nothing`, async ({ baseURL }) => {
          const take = async reducedMotion => {
            const page = await samplePage(browser, baseURL, { width, height, reducedMotion })
            await go(page, path)
            const first = await sizes(page)
            // the box changes and comes back: every tile is fitted again
            await page.setViewportSize({ width: width - 1, height })
            await page.waitForTimeout(150)
            await page.setViewportSize({ width, height })
            await page.waitForTimeout(250)
            const again = await sizes(page)
            expect(await leftOver(page)).toBe(0)
            await page.context().close()
            return { first, again }
          }
          const plain = await take('no-preference')
          const less = await take('reduce')
          expect(plain.first.length).toBeGreaterThan(0)
          expect(plain.again).toEqual(plain.first)
          expect(less.first).toEqual(plain.first)
          expect(less.again).toEqual(plain.first)
        })
      }
    }
  })
}
