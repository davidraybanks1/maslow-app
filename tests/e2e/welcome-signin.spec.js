/**
 * Phase 53c: the welcome screen, sign in, and update your password.
 *
 * The welcome screen is the scroll, stopped, over the line and "begin"; sign
 * in and update your password are in the app's own look (the small mark, a
 * headline, fields on a 1.5px ink rule, the full-width ink bar). This looks
 * at how they are laid out at 320 × 568, 393 × 852 and 1440 × 900 in both
 * engines, and that signing in, a wrong password, the code flow and the
 * reset flow still call what they called.
 *
 * Nobody is signed in and nothing leaves the machine: every request to
 * Supabase is answered here. What is typed is made up; only the paths asked
 * for are kept, never what was sent.
 *
 *   npx playwright test tests/e2e/welcome-signin.spec.js
 */

import { test, expect, chromium, webkit } from 'playwright/test'
import { samplePage, UID } from './lib/phoneSample.js'
import { go, settle } from './lib/phoneScenes.js'

test.describe.configure({ timeout: 90_000, mode: 'parallel' })

const SIZES = [[320, 568], [393, 852], [1440, 900]]
const GROUND = 'rgb(246, 245, 240)'
const INK = 'rgb(12, 12, 16)'
const NEW = { state: s => ({ ...s, onboarded: false, onboardedAt: null, userId: null, email: null }) }
const phone = width => width < 900

/* A page where nobody is signed in. `auth` answers what is asked of
   /auth/v1/…: (path, grant) => { status, body }. The paths asked for are
   pushed to `asked` ("POST token password", "POST otp", …). */
