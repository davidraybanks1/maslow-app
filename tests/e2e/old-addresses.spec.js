/**
 * Phase 49d: the old addresses go somewhere sensible on both sizes.
 *
 *   /write, /line   a desktop: the page (the sidebar shows Today)
 *                   a phone: the write screen
 *   /drafts, /log   the old list of entries, which stays: a picture on a
 *                   written entry, and the earlier entry a revisit answers,
 *                   can only be seen there
 *   /practices, /canvas   their pages (in the sidebar on a desktop)
 *
 * Needs no account. Synthetic data only (tests/e2e/lib/phoneSample.js).
 */

import { test, expect, chromium, webkit } from 'playwright/test'
import { samplePage } from './lib/phoneSample.js'
import { go } from './lib/phoneScenes.js'

test.describe.configure({ timeout: 60_000, mode: 'parallel' })

for (const [engineName, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  for (const [size, width, height] of [['phone', 393, 852], ['desktop', 1440, 900]]) {
    test.describe(`old addresses (${engineName}, ${size})`, () => {
      let browser
      let page
      test.beforeAll(async () => { browser = await engine.launch() })
      test.afterAll(async () => { await browser?.close() })
      test.afterEach(async () => { await page?.context().close() })
      const open = async (baseURL, path) => {
        page = await samplePage(browser, baseURL, { width, height, insets: size === 'phone' })
        await go(page, path)
        return page
      }
      const desk = size === 'desktop'

      for (const path of ['/write', '/line']) {
        test(`${path} is where words are written`, async ({ baseURL }) => {
          await open(baseURL, path)
          if (desk) {
            await expect(page).toHaveURL(/\/today$/)
            await expect(page.locator('[data-page] #desk-page-field')).toBeVisible()
            await expect(page.locator('[data-frame] #line-field')).toHaveCount(0)
          } else {
            await expect(page).toHaveURL(/\/line$/)
            await expect(page.locator('#line-field')).toBeVisible()
            await expect(page.locator('[data-page]')).toHaveCount(0)
          }
        })
      }

      for (const path of ['/drafts', '/log']) {
        test(`${path} is still the old list of entries${desk ? ', in the sidebar' : ''}`, async ({ baseURL }) => {
          await open(baseURL, path)
          await expect(page).toHaveURL(/\/log$/)
          const heading = page.getByRole('heading').first()
          await expect(heading).toBeVisible()
          if (desk) {
            const box = await heading.boundingBox()
            const side = await page.locator('[data-frame]').boundingBox()
            expect(box.x + box.width).toBeLessThanOrEqual(side.x + side.width + 0.5)
            await expect(page.locator('[data-page] #desk-page-field')).toBeVisible()
            expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
          }
        })
      }

      for (const [path, mark] of [['/practices', 'practices'], ['/canvas', 'canvas']]) {
        test(`${path} is its own page${desk ? ', in the sidebar' : ''}`, async ({ baseURL }) => {
          await open(baseURL, path)
          await expect(page).toHaveURL(new RegExp(`/${mark}$`))
          const heading = page.getByRole('heading').first()
          await expect(heading).toBeVisible()
          if (desk) {
            const box = await heading.boundingBox()
            const side = await page.locator('[data-frame]').boundingBox()
            expect(box.x + box.width).toBeLessThanOrEqual(side.x + side.width + 0.5)
            await expect(page.locator('[data-page] #desk-page-field')).toBeVisible()
          }
        })
      }
    })
  }
}
