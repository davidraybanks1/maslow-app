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
import { samplePage, UID } from './lib/phoneSample.js'
import { SCENES, go } from './lib/phoneScenes.js'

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

/* ── 52b: writing one ─────────────────────────────────────────────────────
   An account with thorns switched on. Nobody is signed in to the made-up
   server, so what is kept waits on the phone (the outbox), which is where
   these tests look. Every word typed is made up. */

const ON = { state: s => ({ ...s, thornsOn: true }), user: { thorns_on: true } }
const PAGE_DRAFT = `bloom.lineDraft.${UID}`
const THORN_DRAFT = `bloom.thornDraft.${UID}`
const OUTBOX = `bloom.outbox.${UID}`
const stored = (page, k) => page.evaluate(key => JSON.parse(localStorage.getItem(key) || 'null'), k)
const INK = 'rgb(12, 12, 16)'
const GROUND = 'rgb(246, 245, 240)'
const bg = loc => loc.evaluate(el => getComputedStyle(el).backgroundColor)
const flow = page => page.locator('[data-thorn-flow]')
const atStep = (page, n) => expect(flow(page)).toHaveAttribute('data-step', String(n))
const nextStep = page => page.locator('[data-thorn-next]').click()
// what the outbox holds, as kinds and a few facts: never the words
const waitingOps = async page => ((await stored(page, OUTBOX)) || []).map(o => ({ kind: o.kind, id: o.id, looked: !!o.row?.looked_at, rose: o.row?.rose_id || null, anchor: !!o.row?.anchor }))
// nothing on the screen is wider than it, smaller than 12px, or cut off at the side
async function fits(page, name) {
  const bad = await page.evaluate(() => {
    const root = document.querySelector('[data-thorn-flow]')
    const w = document.documentElement.clientWidth
    const out = []
    if (document.documentElement.scrollWidth > w) out.push('the page scrolls sideways')
    for (const el of root.querySelectorAll('*')) {
      const r = el.getBoundingClientRect()
      if (!r.width || !r.height) continue
      const cs = getComputedStyle(el)
      if (cs.visibility === 'hidden' || cs.position === 'absolute' && cs.clip !== 'auto') continue
      if (r.right > w + 0.5 || r.left < -0.5) out.push(`${el.tagName.toLowerCase()} runs off the side`)
      const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())
      if (own && parseFloat(cs.fontSize) < 12) out.push(`${el.tagName.toLowerCase()} is under 12px`)
    }
    return [...new Set(out)]
  })
  expect(bad, name).toEqual([])
}

