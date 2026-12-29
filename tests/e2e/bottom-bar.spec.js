/**
 * Phase 48: the bottom bar on a phone. Three words centred on the phone's
 * width, and add as a round plus at the right, its middle on the bar's top
 * rule.
 *
 * What is measured here needs a real layout, so it runs in a browser, in
 * both engines (WebKit is the engine the iOS app runs on). The two inset
 * variables from src/index.css are set by hand, as in top-bar-inset.spec.js.
 *
 * Needs no account: the app starts from a seeded local state and every
 * request to Supabase is answered with made-up rows or nothing.
 *
 * To run (the dev server is started for you if it is not up):
 *   npx playwright test tests/e2e/bottom-bar.spec.js
 */

import { test, expect, chromium, webkit } from 'playwright/test'

const BOTTOM = 34
const WIDTHS = [320, 360, 375, 393, 430]
const TABS = [['today', '/today'], ['threads', '/threads'], ['data', '/data']]
const now = new Date().toISOString()
const STATE = {
  _version: 99, onboarded: true, onboardedAt: now, userId: '00000000-0000-4000-8000-000000000001',
  email: 't@example.test', profile: { name: '' },
  canvas: { movement: 'survival', nutrition: 'survival', rest: 'survival', reflection: 'nourishment', beauty: 'exploration', play: 'appreciation' },
  customNeeds: [], practices: {}, practicesDB: [], checkins: {}, moods: [], noteDeck: [], tourSeenAt: now, remindersEnabled: true,
}
const day = n => new Date(Date.now() - n * 86400000).toISOString()
const ROWS = Array.from({ length: 14 }, (_, i) => ({
  id: `r${i}`, user_id: STATE.userId, date_key: day(i * 3).slice(0, 10), created_at: day(i * 3), slot: 'morning',
  kind: i % 3 === 0 ? 'quote' : 'entry', entry: `a made-up line, number ${i}`, custom: 'kids', need_id: i % 4 === 1 ? 'rest' : null,
  mood_band: null, mood_feeling: null, on_today: true,
}))
// the pages whose end must scroll clear of the plus
const PAGES = [
  ['today', '/today'], ['threads', '/threads'], ['a tag’s page', '/threads/tag/tag/kids'], ['all blooms', '/threads/blooms'],
  ['data', '/data'], ['profile', '/you'], ['needs', '/canvas'], ['practices', '/practices'],
]

async function open(page, path, inset = BOTTOM) {
  await page.addInitScript(([state, b]) => {
    localStorage.setItem('maslow_state', state)
    localStorage.setItem('maslow_last_ritual', new Date().toDateString())
    const apply = () => {
      const el = document.documentElement
      if (!el) return false
      el.style.setProperty('--safe-top', (b ? 59 : 0) + 'px')
      el.style.setProperty('--safe-bottom', b + 'px')
      return true
    }
    if (!apply()) { const mo = new MutationObserver(() => { if (apply()) mo.disconnect() }); mo.observe(document, { childList: true }) }
  }, [JSON.stringify(STATE), inset])
  await page.route(/supabase\.co/, route => {
    const { pathname } = new URL(route.request().url())
    if (!pathname.includes('/rest/v1/')) return route.abort()
    const body = pathname.endsWith('/journal') && route.request().method() === 'GET' ? JSON.stringify(ROWS) : '[]'
    return route.fulfill({ status: 200, contentType: 'application/json', body })
  })
  await page.goto(path)
  await expect(page.getByRole('navigation', { name: 'Primary' })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
}

// everything about the bar, in px
const measure = page => page.evaluate(() => {
  const box = el => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height } }
  const nav = document.querySelector('nav[aria-label="Primary"]')
  const links = [...nav.querySelectorAll('a')]
  const plus = nav.querySelector('button')
  const svg = plus.querySelector('svg')
  const on = nav.querySelector('a[aria-current="page"] > span')
  const line = on ? getComputedStyle(on, '::before') : null
  const cs = getComputedStyle(plus)
  return {
    vw: document.documentElement.clientWidth, vh: window.innerHeight,
    nav: box(nav), rule: parseFloat(getComputedStyle(nav).borderTopWidth),
    links: links.map(box), words: links.map(a => box(a.firstElementChild)),
    weights: links.map(a => getComputedStyle(a).fontWeight), sizes: links.map(a => parseFloat(getComputedStyle(a).fontSize)),
    plus: box(plus), svg: box(svg), radius: cs.borderRadius, ring: cs.boxShadow,
    underline: line ? { height: parseFloat(line.height), top: parseFloat(line.top), width: parseFloat(line.width) } : null,
    order: [...nav.querySelectorAll('a, button')].map(el => el.getAttribute('aria-label') || el.textContent),
  }
})
// how far a box is from the ring round the plus (a circle 4px outside it)
const clearOfRing = (box, plus) => {
  const cx = (plus.left + plus.right) / 2
  const cy = (plus.top + plus.bottom) / 2
  const x = Math.max(box.left, Math.min(cx, box.right))
  const y = Math.max(box.top, Math.min(cy, box.bottom))
  return Math.hypot(cx - x, cy - y) - (plus.width / 2 + 4)
}
// is the bar, and the plus, what a finger would meet there?
const barOnTop = page => page.evaluate(() => {
  const nav = document.querySelector('nav[aria-label="Primary"]')
  if (!nav) return { bar: false, plus: false }
  const at = el => { const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!hit && nav.contains(hit) }
  const plus = nav.querySelector('button')
  const r = plus.getBoundingClientRect()
  const above = document.elementFromPoint(r.left + r.width / 2, r.top + 8) // the half above the bar
  return { bar: at(nav.querySelector('a')), plus: at(plus) && !!above && nav.contains(above) }
})

