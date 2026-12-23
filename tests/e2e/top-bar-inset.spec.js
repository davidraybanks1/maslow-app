/**
 * Phase 30c: Today's top bar on a phone with a top safe-area inset.
 *
 * A desktop browser reports env(safe-area-inset-top) as 0, which hid a bug a
 * real iPhone showed: the sticky bar pinned one inset below the top of the
 * screen and covered the headline. This sets the two inset variables from
 * src/index.css by hand (59pt and 34pt, a phone with a Dynamic Island) and
 * measures where the bar and the headline land, at rest and scrolled.
 *
 * Needs no account: the app starts from a seeded local state and every
 * request to Supabase is answered with nothing. Synthetic data only.
 *
 * To run (the dev server is started for you if it is not up):
 *   npx playwright test tests/e2e/top-bar-inset.spec.js
 */

import { test, expect, chromium, webkit } from 'playwright/test'

const TOP = 59
const BOTTOM = 34
const now = new Date().toISOString()
const STATE = {
  _version: 99, onboarded: true, onboardedAt: now, userId: '00000000-0000-4000-8000-000000000001',
  email: 't@example.test', profile: { name: '' },
  canvas: { movement: 'survival', nutrition: 'survival', rest: 'survival', reflection: 'nourishment', beauty: 'exploration', play: 'appreciation' },
  customNeeds: [], practices: {}, practicesDB: [], checkins: {}, moods: [], noteDeck: [], tourSeenAt: now, remindersEnabled: true,
}

async function openToday(page, top) {
  await page.addInitScript(([state, t, b]) => {
    localStorage.setItem('maslow_state', state)
    localStorage.setItem('maslow_last_ritual', new Date().toDateString())
    const apply = () => {
      const el = document.documentElement
      if (!el) return false
      el.style.setProperty('--safe-top', t + 'px')
      el.style.setProperty('--safe-bottom', b + 'px')
      return true
    }
    if (!apply()) { const mo = new MutationObserver(() => { if (apply()) mo.disconnect() }); mo.observe(document, { childList: true }) }
  }, [JSON.stringify(STATE), top, top ? BOTTOM : 0])
  await page.route(/supabase\.co/, route => {
    if (!new URL(route.request().url()).pathname.includes('/rest/v1/')) return route.abort()
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  })
  await page.goto('/today')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
}

// the bar is the sticky row holding the wordmark; the headline is the h1
const measure = page => page.evaluate(() => {
  const bar = [...document.querySelectorAll('[class*="phoneTop"]')].find(el => getComputedStyle(el).position === 'sticky')
  const h1 = document.querySelector('h1')
  const box = el => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom } }
  const onTop = y => { const el = document.elementFromPoint(window.innerWidth / 2, y); return !!(bar && el && bar.contains(el)) }
  return { bar: bar ? box(bar) : null, h1: box(h1), barAtVeryTop: onTop(2), barUnderInset: onTop(40) }
})
const scrollDown = page => page.evaluate(() => {
  for (const el of document.querySelectorAll('*')) {
    if (/(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 40) el.scrollTop = window.innerHeight
  }
})

// Both engines in one run: the config has no projects, so each group launches
// its own browser (WebKit is the engine the iOS app runs on).
for (const [browserName, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  test.describe(`today's top bar with a top inset (${browserName})`, () => {
    let browser
    let page
    test.beforeAll(async () => { browser = await engine.launch() })
    test.afterAll(async () => { await browser?.close() })
    test.beforeEach(async ({ baseURL }) => { page = await browser.newPage({ baseURL, viewport: { width: 393, height: 852 } }) })
    test.afterEach(async () => { await page?.context().close() })

    test('the bar starts at the top of the screen and the headline is below it', async () => {
      await openToday(page, TOP)
      const m = await measure(page)
      expect(m.bar).not.toBeNull()
      expect(Math.round(m.bar.top)).toBe(0)
      expect(m.bar.bottom).toBeGreaterThan(TOP) // the wordmark's row clears the inset
      expect(m.h1.top).toBeGreaterThanOrEqual(m.bar.bottom)
      expect(m.barAtVeryTop).toBe(true)
    })

    test('scrolled, the bar stays at the top with nothing showing above it', async () => {
      await openToday(page, TOP)
      const before = await measure(page)
      await scrollDown(page)
      const m = await measure(page)
      expect(m.h1.top).toBeLessThan(before.h1.top) // the page did move
      expect(Math.round(m.bar.top)).toBe(0)
      expect(m.barAtVeryTop).toBe(true)
      expect(m.barUnderInset).toBe(true)
    })

    test('with no inset nothing changes: the bar is at the top, the headline below it', async () => {
      await openToday(page, 0)
      const m = await measure(page)
      expect(Math.round(m.bar.top)).toBe(0)
      expect(m.h1.top).toBeGreaterThanOrEqual(m.bar.bottom)
    })
  })
}