for (const [engineName, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  for (const [width, height] of [[393, 852], [320, 568]]) {
    test.describe(`writing a thorn (${engineName}, ${width})`, () => {
      let browser
      let page
      test.beforeAll(async () => { browser = await engine.launch() })
      test.afterAll(async () => { await browser?.close() })
      test.afterEach(async () => { await page?.context().close() })
      const open = async (baseURL, path = '/line', more = ON) => {
        page = await samplePage(browser, baseURL, { width, height, more })
        await go(page, path)
        return page
      }
      const box = p => p.locator('[data-thorn-box]')
      const thought = p => p.locator('[data-thorn-thought]')

      test('the box: on the write screen in the middle of the top bar, on Today before "add"', async ({ baseURL }) => {
        await open(baseURL)
        const b = box(page)
        await expect(b).toBeVisible()
        await expect(b).toHaveAttribute('aria-pressed', 'false')
        await expect(b).toHaveText('thorn')
        const look = await b.evaluate(el => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return { h: r.height, mid: r.left + r.width / 2, border: cs.borderTopWidth, style: cs.borderTopStyle, radius: cs.borderTopLeftRadius, colour: cs.borderTopColor, mark: !!el.querySelector('[data-thorn-mark]') } })
        expect(look.h).toBe(39)
        // (1.5px in the stylesheet; an engine draws and reports whole pixels at this scale)
        expect(['1.5px', '1px', '2px']).toContain(look.border)
        expect(await b.evaluate(el => [...document.styleSheets].flatMap(s => { try { return [...s.cssRules] } catch { return [] } }).filter(r => r.selectorText && el.matches(r.selectorText) && /border[^;]*1\.5px/.test(r.cssText)).length)).toBeGreaterThan(0)
        expect(look.style).toBe('solid')
        expect(look.radius).toBe('0px')
        expect(look.colour).toBe(INK)
        expect(look.mark).toBe(true)
        expect(Math.abs(look.mid - width / 2)).toBeLessThanOrEqual(0.5)
        // it does not touch "close" or "add"
        const [close, add, mine] = await Promise.all([page.getByRole('button', { name: '✕ close' }).boundingBox(), page.getByRole('button', { name: 'add', exact: true }).boundingBox(), b.boundingBox()])
        expect(mine.x).toBeGreaterThanOrEqual(close.x + close.width + 6)
        expect(mine.x + mine.width).toBeLessThanOrEqual(add.x - 6)

        await go(page, '/today')
        const head = page.locator('[data-today-write] [data-section-head]')
        await head.scrollIntoViewIfNeeded()
        const order = await head.evaluate(el => [...el.querySelectorAll('button')].map(x => x.textContent.trim()))
        expect(order).toEqual(['thorn', 'add'])
        const t = await head.locator('[data-thorn-box]').boundingBox()
        expect(t.height).toBe(39)
        // the row is as tall as it was
        const tall = (await head.boundingBox()).height
        await page.context().close()
        await open(baseURL, '/today', {})
        const plain = page.locator('[data-today-write] [data-section-head]')
        await plain.scrollIntoViewIfNeeded()
        expect((await plain.boundingBox()).height).toBe(tall)
      })

      test('it is not there when adding to a line or writing for a day that has passed', async ({ baseURL }) => {
        await open(baseURL, '/today')
        const row = page.locator('[data-line-id]').first()
        await row.scrollIntoViewIfNeeded()
        const more = row.getByRole('button', { name: /^more/ })
        if (await more.getAttribute('aria-expanded') !== 'true') await more.click()
        await row.getByRole('button', { name: /add to this/ }).click()
        await expect(page.locator('#line-field')).toBeVisible()
        await expect(box(page)).toHaveCount(0)

        await go(page, '/today')
        await page.evaluate(() => { history.pushState({ usr: { forDay: '2026-12-20' }, key: 'past1', idx: (history.state?.idx || 0) + 1 }, '', '/line'); window.dispatchEvent(new PopStateEvent('popstate', { state: history.state })) })
        await expect(page.locator('[data-for-day="2026-12-20"]')).toBeVisible()
        await expect(box(page)).toHaveCount(0)
      })

      test('tapping it turns the page to ink with the words typed, and tapping again takes them back: never in both', async ({ baseURL }) => {
        await open(baseURL)
        await page.locator('#line-field').fill('made-up words about a day')
        await page.getByRole('button', { name: 'on today' }).click()
        await expect.poll(async () => (await stored(page, PAGE_DRAFT))?.text).toBe('made-up words about a day')
        const theme = () => page.evaluate(() => document.querySelector('meta[name="theme-color"]')?.getAttribute('content'))
        const before = await theme()

        await box(page).click()
        await expect(flow(page)).toBeVisible()
        await atStep(page, 1)
        await expect.poll(() => bg(flow(page))).toBe(INK)
        await expect(thought(page)).toHaveValue('made-up words about a day')
        await expect(thought(page)).toBeFocused()
        await expect(box(page)).toHaveAttribute('aria-pressed', 'true')
        await expect.poll(() => bg(box(page))).toBe(GROUND)
        await expect(page.locator('[data-thorn-next]')).toHaveText('next →')
        await expect(page.getByRole('button', { name: 'on today' })).toHaveCount(0)
        await expect(page.getByRole('heading', { name: 'what’s the thought?' })).toBeVisible()
        // moved, not copied
        expect(await stored(page, PAGE_DRAFT)).toBeNull()
        expect((await stored(page, THORN_DRAFT))?.thought).toBe('made-up words about a day')
        // the status bar follows the page where the browser lets it
        expect((await theme()).toLowerCase()).toBe('#0c0c10')
        // no bottom bar
        await expect(page.getByRole('link', { name: 'threads' })).toHaveCount(0)
        // the box is in the same place on and off
        const onAt = await box(page).boundingBox()
        expect(Math.abs(onAt.x + onAt.width / 2 - width / 2)).toBeLessThanOrEqual(0.5)

        await thought(page).fill('made-up words about a day, and more')
        await box(page).click()
        await expect(flow(page)).toHaveCount(0)
        await expect(page.locator('#line-field')).toHaveValue('made-up words about a day, and more')
        await expect(page.locator('#line-field')).toBeFocused()
        await expect(page.getByRole('button', { name: 'add', exact: true })).toBeVisible()
        // its tag came back with it
        await expect(page.getByRole('button', { name: 'on today' })).toHaveAttribute('aria-pressed', 'true')
        expect(await stored(page, THORN_DRAFT)).toBeNull()
        expect((await stored(page, PAGE_DRAFT))?.text).toBe('made-up words about a day, and more')
        expect(await theme()).toBe(before)
        await expect.poll(() => bg(page.locator('#line-field').locator('xpath=ancestor::div[2]'))).toBe(GROUND)
      })

      test('when the page and a thorn both hold words, each keeps its own', async ({ baseURL }) => {
        await open(baseURL)
        await page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [THORN_DRAFT, { thought: 'a made-up thorn left earlier', at: new Date().toISOString() }])
        await page.locator('#line-field').fill('made-up words for the page')
        await expect.poll(async () => (await stored(page, PAGE_DRAFT))?.text).toBe('made-up words for the page')
        await box(page).click()
        await expect(thought(page)).toHaveValue('a made-up thorn left earlier')
        expect((await stored(page, PAGE_DRAFT))?.text).toBe('made-up words for the page')
        await box(page).click()
        await expect(page.locator('#line-field')).toHaveValue('made-up words for the page')
        expect((await stored(page, THORN_DRAFT))?.thought).toBe('a made-up thorn left earlier')
        expect((await stored(page, PAGE_DRAFT))?.text).toBe('made-up words for the page')
      })

      test('on Today it opens the write screen as a thorn, with the field’s words', async ({ baseURL }) => {
        await open(baseURL, '/today')
        const field = page.locator('#today-write-field')
        await field.scrollIntoViewIfNeeded()
        await field.fill('made-up words from today')
        await page.locator('[data-today-write] [data-thorn-box]').click()
        await expect(page).toHaveURL(/\/line$/)
        await atStep(page, 1)
        await expect(thought(page)).toHaveValue('made-up words from today')
        expect(await stored(page, PAGE_DRAFT)).toBeNull()
        // close keeps it, and Today's field is empty: the words are the thorn's now
        await page.getByRole('button', { name: '✕ close' }).click()
        await expect(page).toHaveURL(/\/today$/)
        await expect(page.locator('#today-write-field')).toHaveValue('')
        expect((await stored(page, THORN_DRAFT))?.thought).toBe('made-up words from today')
        expect(await waitingOps(page)).toEqual([])
      })

      test('the whole flow fits, by touch, and "done" keeps the thorn and its rose', async ({ baseURL }) => {
        await open(baseURL)
        await box(page).click()
        await thought(page).fill('a made-up thought that is hard on its writer, long enough to wrap onto a second line.')
        await fits(page, 'step 1')
        await nextStep(page)
        await expect(page).toHaveURL(/\/thorn$/)
        await atStep(page, 2)
        await page.locator('[data-thorn-situation]').fill('a made-up afternoon')
        await page.getByRole('button', { name: 'braced' }).click()
        await page.getByRole('button', { name: 'overwhelmed' }).click()
        // each box is at least 24px wide and 44px tall to touch
        const boxes = await page.locator('#thorn-true-before [data-true-box]').evaluateAll(els => els.map(el => { const r = el.getBoundingClientRect(); return [r.width, r.height] }))
        expect(boxes.length).toBe(10)
        for (const [w, h] of boxes) { expect(w).toBeGreaterThanOrEqual(24); expect(h).toBeGreaterThanOrEqual(44) }
        await page.locator('#thorn-true-before [data-true-box="8"]').click()
        await expect(page.locator('#thorn-true-before')).toHaveAttribute('aria-valuenow', '8')
        // tapping the last chosen box again clears it
        await page.locator('#thorn-true-before [data-true-box="8"]').click()
        await expect(page.locator('#thorn-true-before')).toHaveAttribute('aria-valuenow', '0')
        await page.locator('#thorn-true-before [data-true-box="8"]').click()
        // every feeling can be touched: 44px tall with what is around it
        const feel = await page.getByRole('button', { name: 'braced' }).evaluate(el => { const r = el.getBoundingClientRect(); const a = getComputedStyle(el, '::after'); return r.height - parseFloat(a.top) - parseFloat(a.bottom) })
        expect(feel).toBeGreaterThanOrEqual(44)
        await fits(page, 'step 2')
        await nextStep(page)

        await atStep(page, 3)
        await page.getByLabel('what makes it feel true, line 1').fill('one made-up thing that happened')
        await page.getByLabel('what doesn’t fit it, line 1').fill('a made-up thing that does not fit')
        await page.getByLabel('what doesn’t fit it, line 1').press('Enter')
        await expect(page.getByLabel('what doesn’t fit it, line 2')).toBeFocused()
        await page.getByLabel('what doesn’t fit it, line 2').fill('and another one, long enough that it has to wrap onto a second line on a small phone')
        await fits(page, 'step 3')
        await page.locator('[data-thorn-ask]').click()
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('what would you tell a friend who said this?')
        await fits(page, 'step 3, asked another way')
        await nextStep(page)

        await atStep(page, 4)
        const rows = await page.locator('[data-habit]').evaluateAll(els => els.map(el => el.getBoundingClientRect().height))
        expect(rows.length).toBe(7)
        for (const h of rows) expect(h).toBeGreaterThanOrEqual(44)
        await page.locator('[data-habit="worst"]').click()
        await page.locator('[data-habit="feels_true"]').click()
        await fits(page, 'step 4')
        await nextStep(page)

        await atStep(page, 5)
        await expect(page.locator('[data-thorn-rose]')).toHaveCount(0)
        await page.locator('[data-thorn-fairer]').fill('fairer made-up words, as long as they need to be to wrap round.')
        const rose = page.locator('[data-thorn-rose]')
        await expect(rose).toHaveAttribute('aria-checked', 'false')
        expect((await rose.boundingBox()).height).toBeGreaterThanOrEqual(44)
        // off: not red. on: the red, with ink words
        expect(await bg(rose)).not.toBe('rgb(255, 59, 20)')
        await rose.click()
        await expect(rose).toHaveAttribute('aria-checked', 'true')
        await expect.poll(() => bg(rose)).toBe('rgb(255, 59, 20)')
        expect(await rose.evaluate(el => getComputedStyle(el).color)).toBe(INK)
        await page.locator('#thorn-true-fairer [data-true-box="7"]').click()
        await expect(page.getByText('and the thorn, now? it was 8')).toBeVisible()
        await page.locator('#thorn-true-after [data-true-box="5"]').click()
        await fits(page, 'step 5')
        expect(await waitingOps(page)).toEqual([])
        await expect(page.locator('[data-thorn-next]')).toHaveText('done')
        await nextStep(page)

        // then the page it was opened from, with nothing said
        await expect(page).toHaveURL(/\/line$|\/today$/)
        await expect(flow(page)).toHaveCount(0)
        const ops = await waitingOps(page)
        expect(ops.map(o => o.kind)).toEqual(['journal.add', 'thorn.put'])
        expect(ops[0].anchor).toBe(true)
        expect(ops[1].rose).toBe(ops[0].id)
        expect(ops[1].looked).toBe(true)
        expect(await stored(page, THORN_DRAFT)).toBeNull()
        expect(await stored(page, PAGE_DRAFT)).toBeNull()
      })

      test('leaving at every step, by close, back and a reload, and finding it as it was', async ({ baseURL }) => {
        await open(baseURL, '/today')
        await page.locator('[data-today-write] [data-thorn-box]').scrollIntoViewIfNeeded()
        await page.locator('[data-today-write] [data-thorn-box]').click()
        await thought(page).fill('a made-up thought to leave and find')
        // a reload on the first step
        await page.reload()
        await atStep(page, 1)
        await expect(thought(page)).toHaveValue('a made-up thought to leave and find')
        // back from the first step: Today, the thorn kept, the field empty
        await page.goBack()
        await expect(page).toHaveURL(/\/today$/)
        expect((await stored(page, THORN_DRAFT))?.thought).toBe('a made-up thought to leave and find')
        await expect(page.locator('#today-write-field')).toHaveValue('')
        // the box finds it again
        await page.locator('[data-today-write] [data-thorn-box]').scrollIntoViewIfNeeded()
        await page.locator('[data-today-write] [data-thorn-box]').click()
        await expect(thought(page)).toHaveValue('a made-up thought to leave and find')

        const fill = {
          2: async () => { await page.locator('[data-thorn-situation]').fill('a made-up place'); await page.getByRole('button', { name: 'flat' }).click(); await page.locator('#thorn-true-before [data-true-box="6"]').click() },
          3: async () => { await page.getByLabel('what doesn’t fit it, line 1').fill('a made-up fact') },
          4: async () => { await page.locator('[data-habit="should"]').click() },
          5: async () => { await page.locator('[data-thorn-fairer]').fill('fairer made-up words'); await page.locator('[data-thorn-rose]').click() },
        }
        const is = {
          2: async () => { await expect(page.locator('[data-thorn-situation]')).toHaveValue('a made-up place'); await expect(page.getByRole('button', { name: 'flat' })).toHaveAttribute('aria-pressed', 'true'); await expect(page.locator('#thorn-true-before')).toHaveAttribute('aria-valuenow', '6') },
          3: async () => { await expect(page.getByLabel('what doesn’t fit it, line 1')).toHaveValue('a made-up fact') },
          4: async () => { await expect(page.locator('[data-habit="should"]')).toHaveAttribute('aria-checked', 'true') },
          5: async () => { await expect(page.locator('[data-thorn-fairer]')).toHaveValue('fairer made-up words'); await expect(page.locator('[data-thorn-rose]')).toHaveAttribute('aria-checked', 'true') },
        }
        for (const step of [2, 3, 4, 5]) {
          await nextStep(page)
          await atStep(page, step)
          await fill[step]()
          // a reload: the same step, as it was
          await page.reload()
          await atStep(page, step)
          await is[step]()
          // "close": back where it was opened from, with nothing kept as a thorn
          await page.getByRole('button', { name: 'close ✕' }).click()
          await expect(page).toHaveURL(/\/today$/)
          expect(await waitingOps(page)).toEqual([])
          expect((await stored(page, THORN_DRAFT))?.step).toBe(step)
          // found again from the box: its first step, then on to where it was
          await page.locator('[data-today-write] [data-thorn-box]').scrollIntoViewIfNeeded()
          await page.locator('[data-today-write] [data-thorn-box]').click()
          await expect(thought(page)).toHaveValue('a made-up thought to leave and find')
          for (let n = 2; n <= step; n++) { await nextStep(page); await atStep(page, n); await is[n]() }
          // the phone's back leaves the steps for the first one, everything kept
          await page.goBack()
          await atStep(page, 1)
          await expect(thought(page)).toHaveValue('a made-up thought to leave and find')
          for (let n = 2; n <= step; n++) { await nextStep(page); await atStep(page, n); await is[n]() }
        }
        // the address never says anything about it
        expect(new URL(page.url()).pathname + new URL(page.url()).search + new URL(page.url()).hash).toBe('/thorn')
      })

      test('"keep it for later" ends there and says where it is once', async ({ baseURL }) => {
        await open(baseURL, '/today')
        await page.locator('[data-today-write] [data-thorn-box]').scrollIntoViewIfNeeded()
        await page.locator('[data-today-write] [data-thorn-box]').click()
        await thought(page).fill('a made-up thought for later')
        await page.locator('[data-thorn-later]').click()
        await expect(page).toHaveURL(/\/today$/)
        await expect(page.getByRole('status').filter({ hasText: 'kept in threads, under thorns.' })).toBeVisible()
        expect((await waitingOps(page)).map(o => [o.kind, o.looked])).toEqual([['thorn.put', false]])
        expect(await stored(page, THORN_DRAFT)).toBeNull()
        // the thought is nowhere on Today
        await expect(page.getByText('a made-up thought for later')).toHaveCount(0)
        // a second one says nothing
        await page.reload()
        await page.locator('[data-today-write] [data-thorn-box]').scrollIntoViewIfNeeded()
        await page.locator('[data-today-write] [data-thorn-box]').click()
        await thought(page).fill('another made-up thought for later')
        await page.locator('[data-thorn-later]').click()
        await expect(page).toHaveURL(/\/today$/)
        await page.waitForTimeout(400)
        await expect(page.getByText('kept in threads, under thorns.')).toHaveCount(0)
        expect((await waitingOps(page)).length).toBe(2)
      })

      test('"heavier than a thorn?" is at the bottom right of every step, and works with no signal', async ({ baseURL }) => {
        await open(baseURL)
        await box(page).click()
        await thought(page).fill('a made-up thought')
        await page.context().setOffline(true)
        for (const step of [1, 2, 3, 4, 5]) {
          if (step > 1) { await nextStep(page); await atStep(page, step) }
          const link = page.locator('[data-thorn-heavier]')
          await expect(link).toHaveText('heavier than a thorn?')
          const r = await link.boundingBox()
          expect(Math.abs(r.x + r.width - (width - 22))).toBeLessThanOrEqual(1)
          expect(r.height).toBeGreaterThanOrEqual(44)
          await link.click()
          await expect(page.getByRole('heading', { name: 'this might need a person, not a page.' })).toBeVisible()
          expect(await page.locator('[data-heavier-way]').evaluateAll(els => els.map(a => a.getAttribute('href')))).toEqual(['tel:988', 'sms:988', 'sms:'])
          for (const h of await page.locator('[data-heavier-way]').evaluateAll(els => els.map(a => a.getBoundingClientRect().height))) expect(h).toBeGreaterThanOrEqual(44)
          await fits(page, `heavier, from step ${step}`)
          await page.getByRole('button', { name: 'back to my page' }).click()
          await atStep(page, step)
        }
        await page.context().setOffline(false)
      })

      test('a thought that should not be picked apart: the way out comes first, and nothing is kept about it', async ({ baseURL }) => {
        await open(baseURL)
        const sent = []
        page.on('request', req => { if (req.method() !== 'GET' && req.method() !== 'OPTIONS') sent.push(req.method()) })
        await box(page).click()
        await thought(page).fill('Some days I want to DIE, and nobody knows.')
        await nextStep(page)
        await expect(page.getByRole('heading', { name: 'this might need a person, not a page.' })).toBeVisible()
        const buttons = await flow(page).locator('button').evaluateAll(els => els.map(b => b.textContent.trim()))
        expect(buttons.slice(-2)).toEqual(['keep it and stop', 'keep going'])
        await fits(page, 'the way out, asked')
        // on the device: the thought in its draft, and not one thing more
        const keys = await page.evaluate(() => Object.keys(localStorage).filter(k => /thorn/i.test(k)))
        expect(keys).toEqual([THORN_DRAFT])
        expect(Object.keys(await stored(page, THORN_DRAFT)).sort()).toEqual(['at', 'thought'])
        expect(await page.evaluate(() => sessionStorage.length)).toBe(0)
        expect(await page.evaluate(() => JSON.stringify(history.state))).not.toMatch(/heav|ask/i)
        await page.getByRole('button', { name: 'keep going' }).click()
        await expect(page).toHaveURL(/\/thorn$/)
        await atStep(page, 2)
        expect(await page.evaluate(() => JSON.stringify(history.state))).not.toMatch(/heav|ask/i)
        expect(sent).toEqual([])
      })

      test('with a keyboard only', async ({ baseURL }) => {
        test.skip(width === 320, 'once, at 393')
        await open(baseURL)
        await box(page).focus()
        await page.keyboard.press('Enter')
        await expect(thought(page)).toBeFocused()
        await page.keyboard.type('a made-up thought typed')
        await page.keyboard.press('ControlOrMeta+Enter')
        await atStep(page, 2)
        // the question is where the focus is, then the field, the feelings, the slider
        await expect(page.getByRole('heading', { name: 'what was going on?' })).toBeFocused()
        const tabTo = async loc => { for (let i = 0; i < 40; i++) { if (await loc.evaluate(el => el === document.activeElement)) return; await page.keyboard.press(engineName === 'webkit' ? 'Alt+Tab' : 'Tab') } throw new Error('never reached by tab') }
        await tabTo(page.locator('[data-thorn-situation]'))
        await page.keyboard.type('a made-up place')
        await tabTo(page.getByRole('button', { name: 'restless' }))
        await page.keyboard.press('Space')
        await expect(page.getByRole('button', { name: 'restless' })).toHaveAttribute('aria-pressed', 'true')
        await tabTo(page.locator('#thorn-true-before'))
        for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowRight')
        await expect(page.locator('#thorn-true-before')).toHaveAttribute('aria-valuetext', '7 of 10')
        // the focus can be seen
        const ring = await page.locator('#thorn-true-before').evaluate(el => getComputedStyle(el).outlineStyle)
        expect(ring).toBe('solid')
        await page.keyboard.press('ControlOrMeta+Enter')
        await atStep(page, 3)
        await tabTo(page.getByLabel('what makes it feel true, line 1'))
        await page.keyboard.type('one made-up fact')
        await page.keyboard.press('Enter')
        await expect(page.getByLabel('what makes it feel true, line 2')).toBeFocused()
        await page.keyboard.press('Backspace')
        await expect(page.getByLabel('what makes it feel true, line 1')).toBeFocused()
        await page.keyboard.press('ControlOrMeta+Enter')
        await atStep(page, 4)
        await tabTo(page.locator('[data-habit="all_on_me"]'))
        await page.keyboard.press('Space')
        await expect(page.locator('[data-habit="all_on_me"]')).toHaveAttribute('aria-checked', 'true')
        await page.keyboard.press('ControlOrMeta+Enter')
        await atStep(page, 5)
        await tabTo(page.locator('[data-thorn-fairer]'))
        await page.keyboard.type('fairer made-up words')
        await tabTo(page.locator('[data-thorn-rose]'))
        await page.keyboard.press('Space')
        await expect(page.locator('[data-thorn-rose]')).toHaveAttribute('aria-checked', 'true')
        // Escape leaves, with everything kept
        await page.keyboard.press('Escape')
        await expect(flow(page)).toHaveCount(0)
        const d = await stored(page, THORN_DRAFT)
        expect([d.step, d.true_before, d.habits, d.rose, d.feelings]).toEqual([5, 7, ['all_on_me'], true, ['restless']])
      })

      test('a screen reader’s names, and words that can be read on ink', async ({ baseURL }) => {
        test.skip(width === 320, 'once, at 393')
        await open(baseURL)
        await box(page).click()
        await thought(page).fill('a made-up thought')
        await expect(page.getByRole('textbox', { name: 'what’s the thought?' })).toBeVisible()
        await expect(page.getByRole('button', { name: 'thorn', pressed: true })).toBeVisible()
        await nextStep(page)
        await expect(page.getByRole('list', { name: 'step 2 of 5' })).toBeVisible()
        await expect(page.getByRole('textbox', { name: 'what was going on?' })).toBeVisible()
        await expect(page.getByRole('group', { name: 'how did it feel?' })).toBeVisible()
        await expect(page.getByRole('slider', { name: 'how true does it feel right now?' })).toHaveAttribute('aria-valuetext', 'not chosen')
        await nextStep(page)
        await expect(page.getByRole('button', { name: 'back to step 2: what was going on?' })).toBeVisible()
        await expect(page.getByRole('heading', { name: 'what makes it feel true' })).toBeVisible()
        await nextStep(page)
        await expect(page.getByRole('checkbox', { name: 'expecting the worst the bad ending feels like the only one' })).toBeVisible()
        await nextStep(page)
        await expect(page.getByRole('textbox', { name: 'what’s a fairer way to say it?' })).toBeVisible()
        await page.locator('[data-thorn-fairer]').fill('fairer made-up words')
        await expect(page.getByRole('switch', { name: 'keep it as a rose to read again each day' })).toBeVisible()
        // every word on the ink: at least 4.5 to 1 against what is under it
        const low = await page.evaluate(() => {
          const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
          const rgb = s => (s.match(/[\d.]+/g) || []).map(Number)
          const under = el => { for (let p = el; p; p = p.parentElement) { const c = rgb(getComputedStyle(p).backgroundColor); if (c.length >= 3 && (c[3] === undefined || c[3] > 0.99)) return c } return [255, 255, 255] }
          const out = []
          for (const el of document.querySelector('[data-thorn-flow]').querySelectorAll('*')) {
            if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue
            const cs = getComputedStyle(el)
            const back = under(el)
            let fore = rgb(cs.color).slice(0, 3)
            // (opacity fades the words towards what is under them)
            let o = 1
            for (let p = el; p; p = p.parentElement) o *= parseFloat(getComputedStyle(p).opacity)
            fore = fore.map((v, i) => v * o + back[i] * (1 - o))
            const [a, b] = [lum(fore), lum(back)]
            const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
            if (ratio < 4.5) out.push(`${el.tagName.toLowerCase()} ${ratio.toFixed(2)}`)
          }
          return out
        })
        expect(low).toEqual([])
      })

      test('the page’s draft, an addition’s and the thorn’s never mix', async ({ baseURL }) => {
        test.skip(width === 320, 'once, at 393')
        await open(baseURL, '/today')
        // an addition under a line
        const row = page.locator('[data-line-id]').first()
        const lineId = await row.getAttribute('data-line-id')
        await row.scrollIntoViewIfNeeded()
        const more = row.getByRole('button', { name: /^more/ })
        if (await more.getAttribute('aria-expanded') !== 'true') await more.click()
        await row.getByRole('button', { name: /add to this/ }).click()
        await page.locator('#line-field').fill('made-up words added to a line')
        await expect.poll(async () => (await stored(page, `${PAGE_DRAFT}.adds.${lineId}`))?.text).toBe('made-up words added to a line')
        await page.getByRole('button', { name: '✕ close' }).click()
        // a thorn, begun from an empty page
        await go(page, '/line')
        await box(page).click()
        await thought(page).fill('a made-up thorn')
        await page.getByRole('button', { name: '✕ close' }).click()
        // the page's own words
        await go(page, '/line')
        await page.locator('#line-field').fill('made-up words for the page')
        await expect.poll(async () => (await stored(page, PAGE_DRAFT))?.text).toBe('made-up words for the page')
        // three places, three sets of words
        expect((await stored(page, `${PAGE_DRAFT}.adds.${lineId}`))?.text).toBe('made-up words added to a line')
        expect((await stored(page, THORN_DRAFT))?.thought).toBe('a made-up thorn')
        expect((await stored(page, PAGE_DRAFT))?.text).toBe('made-up words for the page')
        const all = await page.evaluate(() => Object.entries(localStorage).filter(([k]) => /Draft/.test(k)).map(([, v]) => v).join('\n'))
        for (const words of ['made-up words added to a line', 'a made-up thorn', 'made-up words for the page']) expect(all.split(words).length - 1, 'each is in one place only').toBe(1)
      })
    })
  }
}
