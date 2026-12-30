/**
 * Phase 49: a desktop with no signal, two desktop windows, and the keyboard.
 *
 *   no signal     the page, an answer to an entry, a past day's page and
 *                 "add to this" each save to the outbox, show at once, and go
 *                 up when the signal returns
 *   two windows   on one account: neither loses the other's words, on the
 *                 page or in an answer
 *   keyboard      tab order goes through the sidebar, then the page; the two
 *                 regions are named "the app" and "your page"
 *
 * Needs no account. Synthetic data only (tests/e2e/lib/phoneSample.js): every
 * word typed here is made up. Nothing typed is ever logged: what waits in the
 * outbox is only ever counted.
 */

import { test, expect, chromium, webkit } from 'playwright/test'
import { samplePage, UID, NOW, ago } from './lib/phoneSample.js'
import { go, settle } from './lib/phoneScenes.js'

test.describe.configure({ timeout: 90_000, mode: 'parallel' })

const OUTBOX = `bloom.outbox.${UID}`
const BACK = `bloom.threads.backDrafts.${UID}`
const PLAIN = `bloom.lineDraft.${UID}`
const DAY = ago(5)
const stored = (page, k) => page.evaluate(key => JSON.parse(localStorage.getItem(key) || 'null'), k)
// how many things wait (a count: what they are is never read here)
const waiting = page => page.evaluate(key => { try { const l = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(l) ? l.length : 0 } catch { return 0 } }, OUTBOX)

