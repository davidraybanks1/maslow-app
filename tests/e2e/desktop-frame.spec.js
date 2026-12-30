/**
 * Phase 49a: on a desktop the phone app is a sidebar at the left.
 *
 * From 900px wide the signed-in app is drawn in a sidebar (400px, 360px in a
 * window under 1100px), the window's height, with the page for words beside
 * it. Every phone screen draws there, and everything a phone fixes to the
 * screen or draws into <body> stays inside the sidebar.
 *
 * Needs no account. Synthetic data only (tests/e2e/lib/phoneSample.js); the
 * screens are the phone comparison's own (tests/e2e/lib/phoneScenes.js).
 */

import { test, expect, chromium, webkit } from 'playwright/test'
import { samplePage } from './lib/phoneSample.js'
import { SCENES, go, settle } from './lib/phoneScenes.js'

test.describe.configure({ timeout: 90_000, mode: 'parallel' })

const SIZES = [[900, 700], [1100, 800], [1440, 900], [1920, 1200]]
const sidebarWidth = width => (width < 1100 ? 360 : 400)

// where the sidebar and the page are, and whether anything runs off sideways
const layout = page => page.evaluate(() => {
  const box = el => { if (!el) return null; const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height, right: r.right, bottom: r.bottom } }
  const frame = document.querySelector('[data-frame]')
  const scrollers = [...document.querySelectorAll('[data-scroll]')]
  return {
    frame: box(frame),
    page: box(document.querySelector('[data-page]')),
    bar: box(document.querySelector('[data-add-plus]')?.closest('nav')),
    scrollers: scrollers.length,
    scrollerInFrame: scrollers.every(s => frame?.contains(s)),
    sideways: document.documentElement.scrollWidth - window.innerWidth,
    scrollerSideways: scrollers[0] ? scrollers[0].scrollWidth - scrollers[0].clientWidth : 0,
    // what is drawn straight into <body> (the app's root, and one line that
    // is only ever read aloud)
    inBody: [...document.body.children].filter(el => el.id !== 'root' && el.tagName !== 'SCRIPT' && !el.hasAttribute('data-signal-said')).map(el => el.tagName.toLowerCase()),
  }
})

