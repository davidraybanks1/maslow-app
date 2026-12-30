/**
 * Phase 49: the phone must not change.
 *
 * Takes a picture of every phone screen, at 393 and 320 wide, in Chromium
 * and WebKit, with made-up sample data and the clock fixed, and compares
 * each with the picture kept from before: no pixel may differ.
 *
 * The pictures kept are this machine's own (fonts and engines differ from
 * one machine to the next), so they are not in the repository: they live in
 * .phone-baseline/, which git ignores.
 *
 *   keep the pictures as they are now (before a change):
 *     npx playwright test tests/e2e/phone-same.spec.js --update-snapshots
 *   compare (after a change):
 *     npx playwright test tests/e2e/phone-same.spec.js
 *
 * Needs no account. Synthetic data only (tests/e2e/lib/phoneSample.js); the
 * screens and how to reach them are in tests/e2e/lib/phoneScenes.js.
 */

import { test, expect, chromium, webkit } from 'playwright/test'
import { samplePage } from './lib/phoneSample.js'
import { SCENES } from './lib/phoneScenes.js'

// (each picture stands alone, so they can be taken side by side: --workers=4)
test.describe.configure({ timeout: 90_000, mode: 'parallel' })

for (const [engineName, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  for (const [width, height] of [[393, 852], [320, 568]]) {
    test.describe(`the phone, as it was (${engineName}, ${width})`, () => {
      let browser
      let page
      test.beforeAll(async () => { browser = await engine.launch() })
      test.afterAll(async () => { await browser?.close() })
      test.afterEach(async () => { await page?.context().close() })

      for (const [name, scene] of SCENES) {
        test(name, async ({ baseURL }) => {
          page = await samplePage(browser, baseURL, { width, height })
          await scene(page)
          await expect(page).toHaveScreenshot(`${engineName}-${width}-${name}.png`, { maxDiffPixels: 0, threshold: 0, animations: 'disabled', caret: 'hide' })
        })
      }
    })
  }
}
