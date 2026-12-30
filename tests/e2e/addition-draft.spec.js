/**
 * Phase 49b2: an addition to an earlier line has its own draft.
 *
 * The page's words (Today's field on a phone, the right side on a desktop)
 * and an addition written with "add to this" used to share one place on the
 * device, and each could delete the other. Now an addition is kept under its
 * line (bloom.lineDraft.<uid>.adds.<entry id>), and the page's place never
 * holds one.
 *
 * Needs no account. Synthetic data only (tests/e2e/lib/phoneSample.js): every
 * word typed here is made up. Nothing typed is ever logged.
 */

import { test, expect, chromium, webkit } from 'playwright/test'
import { samplePage, UID, NOW } from './lib/phoneSample.js'
import { go } from './lib/phoneScenes.js'

test.describe.configure({ timeout: 90_000, mode: 'parallel' })

const PLAIN = `bloom.lineDraft.${UID}`
const ADDS = id => `${PLAIN}.adds.${id}`
const stored = (page, k) => page.evaluate(key => JSON.parse(localStorage.getItem(key) || 'null'), k)
const SIZES = { phone: [393, 852], desktop: [1440, 900] }

for (const [engineName, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  for (const [sizeName, [width, height]] of Object.entries(SIZES)) {
    test.describe(`an addition’s own draft (${engineName}, ${sizeName})`, () => {
      const desk = sizeName === 'desktop'
      let browser
      let page
      test.beforeAll(async () => { browser = await engine.launch() })
      test.afterAll(async () => { await browser?.close() })
      test.afterEach(async () => { await page?.context().close() })

      const open = async baseURL => {
        page = await samplePage(browser, baseURL, { width, height, insets: !desk })
        await go(page, '/today')
        return page
      }
      // the page: the right side on a desktop, Today's own field on a phone
      const field = p => p.locator(desk ? '#desk-page-field' : '#today-write-field')
      const onToday = p => p.locator(desk ? '[data-page-foot]' : '[data-today-write]').getByRole('button', { name: 'on today' })
      // an addition: the write screen on a phone; on a desktop the right side,
      // over the page, with the line above the writer (phase 49c)
      const adding = p => p.locator(desk ? '[data-page] #page-pane-field' : '#line-field')
      const addTo = async (p, id) => {
        const row = p.locator(`[data-line-id="${id}"]`)
        await row.scrollIntoViewIfNeeded()
        const more = row.getByRole('button', { name: /^more/ })
        if (await more.getAttribute('aria-expanded') !== 'true') await more.click()
        await row.getByRole('button', { name: /add to this/ }).click()
        await expect(adding(p)).toBeVisible()
      }
      // the page's words and its tag, on the device and on the screen
      const pageIs = async (p, text) => {
        const d = await stored(p, PLAIN)
        expect(d?.text).toBe(text)
        expect(d?.onToday).toBe(true)
        expect(d?.continuesId ?? null).toBeNull()
        if (desk || !(await adding(p).isVisible())) {
          await expect(field(p)).toHaveValue(text)
          await expect(onToday(p)).toHaveAttribute('aria-pressed', 'true')
        }
      }
      const additionIs = async (p, id, text) => {
        const d = await stored(p, ADDS(id))
        expect(d?.text ?? null).toBe(text)
        if (text != null) expect(d.continuesId).toBe(id)
      }

      test('half a line on the page survives opening, typing, leaving, closing and reloading an addition; so does the addition', async ({ baseURL }) => {
        await open(baseURL)
        await field(page).click()
        await field(page).pressSequentially('half a line on the page')
        await onToday(page).click()
        await page.waitForTimeout(600)
        await pageIs(page, 'half a line on the page')

        // open "add to this" and wait a second: nothing is written over the page's words
        await addTo(page, 't-1')
        await expect(adding(page)).toHaveValue('')
        await page.waitForTimeout(1100)
        await pageIs(page, 'half a line on the page')
        await additionIs(page, 't-1', null)

        // type in it
        await adding(page).pressSequentially('and one more thing')
        await page.waitForTimeout(600)
        await pageIs(page, 'half a line on the page')
        await additionIs(page, 't-1', 'and one more thing')

        // leave it without closing it
        await page.goBack()
        await expect(adding(page)).toBeHidden()
        await pageIs(page, 'half a line on the page')
        await additionIs(page, 't-1', 'and one more thing')

        // "add to this" on the same line brings the unfinished words back; close it
        await addTo(page, 't-1')
        await expect(adding(page)).toHaveValue('and one more thing')
        await adding(page).pressSequentially(', then another')
        if (desk) await page.locator('[data-pane-back]').click()
        else await page.locator('#line-field').locator('xpath=ancestor::div[.//button[contains(., "close")]][1]').getByRole('button', { name: /close/ }).click()
        await expect(adding(page)).toBeHidden()
        await pageIs(page, 'half a line on the page')
        await additionIs(page, 't-1', 'and one more thing, then another')

        // another line's addition is its own
        await addTo(page, 't-2')
        await expect(adding(page)).toHaveValue('')
        await page.goBack()
        await expect(adding(page)).toBeHidden()

        // reload
        await page.reload()
        await expect(field(page)).toHaveValue('half a line on the page')
        await pageIs(page, 'half a line on the page')
        await additionIs(page, 't-1', 'and one more thing, then another')

        // type more on the page with the addition unfinished, reload: all there
        await field(page).click()
        await field(page).press('ControlOrMeta+End')
        await field(page).pressSequentially(', and the rest of it')
        await page.waitForTimeout(600)
        await page.reload()
        await expect(field(page)).toHaveValue('half a line on the page, and the rest of it')
        await pageIs(page, 'half a line on the page, and the rest of it')
        await additionIs(page, 't-1', 'and one more thing, then another')
        await addTo(page, 't-1')
        await expect(adding(page)).toHaveValue('and one more thing, then another')

        // adding it clears only its own draft
        await adding(page).press('ControlOrMeta+Enter')
        // (a phone goes back to Today; a desktop's right side empties and stays)
        if (desk) await expect(adding(page)).toHaveValue('')
        else await expect(adding(page)).toBeHidden()
        await expect.poll(() => stored(page, ADDS('t-1'))).toBeNull()
        await pageIs(page, 'half a line on the page, and the rest of it')
      })

      test('an addition an older build left in the page’s place is moved to its own, and the page is kept from then on', async ({ baseURL }) => {
        await open(baseURL)
        await page.evaluate(([k, at]) => localStorage.setItem(k, JSON.stringify({ text: 'an addition from before', onToday: false, anchor: false, needId: null, custom: null, continuesId: 't-1', at })), [PLAIN, NOW.toISOString()])
        await page.reload()
        await expect(field(page)).toHaveValue('')
        await expect.poll(() => stored(page, ADDS('t-1')).then(d => d?.text)).toBe('an addition from before')
        expect(await stored(page, PLAIN)).toBeNull()
        // the page is kept though the addition is unfinished
        await field(page).click()
        await field(page).pressSequentially('the page, kept')
        await page.waitForTimeout(600)
        await page.reload()
        await expect(field(page)).toHaveValue('the page, kept')
        await addTo(page, 't-1')
        await expect(adding(page)).toHaveValue('an addition from before')
      })

      test('two windows: an addition in one never changes the page in the other', async ({ baseURL }) => {
        await open(baseURL)
        const other = await samplePage(browser, baseURL, { context: page.context() })
        await other.setViewportSize({ width, height })
        await go(other, '/today')
        await field(page).click()
        await field(page).pressSequentially('the page in the first window')
        await page.waitForTimeout(600)
        await addTo(other, 't-1')
        await page.waitForTimeout(1100)
        await adding(other).pressSequentially('an addition in the second')
        await other.waitForTimeout(600)
        await expect(field(page)).toHaveValue('the page in the first window')
        expect((await stored(page, PLAIN)).text).toBe('the page in the first window')
        expect((await stored(page, ADDS('t-1'))).text).toBe('an addition in the second')
        await other.goBack()
        await expect(adding(other)).toBeHidden()
        await expect(field(other)).toHaveValue('the page in the first window')
        expect((await stored(other, PLAIN)).text).toBe('the page in the first window')
      })
    })
  }
}
