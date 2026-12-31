/**
 * Phases 48 and 48c: the bottom bar on a phone. Add is a round plus wholly
 * inside the bar, at the left, with 14px of air under the bar's top rule;
 * then three words centred on the phone's width, level with the plus.
 * Nothing reaches above the bar.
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
// the pages whose end must scroll clear of the bar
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
    // a finger 3px outside the circle, on each side, still meets the plus
    touch: (() => {
      const r = plus.getBoundingClientRect()
      const mx = r.left + r.width / 2
      const my = r.top + r.height / 2
      return [[r.left - 3, my], [r.right + 3, my], [mx, r.top - 3], [mx, r.bottom + 3], [r.left - 3, r.top - 3], [r.right + 3, r.bottom + 3]].map(([x, y]) => document.elementFromPoint(x, y)?.closest('button') === plus)
    })(),
  }
})
// is the bar, and the plus, what a finger would meet there?
const barOnTop = page => page.evaluate(() => {
  const nav = document.querySelector('nav[aria-label="Primary"]')
  if (!nav) return { bar: false, plus: false }
  const at = el => { const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!hit && nav.contains(hit) }
  return { bar: at(nav.querySelector('a')), plus: at(nav.querySelector('button')) }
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
          expect(m.order).toEqual(['add', 'today', 'threads', 'data'])
          // level with the plus
          const plusMiddle = (m.plus.top + m.plus.bottom) / 2
          for (const w of m.words) expect(Math.abs((w.top + w.bottom) / 2 - plusMiddle)).toBeLessThanOrEqual(0.5)
          // the one chosen is bold with a 2px rule as wide as the word, 7px under it
          const i = TABS.findIndex(t => t[0] === name)
          expect(m.weights.map(Number)).toEqual([0, 1, 2].map(k => (k === i ? 700 : 500)))
          expect(m.underline.height).toBe(2)
          expect(Math.abs(m.underline.width - m.words[i].width)).toBeLessThanOrEqual(0.5)
          expect(Math.abs(m.underline.top - (m.words[i].height + 7))).toBeLessThanOrEqual(0.5)
          // touched from the rule down to the safe area, at least 44px wide; type never under 12px
          for (const l of m.links) { expect(l.height).toBe(60); expect(l.width).toBeGreaterThanOrEqual(44) }
          const gap = width < 360 ? 20 : 34
          expect(Math.abs(m.words[1].left - m.words[0].right - gap)).toBeLessThanOrEqual(0.5)
          expect(Math.abs(m.words[2].left - m.words[1].right - gap)).toBeLessThanOrEqual(0.5)
          expect(m.sizes).toEqual(Array(3).fill(width < 360 ? 15 : 16))
          seen.push(m.words.map(w => [w.left, w.right]).flat())
        }
        for (const later of seen.slice(1)) later.forEach((x, k) => expect(Math.abs(x - seen[0][k])).toBeLessThanOrEqual(0.05))
      })

      test(`${width}px: with "today" chosen, at least 10px between the circle and the word`, async ({ baseURL }) => {
        page = await newPage(baseURL, width)
        await open(page, '/today')
        const m = await measure(page)
        expect(m.words[0].left - m.plus.right).toBeGreaterThanOrEqual(10)
        expect(Math.abs(m.plus.left - (width < 360 ? 14 : 22))).toBeLessThanOrEqual(0.5)
      })
    }

    test('the bar: the rule, 14px of air, the 40px plus, 6px, then the safe area (4px where there is none)', async ({ baseURL }) => {
      page = await newPage(baseURL)
      await open(page, '/today')
      let m = await measure(page)
      // (the 1.5px rule is drawn as 1px where a screen has one dot to the px)
      expect(m.rule).toBeGreaterThanOrEqual(1)
      expect(m.rule).toBeLessThanOrEqual(1.5)
      // 94px under the rule on an iPhone with a home bar
      expect(Math.abs(m.nav.height - (1.5 + 14 + 40 + 6 + BOTTOM))).toBeLessThanOrEqual(0.5)
      expect(m.nav.left).toBe(0)
      expect(m.nav.right).toBe(m.vw)
      expect(Math.abs(m.nav.bottom - m.vh)).toBeLessThanOrEqual(0.5)
      // the air above the plus, and what is under it
      expect(Math.abs(m.plus.top - (m.nav.top + m.rule) - 14)).toBeLessThanOrEqual(0.5)
      expect(Math.abs(m.nav.bottom - m.plus.bottom - (6 + BOTTOM))).toBeLessThanOrEqual(0.5)
      await page.context().close()
      page = await newPage(baseURL)
      await open(page, '/today', 0)
      m = await measure(page)
      expect(Math.abs(m.nav.height - (1.5 + 14 + 40 + 10))).toBeLessThanOrEqual(0.5)
      expect(Math.abs(m.plus.top - (m.nav.top + m.rule) - 14)).toBeLessThanOrEqual(0.5)
    })

    test('the plus is a 40px circle wholly inside the bar, its drawing in the middle, with no ring, touched 48px square', async ({ baseURL }) => {
      page = await newPage(baseURL)
      await open(page, '/threads')
      const m = await measure(page)
      expect(m.plus.width).toBe(40)
      expect(m.plus.height).toBe(40)
      expect(m.radius).toBe('50%')
      expect(m.ring).toBe('none')
      expect(m.touch).toEqual(Array(6).fill(true))
      const middle = (m.plus.top + m.plus.bottom) / 2
      // nothing of the bar reaches above its rule
      expect(m.plus.top).toBeGreaterThan(m.nav.top + m.rule)
      for (const l of m.links) expect(l.top).toBeGreaterThanOrEqual(m.nav.top + m.rule - 0.01)
      expect(m.svg.width).toBe(17)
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
      test(`${name}: the end of the page scrolls at least 16px clear of the bar`, async ({ baseURL }) => {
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
          return { last, what, barTop: nav.getBoundingClientRect().top, things: document.querySelectorAll('#root *').length }
        })
        expect(m.things).toBeGreaterThan(20)
        expect(m.last, `the last thing (${m.what})`).toBeLessThanOrEqual(m.barTop - 16)
      })
    }

    for (const inset of [BOTTOM, 0]) {
      test(`a toast stands 14px above the bar’s top line (safe area ${inset}px)`, async ({ baseURL }) => {
        page = await newPage(baseURL)
        await open(page, '/today', inset)
        const m = await page.evaluate(() => {
          const region = [...document.querySelectorAll('[role="status"][aria-live="polite"]')].find(el => getComputedStyle(el).position === 'fixed' && /region/.test(el.className))
          return region ? { bottom: region.getBoundingClientRect().bottom, barTop: document.querySelector('nav[aria-label="Primary"]').getBoundingClientRect().top } : null
        })
        expect(m).not.toBeNull()
        expect(Math.abs(m.barTop - m.bottom - 14)).toBeLessThanOrEqual(0.5)
      })
    }

    test('what is ink and stands over the page has a 3px ring in the ground colour; the needs message stands 14px above the bar too', async ({ baseURL }) => {
      page = await newPage(baseURL)
      await open(page, '/today')
      const rulesOf = () => page.evaluate(() => {
        const out = []
        const walk = list => {
          for (const r of list) {
            if (r.cssRules && !r.selectorText) walk(r.cssRules)
            else if (r.selectorText && /^\._(toast|undo|notice|live)_[\w-]+$/.test(r.selectorText)) out.push({ name: r.selectorText.split('_')[1], shadow: r.style.boxShadow, bottom: r.style.bottom })
          }
        }
        for (const s of document.styleSheets) { try { walk(s.cssRules) } catch { /* not ours */ } }
        return out
      })
      const today = await rulesOf()
      // the toast, the practice toast and "checked · undo"
      expect(today.filter(r => r.name === 'toast' && /3px/.test(r.shadow) && /bloom-ground/.test(r.shadow)).length).toBeGreaterThanOrEqual(2)
      expect(today.some(r => r.name === 'undo' && /3px/.test(r.shadow) && /bloom-ground/.test(r.shadow))).toBe(true)
      await page.goto('/canvas')
      await expect(page.getByRole('navigation', { name: 'Primary' })).toBeVisible()
      const needs = await rulesOf()
      expect(needs.some(r => r.name === 'notice' && /3px/.test(r.shadow) && /bloom-ground/.test(r.shadow))).toBe(true)
      expect(needs.find(r => r.name === 'live')?.bottom).toBe('calc(var(--bloom-bar-h) + 14px)')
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

    /* Opened from an iPhone's home screen (html.pwa-standalone), iOS makes
       the page shorter than the screen by the top safe area, and a strip
       shows under everything. No test's browser has that short page, so
       this cannot show the strip gone: only a real iPhone can. What it does
       show: there the page is 100vh tall, every fixed layer is sized from
       <body> (the same value), and nothing is in another place than it is
       in Safari; and none of it applies without the class or in the app. */
    const asHomeScreen = p => p.addInitScript(() => Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true, configurable: true }))
    const sizes = p => p.evaluate(() => {
      const h = el => Math.round(el.getBoundingClientRect().height * 100) / 100
      const b = el => { if (!el) return null; const r = el.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(v => Math.round(v * 100) / 100) }
      const probe = document.createElement('div')
      probe.style.cssText = 'position:absolute;top:0;left:0;width:0;height:100vh;visibility:hidden'
      document.body.appendChild(probe)
      const vh = h(probe)
      probe.remove()
      return {
        cls: document.documentElement.className, vh, inner: window.innerHeight,
        html: h(document.documentElement), body: h(document.body), root: h(document.getElementById('root')),
        heights: ['html', 'body', '#root'].map(s => getComputedStyle(document.querySelector(s)).height),
        contain: getComputedStyle(document.body).contain,
        bar: b(document.querySelector('nav[aria-label="Primary"]')), card: b(document.querySelector('[data-open-card]')),
        layer: b([...document.querySelectorAll('body > *:not(#root)')].find(el => getComputedStyle(el).position === 'fixed' && el.getBoundingClientRect().height > 200)),
        scroll: b(document.querySelector('[data-scroll]')),
        sideways: document.documentElement.scrollWidth - window.innerWidth,
      }
    })
    // an opened card, once it has risen into place (it takes 180ms)
    const landed = async p => {
      await expect(p.locator('[data-open-card]')).toBeVisible()
      await expect.poll(async () => (await sizes(p)).card?.[1]).toBe(0)
    }
    for (const [width, height] of [[393, 852], [320, 568]]) {
      test(`from the home screen at ${width}: the page is 100vh tall and everything is where it is in Safari`, async ({ baseURL }) => {
        // Safari itself first
        page = await newPage(baseURL, width, height)
        await open(page, '/today')
        const safari = await sizes(page)
        await page.locator('[data-wall-id] button').first().click()
        await landed(page)
        const safariCard = (await sizes(page)).card
        expect(safari.cls).not.toContain('pwa-standalone')
        expect(safari.contain).toBe('none')
        await page.context().close()

        page = await newPage(baseURL, width, height)
        await asHomeScreen(page)
        await open(page, '/today')
        const home = await sizes(page)
        expect(home.cls).toContain('pwa-standalone')
        expect(home.cls).not.toContain('native')
        // the page, its body and the app: the whole screen (100vh), not 100% of a page that may be short
        expect(home.vh).toBe(height)
        expect([home.html, home.body, home.root]).toEqual([height, height, height])
        expect(home.contain).toContain('layout')
        // the bar at the foot of that, and the page's scroller, exactly where they are in Safari
        expect(home.bar).toEqual(safari.bar)
        expect(home.bar[3]).toBe(height)
        expect(home.scroll).toEqual(safari.scroll)
        expect(home.sideways).toBeLessThanOrEqual(0)
        await page.locator('[data-wall-id] button').first().click()
        await landed(page)
        const opened = await sizes(page)
        expect(opened.card).toEqual(safariCard)
        expect(opened.card).toEqual([0, 0, width, height])
        expect(await barOnTop(page)).toEqual({ bar: false, plus: false })
      })
    }

    test('from the home screen, the fixed layers are sized from the same value as the page: the bar, a card, a sheet and a toast follow <body>', async ({ baseURL }) => {
      page = await newPage(baseURL)
      await asHomeScreen(page)
      // the wall is shuffled at launch: the same order every run, so the card
      // that is opened is the same one
      await page.addInitScript(() => {
        let seed = 49
        Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296 }
      })
      await open(page, '/today')
      // (a stand-in for a page of another height than the window: 700px. On a real
      // iPhone it is the window that is short and <body> that is the whole screen.
      // #root too: left at 100vh it is taller than <body>, which can then be
      // scrolled by the difference, and a click on a low card scrolls it.)
      const shorten = () => page.evaluate(() => { for (const el of [document.documentElement, document.body, document.getElementById('root')]) el.style.height = '700px' })
      await shorten()
      expect((await sizes(page)).bar[3]).toBe(700)
      // a toast stands on the bar
      const toast = await page.evaluate(() => { const el = [...document.querySelectorAll('[role="status"][aria-live="polite"]')].find(e => getComputedStyle(e).position === 'fixed'); return el ? Math.round(el.getBoundingClientRect().bottom) : null })
      expect(toast).not.toBeNull()
      expect(toast).toBeLessThan(700)
      expect(toast).toBeGreaterThan(700 - 34 - 62 - 14 - 2)
      // a full-screen card
      await page.locator('[data-wall-id] button').first().click()
      await landed(page)
      expect((await sizes(page)).card).toEqual([0, 0, 393, 700])
      await page.keyboard.press('Escape')
      await expect(page.locator('[data-open-card]')).toHaveCount(0)
      // the add sheet's layer
      await page.getByRole('navigation', { name: 'Primary' }).getByRole('button').click()
      await expect(page.getByRole('dialog', { name: 'add' })).toBeVisible()
      const layer = (await sizes(page)).layer
      expect(layer).not.toBeNull()
      expect(layer[1]).toBe(0)
      expect(layer[3]).toBe(700)
    })

    test('in Safari, in the iPhone app and on a desktop none of it applies', async ({ baseURL }) => {
      // Safari: the same stand-in moves nothing (fixed layers are the window's, as they were)
      page = await newPage(baseURL)
      await open(page, '/today')
      await page.evaluate(() => { document.body.style.height = '700px' })
      let s = await sizes(page)
      expect(s.contain).toBe('none')
      expect(s.heights[0]).toBe('852px')
      expect(s.bar[3]).toBe(852)
      await page.context().close()
      // the iPhone app (html.native): never the home screen's class, even if the web view says "standalone"
      page = await newPage(baseURL)
      await asHomeScreen(page)
      await page.addInitScript(() => { window.__nativeForTest = true })
      await open(page, '/today')
      s = await sizes(page)
      expect(s.cls).toContain('native')
      expect(s.cls).not.toContain('pwa-standalone')
      expect(s.contain).toBe('none')
      expect(s.bar[3]).toBe(852)
      // (and the rules themselves name only html.pwa-standalone)
      const rules = await page.evaluate(() => {
        const out = []
        const walk = list => { for (const r of list) { if (r.cssRules && !r.selectorText) walk(r.cssRules); else if (r.selectorText && /100vh/.test(r.style?.height || '') && /^(html|body|#root)\b|pwa-standalone/.test(r.selectorText)) out.push(r.selectorText); if (r.selectorText && r.style?.contain && /\bbody\b/.test(r.selectorText)) out.push(r.selectorText) } }
        for (const sh of document.styleSheets) { try { walk(sh.cssRules) } catch { /* not ours */ } }
        return out
      })
      expect(rules.length).toBeGreaterThanOrEqual(2)
      for (const sel of rules) for (const part of sel.split(',')) expect(part.trim()).toMatch(/^html\.pwa-standalone\b/)
      await page.context().close()
      // a desktop with the class (an installed app): 100vh is the window, and the sidebar is as it is without it
      page = await newPage(baseURL, 1440, 900)
      await open(page, '/today', 0)
      const plain = await page.evaluate(() => { const r = document.querySelector('[data-frame]').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom] })
      await page.context().close()
      page = await newPage(baseURL, 1440, 900)
      await asHomeScreen(page)
      await open(page, '/today', 0)
      s = await sizes(page)
      expect(s.cls).toContain('pwa-standalone')
      expect([s.html, s.body, s.root]).toEqual([900, 900, 900])
      expect(await page.evaluate(() => { const r = document.querySelector('[data-frame]').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom] })).toEqual(plain)
    })
  })
}