// everything fixed to the screen, and every dialog, that is showing and is
// not inside the sidebar's box. (phase 49c) What opens on the right side (a
// bloom's card) is drawn in the page and stays inside the page's box: that
// is its place, and it must not reach over the sidebar either.
const outsideFrame = page => page.evaluate(() => {
  const frame = document.querySelector('[data-frame]').getBoundingClientRect()
  const pageEl = document.querySelector('[data-page]')
  const side = pageEl.getBoundingClientRect()
  const within = (r, b) => r.left >= b.left - 0.5 && r.right <= b.right + 0.5 && r.top >= b.top - 0.5 && r.bottom <= b.bottom + 0.5
  const out = []
  for (const el of document.querySelectorAll('#root *, body > :not(#root):not(script)')) {
    const cs = getComputedStyle(el)
    if (cs.position !== 'fixed' && el.getAttribute('role') !== 'dialog') continue
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue
    const r = el.getBoundingClientRect()
    if (r.width < 1 || r.height < 1) continue
    if (pageEl.contains(el) && within(r, side)) continue
    if (!within(r, frame)) {
      out.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)} ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`)
    }
  }
  return out
})

for (const [engineName, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  test.describe(`the sidebar (${engineName})`, () => {
    let browser
    let page
    test.beforeAll(async () => { browser = await engine.launch() })
    test.afterAll(async () => { await browser?.close() })
    test.afterEach(async () => { await page?.context().close() })

    for (const [width, height] of SIZES) {
      test(`${width}x${height}: the app is a sidebar the window's height, the page beside it`, async ({ baseURL }) => {
        page = await samplePage(browser, baseURL, { width, height, insets: false })
        await go(page, '/today')
        const l = await layout(page)
        expect(l.frame).toMatchObject({ left: 0, top: 0, width: sidebarWidth(width), height })
        expect(l.page).toMatchObject({ left: sidebarWidth(width), top: 0, width: width - sidebarWidth(width), height })
        // the bar is the sidebar's, at its foot
        expect(l.bar.left).toBe(0)
        expect(l.bar.right).toBeLessThanOrEqual(l.frame.right)
        expect(Math.round(l.bar.bottom)).toBe(height)
        // one scroller, the sidebar's, and it scrolls on its own
        expect(l.scrollers).toBe(1)
        expect(l.scrollerInFrame).toBe(true)
        expect(l.sideways).toBeLessThanOrEqual(0)
        expect(l.scrollerSideways).toBeLessThanOrEqual(0)
        const before = await page.evaluate(() => document.querySelector('[data-scroll]').scrollTop)
        await page.evaluate(() => { document.querySelector('[data-scroll]').scrollTop = 400 })
        expect(await page.evaluate(() => document.querySelector('[data-scroll]').scrollTop)).toBeGreaterThan(before)
        // the window itself does not scroll (the 1px is the line kept in
        // <body> for a screen reader, the same on a phone)
        expect(await page.evaluate(() => { window.scrollTo(0, 200); return window.scrollY })).toBeLessThanOrEqual(1)
      })
    }

    test('a screen reader hears two regions: the app, and your page', async ({ baseURL }) => {
      page = await samplePage(browser, baseURL, { width: 1440, height: 900, insets: false })
      await go(page, '/today')
      await expect(page.getByRole('region', { name: 'the app' })).toBeVisible()
      await expect(page.getByRole('main', { name: 'your page' })).toBeVisible()
      await expect(page.getByRole('main')).toHaveCount(1)
    })

    test('the page is white, and the sidebar has the ground and a rule at its right', async ({ baseURL }) => {
      page = await samplePage(browser, baseURL, { width: 1440, height: 900, insets: false })
      await go(page, '/today')
      const seen = await page.evaluate(() => {
        const f = getComputedStyle(document.querySelector('[data-frame]'))
        return { page: getComputedStyle(document.querySelector('[data-page]')).backgroundColor, rule: f.borderRightWidth, ruleStyle: f.borderRightStyle }
      })
      expect(seen.page).toBe('rgb(255, 255, 255)')
      expect(parseFloat(seen.rule)).toBeGreaterThanOrEqual(1)
      expect(seen.ruleStyle).toBe('solid')
    })

    test('what opens over the app does not dim or block the page', async ({ baseURL }) => {
      page = await samplePage(browser, baseURL, { width: 1440, height: 900, insets: false })
      await go(page, '/threads')
      await page.locator('[data-add-plus]').click()
      await expect(page.getByRole('dialog', { name: 'add' })).toBeVisible()
      await settle(page)
      // the point in the middle of the right side is still the page itself
      const hit = await page.evaluate(() => !!document.elementFromPoint(900, 450)?.closest('[data-page]'))
      expect(hit).toBe(true)
      // and Tab goes round the dialog: never out of it, either way
      const inDialog = () => page.evaluate(() => !!document.activeElement?.closest('[data-frame] [role="dialog"]'))
      for (let i = 0; i < 10; i++) { await page.keyboard.press('Tab'); expect(await inDialog()).toBe(true) }
      for (let i = 0; i < 10; i++) { await page.keyboard.press('Shift+Tab'); expect(await inDialog()).toBe(true) }
      // a click on the page takes the cursor there; nothing stops it
      await page.mouse.click(900, 450)
      await expect(page.getByRole('dialog', { name: 'add' })).toBeVisible()
    })

    test('below 900px there is no sidebar: the phone, as it is', async ({ baseURL }) => {
      page = await samplePage(browser, baseURL, { width: 899, height: 800, insets: false })
      await go(page, '/today')
      expect(await page.locator('[data-frame]').count()).toBe(0)
      expect(await page.locator('[data-page]').count()).toBe(0)
      // crossing 900px both ways keeps the place
      await page.setViewportSize({ width: 1200, height: 800 })
      await expect(page.locator('[data-frame]')).toBeVisible()
      await expect(page).toHaveURL(/\/today$/)
      await page.setViewportSize({ width: 800, height: 800 })
      await expect(page.locator('[data-frame]')).toHaveCount(0)
      await expect(page).toHaveURL(/\/today$/)
    })

    // every phone screen, and everything that opens on one, in the sidebar
    for (const [width, height] of [[1440, 900], [900, 700]]) {
      for (const [name, scene] of SCENES) {
        test(`${width}: ${name} stays inside the sidebar`, async ({ baseURL }) => {
          page = await samplePage(browser, baseURL, { width, height, insets: false })
          await scene(page)
          const l = await layout(page)
          expect(l.frame.width).toBe(sidebarWidth(width))
          expect(l.sideways).toBeLessThanOrEqual(0)
          expect(l.scrollerSideways).toBeLessThanOrEqual(0)
          expect(l.scrollers).toBe(1)
          expect(l.inBody).toEqual([])
          expect(await outsideFrame(page)).toEqual([])
          // (phase 49c) a bloom or an anchor that is opened is on the right
          // side, filling it, and not in the sidebar
          if (/^bloom-open-|^today-anchor-open$/.test(name)) {
            await expect(page.locator('[data-frame] [data-open-card]')).toHaveCount(0)
            const card = await page.locator('[data-page] [data-open-card]').boundingBox()
            expect(Math.abs(card.x - l.page.left)).toBeLessThanOrEqual(0.5)
            expect(Math.abs(card.width - l.page.width)).toBeLessThanOrEqual(0.5)
            expect(Math.abs(card.height - height)).toBeLessThanOrEqual(0.5)
          }
        })
      }
    }
  })
}
