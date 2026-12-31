/**
 * Phase 52: thorns.
 *
 * 52a: thorns are only there for an account that has them switched on
 * (users.thorns_on). For everyone else the app is as it was: nothing is
 * asked of the new tables, on any screen. (That nothing looks different is
 * the phone comparison's: phone-same.spec.js, whose account has no such
 * column.)
 *
 * Needs no account. Synthetic data only (tests/e2e/lib/phoneSample.js).
 * Nothing typed or shown is ever logged: counts and table names only.
 */

import { test, expect, chromium, webkit } from 'playwright/test'
import { samplePage } from './lib/phoneSample.js'
import { SCENES } from './lib/phoneScenes.js'

test.describe.configure({ timeout: 240_000, mode: 'parallel' })
const PARTS = 4

const NEW_TABLES = /\/rest\/v1\/(thorns|beliefs)\b/
// the account's row as the database gives it: before the migration (no such
// column), and after it for someone who does not have thorns
const ACCOUNTS = [['the column is not there', null], ['switched off', { thorns_on: false }], ['nothing but true is on', { thorns_on: null }]]

for (const [engineName, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  test.describe(`without thorns (${engineName})`, () => {
    let browser
    test.beforeAll(async () => { browser = await engine.launch() })
    test.afterAll(async () => { await browser?.close() })

    for (const [name, user] of ACCOUNTS) {
      // (each screen on a page of its own, as the scenes expect; in parts,
      // so they can run side by side)
      for (let part = 0; part < PARTS; part++) {
        test(`${name}: no screen asks anything of the new tables, part ${part + 1} of ${PARTS}`, async ({ baseURL }) => {
          let seen = 0
          for (const [scene, to] of SCENES.filter((_, i) => i % PARTS === part)) {
            const page = await samplePage(browser, baseURL, { more: user ? { user } : null })
            const asked = []
            let rest = 0
            page.on('request', req => { if (NEW_TABLES.test(req.url())) asked.push(new URL(req.url()).pathname); else if (req.url().includes('/rest/v1/')) rest += 1 })
            await to(page)
            // (the screen did talk to the server: this is not an empty page)
            expect(rest, scene).toBeGreaterThan(0)
            expect(asked, scene).toEqual([])
            // nor is anything of a thorn kept on the phone
            const keys = await page.evaluate(() => Object.keys(localStorage).filter(k => /thorn|belief/i.test(k)))
            expect(keys, scene).toEqual([])
            const on = await page.evaluate(() => JSON.parse(localStorage.getItem('maslow_state') || '{}').thornsOn)
            expect(on === true, scene).toBe(false)
            seen += 1
            await page.context().close()
          }
          expect(seen).toBeGreaterThan(0)
        })
      }
    }
  })
}