for (const [engineName, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  test.describe(`a desktop with no signal, two windows, the keyboard (${engineName})`, () => {
    let browser
    let page
    test.beforeAll(async () => { browser = await engine.launch() })
    test.afterAll(async () => { await browser?.close() })
    test.afterEach(async () => { await page?.context().close() })

    /* The outbox only sends while someone is signed in, and the sample has
       nobody: so a made-up session is put where the app keeps one (the
       project's name is read from the app's own first request, here only,
       and is never written down). Nothing is asked of a real server. */
    const signIn = async (p, host) => {
      expect(host).not.toBe('')
      await p.evaluate(([name, uid, now]) => {
        localStorage.setItem(`sb-${name}-auth-token`, JSON.stringify({
          access_token: 'made.up.token', refresh_token: 'made-up', token_type: 'bearer', expires_in: 31536000, expires_at: Math.floor(now / 1000) + 31536000,
          user: { id: uid, aud: 'authenticated', role: 'authenticated', email: 't@example.test', app_metadata: {}, user_metadata: {}, created_at: new Date(now).toISOString() },
        }))
      }, [host.split('.')[0], UID, NOW.getTime()])
      await p.reload()
      await settle(p)
    }
    const open = async (baseURL, path = '/today', { signedIn = false } = {}) => {
      page = await samplePage(browser, baseURL, { width: 1440, height: 900, insets: false })
      let host = ''
      page.on('request', r => { if (!host) { try { const h = new URL(r.url()).hostname; if (/\.supabase\.co$/.test(h)) host = h } catch { /* not an address */ } } })
      await go(page, path)
      if (signedIn) await signIn(page, host)
      return page
    }
    const main = p => p.locator('#desk-page-field')
    const pane = p => p.locator('[data-page] [data-page-pane]')
    const paneField = p => p.locator('[data-page] #page-pane-field')
    const frame = p => p.locator('[data-frame]')
    const byDay = async p => {
      const part = frame(p).locator('[data-part="day"] > button').first()
      if (await part.getAttribute('aria-expanded') !== 'true') await part.click()
      await expect(frame(p).locator('[data-by-day]')).toBeVisible()
    }
    const openEntry = async (p, id) => {
      const row = frame(p).locator(`[data-entry="${id}"]`).first()
      await row.scrollIntoViewIfNeeded()
      await row.locator('button').first().click()
      await expect(pane(p)).toBeVisible()
      await expect.poll(() => p.evaluate(() => document.querySelector('style[data-side-mark]')?.textContent || '')).toContain(`[data-entry="${id}"]`)
    }
    /* The signal goes: nothing written reaches the server (reads still
       answer, as they would from what the browser already has).
       -> { sent(): how many writes have gone up, back(): the signal returns } */
    const noSignal = async p => {
      let down = true
      let sent = 0
      await p.route(/supabase\.co\/rest/, r => {
        if (r.request().method() === 'GET' || r.request().method() === 'OPTIONS') return r.fallback()
        if (down) return r.abort('internetdisconnected')
        sent += 1
        // a new row is answered as the server answers it: the row, back
        // (handed straight back, never read or logged here)
        if (r.request().method() === 'POST') {
          let row = null
          try { const body = JSON.parse(r.request().postData() || 'null'); row = Array.isArray(body) ? body[0] : body } catch { row = null }
          const one = (r.request().headers()['accept'] || '').includes('vnd.pgrst.object')
          return r.fulfill({ status: 201, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(one ? row : [row]) })
        }
        return r.fallback()
      })
      return {
        sent: () => sent,
        back: async () => { down = false; await p.evaluate(() => window.dispatchEvent(new Event('online'))) },
      }
    }
    // it waits in the outbox, then goes up when the signal returns
    const waitsThenGoesUp = async (p, signal) => {
      await expect.poll(() => waiting(p)).toBe(1)
      expect(signal.sent()).toBe(0)
      await signal.back()
      await expect.poll(() => waiting(p)).toBe(0)
      expect(signal.sent()).toBeGreaterThanOrEqual(1)
    }

    test('no signal: the page saves to the outbox, shows in your day at once, and goes up when the signal returns', async ({ baseURL }) => {
      await open(baseURL, '/today', { signedIn: true })
      const signal = await noSignal(page)
      await main(page).pressSequentially('written with the wifi off')
      await page.keyboard.press('ControlOrMeta+Enter')
      await expect(main(page)).toHaveValue('')
      await expect(frame(page).locator('#your-day')).toContainText('written with the wifi off')
      await waitsThenGoesUp(page, signal)
      // and it is still in your day
      await expect(frame(page).locator('#your-day')).toContainText('written with the wifi off')
      expect(await stored(page, PLAIN)).toBeNull()
    })

    test('no signal: an answer to an entry saves to the outbox, shows under it at once, and goes up when the signal returns', async ({ baseURL }) => {
      await open(baseURL, '/threads', { signedIn: true })
      await byDay(page)
      await openEntry(page, 'o-4')
      const signal = await noSignal(page)
      await paneField(page).pressSequentially('answered with the wifi off')
      await paneField(page).press('ControlOrMeta+Enter')
      await expect(paneField(page)).toHaveValue('')
      await expect(page.locator('[data-pane-answer]')).toHaveText(/answered with the wifi off/)
      await expect(frame(page).locator('[data-entry="o-4"]').first()).toContainText('answered with the wifi off')
      expect((await stored(page, BACK)) || {}).not.toHaveProperty('o-4')
      await waitsThenGoesUp(page, signal)
      await expect(page.locator('[data-pane-answer]')).toHaveText(/answered with the wifi off/)
    })

    test('no signal: a past day’s page saves to the outbox, shows in that day at once, and goes up when the signal returns', async ({ baseURL }) => {
      await open(baseURL, '/data', { signedIn: true })
      await frame(page).locator('[data-view="calendar"]').click()
      await settle(page)
      await frame(page).locator(`[data-calendar] [data-day="${DAY}"]`).click()
      await expect(frame(page).locator('[data-day-page]')).toBeVisible()
      await page.locator('[data-add-entry]').click()
      await expect(pane(page)).toHaveAttribute('data-page-pane', 'day')
      const signal = await noSignal(page)
      await paneField(page).pressSequentially('for that day, with the wifi off')
      await paneField(page).press('ControlOrMeta+Enter')
      await expect(paneField(page)).toHaveValue('')
      await expect(frame(page).locator('[data-day-page]')).toContainText('for that day, with the wifi off')
      expect(await stored(page, `${PLAIN}.for.${DAY}`)).toBeNull()
      await waitsThenGoesUp(page, signal)
      await expect(frame(page).locator('[data-day-page]')).toContainText('for that day, with the wifi off')
    })

    test('no signal: "add to this" saves to the outbox, shows in your day at once, and goes up when the signal returns', async ({ baseURL }) => {
      await open(baseURL, '/today', { signedIn: true })
      const row = frame(page).locator('[data-line-id="t-1"]')
      await row.scrollIntoViewIfNeeded()
      await row.getByRole('button', { name: /^more/ }).click()
      await row.getByRole('button', { name: /add to this/ }).click()
      await expect(pane(page)).toBeVisible()
      const signal = await noSignal(page)
      await paneField(page).pressSequentially('added with the wifi off')
      await paneField(page).press('ControlOrMeta+Enter')
      await expect(paneField(page)).toHaveValue('')
      await expect(frame(page).locator('#your-day')).toContainText('added with the wifi off')
      await expect(page.locator('[data-pane-answer]')).toHaveText(/added with the wifi off/)
      expect(await stored(page, `${PLAIN}.adds.t-1`)).toBeNull()
      await waitsThenGoesUp(page, signal)
      await expect(frame(page).locator('#your-day')).toContainText('added with the wifi off')
    })

    test('no signal: the bar that says so is the sidebar’s, with something open on the right too', async ({ baseURL }) => {
      await open(baseURL, '/threads')
      await byDay(page)
      await openEntry(page, 'o-4')
      await noSignal(page)
      await paneField(page).pressSequentially('one more')
      await paneField(page).press('ControlOrMeta+Enter')
      await expect.poll(() => waiting(page)).toBe(1)
      // (it waits three seconds before it says anything: the clock here is
      // fixed, so it is moved on, and the bar is asked to look again)
      await page.clock.setFixedTime(new Date(NOW.getTime() + 6000))
      await page.evaluate(() => window.dispatchEvent(new Event('online')))
      // (it never pushes down what is being read: it comes when the sidebar
      // is back at its top)
      expect(await frame(page).locator('[data-signal-bar]').count()).toBe(0)
      await page.evaluate(() => document.querySelector('[data-frame] [data-scroll]').scrollTo(0, 0))
      await expect(frame(page).locator('[data-signal-bar]')).toBeVisible()
      expect(await page.locator('[data-page] [data-signal-bar]').count()).toBe(0)
    })

    test('two windows: neither loses the other’s words on the page', async ({ baseURL }) => {
      await open(baseURL)
      const other = await samplePage(browser, baseURL, { context: page.context(), width: 1440, height: 900, insets: false })
      await other.setViewportSize({ width: 1440, height: 900 })
      await go(other, '/today')
      await main(page).pressSequentially('typed in the first window')
      // the other window has them, and has written nothing of its own over them
      await expect(main(other)).toHaveValue('typed in the first window')
      expect((await stored(page, PLAIN)).text).toBe('typed in the first window')
      // the other window carries on from them. (A window typed in during
      // the last three seconds is never changed under the cursor: the clock
      // here is fixed, so the first window's is moved on past that.)
      await page.clock.setFixedTime(new Date(NOW.getTime() + 4000))
      await main(other).click()
      await other.keyboard.press('ControlOrMeta+End')
      await main(other).pressSequentially(', and more in the second')
      await expect(main(page)).toHaveValue('typed in the first window, and more in the second')
      expect((await stored(other, PLAIN)).text).toBe('typed in the first window, and more in the second')
      // closing one loses nothing in the other, and a reload has it all
      await other.close()
      await expect(main(page)).toHaveValue('typed in the first window, and more in the second')
      await page.reload()
      await expect(main(page)).toHaveValue('typed in the first window, and more in the second')
    })

    test('two windows: neither loses the other’s words in an answer', async ({ baseURL }) => {
      await open(baseURL, '/threads')
      const other = await samplePage(browser, baseURL, { context: page.context(), width: 1440, height: 900, insets: false })
      await other.setViewportSize({ width: 1440, height: 900 })
      await go(other, '/threads')
      await byDay(page)
      await byDay(other)
      // each answers a different entry
      await openEntry(page, 'o-3')
      await paneField(page).pressSequentially('from the first window')
      await openEntry(other, 'o-4')
      await paneField(other).pressSequentially('from the second window')
      expect(await stored(page, BACK)).toEqual({ 'o-3': 'from the first window', 'o-4': 'from the second window' })
      // more in the first does not drop the second's
      await paneField(page).pressSequentially(', and on')
      expect(await stored(other, BACK)).toEqual({ 'o-3': 'from the first window, and on', 'o-4': 'from the second window' })
      // the second opens the entry the first is answering: the words are
      // there, and looking at them changes nothing
      await openEntry(other, 'o-3')
      await expect(paneField(other)).toHaveValue('from the first window, and on')
      await other.keyboard.press('Escape')
      await expect(pane(other)).toHaveCount(0)
      expect(await stored(page, BACK)).toEqual({ 'o-3': 'from the first window, and on', 'o-4': 'from the second window' })
      await expect(paneField(page)).toHaveValue('from the first window, and on')
      // the first adds its answer: the second's draft is still there
      await paneField(page).press('ControlOrMeta+Enter')
      await expect(paneField(page)).toHaveValue('')
      await expect.poll(() => stored(other, BACK)).toEqual({ 'o-4': 'from the second window' })
      await openEntry(other, 'o-4')
      await expect(paneField(other)).toHaveValue('from the second window')
    })

    test('the keyboard goes through the sidebar, then the page, and the two regions are named', async ({ baseURL }) => {
      await open(baseURL, '/threads')
      await expect(page.getByRole('region', { name: 'the app' })).toBeVisible()
      await expect(page.getByRole('main', { name: 'your page' })).toBeVisible()
      expect(await page.locator('[data-frame]').getAttribute('aria-label')).toBe('the app')
      expect(await page.locator('[data-page]').getAttribute('aria-label')).toBe('your page')
      const order = () => page.evaluate(() => {
        const side = document.querySelector('[data-frame]')
        const right = document.querySelector('[data-page]')
        const stops = [...document.querySelectorAll('a[href], button:not([disabled]), textarea, input, [tabindex]')]
          .filter(el => el.offsetParent && el.tabIndex >= 0 && !el.closest('[inert]'))
        return {
          before: !!(side.compareDocumentPosition(right) & Node.DOCUMENT_POSITION_FOLLOWING),
          lastInSide: Math.max(...stops.map((el, i) => (side.contains(el) ? i : -1))),
          firstInPage: stops.findIndex(el => right.contains(el)),
          inPage: stops.filter(el => right.contains(el)).length,
          elsewhere: stops.filter(el => !side.contains(el) && !right.contains(el)).length,
          positive: stops.filter(el => el.tabIndex > 0).length,
        }
      })
      const plain = await order()
      expect(plain.before).toBe(true)
      expect(plain.firstInPage).toBeGreaterThan(plain.lastInSide)
      expect(plain.positive).toBe(0)
      expect(plain.elsewhere).toBe(0)
      // with the keys: from the last stop in the sidebar, Tab lands in the page
      await page.evaluate(() => {
        const side = document.querySelector('[data-frame]')
        const stops = [...side.querySelectorAll('a[href], button:not([disabled]), textarea, input')].filter(el => el.offsetParent && el.tabIndex >= 0)
        stops[stops.length - 1].focus()
      })
      await page.keyboard.press(engineName === 'webkit' ? 'Alt+Tab' : 'Tab')
      expect(await page.evaluate(() => !!document.activeElement?.closest('[data-page]'))).toBe(true)
      // and with an entry open on the right it is the same: the sidebar,
      // then what is open (the page under it takes no keys)
      await byDay(page)
      await openEntry(page, 'o-3')
      const covered = await order()
      expect(covered.firstInPage).toBeGreaterThan(covered.lastInSide)
      expect(covered.positive).toBe(0)
      expect(covered.elsewhere).toBe(0)
      expect(await page.evaluate(() => {
        const right = document.querySelector('[data-page]')
        const stops = [...right.querySelectorAll('a[href], button:not([disabled]), textarea, input')].filter(el => el.offsetParent && el.tabIndex >= 0 && !el.closest('[inert]'))
        return stops.every(el => !!el.closest('[data-page-pane]'))
      })).toBe(true)
    })
  })
}
