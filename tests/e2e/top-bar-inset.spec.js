/**
 * Phases 30c and 30d: the pinned top bar on a phone with a top safe-area inset.
 *
 * A desktop browser reports env(safe-area-inset-top) as 0, which hid a bug a
 * real iPhone showed: the sticky bar pinned one inset below the top of the
 * screen and covered the headline. This sets the two inset variables from
 * src/index.css by hand (59pt and 34pt, a phone with a Dynamic Island) and
 * measures where the bar and the first thing under it land, at rest and
 * scrolled, on each of the screens that share the bar
 * (src/components/bloom/PhoneTop.module.css).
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
// the bar with no inset: 18 above, the 30px row, 12 below, the 1.5px rule
const BAR_HEIGHT = 61.5
const now = new Date().toISOString()
const STATE = {
  _version: 99, onboarded: true, onboardedAt: now, userId: '00000000-0000-4000-8000-000000000001',
  email: 't@example.test', profile: { name: '' },
  canvas: { movement: 'survival', nutrition: 'survival', rest: 'survival', reflection: 'nourishment', beauty: 'exploration', play: 'appreciation' },
  customNeeds: [], practices: {}, practicesDB: [], checkins: {}, moods: [], noteDeck: [], tourSeenAt: now, remindersEnabled: true,
}

const SCREENS = [
  ['today', '/today'],
  ['threads', '/threads'],
  ['data', '/data'],
  ['make it yours', '/you'],
  ['the need page', '/mandala/beauty'],
  ['rewrite', '/rewrite'],
  // phase 43d: the two pages under threads. With nothing written they are
  // too short to scroll, so these two are given some made-up rows (ROWS).
  ['a tag’s page', '/threads/tag/tag/kids', true],
  ['all blooms', '/threads/blooms', true],
]
const day = n => new Date(Date.now() - n * 86400000).toISOString()
const ROWS = Array.from({ length: 12 }, (_, i) => ({
  id: `r${i}`, user_id: STATE.userId, date_key: day(i * 3).slice(0, 10), created_at: day(i * 3), slot: 'morning',
  kind: i % 2 ? 'entry' : null, entry: `a made-up line, number ${i}`, custom: 'kids', need_id: i % 4 === 1 ? 'rest' : null,
  mood_band: null, mood_feeling: null, on_today: false,
}))

async function open(page, path, top, rows = false) {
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
    const { pathname } = new URL(route.request().url())
    if (!pathname.includes('/rest/v1/')) return route.abort()
    const body = rows && pathname.endsWith('/journal') && route.request().method() === 'GET' ? JSON.stringify(ROWS) : '[]'
    return route.fulfill({ status: 200, contentType: 'application/json', body })
  })
  await page.goto(path)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  // (the made-up rows are drawn before anything is measured)
  if (rows) await expect(page.locator('[data-entry], [data-wall-id]').first()).toBeVisible()
}

// the bar is the sticky row holding the wordmark; "first" is whatever the
// screen puts directly under it (a headline, a back link, the mode strip)
const measure = page => page.evaluate(() => {
  const bar = [...document.querySelectorAll('[class*="phoneTop"], [class*="_bar_"]')].find(el => getComputedStyle(el).position === 'sticky')
  const box = el => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom } }
  let first = bar && bar.nextElementSibling
  while (first && !first.getBoundingClientRect().height) first = first.nextElementSibling
  const onTop = y => { const el = document.elementFromPoint(window.innerWidth / 2, y); return !!(bar && el && bar.contains(el)) }
  return { bar: bar ? box(bar) : null, first: first ? box(first) : null, barAtVeryTop: onTop(2), barUnderInset: onTop(40) }
})
const scrollDown = page => page.evaluate(() => {
  for (const el of document.querySelectorAll('*')) {
    if (/(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 40) el.scrollTop = window.innerHeight
  }
})

// Both engines in one run: the config has no projects, so each group launches
// its own browser (WebKit is the engine the iOS app runs on).
for (const [browserName, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  test.describe(`the pinned top bar with a top inset (${browserName})`, () => {
    let browser
    let page
    const newPage = (baseURL, height = 852) => browser.newPage({ baseURL, viewport: { width: 393, height } })
    test.beforeAll(async () => { browser = await engine.launch() })
    test.afterAll(async () => { await browser?.close() })
    test.afterEach(async () => { await page?.context().close() })

    for (const [name, path, rows] of SCREENS) {
      test(`${name}: the bar starts at the top of the screen`, async ({ baseURL }) => {
        page = await newPage(baseURL)
        await open(page, path, TOP, rows)
        const m = await measure(page)
        expect(m.bar).not.toBeNull()
        expect(Math.round(m.bar.top)).toBe(0)
        expect(Math.abs(m.bar.bottom - (TOP + BAR_HEIGHT))).toBeLessThanOrEqual(1.5) // the wordmark's row clears the inset
        expect(m.barAtVeryTop).toBe(true)
      })

      test(`${name}: nothing of the page starts under the bar`, async ({ baseURL }) => {
        page = await newPage(baseURL)
        await open(page, path, TOP, rows)
        const m = await measure(page)
        expect(m.first).not.toBeNull()
        expect(m.first.top).toBeGreaterThanOrEqual(m.bar.bottom - 0.5)
      })

      test(`${name}: scrolled, the bar stays at the top with nothing showing above it`, async ({ baseURL }) => {
        // a short screen, so that even the shortest of these pages scrolls
        page = await newPage(baseURL, 480)
        await open(page, path, TOP, rows)
        const before = await measure(page)
        await scrollDown(page)
        const m = await measure(page)
        expect(m.first.top).toBeLessThan(before.first.top) // the page did move
        expect(Math.round(m.bar.top)).toBe(0)
        expect(Math.abs(m.bar.bottom - before.bar.bottom)).toBeLessThanOrEqual(1)
        expect(m.barAtVeryTop).toBe(true)
        expect(m.barUnderInset).toBe(true)
      })

      test(`${name}: with no inset the bar is its plain height at the top`, async ({ baseURL }) => {
        page = await newPage(baseURL)
        await open(page, path, 0, rows)
        const m = await measure(page)
        expect(Math.round(m.bar.top)).toBe(0)
        expect(Math.abs(m.bar.bottom - BAR_HEIGHT)).toBeLessThanOrEqual(1.5)
        expect(m.first.top).toBeGreaterThanOrEqual(m.bar.bottom - 0.5)
      })
    }
  })
}