for (const [browserName, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  test.describe(`the bottom bar (${browserName})`, () => {
    let browser
    let page
    const newPage = (baseURL, width = 393, height = 852) => browser.newPage({ baseURL, viewport: { width, height } })
    test.beforeAll(async () => { browser = await engine.launch() })
    test.afterAll(async () => { await browser?.close() })
    test.afterEach(async () => { await page?.context().close() })

    for (const width of WIDTHS) {
      test(`${width}px: the three words are centred on the phone, and choosing another moves nothing`, async ({ baseURL }) => {
        page = await newPage(baseURL, width)
        const seen = []
        for (const [name, path] of TABS) {
          await open(page, path)
          const m = await measure(page)
          const middle = (m.words[0].left + m.words[2].right) / 2
          expect(Math.abs(middle - m.vw / 2), `${name} chosen`).toBeLessThanOrEqual(1)
          expect(m.order).toEqual(['today', 'threads', 'data', 'add'])
          // the one chosen is bold with a 2px rule as wide as the word, 7px under it
          const i = TABS.findIndex(t => t[0] === name)
          expect(m.weights.map(Number)).toEqual([0, 1, 2].map(k => (k === i ? 700 : 500)))
          expect(m.underline.height).toBe(2)
          expect(Math.abs(m.underline.width - m.words[i].width)).toBeLessThanOrEqual(0.5)
          expect(Math.abs(m.underline.top - (m.words[i].height + 7))).toBeLessThanOrEqual(0.5)
          // touched over the whole row, at least 44px wide; type never under 12px
          for (const l of m.links) { expect(l.height).toBe(46); expect(l.width).toBeGreaterThanOrEqual(44) }
          const gap = width < 360 ? 20 : 34
          expect(Math.abs(m.words[1].left - m.words[0].right - gap)).toBeLessThanOrEqual(0.5)
          expect(Math.abs(m.words[2].left - m.words[1].right - gap)).toBeLessThanOrEqual(0.5)
          expect(m.sizes).toEqual(Array(3).fill(width < 360 ? 15 : 16))
          seen.push(m.words.map(w => [w.left, w.right]).flat())
        }
        for (const later of seen.slice(1)) later.forEach((x, k) => expect(Math.abs(x - seen[0][k])).toBeLessThanOrEqual(0.05))
      })

      test(`${width}px: with "data" chosen, the word and its underline stay 5px clear of the ring`, async ({ baseURL }) => {
        page = await newPage(baseURL, width)
        await open(page, '/data')
        const m = await measure(page)
        const word = m.words[2]
        const line = { left: word.left, right: word.right, top: word.bottom + 7, bottom: word.bottom + 9 }
        expect(clearOfRing(word, m.plus)).toBeGreaterThanOrEqual(5)
        expect(clearOfRing(line, m.plus)).toBeGreaterThanOrEqual(5)
        // (from 360 to 374px the plus is at 14px too, or "data" would meet the ring)
        expect(Math.abs(m.vw - m.plus.right - (width < 375 ? 14 : 22))).toBeLessThanOrEqual(0.5)
      })
    }

    test('the bar: a 46px row under the rule, then the safe area (6px where there is none)', async ({ baseURL }) => {
      page = await newPage(baseURL)
      await open(page, '/today')
      let m = await measure(page)
      // (the 1.5px rule is drawn as 1px where a screen has one dot to the px)
      expect(m.rule).toBeGreaterThanOrEqual(1)
      expect(m.rule).toBeLessThanOrEqual(1.5)
      expect(Math.abs(m.nav.height - (1.5 + 46 + BOTTOM))).toBeLessThanOrEqual(0.5)
      expect(m.nav.left).toBe(0)
      expect(m.nav.right).toBe(m.vw)
      expect(Math.abs(m.nav.bottom - m.vh)).toBeLessThanOrEqual(0.5)
      await page.context().close()
      page = await newPage(baseURL)
      await open(page, '/today', 0)
      m = await measure(page)
      expect(Math.abs(m.nav.height - (1.5 + 46 + 6))).toBeLessThanOrEqual(0.5)
    })

    test('the plus is a 58px circle on the bar’s top rule, its drawing in the middle, inside a 4px ring', async ({ baseURL }) => {
      page = await newPage(baseURL)
      await open(page, '/threads')
      const m = await measure(page)
      expect(m.plus.width).toBe(58)
      expect(m.plus.height).toBe(58)
      expect(m.radius).toBe('50%')
      expect(m.ring).toMatch(/0px 0px 0px 4px/)
      const middle = (m.plus.top + m.plus.bottom) / 2
      expect(middle).toBeGreaterThanOrEqual(m.nav.top - 0.01)
      expect(middle).toBeLessThanOrEqual(m.nav.top + m.rule + 0.01)
      expect(m.svg.width).toBe(23)
      expect(Math.abs((m.svg.left + m.svg.right) / 2 - (m.plus.left + m.plus.right) / 2)).toBeLessThanOrEqual(0.5)
      expect(Math.abs((m.svg.top + m.svg.bottom) / 2 - middle)).toBeLessThanOrEqual(0.5)
      expect(await barOnTop(page)).toEqual({ bar: true, plus: true })
    })

    test('add opens the same sheet and covers the bar and the plus; closed, focus is back on the plus', async ({ baseURL }) => {
      page = await newPage(baseURL)
      await open(page, '/threads')
      const add = page.getByRole('button', { name: 'add', exact: true })
      await expect(add).toHaveAttribute('aria-haspopup', 'dialog')
      await add.click()
      await expect(page.getByRole('dialog', { name: 'add' })).toBeVisible()
      expect(await barOnTop(page)).toEqual({ bar: false, plus: false })
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog', { name: 'add' })).toHaveCount(0)
      expect(await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe('add')
      expect(await barOnTop(page)).toEqual({ bar: true, plus: true })
    })

    test('the bar and the plus go while typing and on /line, and come back', async ({ baseURL }) => {
      page = await newPage(baseURL)
      await open(page, '/threads')
      const nav = page.getByRole('navigation', { name: 'Primary' })
      const add = page.locator('[data-add-plus]') // (the write screen has an "add" of its own)
      await page.evaluate(() => { const f = document.createElement('input'); f.id = 'a-field'; f.setAttribute('aria-label', 'a field'); document.body.append(f); f.focus() })
      await expect(nav).toHaveCount(0)
      await expect(add).toHaveCount(0)
      await page.evaluate(() => document.getElementById('a-field').blur())
      await expect(nav).toBeVisible()
      await expect(add).toBeVisible()
      await page.evaluate(() => { history.pushState({}, '', '/line'); window.dispatchEvent(new PopStateEvent('popstate')) })
      await expect(nav).toHaveCount(0)
      await expect(add).toHaveCount(0)
      await page.evaluate(() => document.activeElement?.blur())
      await page.goBack()
      await expect(nav).toBeVisible()
      await expect(add).toBeVisible()
    })

    test('an opened card covers the bar and the plus', async ({ baseURL }) => {
      page = await newPage(baseURL)
      await open(page, '/today')
      await page.locator('[data-wall-id] button').first().click()
      await expect(page.locator('[data-open-card]')).toBeVisible()
      expect(await barOnTop(page)).toEqual({ bar: false, plus: false })
    })

    test('the day page covers the bar and the plus', async ({ baseURL }) => {
      page = await newPage(baseURL)
      await open(page, '/data')
      await page.locator('[data-view="calendar"]').click()
      await page.locator('[data-calendar] button[data-day]:not([disabled])').first().click()
      await expect(page.locator('[data-day-page]')).toBeVisible()
      expect(await barOnTop(page)).toEqual({ bar: false, plus: false })
    })

    for (const [name, path] of PAGES) {
      test(`${name}: the end of the page scrolls clear of the plus and its ring`, async ({ baseURL }) => {
        // a short screen, so the page has to scroll
        page = await newPage(baseURL, 393, 600)
        await open(page, path)
        await page.waitForTimeout(600)
        const toTheEnd = () => page.evaluate(() => {
          for (const el of document.querySelectorAll('*')) {
            if (/(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight) el.scrollTop = el.scrollHeight
          }
          window.scrollTo(0, document.documentElement.scrollHeight)
        })
        // (twice: a page may draw more once its end comes into view)
        await toTheEnd()
        await page.waitForTimeout(400)
        await toTheEnd()
        const m = await page.evaluate(() => {
          const nav = document.querySelector('nav[aria-label="Primary"]')
          const plus = nav.querySelector('button').getBoundingClientRect()
          const fixed = el => { for (let n = el; n && n !== document.body; n = n.parentElement) if (getComputedStyle(n).position === 'fixed') return true; return false }
          let last = 0
          let what = ''
          for (const el of document.querySelectorAll('#root *')) {
            if (el.children.length || nav.contains(el) || fixed(el)) continue
            const cs = getComputedStyle(el)
            if (cs.visibility === 'hidden' || cs.display === 'none') continue
            const r = el.getBoundingClientRect()
            // (nothing to see: a label kept for screen readers only)
            if (r.width <= 1 || r.height <= 1) continue
            if (r.bottom > last) { last = r.bottom; what = el.tagName }
          }
          return { last, what, ringTop: plus.top - 4, things: document.querySelectorAll('#root *').length }
        })
        expect(m.things).toBeGreaterThan(20)
        expect(m.last, `the last thing (${m.what})`).toBeLessThanOrEqual(m.ringTop)
      })
    }

    test('a toast sits clear of the ring', async ({ baseURL }) => {
      page = await newPage(baseURL)
      await open(page, '/today')
      const m = await page.evaluate(() => {
        const region = [...document.querySelectorAll('[role="status"][aria-live="polite"]')].find(el => getComputedStyle(el).position === 'fixed' && /region/.test(el.className))
        const plus = document.querySelector('nav[aria-label="Primary"] button').getBoundingClientRect()
        return region ? { bottom: region.getBoundingClientRect().bottom, ringTop: plus.top - 4 } : null
      })
      expect(m).not.toBeNull()
      expect(m.ringTop - m.bottom).toBeGreaterThanOrEqual(8)
    })

    test('with reduced motion the plus does not shrink when pressed', async ({ baseURL }) => {
      const context = await browser.newContext({ baseURL, viewport: { width: 393, height: 852 }, reducedMotion: 'reduce' })
      page = await context.newPage()
      await open(page, '/threads')
      const rules = await page.evaluate(() => {
        const out = []
        const walk = (list, reduced) => {
          for (const r of list) {
            if (r.media && r.cssRules) walk(r.cssRules, reduced || /prefers-reduced-motion/.test(r.media.mediaText))
            else if (r.selectorText && /addPlus[^ ]*:active/.test(r.selectorText)) out.push([reduced, r.style.transform])
          }
        }
        for (const s of document.styleSheets) { try { walk(s.cssRules, false) } catch { /* not ours */ } }
        return out
      })
      expect(rules).toContainEqual([false, 'scale(0.96)'])
      expect(rules).toContainEqual([true, 'none'])
    })
  })
}