async function newPage(browser, baseURL, { width, height, auth = null, asked = [], state = NEW, scale = 2 } = {}) {
  const page = await samplePage(browser, baseURL, { width, height, insets: phone(width), more: state, scale })
  await page.route(/supabase\.co\/auth\/v1\//, async r => {
    const req = r.request()
    const url = new URL(req.url())
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers })
    const path = url.pathname.split('/auth/v1/')[1]
    const grant = url.searchParams.get('grant_type') || ''
    let type = ''
    try { type = JSON.parse(req.postData() || '{}').type || '' } catch { /* not json */ }
    asked.push([req.method(), path, grant || type].filter(Boolean).join(' '))
    const said = (auth && auth(path, grant)) || { status: 400, body: { code: 400, error_code: 'validation_failed', msg: 'not answered in this test' } }
    return r.fulfill({ status: said.status, contentType: 'application/json', headers, body: JSON.stringify(said.body ?? {}) })
  })
  return page
}
const session = () => {
  const now = Math.floor(Date.now() / 1000)
  const user = { id: UID, aud: 'authenticated', role: 'authenticated', email: 't@example.test', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() }
  return { access_token: 'sample.access.token', token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'sample-refresh', user }
}
const WRONG = { status: 400, body: { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' } }

/* In the page: every piece of text on the screen, with its face and size. */
const typeOnScreen = sel => {
  const root = document.querySelector(sel)
  const out = []
  for (const el of root.querySelectorAll('*')) {
    if (el.closest('svg') || el.closest('[aria-hidden="true"]')) continue
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())
    const field = el.matches('input')
    if (!own && !field) continue
    const s = getComputedStyle(el)
    const r = el.getBoundingClientRect()
    if (!r.width || s.visibility === 'hidden') continue
    out.push({ words: (field ? el.placeholder : el.textContent).trim().slice(0, 40), family: s.fontFamily.split(',')[0].replace(/["']/g, ''), size: parseFloat(s.fontSize), transform: s.textTransform, radius: s.borderTopLeftRadius, left: r.left, right: r.right, top: r.top, bottom: r.bottom })
  }
  return out
}
const lower = t => t === t.toLowerCase()

for (const [engineName, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  test.describe(`welcome (${engineName})`, () => {
    let browser
    let page
    test.beforeAll(async () => { browser = await engine.launch() })
    test.afterAll(async () => { await browser?.close() })
    test.afterEach(async () => { await page?.context().close() })

    for (const [width, height] of SIZES) {
      test(`the scroll, stopped, over the line and "begin" (${width} × ${height})`, async ({ baseURL }) => {
        page = await newPage(browser, baseURL, { width, height })
        await go(page, '/onboarding')
        await page.waitForSelector('[data-welcome]')
        const got = await page.evaluate(() => {
          const box = el => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height } }
          const q = s => document.querySelector(s)
          const root = q('[data-welcome]')
          const block = q('[data-welcome-scroll]')
          const line = q('[data-welcome-line]')
          const begin = q('[data-welcome-begin]')
          const signin = q('[data-welcome-signin]')
          const ls = getComputedStyle(line)
          const opacity = el => { let o = 1; for (let e = el; e && e !== root; e = e.parentElement) o *= Number(getComputedStyle(e).opacity); return o }
          const scroller = [...document.querySelectorAll('*')].filter(el => el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY))
          return {
            root: box(root), ground: getComputedStyle(root).backgroundColor,
            at: [[1, 1], [window.innerWidth - 2, 1], [1, window.innerHeight - 2], [window.innerWidth - 2, window.innerHeight - 2]].map(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-welcome]')),
            block: box(block), name: block.getAttribute('aria-label'), role: block.getAttribute('role'),
            rows: [...block.querySelectorAll('[data-row]')].map(el => ({ i: Number(el.dataset.row), word: el.textContent, opacity: Math.round(opacity(el) * 100) / 100, color: getComputedStyle(el).color, hidden: !!el.closest('[aria-hidden="true"]'), size: parseFloat(getComputedStyle(el).fontSize), ...box(el) })),
            moving: block.getAnimations({ subtree: true }).length,
            rule: box(q('[data-welcome-rule]')), ruleInk: getComputedStyle(q('[data-welcome-rule]')).backgroundColor,
            line: { ...box(line), words: line.innerText, tag: line.tagName, family: ls.fontFamily, weight: ls.fontWeight, size: parseFloat(ls.fontSize), lineHeight: parseFloat(ls.lineHeight) },
            begin: { ...box(begin), words: begin.innerText.replace(/\s+/g, ' ').trim(), bg: getComputedStyle(begin).backgroundColor, color: getComputedStyle(begin).color, radius: getComputedStyle(begin).borderTopLeftRadius, arrow: box(begin.querySelector('[aria-hidden="true"]')) },
            signin: { ...box(signin), words: signin.innerText, family: getComputedStyle(signin).fontFamily, size: parseFloat(getComputedStyle(signin).fontSize), line: getComputedStyle(signin).textDecorationLine },
            all: root.innerText,
            scrollers: scroller.length,
          }
        })
        const tag = `${width}x${height}`
        const safeBottom = phone(width) ? 34 : 0

        // the app's ground, to every edge of the screen
        expect(got.ground, tag).toBe(GROUND)
        expect(got.at, tag).toEqual([true, true, true, true])
        expect(got.root.top, tag).toBeLessThanOrEqual(0)
        expect(got.root.left, tag).toBe(0)
        expect(got.root.right, tag).toBe(width)
        expect(got.root.bottom, tag).toBeGreaterThanOrEqual(height)

        // the scroll: "bloom / scroll" in ink, whole; faint rows above and one below, the last ending on the rule
        const row = i => got.rows.find(r => r.i === i)
        expect([row(0).word, row(1).word, row(2).word], tag).toEqual(['bloom', 'scroll', 'bloom'])
        for (const i of [0, 1]) {
          expect(row(i).opacity, tag).toBe(1)
          expect(row(i).color, tag).toBe(INK)
          expect(row(i).top, tag).toBeGreaterThanOrEqual(got.block.top - 0.5)
        }
        for (const r of got.rows.filter(r => r.i < 0 || r.i > 1)) expect(r.opacity, tag).toBeCloseTo(0.13, 2)
        expect(got.rows.filter(r => r.i > 1), tag).toHaveLength(1)
        expect(got.rows.filter(r => r.i < 0).length, tag).toBeGreaterThanOrEqual(2)
        expect(Math.abs(row(2).bottom - got.rule.top), tag).toBeLessThanOrEqual(0.5)
        expect(Math.abs(got.block.bottom - got.rule.top), tag).toBeLessThanOrEqual(0.5)
        expect(got.block.top, tag).toBeLessThanOrEqual(0)
        expect(got.rule.height, tag).toBe(1.5)
        expect(got.ruleInk, tag).toBe(INK)
        expect(got.rule.left, tag).toBe(0)
        expect(got.rule.right, tag).toBe(width)
        // on a phone the two rows above are there (the top one runs off the screen) at 393; at 320 rows give way first
        if (width === 393) expect(row(-2).bottom, tag).toBeGreaterThan(0)
        // the same letters as the launch
        if (phone(width)) {
          expect(row(0).size / width, tag).toBeCloseTo(0.31, 2)
          expect(row(0).left, tag).toBe(20)
        } else {
          expect(row(0).width, tag).toBeLessThanOrEqual(560)
          expect(row(0).left, tag).toBeCloseTo((width - 560) / 2, 0)
        }
        // stopped; a picture of the name, read as the name
        expect(got.moving, tag).toBe(0)
        expect(got.role, tag).toBe('img')
        expect(got.name, tag).toBe('The Bloom Scroll')
        expect(got.rows.every(r => r.hidden), tag).toBe(true)

        // the line, as it is, on two lines
        expect(got.line.words.replace(/\s+/g, ' '), tag).toBe('anxiety isn’t who you are. it’s who you aren’t.')
        expect(got.line.tag, tag).toBe('H1')
        expect(got.line.family, tag).toContain('Schibsted Grotesk')
        expect(got.line.weight, tag).toBe('600')
        expect(Math.round(got.line.height / got.line.lineHeight), tag).toBe(2)
        if (width >= 393) expect(got.line.size, tag).toBe(27)
        expect(got.line.size, tag).toBeGreaterThanOrEqual(20)
        expect(got.line.top, tag).toBeGreaterThan(got.rule.bottom)

        // "begin": the full-width ink bar, the arrow at its right; "sign in" under it, underlined, in mono
        expect(got.begin.words, tag).toBe('begin →')
        expect(got.begin.bg, tag).toBe(INK)
        expect(got.begin.color, tag).toBe(GROUND)
        expect(got.begin.radius, tag).toBe('0px')
        expect(got.begin.height, tag).toBeGreaterThanOrEqual(52)
        expect(got.begin.arrow.right, tag).toBeGreaterThan(got.begin.right - 24)
        expect(got.begin.top, tag).toBeGreaterThan(got.line.bottom)
        expect(got.signin.words, tag).toBe('sign in')
        expect(got.signin.family, tag).toContain('DM Mono')
        expect(got.signin.size, tag).toBeGreaterThanOrEqual(12)
        expect(got.signin.line, tag).toContain('underline')
        expect(got.signin.height, tag).toBeGreaterThanOrEqual(44)
        expect(got.signin.top, tag).toBeGreaterThanOrEqual(got.begin.bottom)
        if (phone(width)) {
          expect(got.begin.left, tag).toBe(22)
          expect(got.begin.right, tag).toBe(width - 22)
          expect(got.signin.left, tag).toBe(22)
        }
        // both on the screen without scrolling, clear of the home bar
        expect(got.signin.bottom, tag).toBeLessThanOrEqual(height - safeBottom)
        expect(got.scrollers, tag).toBe(0)

        // what went: the dateline, the full stop, "the"
        expect(got.all, tag).not.toMatch(/vol\. 01|a daybook/i)
        expect(lower(got.all), tag).toBe(true)
      })
    }

    // (53d) the page behind everything is the app's ground from the first
    // moment now; onboarding's screens after "begin" keep their paper
    for (const [width, height] of SIZES) {
      test(`after "begin" the paper reaches every edge: no strip of the ground (${width} × ${height})`, async ({ baseURL }) => {
        page = await newPage(browser, baseURL, { width, height })
        await go(page, '/onboarding')
        // what is painted at a point: the first ground under it that is not see-through
        const painted = () => page.evaluate(() => {
          const w = window.innerWidth
          const h = window.innerHeight
          const points = []
          for (const f of [0.02, 0.25, 0.5, 0.75, 0.98]) points.push([w * f, 1], [w * f, h - 2], [1, h * f], [w - 2, h * f], [w * f, 30], [w * f, h - 20])
          const at = ([x, y]) => {
            for (let el = document.elementFromPoint(x, y); el; el = el.parentElement) {
              // (the welcome screen's own ink rule runs to both edges: look under it)
              if (el.matches('[data-welcome-rule]')) continue
              const bg = getComputedStyle(el).backgroundColor
              if (bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') return bg
            }
            return 'nothing'
          }
          return [...new Set(points.map(at))]
        })
        expect(await painted(), `welcome ${width}`).toEqual([GROUND])
        await page.locator('[data-welcome-begin]').click()
        await expect(page.locator('[data-welcome]')).toHaveCount(0)
        await settle(page)
        expect(await painted(), `after begin ${width}`).toEqual(['rgb(239, 234, 224)'])
      })
    }

    test('"begin" goes on, and "sign in" goes to sign in', async ({ baseURL }) => {
      page = await newPage(browser, baseURL, { width: 393, height: 852 })
      await go(page, '/onboarding')
      await page.locator('[data-welcome-signin]').click()
      await expect(page).toHaveURL(/\/signin$/)
      await expect(page.getByRole('heading', { name: 'welcome back' })).toBeVisible()
      await page.locator('[data-signin-back]').click()
      await expect(page).toHaveURL(/\/onboarding$/)
      await page.locator('[data-welcome-begin]').click()
      await expect(page.locator('[data-welcome]')).toHaveCount(0)
      await expect(page).toHaveURL(/\/onboarding$/)
    })
  })

  test.describe(`sign in (${engineName})`, () => {
    let browser
    let page
    test.beforeAll(async () => { browser = await engine.launch() })
    test.afterAll(async () => { await browser?.close() })
    test.afterEach(async () => { await page?.context().close() })

    for (const [width, height] of SIZES) {
      for (const [name, path, title] of [['sign in', '/signin', 'welcome back'], ['update your password', '/password', 'update your password']]) {
        test(`${name}: the app’s own look (${width} × ${height})`, async ({ baseURL }) => {
          page = await newPage(browser, baseURL, { width, height, state: path === '/password' ? null : NEW })
          await go(page, path)
          await page.waitForSelector('[data-signin]')
          const got = await page.evaluate(() => {
            const box = el => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height } }
            const root = document.querySelector('[data-signin]')
            const h1 = root.querySelector('h1')
            const mark = root.querySelector('[data-wordmark]')
            const back = root.querySelector('[data-signin-back]')
            const cta = root.querySelector('[data-signin-cta]')
            const scroller = root.closest('[data-scroll]')
            // the rule's width as the stylesheet has it (Chromium reports a 1.5px border as 1px)
            const written = el => {
              let width = null
              for (const sheet of document.styleSheets) for (const r of sheet.cssRules) if (r.selectorText && r.style?.getPropertyValue('border-bottom')) { try { if (el.matches(r.selectorText)) width = r.style.getPropertyValue('border-bottom').trim().split(' ')[0] } catch { /* a selector this engine cannot read */ } }
              return width
            }
            return {
              ground: [getComputedStyle(root).backgroundColor, getComputedStyle(scroller).backgroundColor],
              corner: getComputedStyle(document.elementFromPoint(2, window.innerHeight - 3)).backgroundColor,
              back: { ...box(back), words: back.innerText, family: getComputedStyle(back).fontFamily },
              mark: mark ? { ...box(mark), size: parseFloat(getComputedStyle(mark).fontSize), name: mark.getAttribute('aria-label') } : null,
              h1: { ...box(h1), words: h1.innerText.replace(/\s+/g, ' '), size: parseFloat(getComputedStyle(h1).fontSize), weight: getComputedStyle(h1).fontWeight, family: getComputedStyle(h1).fontFamily },
              fields: [...root.querySelectorAll('input')].map(el => { const s = getComputedStyle(el); return { ...box(el), label: el.getAttribute('aria-label'), placeholder: el.placeholder, type: el.type, auto: el.autocomplete, rule: [written(el), s.borderBottomStyle, s.borderBottomColor], other: [s.borderTopWidth, s.borderLeftWidth, s.borderRightWidth], radius: s.borderTopLeftRadius, size: parseFloat(s.fontSize), bg: s.backgroundColor } }),
              cta: { ...box(cta), words: cta.innerText.replace(/\s+/g, ' ').trim(), bg: getComputedStyle(cta).backgroundColor, radius: getComputedStyle(cta).borderTopLeftRadius, disabled: cta.disabled },
              wide: document.documentElement.scrollWidth,
            }
          })
          const type = await page.evaluate(typeOnScreen, '[data-signin]')
          const tag = `${name} ${width}x${height}`

          // the app's ground, with no other colour behind it
          expect(got.ground[0] === GROUND || got.ground[1] === GROUND, tag).toBe(true)
          expect(got.ground[1], tag).toBe(GROUND)
          // "← back" in mono, the small mark at about 30px letters, then the headline
          expect(got.back.words, tag).toBe('← back')
          expect(got.back.family, tag).toContain('DM Mono')
          expect(got.back.height, tag).toBeGreaterThanOrEqual(44)
          expect(got.mark.size, tag).toBe(30)
          expect(got.mark.name, tag).toBe('The Bloom Scroll')
          expect(got.mark.top, tag).toBeGreaterThan(got.back.bottom - 1)
          expect(got.h1.words, tag).toBe(title)
          expect(got.h1.weight, tag).toBe('800')
          expect(got.h1.family, tag).toContain('Schibsted Grotesk')
          if (path === '/signin') expect(got.h1.size, tag).toBe(56)
          else { expect(got.h1.size, tag).toBeGreaterThanOrEqual(36); expect(got.h1.size, tag).toBeLessThanOrEqual(56) }
          expect(got.h1.top, tag).toBeGreaterThan(got.mark.bottom)
          expect(got.h1.right, tag).toBeLessThanOrEqual(width)

          // fields: a 1.5px ink rule under each, nothing else round them
          expect(got.fields.length, tag).toBe(2)
          for (const f of got.fields) {
            expect(f.rule, tag).toEqual(['1.5px', 'solid', INK])
            expect(f.other, tag).toEqual(['0px', '0px', '0px'])
            expect(f.radius, tag).toBe('0px')
            expect(f.size, tag).toBeGreaterThanOrEqual(16)
            expect(f.bg, tag).toBe('rgba(0, 0, 0, 0)')
            expect(f.placeholder, tag).toBe(f.label)
            expect(f.top, tag).toBeGreaterThan(got.h1.bottom)
          }
          // what a browser and a password manager fill in by
          if (path === '/signin') expect(got.fields.map(f => [f.label, f.type, f.auto]), tag).toEqual([['email', 'email', 'email'], ['password', 'password', 'current-password']])
          else expect(got.fields.map(f => [f.label, f.type, f.auto]), tag).toEqual([['new password', 'password', 'new-password'], ['confirm new password', 'password', 'new-password']])

          // the full-width ink bar: no pill
          expect(got.cta.words, tag).toBe(path === '/signin' ? 'sign in →' : 'update password →')
          expect(got.cta.bg, tag).toBe(INK)
          expect(got.cta.radius, tag).toBe('0px')
          expect(got.cta.height, tag).toBeGreaterThanOrEqual(52)
          expect(got.cta.left, tag).toBe(got.fields[0].left)
          expect(got.cta.right, tag).toBe(got.fields[0].right)
          if (phone(width)) { expect(got.cta.left, tag).toBe(22); expect(got.cta.right, tag).toBe(width - 22) }

          // no serif, nothing under 12px, lowercase, nothing off the side
          for (const t of type) {
            expect(['Schibsted Grotesk', 'DM Mono'], `${tag}: ${t.words}`).toContain(t.family)
            expect(t.size, `${tag}: ${t.words}`).toBeGreaterThanOrEqual(12)
            expect(lower(t.words) || t.transform === 'lowercase', `${tag}: ${t.words}`).toBe(true)
            expect(t.left, `${tag}: ${t.words}`).toBeGreaterThanOrEqual(0)
            expect(t.right, `${tag}: ${t.words}`).toBeLessThanOrEqual(width)
          }
          expect(got.wide, tag).toBe(width)
          const words = type.map(t => t.words)
          if (path === '/signin') for (const w of ['show', 'email me a code instead', 'forgot your password?', 'new here?', 'create an account']) expect(words, tag).toContain(w)
          else for (const w of ['show', 'at least 8 characters.']) expect(words, tag).toContain(w)
        })
      }
    }

    test('show and hide; a wrong password says so; signing in calls what it called', async ({ baseURL }) => {
      const asked = []
      let right = false
      page = await newPage(browser, baseURL, { width: 393, height: 852, asked, auth: (path, grant) => (path === 'token' && grant === 'password' ? (right ? { status: 200, body: session() } : WRONG) : null) })
      await go(page, '/signin')
      const email = page.getByLabel('email', { exact: true })
      const password = page.getByLabel('password', { exact: true })
      const cta = page.locator('[data-signin-cta]')
      await expect(cta).toBeDisabled()
      await email.fill('sample@example.test')
      await password.fill('a-sample-password')
      // show and hide
      await page.getByRole('button', { name: 'show' }).click()
      await expect(password).toHaveAttribute('type', 'text')
      await page.getByRole('button', { name: 'hide' }).click()
      await expect(password).toHaveAttribute('type', 'password')
      // wrong
      await cta.click()
      const error = page.locator('[data-signin] [role="alert"]')
      await expect(error).toBeVisible()
      expect(asked).toEqual(['POST token password'])
      const look = await error.evaluate(el => { const s = getComputedStyle(el); return { family: s.fontFamily, size: parseFloat(s.fontSize), color: s.color, shown: el.innerText } })
      expect(look.family).toMatch(/Schibsted Grotesk|DM Mono/)
      expect(look.size).toBeGreaterThanOrEqual(12)
      expect(look.color).toBe(INK)
      expect(look.shown).toBe(look.shown.toLowerCase())
      // typing again clears it
      await password.fill('another-sample-password')
      await expect(error).toHaveCount(0)
      // right
      right = true
      await cta.click()
      await expect.poll(() => asked.filter(a => a === 'POST token password').length).toBe(2)
    })

    test('the code flow asks for a code and checks it', async ({ baseURL }) => {
      const asked = []
      page = await newPage(browser, baseURL, { width: 393, height: 852, asked, auth: path => (path === 'otp' ? { status: 200, body: {} } : path === 'verify' ? { status: 403, body: { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' } } : null) })
      await go(page, '/signin')
      await page.getByLabel('email', { exact: true }).fill('sample@example.test')
      await page.getByRole('button', { name: 'email me a code instead' }).click()
      await settle(page)
      // the other option steps aside, and the way back is there
      await expect(page.getByRole('button', { name: 'forgot your password?' })).toHaveCount(0)
      await expect(page.getByRole('button', { name: '← back to password sign-in' })).toBeVisible()
      const send = page.getByRole('button', { name: 'email me a code', exact: true })
      const box = await send.evaluate(el => { const s = getComputedStyle(el); const r = el.getBoundingClientRect(); return { bg: s.backgroundColor, radius: s.borderTopLeftRadius, left: r.left, right: r.right, height: r.height } })
      expect(box).toEqual({ bg: INK, radius: '0px', left: 22, right: 393 - 22, height: box.height })
      expect(box.height).toBeGreaterThanOrEqual(52)
      await send.click()
      await expect(page.getByLabel('6-digit code')).toBeVisible()
      expect(asked).toEqual(['POST otp'])
      const code = page.getByLabel('6-digit code')
      expect(await code.evaluate(el => [el.getAttribute('inputmode'), el.autocomplete, el.maxLength])).toEqual(['numeric', 'one-time-code', 6])
      await code.fill('123456')
      await page.getByRole('button', { name: 'verify' }).click()
      await expect(page.getByText('that code is wrong or expired. check it, or send a new one.')).toBeVisible()
      expect(asked).toEqual(['POST otp', 'POST verify email'])
      const type = await page.evaluate(typeOnScreen, '[data-signin]')
      for (const t of type) {
        expect(['Schibsted Grotesk', 'DM Mono'], t.words).toContain(t.family)
        expect(t.size, t.words).toBeGreaterThanOrEqual(12)
        expect(t.right, t.words).toBeLessThanOrEqual(393)
      }
      // back to the password
      await page.getByRole('button', { name: '← back to password sign-in' }).click()
      await expect(page.getByRole('button', { name: 'forgot your password?' })).toBeVisible()
    })

    test('the reset flow sends a code, checks it and sets the new password', async ({ baseURL }) => {
      const asked = []
      page = await newPage(browser, baseURL, { width: 393, height: 852, asked, auth: path => (path === 'recover' ? { status: 200, body: {} } : path === 'verify' ? { status: 200, body: session() } : path === 'user' ? { status: 200, body: session().user } : null) })
      await go(page, '/signin')
      await page.getByLabel('email', { exact: true }).fill('sample@example.test')
      await page.getByRole('button', { name: 'forgot your password?' }).click()
      await page.getByRole('button', { name: 'send reset code' }).click()
      await expect(page.getByLabel('6-digit code')).toBeVisible()
      expect(asked).toEqual(['POST recover'])
      await page.getByLabel('6-digit code').fill('123456')
      await page.getByRole('button', { name: 'set new password' }).click()
      await expect(page).toHaveURL(/\/password$/)
      expect(asked.slice(0, 2)).toEqual(['POST recover', 'POST verify recovery'])
      await expect(page.getByRole('heading', { name: 'update your password' })).toBeVisible()
      // too short, then not the same, then kept
      const cta = page.locator('[data-signin-cta]')
      await page.getByLabel('new password', { exact: true }).fill('short')
      await page.getByLabel('confirm new password').fill('short')
      await cta.click()
      await expect(page.getByText('your password needs at least 8 characters.')).toBeVisible()
      await page.getByLabel('new password', { exact: true }).fill('a-sample-password')
      await page.getByLabel('confirm new password').fill('another-sample')
      await cta.click()
      await expect(page.getByText('those passwords don’t match.')).toBeVisible()
      expect(asked.filter(a => a.startsWith('PUT user'))).toHaveLength(0)
      await page.getByLabel('confirm new password').fill('a-sample-password')
      await cta.click()
      await expect.poll(() => asked.filter(a => a.startsWith('PUT user')).length).toBe(1)
    })
  })
}
